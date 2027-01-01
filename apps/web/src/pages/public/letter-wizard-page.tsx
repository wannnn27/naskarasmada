import { cloudDemo } from '@/lib/cloud-demo';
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
import { Link, Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { ApiError, errorMessage, fieldErrors, generateLetter, request, saveBlob } from '@/lib/api';
import { todayIso } from '@/lib/format';
import type {
  LetterDetail,
  LetterField,
  LetterPayload,
  LetterPreview,
  LetterTemplate,
  LetterTypesResponse,
  PersonSearchResult,
} from '@/lib/types';
import { useSession } from '@/providers/session';
import { IdentityForm, identityError } from './components/identity-form';
import { DynamicFields } from './components/dynamic-fields';
import { PersonPicker } from './components/person-picker';
import { LetterPreviewDialog } from './components/letter-preview-dialog';
import { SummaryDialog } from './components/summary-dialog';
import { TemplateGallery } from './components/template-gallery';
import { WizardStepper } from './components/wizard-stepper';

const demo = import.meta.env.MODE === 'preview';
const offline = demo && !cloudDemo;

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

function demoIdentity(template: LetterTemplate): Record<string, string> {
  const examples: Record<string, string> = {
    nama: template.category === 'GURU' ? 'Bima Contoh' : 'Alya Contoh',
    nip: '000000000000000001',
    nis: '0001',
    nisn: '0000000001',
    kelas: 'XI A',
    jabatan: 'Guru Simulasi',
    golongan: 'III/a',
  };
  return Object.fromEntries(
    (template.identityFields ?? []).map((f) => [f.name, examples[f.name] ?? '']),
  );
}

function useCatalog(browsing: boolean) {
  const { isStaff, isAdmin, loading } = useSession();
  return useQuery({
    refetchOnWindowFocus: !offline,
    refetchOnMount: !offline ? 'always' : true,
    refetchInterval: !offline && browsing ? 30000 : false,
    enabled: !loading,
    queryKey: ['letter-types', isAdmin ? 'admin' : isStaff ? 'staff' : 'public'],
    queryFn: async () =>
      offline
        ? (await import('./portfolio')).demoCatalog()
        : request<LetterTypesResponse>('/letters/types'),
  });
}

export function RevisionPage() {
  const { id } = useParams();
  const source = useQuery({
    queryKey: ['revision-source', id],
    queryFn: () => request<LetterDetail>('/letters/history/' + id),
    staleTime: 0,
    gcTime: 0,
  });
  const catalog = useCatalog(false);
  if (source.isLoading || catalog.isLoading)
    return <LoadingBlock label="Memuat surat dari arsip..." />;
  const letter = source.data;
  const template = catalog.data?.items.find((t) => t.key === letter?.letterTypeKey);
  if (
    !letter ||
    !template ||
    !letter.files.length ||
    letter.status !== 'GENERATED' ||
    letter.latestRevision
  )
    return (
      <section className="space-y-4 rounded-xl bg-white p-6 shadow-card">
        <p>
          {letter?.latestRevision
            ? 'Surat ini sudah diperbaiki. Buka revisi terbaru.'
            : !template && letter
              ? 'Template tidak aktif. Aktifkan kembali template untuk memperbaiki surat.'
              : 'Surat tidak tersedia untuk diperbaiki.'}
        </p>
        <Link
          className="font-semibold text-brand"
          to={cloudDemo ? '/admin/arsip' : '/admin/riwayat/' + (letter?.latestRevision?.id ?? id)}
        >
          Lihat detail surat
        </Link>
      </section>
    );
  return <Wizard key={id} source={letter} originalTemplate={template} />;
}

export function LetterWizardPage() {
  const { user } = useSession();
  return <Wizard key={user?.id ?? 'public'} />;
}

function Wizard({
  source,
  originalTemplate,
}: {
  source?: LetterDetail;
  originalTemplate?: LetterTemplate;
}) {
  const { isStaff, isAdmin, loading } = useSession();
  const queryClient = useQueryClient();

  const [step, setStep] = React.useState<Step>(source ? 3 : 1);
  const [chosenCategory, setCategory] = React.useState<LetterTemplate['category'] | null>(
    originalTemplate?.category ?? null,
  );
  const preferredCategory = chosenCategory ?? (isStaff ? 'GURU' : 'UMUM');
  const [template, setTemplate] = React.useState<LetterTemplate | null>(originalTemplate ?? null);
  const manual = (!offline && !isStaff) || Array.isArray(source?.payload?.manualPeople);
  const [identities, setIdentities] = React.useState<Record<string, string>[]>(() => {
    const saved = source?.payload?.manualPeople;
    if (!Array.isArray(saved) || !saved.length) return [{}];
    const allowed = new Set(originalTemplate?.identityFields?.map((f) => f.name));
    return saved.map((row) =>
      Object.fromEntries(
        Object.entries(row as Record<string, string>).filter(([key]) => allowed.has(key)),
      ),
    );
  });
  const [people, setPeople] = React.useState<PersonSearchResult[]>(() =>
    source && !manual
      ? source.recipients.map((r) => ({
          id: r.identifier,
          name: r.name,
          identifier: r.identifier,
          detail: String(r.snapshot?.kelas ?? r.snapshot?.jabatan ?? ''),
        }))
      : [],
  );
  const [values, setValues] = React.useState<Record<string, string>>(() => {
    if (!source || !originalTemplate) return {};
    const next = initialValues(originalTemplate, true);
    const saved = source.payload?.fields;
    if (saved && typeof saved === 'object') {
      for (const field of originalTemplate.fields) {
        const v = (saved as Record<string, unknown>)[field.name];
        if (typeof v === 'string') next[field.name] = v;
      }
    }
    next.tanggal_surat = source.letterDate;
    next.kode_arsip = source.archiveCode;
    next.nomor_surat_custom = source.letterNumber ?? '';
    return next;
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [requestId, setRequestId] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<LetterPreview | null>(null);
  const [summaryOpen, setSummaryOpen] = React.useState(false);
  const [generating, setGenerating] = React.useState<'docx' | 'pdf' | null>(null);
  const [downloadError, setDownloadError] = React.useState<string | null>(null);
  const [finalPdf, setFinalPdf] = React.useState<Blob | null>(null);
  const [generated, setGenerated] = React.useState<string | null>(null);
  const [pendingArchive, setPendingArchive] = React.useState<{
    letterId: string;
    receipt: string;
    number: string;
    format: 'docx' | 'pdf';
  } | null>(null);
  const [resetOpen, setResetOpen] = React.useState(false);

  const typesQuery = useCatalog(step === 1);
  const fields = React.useMemo<LetterField[]>(() => {
    if (!cloudDemo || !template) return template?.fields ?? [];
    return [
      {
        name: 'tanggal_surat',
        label: 'Tanggal Surat',
        type: 'date',
        required: true,
      },
      {
        name: 'nomor_surat_custom',
        label: 'Nomor Surat Manual (Opsional)',
        type: 'text',
        maxLength: 100,
        required: false,
        placeholder: 'Otomatis jika kosong',
      },
      ...template.fields,
    ];
  }, [template]);
  const available = typesQuery.data?.items ?? [];
  const category =
    step === 1 && available.length && !available.some((t) => t.category === preferredCategory)
      ? available[0].category
      : preferredCategory;

  const publicDisabled = !isStaff && typesQuery.data?.publicGenerationEnabled === false;

  const previewMutation = useMutation({
    mutationFn: async (body: LetterPayload & { requestId?: string }) =>
      offline && template
        ? (await import('./portfolio')).demoSummary(template, body, people)
        : request<LetterPreview>('/letters/preview', { method: 'POST', body }),
  });

  // Ignore responses from an earlier edit or a step the user has left.
  const previewRevision = React.useRef(0);
  const invalidateSummary = React.useCallback(() => {
    previewRevision.current++;
    setRequestId(null);
    if (!summaryOpen) setPreview(null);
    setGenerated(null);
    setFinalPdf(null);
    setDownloadError(null);
  }, [summaryOpen]);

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
    if (template?.id === nextTemplate.id && template.version === nextTemplate.version) return;
    if (
      template &&
      (people.length ||
        (identities.some((row) => Object.values(row).some(Boolean)) &&
          (!cloudDemo ||
            JSON.stringify(identities) !== JSON.stringify([demoIdentity(template)]))) ||
        generated ||
        JSON.stringify(values) !== JSON.stringify(initialValues(template, isStaff))) &&
      !window.confirm('Mengganti jenis surat akan menghapus isian saat ini. Lanjutkan?')
    )
      return;
    setTemplate(nextTemplate);
    setCategory(nextTemplate.category);
    setValues(initialValues(nextTemplate, isStaff));
    setPeople([]);
    setIdentities([cloudDemo && manual ? demoIdentity(nextTemplate) : {}]);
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
    if (manual) return identityError(template, identities);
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
    if ((isAdmin || cloudDemo) && values.nomor_surat_custom)
      payload.nomorSuratCustom = values.nomor_surat_custom;
    if (source) payload.revisionOfId = source.id;
    if (manual && template.personMode !== 'NONE') payload.manualPeople = identities;
    else if (template.personMode === 'MULTIPLE') {
      payload.personIds = people.map((person) => person.identifier);
    } else if (template.personMode === 'SINGLE' && people[0]) {
      payload.personId = people[0].identifier;
    }
    return payload;
  };

  // A public draft conceals its number. After a confirmed Word download,
  // show the PDF rendered from the archived file, keeping the original draft
  // hash for subsequent download requests.
  const finalWordPreview = useQuery({
    queryKey: ['public-final-preview', requestId],
    enabled: !demo && !!generated && !isStaff && !finalPdf && !!requestId && summaryOpen,
    queryFn: () =>
      request<LetterPreview>('/letters/preview', {
        method: 'POST',
        body: { ...buildPayload(), confirmedRequestId: requestId },
      }),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });

  const openSummary = async () => {
    const fieldIssues = validateFields();
    const peopleIssue = validatePeople();
    if (peopleIssue) fieldIssues.person = peopleIssue;
    if (Object.keys(fieldIssues).length > 0) {
      setErrors(fieldIssues);
      setFormError('Periksa kembali isian yang ditandai sebelum melanjutkan.');
      if (peopleIssue && !summaryOpen) setStep(2);
      return false;
    }
    setErrors({});
    setFormError(null);
    setDownloadError(null);
    const revision = ++previewRevision.current;
    try {
      const id = requestId ?? newRequestId();
      const payload = buildPayload();
      const result = await previewMutation.mutateAsync(
        cloudDemo ? { ...payload, requestId: id } : payload,
      );
      if (revision !== previewRevision.current) return false;
      if (!offline && (!result.previewHash || (!result.pdfBase64 && !result.document?.length))) {
        setFormError('Pratinjau dokumen belum tersedia. Hubungi admin TU.');
        return false;
      }
      setPreview(result);
      setRequestId(id);
      setStep(4);
      setSummaryOpen(true);
      return true;
    } catch (error) {
      if (revision !== previewRevision.current) return false;
      setErrors(fieldErrors(error));
      setFormError(errorMessage(error));
      return false;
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

  const confirmArchive = async (file: NonNullable<typeof pendingArchive>) => {
    setGenerating(file.format);
    setDownloadError(null);
    try {
      await request(`/letters/${file.letterId}/confirm-download`, {
        method: 'POST',
        body: { receipt: file.receipt },
      });
      setPendingArchive(null);
      setGenerated(file.number);
      toast.success('Surat berhasil diarsipkan.', { description: file.number });
      void queryClient.invalidateQueries({
        queryKey: ['revision-source'],
        refetchType: 'none',
      });
      for (const key of ['letter-history', 'letter-detail', 'dashboard', 'archives']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      setDownloadError(
        'Berkas sudah dikirim ke browser, tetapi pengarsipan belum terkonfirmasi. ' +
          errorMessage(error),
      );
    } finally {
      setGenerating(null);
    }
  };

  const handleDownload = async (format: 'docx' | 'pdf') => {
    if (!template || !requestId || !preview?.previewHash || generating || pendingArchive) return;
    setGenerating(format);
    setDownloadError(null);
    try {
      const result = await generateLetter({
        ...buildPayload(),
        requestId,
        output: format,
        previewHash: preview.previewHash,
      });
      if (!result.receipt || !result.letterId || !result.blob.size) {
        setDownloadError('Berkas unduhan belum lengkap. Silakan coba lagi.');
        return;
      }
      saveBlob(result.blob, result.filename);
      if (format === 'pdf') setFinalPdf(result.blob);
      const file = {
        letterId: result.letterId,
        receipt: result.receipt,
        number: result.letterNumber,
        format,
      };
      setPendingArchive(file);
      await confirmArchive(file);
    } catch (error) {
      if (!generated && error instanceof ApiError && error.status === 409) {
        setRequestId(null);
        setErrors(fieldErrors(error));
      }
      setDownloadError(errorMessage(error));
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
    setIdentities([{}]);
    setValues({});
    setErrors({});
    setFormError(null);
    setRequestId(null);
    setPreview(null);
    setSummaryOpen(false);
    setGenerating(null);
    setDownloadError(null);
    setGenerated(null);
    setFinalPdf(null);
    setPendingArchive(null);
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

  const personEditor = (compact = false) =>
    template &&
    template.personMode !== 'NONE' &&
    (manual ? (
      <IdentityForm
        template={template}
        rows={identities}
        compact={compact}
        error={errors.person}
        onChange={(rows) => {
          setIdentities(rows);
          updatePeople([]);
        }}
      />
    ) : (
      <PersonPicker
        mode={template.personMode}
        kategori={template.category === 'MURID' ? 'murid' : 'guru'}
        maxPeople={template.maxPeople}
        selected={people}
        onChange={updatePeople}
        error={errors.person ?? errors.personId ?? errors.personIds}
      />
    ));
  const personNames = manual
    ? identities.map((row) => row.nama).filter(Boolean)
    : people.map((person) => person.name);
  const stepTitle = [
    'Langkah 1: Kategori & Jenis Surat',
    manual ? 'Langkah 2 · Isi Identitas' : 'Langkah 2: Cari & Pilih Personel',
    'Langkah 3: Isi Detail Surat',
    offline ? 'Langkah 4: Ringkasan & Unduh' : 'Langkah 4: Pratinjau & Unduh',
  ][step - 1];

  const primaryLabel =
    step === 1
      ? template?.personMode === 'NONE'
        ? 'Lanjut ke Isi Detail'
        : manual
          ? 'Lanjut ke Isi Identitas'
          : 'Lanjut ke Cari Personel'
      : step === 2
        ? 'Lanjut ke Isi Detail'
        : step === 3
          ? previewMutation.isPending
            ? 'Menyiapkan pratinjau...'
            : offline
              ? 'Lanjut ke Ringkasan Data'
              : 'Buat Pratinjau Surat'
          : offline
            ? 'Buka Ringkasan'
            : 'Buka Pratinjau';

  const primaryIcon =
    step === 1 || step === 2 ? (
      <ArrowRight className="h-4 w-4" />
    ) : step === 3 ? (
      <ClipboardList className="h-4 w-4" />
    ) : (
      <ClipboardCheck className="h-4 w-4" />
    );

  React.useEffect(() => {
    if (step < 2 || (generated && !pendingArchive)) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step, generated, pendingArchive]);

  if (loading || typesQuery.isLoading) return <LoadingBlock label="Memuat layanan surat..." />;
  if (publicDisabled && import.meta.env.MODE === 'tu') return <Navigate to="/login" replace />;
  if (publicDisabled)
    return (
      <section className="sipena-blue mx-auto my-8 max-w-2xl rounded-xl p-6 text-white shadow-panel sm:p-10">
        <FileSignature className="mb-5 h-8 w-8 text-sky-100" />
        <h1 className="text-2xl font-bold">Layanan surat SMAN 2 Wonosari</h1>
        <p className="my-4 text-white">
          Pembuatan surat dilayani oleh Tata Usaha. Sampaikan jenis surat, tujuan, dan tanggal yang
          diperlukan kepada petugas sekolah.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="secondary" className="text-brand-dark">
            <Link to="/panduan">Baca panduan</Link>
          </Button>
        </div>
      </section>
    );
  return (
    <div>
      <section className="letter-banner relative isolate overflow-hidden rounded-t-2xl sipena-blue px-5 py-6 text-white sm:px-8 lg:pr-[35%]">
        <img
          src={import.meta.env.BASE_URL + 'sekolah.svg'}
          alt=""
          className="absolute inset-y-0 right-[2%] -z-10 hidden h-full w-[33%] object-contain object-bottom lg:block"
        />
        <h1 className="text-2xl font-bold leading-tight tracking-tight sm:text-[clamp(1.65rem,2.4vw,2.25rem)]">
          {source ? 'Perbaiki surat' : 'Layanan surat sekolah'}
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-blue-50">
          {source ? (
            <>
              Surat {source.letterNumber} · Berkas asli tetap tersimpan. Unduh hasil perbaikan untuk
              mengarsipkan revisi.
              {source.templateVersion !== template?.version &&
                ' Format template telah berubah. Periksa kembali semua isian.'}
            </>
          ) : cloudDemo ? (
            'Gunakan data fiktif. Periksa PDF dan perbaiki isian sebelum mengunduh. Arsip demo tersedia 24 jam di browser ini.'
          ) : demo ? (
            'Pilih jenis surat, coba ubah isian contoh, lalu cetak ringkasannya.'
          ) : isStaff ? (
            'Pilih jenis surat, lengkapi data, lalu periksa pratinjau sebelum mengunduh.'
          ) : (
            'Pilih template, isi data, lalu periksa dan perbaiki surat sebelum mengunduh.'
          )}
        </p>
      </section>

      <div className="rounded-b-2xl border border-line bg-white shadow-card">
        <WizardStepper
          current={step}
          manual={manual}
          reachable={(target) =>
            generated || pendingArchive
              ? target === 4
              : (!source && target === 1) ||
                (template?.category === category &&
                  ((!!template && target === 2 && template.personMode !== 'NONE') ||
                    (!!template && target === 3) ||
                    (!!preview && target === 4)))
          }
          onSelect={goToStep}
        />
      </div>

      <section
        aria-label={stepTitle}
        className={
          step === 1
            ? 'letter-catalog'
            : 'letter-panel mt-3 rounded-xl border border-line bg-card shadow-card'
        }
      >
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
              <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
                {stepTitle}
              </h2>
            </div>
            {template && template.category === category && (
              <Badge variant="brand">{template.label}</Badge>
            )}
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
                {!source && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    onClick={() => setStep(1)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Ganti Surat
                  </button>
                )}
              </div>

              {personEditor()}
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
                  {personNames.length > 0 ? (
                    <span className="flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-emerald" /> Personel:{' '}
                      <strong className="text-ink">
                        {personNames.length === 1
                          ? personNames[0]
                          : personNames[0] + ' dan ' + (personNames.length - 1) + ' lainnya'}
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
                    <Pencil className="h-3.5 w-3.5" />{' '}
                    {manual ? 'Ubah Identitas' : 'Ganti Personel'}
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
                <h3 className="text-sm font-bold text-ink">
                  {offline
                    ? 'Ringkasan data siap diperiksa'
                    : pendingArchive
                      ? 'Pengarsipan belum terkonfirmasi'
                      : generated
                        ? 'Surat sudah diarsipkan'
                        : 'Draf surat siap diperiksa'}
                </h3>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  {offline
                    ? 'Cetak ringkasan atau simpan sebagai PDF melalui menu cetak.'
                    : pendingArchive
                      ? 'Buka pratinjau untuk mencoba pengarsipan lagi.'
                      : generated || 'Buka pratinjau untuk mengoreksi atau mengunduh surat.'}
                </p>
              </div>
              <Button variant="secondary" onClick={() => setSummaryOpen(true)} disabled={!preview}>
                <ClipboardList className="h-4 w-4" />{' '}
                {offline ? 'Buka Ringkasan' : 'Buka Pratinjau'}
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <div className="letter-actions mt-4 flex flex-wrap items-center justify-between gap-3">
        {source ? (
          <Button asChild variant="secondary">
            <Link to={cloudDemo ? '/admin/arsip' : '/admin/riwayat/' + source.id}>
              {cloudDemo ? 'Kembali ke arsip' : 'Kembali ke detail surat'}
            </Link>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={requestReset}>
            <RotateCcw className="h-4 w-4" /> Reset Form
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!source && step !== 1 && step !== 4 && (
            <Button variant="secondary" onClick={requestReset}>
              Batal
            </Button>
          )}
          {step !== 4 && (
            <Button
              onClick={() => void handlePrimary()}
              disabled={
                publicDisabled ||
                previewMutation.isPending ||
                !template ||
                template.category !== category
              }
            >
              {previewMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                primaryIcon
              )}
              {primaryLabel}
            </Button>
          )}
        </div>
      </div>

      {offline ? (
        <SummaryDialog
          open={summaryOpen}
          onOpenChange={setSummaryOpen}
          preview={preview}
          onEdit={() => {
            setSummaryOpen(false);
            setStep(3);
          }}
        />
      ) : preview && template ? (
        <LetterPreviewDialog
          open={summaryOpen}
          onOpenChange={(open) => {
            if (generating) return;
            if (!open) previewRevision.current++;
            setSummaryOpen(open);
          }}
          preview={finalWordPreview.data ?? preview}
          finalPdf={finalPdf}
          loadingFinal={finalWordPreview.isFetching}
          dirty={!requestId}
          refreshing={previewMutation.isPending}
          onRefresh={openSummary}
          generating={generating}
          finalNumber={pendingArchive?.number ?? generated ?? undefined}
          error={downloadError || formError}
          onDownload={(format) => void handleDownload(format)}
          onRetryArchive={pendingArchive ? () => void confirmArchive(pendingArchive) : undefined}
          editor={
            <>
              <div className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">
                <strong className="block [overflow-wrap:anywhere]">
                  Nomor surat · {preview.number}
                </strong>
                {isStaff && !values.nomor_surat_custom && (
                  <span className="text-xs">Nomor sementara sampai surat diunduh.</span>
                )}
              </div>
              {personEditor(true)}
              <DynamicFields
                fields={fields}
                values={values}
                errors={errors}
                onChange={updateField}
                compact
              />
            </>
          }
        />
      ) : null}

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset formulir surat?"
        description={
          pendingArchive
            ? 'Pengarsipan belum terkonfirmasi. Reset akan menghapus kesempatan mencoba lagi.'
            : 'Semua pilihan template, personel, dan isian akan dihapus. Tindakan ini tidak dapat dibatalkan.'
        }
        confirmLabel="Ya, reset"
        destructive
        onConfirm={reset}
      />
    </div>
  );
}
