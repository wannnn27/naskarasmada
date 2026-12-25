import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  UserCheck,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { ApiError, errorMessage, fieldErrors, generateLetter, request, saveBlob } from '@/lib/api';
import { todayIso } from '@/lib/format';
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
  const { isStaff, isAdmin, loading } = useSession();
  const queryClient = useQueryClient();

  const [step, setStep] = React.useState<Step>(1);
  const [chosenCategory, setCategory] = React.useState<LetterTemplate['category'] | null>(null);
  const category = chosenCategory ?? (isStaff ? 'GURU' : 'UMUM');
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
  const [generated, setGenerated] = React.useState<{ number: string; letterId: string } | null>(
    null,
  );
  const [resetOpen, setResetOpen] = React.useState(false);

  const typesQuery = useQuery({
    enabled: !loading,
    queryKey: ['letter-types', isAdmin ? 'admin' : isStaff ? 'staff' : 'public'],
    queryFn: () => request<LetterTypesResponse>('/letters/types'),
  });

  const fields = React.useMemo<LetterField[]>(() => template?.fields ?? [], [template]);
  const available = typesQuery.data?.items ?? [];
  const officeOnly = !isStaff && category !== 'UMUM';
  const publicDisabled = !isStaff && typesQuery.data?.publicGenerationEnabled === false;

  const previewMutation = useMutation({
    mutationFn: (body: LetterPayload) =>
      request<LetterPreview>('/letters/preview', { method: 'POST', body }),
  });

  // Ignore responses from an earlier edit or a step the user has left.
  const previewRevision = React.useRef(0);
  const invalidateSummary = React.useCallback(() => {
    previewRevision.current++;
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
    if (template?.id === nextTemplate.id) return;
    if (
      template &&
      (people.length ||
        generated ||
        JSON.stringify(values) !== JSON.stringify(initialValues(template, isStaff))) &&
      !window.confirm('Mengganti jenis surat akan menghapus isian saat ini. Lanjutkan?')
    )
      return;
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
      if (name === 'kode_arsip' || name === 'nomor_surat_custom' || name === 'tanggal_surat')
        continue;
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
    const revision = ++previewRevision.current;
    try {
      const result = await previewMutation.mutateAsync(buildPayload());
      if (revision !== previewRevision.current) return;
      setPreview(result);
      setRequestId((current) => current ?? newRequestId());
      setStep(4);
      setSummaryOpen(true);
    } catch (error) {
      if (revision !== previewRevision.current) return;
      setErrors(fieldErrors(error));
      setFormError(errorMessage(error));
    }
  };

  const handlePrimary = async () => {
    if (publicDisabled) {
      setFormError('Pembuatan surat publik sedang dinonaktifkan. Silakan hubungi Tata Usaha.');
      return;
    }
    if (step === 1) {
      if (!template || template.category !== category) {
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
      // Jangan mengalokasikan nomor kedua saat data master berubah.
      const result = await attempt(id);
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
        error instanceof ApiError && error.status === 503 ? error.message : errorMessage(error);
      setDownloadError(message);
      toast.error('Dokumen belum dapat diunduh.', { description: message });
    } finally {
      setGenerating(null);
    }
  };

  const hasData =
    !!template ||
    people.length > 0 ||
    Object.values(values).some((value) => value.trim().length > 0);

  const reset = () => {
    previewRevision.current++;
    setStep(1);
    setCategory(null);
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
    if (target !== step) previewRevision.current++;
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
      ? !isStaff || template?.personMode === 'NONE'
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

  React.useEffect(() => {
    if (step < 2 || generated) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step, generated]);

  if (loading || typesQuery.isLoading) return <LoadingBlock label="Memuat layanan surat..." />;
  if (publicDisabled)
    return (
      <section className="mx-auto my-8 max-w-2xl rounded-xl border border-line bg-card p-6 sm:p-10">
        <FileSignature className="mb-5 h-8 w-8 text-brand" />
        <h1 className="text-2xl font-bold">Layanan surat SMAN 2 Wonosari</h1>
        <p className="my-4 text-ink-secondary">
          Pembuatan surat dilayani oleh Tata Usaha. Sampaikan jenis surat, tujuan, dan tanggal yang
          diperlukan kepada petugas sekolah.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/panduan">Baca panduan</Link>
          </Button>
        </div>
      </section>
    );
  return (
    <div>
      <section className="letter-banner relative isolate overflow-hidden rounded-t-2xl sipena-blue px-5 py-6 text-white sm:px-8 lg:pr-[35%]">
        <img src="/sekolah.svg" alt="" className="absolute inset-y-0 right-[2%] -z-10 hidden h-full w-[33%] object-contain object-bottom lg:block" />
        <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-[clamp(1.65rem,2.4vw,2.25rem)]">
          Layanan surat sekolah
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-blue-50">
          {isStaff
            ? 'Pilih jenis surat, lengkapi data, lalu periksa ringkasan sebelum mengunduh.'
            : 'Buat surat umum secara mandiri atau lihat layanan Tata Usaha untuk guru dan siswa.'}
        </p>
      </section>

      <div className="rounded-b-2xl border border-line bg-white shadow-card">
        <WizardStepper
          current={step}
          reachable={(target) =>
            target === 1 ||
            (!officeOnly && template?.category === category &&
              ((!!template && target === 2 && template.personMode !== 'NONE') ||
                (!!template && target === 3) ||
                (!!preview && target === 4)))
          }
          onSelect={goToStep}
        />
      </div>

      <section aria-label={stepTitle} className={step === 1 ? 'letter-catalog' : 'letter-panel mt-3 rounded-xl border border-line bg-card shadow-card'}>
        {step !== 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              {step === 2 ? (
                <Search className="h-4 w-4" />
              ) : step === 3 ? (
                <Pencil className="h-4 w-4" />
              ) : (
                <ClipboardCheck className="h-4 w-4" />
              )}
            </span>
            <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">{stepTitle}</h2>
          </div>
          {template && template.category === category && <Badge variant="brand">{template.label}</Badge>}
        </div>

        )}
        <div className={step === 1 ? undefined : 'p-3 sm:p-4'}>
          {formError ? (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-sm font-medium text-crimson"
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
              templates={available}
              isStaff={isStaff}
              selectedKey={template?.key ?? null}
              category={category}
              onCategoryChange={(next) => {
                setCategory(next);
                setFormError(null);
              }}
              onSelect={selectTemplate}
            />
          ) : null}

          {step === 2 && template ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-sm">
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-sm">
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
                    onClick={() => goToStep(2)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Ganti Personel
                  </button>
                ) : null}
              </div>

              <DynamicFields
                fields={fields}
                values={values}
                errors={errors}
                onChange={updateField}
              />
            </div>
          ) : null}

          {step === 4 ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-emerald-border bg-emerald-soft p-4 sm:flex-row sm:items-center">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald shadow-card">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-ink">Ringkasan data siap diperiksa</h3>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Ringkasan memeriksa data yang akan dimasukkan ke template. Dokumen final dapat
                  diunduh sebagai Word atau PDF.
                </p>
              </div>
              <Button variant="secondary" onClick={() => setSummaryOpen(true)} disabled={!preview}>
                <ClipboardList className="h-4 w-4" /> Buka Ringkasan
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      {!officeOnly && (
        <div className="letter-actions mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={requestReset}>
            <RotateCcw className="h-4 w-4" /> Reset Form
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {step !== 1 && (
              <Button variant="secondary" onClick={requestReset}>Batal</Button>
            )}
            <Button
              onClick={() => void handlePrimary()}
              disabled={publicDisabled || previewMutation.isPending || !template || template.category !== category}
            >
              {previewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : primaryIcon}
              {primaryLabel}
            </Button>
          </div>
        </div>
      )}

      <SummaryDialog
        open={summaryOpen}
        onOpenChange={(open) => {
          if (generating && !open) return;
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
