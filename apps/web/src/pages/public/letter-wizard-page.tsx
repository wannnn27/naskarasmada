import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  FileText,
  Layers,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  UserCheck,
} from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { ApiError, errorMessage, fieldErrors, generateLetter, request, saveBlob } from '@/lib/api';
import { categoryLabel, todayIso } from '@/lib/format';
import type {
  LetterField,
  LetterPayload,
  LetterPreview,
  LetterTemplate,
  LetterTypesResponse,
  PersonSearchResult,
} from '@/lib/types';
import { useSession } from '@/providers/session';
import { DynamicFields } from './components/dynamic-fields';
import { PersonPicker } from './components/person-picker';
import { SummaryDialog } from './components/summary-dialog';
import { TemplateGallery } from './components/template-gallery';
import { WizardStepper } from './components/wizard-stepper';

type Step = 1 | 2 | 3 | 4;

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function initialValues(template: LetterTemplate, staff: boolean): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of template.fields) {
    values[field.name] = field.default ?? '';
  }
  if (!values.tanggal_surat) values.tanggal_surat = todayIso();
  if (staff && template.defaultCode && !values.kode_arsip) values.kode_arsip = template.defaultCode;
  return values;
}

export function LetterWizardPage() {
  const { isStaff, isAdmin } = useSession();
  const queryClient = useQueryClient();

  const [step, setStep] = React.useState<Step>(1);
  const [category, setCategory] = React.useState<'GURU' | 'MURID' | 'UMUM'>('GURU');
  const [template, setTemplate] = React.useState<LetterTemplate | null>(null);
  const [people, setPeople] = React.useState<PersonSearchResult[]>([]);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [requestId, setRequestId] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<LetterPreview | null>(null);
  const [summaryOpen, setSummaryOpen] = React.useState(false);
  const [generating, setGenerating] = React.useState<'docx' | 'pdf' | null>(null);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);
  const [generated, setGenerated] = React.useState<{ number: string; letterId: string } | null>(null);
  const [resetOpen, setResetOpen] = React.useState(false);

  const typesQuery = useQuery({
    queryKey: ['letter-types', isStaff ? 'staff' : 'public'],
    queryFn: () => request<LetterTypesResponse>('/letters/types'),
  });

  const fields = React.useMemo<LetterField[]>(() => template?.fields ?? [], [template]);
  const publicDisabled = !isStaff && typesQuery.data?.publicGenerationEnabled === false;

  const previewMutation = useMutation({
    mutationFn: (body: LetterPayload) =>
      request<LetterPreview>('/letters/preview', { method: 'POST', body }),
  });

  const invalidateSummary = React.useCallback(() => {
    setRequestId(null);
    setPreview(null);
    setGenerated(null);
    setDownloadError(null);
  }, []);

  const updateField = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[`fields.${name}`];
      delete next[name];
      if (name === 'tanggal_surat') delete next.tanggalSurat;
      if (name === 'kode_arsip') delete next.kodeArsip;
      if (name === 'nomor_surat_custom') delete next.nomorSuratCustom;
      return next;
    });
    setFormError(null);
    invalidateSummary();
  };

  const selectTemplate = (nextTemplate: LetterTemplate) => {
    setTemplate(nextTemplate);
    setCategory(nextTemplate.category);
    setValues(initialValues(nextTemplate, isStaff));
    setPeople([]);
    setErrors({});
    setFormError(null);
    setStep(1);
    invalidateSummary();
  };

  const updatePeople = (nextPeople: PersonSearchResult[]) => {
    setPeople(nextPeople);
    setErrors((current) => {
      const next = { ...current };
      delete next.person;
      delete next.personId;
      delete next.personIds;
      return next;
    });
    setFormError(null);
    invalidateSummary();
  };

  const validatePeople = (): string | null => {
    if (!template || template.personMode === 'NONE') return null;
    if (people.length === 0) return 'Pilih minimal satu personel terlebih dahulu.';
    if (template.maxPeople && people.length > template.maxPeople) {
      return `Maksimal ${template.maxPeople} personel dalam satu surat.`;
    }
    return null;
  };

  const validateFields = (): Record<string, string> => {
    const next: Record<string, string> = {};
    for (const field of fields) {
      const value = (values[field.name] ?? '').trim();
      if (field.required !== false && !value) {
        next[`fields.${field.name}`] = `${field.label} wajib diisi`;
        continue;
      }
      if (field.type === 'date' && value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        next[`fields.${field.name}`] = 'Gunakan format tanggal YYYY-MM-DD yang valid';
      }
    }
    if (!values.tanggal_surat) next.tanggalSurat = 'Tanggal surat wajib diisi';
    const start = values.tanggal_mulai;
    const end = values.tanggal_selesai;
    if (start && end && end < start) {
      next['fields.tanggal_selesai'] = 'Tidak boleh lebih awal dari tanggal mulai';
    }
    return next;
  };

  const buildPayload = (): LetterPayload => {
    if (!template) throw new Error('Template belum dipilih');
    const fieldValues: Record<string, string> = {};
    for (const [name, value] of Object.entries(values)) {
      // Field yang dikelola sistem dikirim lewat properti khusus, bukan di dalam `fields`.
      if (name === 'kode_arsip' || name === 'nomor_surat_custom' || name === 'tanggal_surat') continue;
      fieldValues[name] = value;
    }
    const payload: LetterPayload = {
      templateKey: template.key,
      tanggalSurat: values.tanggal_surat || todayIso(),
      fields: fieldValues,
    };
    if (isStaff && values.kode_arsip) payload.kodeArsip = values.kode_arsip;
    if (isAdmin && values.nomor_surat_custom) payload.nomorSuratCustom = values.nomor_surat_custom;
    if (template.personMode === 'MULTIPLE') {
      payload.personIds = people.map((person) => person.identifier);
    } else if (template.personMode === 'SINGLE' && people[0]) {
      payload.personId = people[0].identifier;
    }
    return payload;
  };

  const openSummary = async () => {
    const fieldIssues = validateFields();
    const peopleIssue = validatePeople();
    if (peopleIssue) fieldIssues.person = peopleIssue;
    if (Object.keys(fieldIssues).length > 0) {
      setErrors(fieldIssues);
      setFormError('Periksa kembali isian yang ditandai sebelum melanjutkan.');
      if (peopleIssue) setStep(2);
      return;
    }
    setErrors({});
    setFormError(null);
    try {
      const result = await previewMutation.mutateAsync(buildPayload());
      setPreview(result);
      setRequestId((current) => current ?? newRequestId());
      setStep(4);
      setSummaryOpen(true);
    } catch (error) {
      setErrors(fieldErrors(error));
      setFormError(errorMessage(error));
    }
  };

  const handlePrimary = async () => {
    if (publicDisabled) {
      setFormError('Pembuatan surat publik sedang dinonaktifkan. Silakan masuk sebagai staf TU.');
      return;
    }
    if (step === 1) {
      if (!template) {
        setFormError('Pilih salah satu template surat terlebih dahulu.');
        return;
      }
      setFormError(null);
      setStep(template.personMode === 'NONE' ? 3 : 2);
      return;
    }
    if (step === 2) {
      const issue = validatePeople();
      if (issue) {
        setErrors({ person: issue });
        setFormError(issue);
        return;
      }
      setErrors({});
      setFormError(null);
      setStep(3);
      return;
    }
    if (step === 3) {
      await openSummary();
      return;
    }
    setSummaryOpen(true);
  };

  const handleDownload = async (format: 'docx' | 'pdf') => {
    if (!template) return;
    const fieldIssues = validateFields();
    const peopleIssue = validatePeople();
    if (peopleIssue) fieldIssues.person = peopleIssue;
    if (Object.keys(fieldIssues).length > 0) {
      setErrors(fieldIssues);
      setFormError('Data berubah atau belum lengkap. Periksa kembali isian.');
      setSummaryOpen(false);
      setStep(3);
      return;
    }

    const id = requestId ?? newRequestId();
    setRequestId(id);
    setGenerating(format);
    setDownloadError(null);

    const attempt = (rid: string) =>
      generateLetter({ ...buildPayload(), requestId: rid, output: format });

    try {
      let result;
      try {
        result = await attempt(id);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409 && /berubah/i.test(error.message)) {
          const retryId = newRequestId();
          setRequestId(retryId);
          result = await attempt(retryId);
        } else {
          throw error;
        }
      }
      saveBlob(result.blob, result.filename);
      setGenerated({ number: result.letterNumber, letterId: result.letterId });
      toast.success(
        format === 'pdf' ? 'Dokumen PDF berhasil dibuat.' : 'Dokumen Word berhasil dibuat.',
        { description: result.letterNumber ? `Nomor surat: ${result.letterNumber}` : undefined },
      );
      void queryClient.invalidateQueries({ queryKey: ['letter-history'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['archives'] });
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 503
          ? error.message
          : errorMessage(error);
      setDownloadError(message);
      toast.error('Dokumen belum dapat diunduh.', { description: message });
    } finally {
      setGenerating(null);
    }
  };

  const hasData =
    !!template || people.length > 0 || Object.values(values).some((value) => value.trim().length > 0);

  const reset = () => {
    setStep(1);
    setCategory('GURU');
    setTemplate(null);
    setPeople([]);
    setValues({});
    setErrors({});
    setFormError(null);
    setRequestId(null);
    setPreview(null);
    setSummaryOpen(false);
    setGenerating(null);
    setDownloadError(null);
    setGenerated(null);
    setResetOpen(false);
  };

  const requestReset = () => {
    if (hasData) setResetOpen(true);
    else reset();
  };

  const goToStep = (target: number) => {
    if (target === 1) {
      setStep(1);
      return;
    }
    if (!template) return;
    if (target === 2 && template.personMode === 'NONE') return;
    if (target === 4 && !preview) return;
    setStep(target as Step);
  };

  const stepTitle = [
    'Langkah 1: Kategori & Jenis Surat',
    'Langkah 2: Cari & Pilih Personel',
    'Langkah 3: Isi Detail Surat',
    'Langkah 4: Ringkasan & Unduh',
  ][step - 1];

  const primaryLabel =
    step === 1
      ? template?.personMode === 'NONE'
        ? 'Lanjut ke Isi Detail'
        : 'Lanjut ke Cari Personel'
      : step === 2
        ? 'Lanjut ke Isi Detail'
        : step === 3
          ? previewMutation.isPending
            ? 'Menyiapkan ringkasan...'
            : 'Lanjut ke Ringkasan Data'
          : 'Buka Ringkasan';

  const primaryIcon =
    step === 1 || step === 2 ? (
      <ArrowRight className="h-4 w-4" />
    ) : step === 3 ? (
      <ClipboardList className="h-4 w-4" />
    ) : (
      <ClipboardCheck className="h-4 w-4" />
    );

  return (
    <div>
      <section className="relative overflow-hidden rounded-2xl border border-brand-border bg-[linear-gradient(135deg,#eff6ff_0%,#ffffff_55%,#f5f3ff_100%)] p-5 shadow-card sm:p-7">
        <div className="relative z-10 max-w-2xl">
          <Badge variant="brand">
            <FileSignature className="h-3 w-3" /> SIPENA · SMAN 2 Wonosari
          </Badge>
          <h1 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-3xl">
            Buat surat resmi sekolah lebih cepat dan rapi.
          </h1>
          <p className="mt-2 max-w-xl text-sm text-ink-secondary">
            Pilih template resmi SMAN 2 Wonosari, lengkapi data, lalu unduh dokumen Word atau PDF dalam satu
            alur yang terarah.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <div>
              <strong className="block text-lg font-extrabold tabular-nums text-brand">
                {typesQuery.data?.items.length ?? '—'}
              </strong>
              <span className="text-xs text-ink-muted">Template surat</span>
            </div>
            <div>
              <strong className="block text-lg font-extrabold tabular-nums text-brand">3</strong>
              <span className="text-xs text-ink-muted">Kategori layanan</span>
            </div>
            <div>
              <strong className="block text-lg font-extrabold tabular-nums text-brand">2</strong>
              <span className="text-xs text-ink-muted">Format unduhan</span>
            </div>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-8 top-1/2 hidden -translate-y-1/2 rotate-3 lg:block" aria-hidden="true">
          <div className="w-52 rounded-xl border border-line bg-white p-4 shadow-float">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <FileText className="h-4 w-4" />
              </span>
              <span className="space-y-1">
                <span className="block h-1.5 w-20 rounded bg-line" />
                <span className="block h-1.5 w-12 rounded bg-line" />
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              <span className="block h-1.5 w-full rounded bg-muted" />
              <span className="block h-1.5 w-4/5 rounded bg-muted" />
              <span className="block h-1.5 w-2/3 rounded bg-muted" />
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="rounded-full bg-emerald-soft px-2 py-0.5 text-[10px] font-bold uppercase text-emerald">
                Siap unduh
              </span>
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand text-white">
                <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4">
        <WizardStepper
          current={step}
          reachable={(target) =>
            target === 1 ||
            (!!template && target === 2 && template.personMode !== 'NONE') ||
            (!!template && target === 3) ||
            (!!preview && target === 4)
          }
          onSelect={goToStep}
        />
      </div>

      {publicDisabled ? (
        <p className="mt-4 rounded-xl border border-amber-border bg-amber-soft px-4 py-3 text-[13px] font-medium text-amber">
          Pembuatan surat publik sedang dinonaktifkan oleh admin TU. Silakan masuk sebagai staf untuk
          melanjutkan.
        </p>
      ) : null}

      <section className="mt-4 rounded-xl border border-line bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              {step === 1 ? (
                <Layers className="h-4 w-4" />
              ) : step === 2 ? (
                <Search className="h-4 w-4" />
              ) : step === 3 ? (
                <Pencil className="h-4 w-4" />
              ) : (
                <ClipboardCheck className="h-4 w-4" />
              )}
            </span>
            <h2 className="text-sm font-bold text-ink sm:text-[15px]">{stepTitle}</h2>
          </div>
          <Badge variant={template ? 'brand' : 'neutral'}>
            {template ? template.label : `Kategori: ${categoryLabel(category)}`}
          </Badge>
        </div>

        <div className="p-4 sm:p-5">
          {formError ? (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] font-medium text-crimson"
            >
              {formError}
            </p>
          ) : null}

          {typesQuery.isLoading ? <LoadingBlock label="Memuat template surat..." /> : null}

          {typesQuery.isError ? (
            <ErrorBlock
              message="Template surat belum dapat dimuat. Periksa koneksi ke server."
              onRetry={() => void typesQuery.refetch()}
            />
          ) : null}

          {typesQuery.isSuccess && step === 1 ? (
            <TemplateGallery
              templates={typesQuery.data.items}
              selectedKey={template?.key ?? null}
              category={category}
              onCategoryChange={setCategory}
              onSelect={selectTemplate}
            />
          ) : null}

          {step === 2 && template ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-[13px]">
                <span className="flex items-center gap-1.5 text-ink-secondary">
                  <FileSignature className="h-4 w-4 text-brand" /> Surat terpilih:{' '}
                  <strong className="text-ink">{template.label}</strong>
                </span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                  onClick={() => setStep(1)}
                >
                  <Pencil className="h-3.5 w-3.5" /> Ganti Surat
                </button>
              </div>

              <PersonPicker
                mode={template.personMode === 'MULTIPLE' ? 'MULTIPLE' : 'SINGLE'}
                kategori={template.category === 'MURID' ? 'murid' : 'guru'}
                maxPeople={template.maxPeople}
                selected={people}
                onChange={updatePeople}
                error={errors.person ?? errors.personId ?? errors.personIds}
              />
            </div>
          ) : null}

          {step === 3 && template ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-secondary">
                  <span className="flex items-center gap-1.5">
                    <FileSignature className="h-4 w-4 text-brand" /> Surat:{' '}
                    <strong className="text-ink">{template.label}</strong>
                  </span>
                  {people.length > 0 ? (
                    <span className="flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-emerald" /> Personel:{' '}
                      <strong className="text-ink">
                        {people.length === 1
                          ? people[0].name
                          : `${people.length} personel (${people[0].name} dan lainnya)`}
                      </strong>
                    </span>
                  ) : null}
                </div>
                {template.personMode !== 'NONE' ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    onClick={() => setStep(2)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Ganti Personel
                  </button>
                ) : null}
              </div>

              <DynamicFields fields={fields} values={values} errors={errors} onChange={updateField} />
            </div>
          ) : null}

          {step === 4 ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-emerald-border bg-emerald-soft p-4 sm:flex-row sm:items-center">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald shadow-card">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-ink">Ringkasan data siap diperiksa</h3>
                <p className="mt-0.5 text-[13px] text-ink-secondary">
                  Ringkasan memeriksa data yang akan dimasukkan ke template. Dokumen final dapat diunduh
                  sebagai Word atau PDF.
                </p>
              </div>
              <Button variant="secondary" onClick={() => setSummaryOpen(true)} disabled={!preview}>
                <ClipboardList className="h-4 w-4" /> Buka Ringkasan
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card">
        <Button variant="ghost" size="sm" onClick={requestReset}>
          <RotateCcw className="h-4 w-4" /> Reset Form
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={requestReset}>
            Batal
          </Button>
          <Button
            onClick={() => void handlePrimary()}
            disabled={publicDisabled || previewMutation.isPending}
          >
            {previewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : primaryIcon}
            {primaryLabel}
          </Button>
        </div>
      </div>

      <SummaryDialog
        open={summaryOpen}
        onOpenChange={(open) => {
          setSummaryOpen(open);
          if (!open) setDownloadError(null);
        }}
        preview={preview}
        generating={generating}
        generated={generated}
        error={downloadError}
        onDownload={(format) => void handleDownload(format)}
        onEdit={() => {
          setSummaryOpen(false);
          setStep(3);
        }}
      />

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset formulir surat?"
        description="Semua pilihan template, personel, dan isian akan dihapus. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Ya, reset"
        destructive
        onConfirm={reset}
      />
    </div>
  );
}
