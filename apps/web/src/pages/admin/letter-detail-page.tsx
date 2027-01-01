import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  ClipboardList,
  Users,
  Ban,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  Hash,
  Info,
  UserRound,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock, StatusBadge } from '@/components/status-badges';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError, Label, Textarea } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { downloadAndSave, downloadFile, errorMessage, request } from '@/lib/api';
import { categoryLabel, formatBytes, formatDateOnly } from '@/lib/format';
import type { LetterDetail } from '@/lib/types';
import { useSession } from '@/providers/session';

function humanize(key: string): string {
  const text = key.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function LetterDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin } = useSession();
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [pdfUrl, setPdfUrl] = React.useState('');
  const pdf = useQuery({
    queryKey: ['pdf-preview', id],
    enabled: previewOpen,
    retry: false,
    gcTime: 0,
    queryFn: async () => (await downloadFile('/letters/' + id + '/download?format=pdf')).blob,
  });
  React.useEffect(() => {
    if (!previewOpen || !pdf.data) return;
    const url = URL.createObjectURL(pdf.data);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [previewOpen, pdf.data]);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState<'docx' | 'pdf' | null>(null);

  const query = useQuery({
    queryKey: ['letter-detail', id],
    queryFn: () => request<LetterDetail>(`/letters/history/${id}`),
    enabled: !!id,
  });

  const cancelMutation = useMutation({
    mutationFn: (value: string) =>
      request(`/letters/history/${id}/cancel`, { method: 'POST', body: { reason: value } }),
    onSuccess: () => {
      toast.success('Surat berhasil dibatalkan.');
      setCancelOpen(false);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['letter-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['letter-history'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['archives'] });
    },
    onError: (error) => toast.error('Pembatalan gagal.', { description: errorMessage(error) }),
  });

  const download = async (format: 'docx' | 'pdf') => {
    setDownloading(format);
    try {
      await downloadAndSave(
        `/letters/${id}/download?format=${format}`,
        `surat-${query.data?.letterNumber ?? id}.${format}`,
      );
      toast.success(`Dokumen ${format.toUpperCase()} berhasil diunduh.`);
    } catch (error) {
      toast.error('Dokumen belum dapat diunduh.', { description: errorMessage(error) });
    } finally {
      setDownloading(null);
    }
  };

  const submitCancel = () => {
    const value = reason.trim();
    if (value.length < 5) {
      setReasonError('Alasan pembatalan minimal 5 karakter.');
      return;
    }
    setReasonError(null);
    cancelMutation.mutate(value);
  };

  if (query.isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Riwayat Surat" title="Detail Surat" />
        <LoadingBlock label="Memuat detail surat..." />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div>
        <PageHeader eyebrow="Riwayat Surat" title="Detail Surat" />
        <ErrorBlock
          message="Detail surat belum dapat dimuat."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const letter = query.data;
  const hasWord = letter.files.some((file) => file.format === 'DOCX');
  const canViewPdf = hasWord || letter.files.some((file) => file.format === 'PDF');
  const payloadFields =
    letter.payload && typeof letter.payload.fields === 'object' && letter.payload.fields
      ? (letter.payload.fields as Record<string, unknown>)
      : {};
  const fieldEntries = Object.entries(payloadFields).filter(
    ([, value]) => value !== null && value !== undefined && String(value).trim() !== '',
  );

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate('/admin/riwayat')}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-secondary hover:text-brand"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali ke Riwayat Surat
      </button>

      <PageHeader
        eyebrow={letter.letterTypeLabel}
        metadata={
          <>
            <StatusBadge status={letter.status} />
            <Badge variant="brand">Versi template {letter.templateVersion ?? '—'}</Badge>
            {letter.status === 'CANCELLED' && (
              <Badge variant="warning">Nomor tidak dipakai ulang</Badge>
            )}
          </>
        }
        title={letter.letterNumber ?? 'Nomor belum dialokasikan'}
        description={`${categoryLabel(letter.category)} · dibuat ${letter.createdAtDisplay} oleh ${letter.actorName}`}
        actions={
          <>
            {isAdmin &&
              letter.status === 'GENERATED' &&
              letter.files.length > 0 &&
              !letter.latestRevision && (
                <Button asChild>
                  <Link to={'/perbaiki/' + id}>Perbaiki surat</Link>
                </Button>
              )}
            {hasWord ? (
              <Button
                variant="secondary"
                onClick={() => void download('docx')}
                disabled={downloading !== null}
              >
                {downloading === 'docx' ? <Spinner /> : <Download className="h-4 w-4" />}
                Word
              </Button>
            ) : null}
            {canViewPdf ? (
              <Button
                variant="secondary"
                onClick={() => void download('pdf')}
                disabled={downloading !== null}
              >
                {downloading === 'pdf' ? <Spinner /> : <FileText className="h-4 w-4" />}
                PDF
              </Button>
            ) : null}
            {canViewPdf && <Button onClick={() => setPreviewOpen(true)}>Pratinjau PDF</Button>}
            {isAdmin && letter.status !== 'CANCELLED' ? (
              <Button variant="danger" onClick={() => setCancelOpen(true)}>
                <Ban className="h-4 w-4" /> Batalkan Surat
              </Button>
            ) : null}
          </>
        }
      />

      {(letter.revisionOf || letter.latestRevision) && (
        <section className="mb-4 flex flex-wrap gap-4 rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand">
          {letter.revisionOf && (
            <Link className="font-semibold underline" to={'/admin/riwayat/' + letter.revisionOf.id}>
              Lihat versi sebelumnya · {letter.revisionOf.letterNumber}
            </Link>
          )}
          {letter.latestRevision && (
            <Link
              className="font-semibold underline"
              to={'/admin/riwayat/' + letter.latestRevision.id}
            >
              Lihat hasil perbaikan · {letter.latestRevision.letterNumber}
            </Link>
          )}
        </section>
      )}
      <Dialog
        open={previewOpen}
        onOpenChange={(open) => {
          setPreviewOpen(open);
          if (!open) setPdfUrl('');
        }}
      >
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Pratinjau PDF</DialogTitle>
            <DialogDescription>
              {letter.letterNumber} · {letter.letterTypeLabel}
            </DialogDescription>
          </DialogHeader>
          {pdf.isError ? (
            <ErrorBlock message={errorMessage(pdf.error)} onRetry={() => void pdf.refetch()} />
          ) : pdfUrl ? (
            <iframe className="h-[65dvh] w-full" title="Isi surat PDF" src={pdfUrl} />
          ) : (
            <LoadingBlock label="Menyiapkan PDF…" />
          )}
          <DialogFooter>
            {hasWord && (
              <Button
                variant="secondary"
                onClick={() => void download('docx')}
                disabled={!!downloading}
              >
                Unduh Word
              </Button>
            )}
            {pdfUrl && (
              <Button asChild>
                <a href={pdfUrl} target="_blank" rel="noopener noreferrer">
                  Buka PDF di tab baru
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {letter.error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-crimson-border bg-crimson-soft px-4 py-3 text-sm text-crimson"
        >
          <strong className="block">Kegagalan pembuatan dokumen</strong>
          {letter.error}
        </p>
      ) : null}

      {letter.cancellation ? (
        <section className="mt-4 rounded-xl border border-amber-border bg-amber-soft px-4 py-3 text-sm">
          <p className="font-bold text-amber">Surat dibatalkan</p>
          <p className="mt-0.5 text-ink-secondary">
            {letter.cancellation.cancelledAtDisplay}
            {letter.cancellation.cancelledBy ? ` oleh ${letter.cancellation.cancelledBy}` : ''}
          </p>
          {letter.cancellation.reason ? (
            <p className="mt-1 text-ink-secondary">Alasan: {letter.cancellation.reason}</p>
          ) : null}
        </section>
      ) : null}

      <div className="mt-4 grid gap-4 [overflow-wrap:anywhere] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <Info /> Informasi Surat
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Nomor Surat</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-ink">
                    <Hash className="h-3.5 w-3.5 text-brand" />
                    {letter.letterNumber ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Tanggal Surat</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-ink">
                    <CalendarDays className="h-3.5 w-3.5 text-brand" />
                    {formatDateOnly(letter.letterDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Pemohon</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{letter.applicantName}</dd>
                  {letter.applicantIdentifier ? (
                    <dd className="text-xs text-ink-muted">{letter.applicantIdentifier}</dd>
                  ) : null}
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Kode Klasifikasi</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                    {letter.archiveCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Keperluan</dt>
                  <dd className="mt-0.5 text-ink-secondary">{letter.purpose || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Dibuat oleh</dt>
                  <dd className="mt-0.5 text-ink-secondary">
                    {letter.actorName} · {letter.actorRole}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">ID Permintaan</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11.5px] text-ink-muted">
                    {letter.requestId}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Terakhir diperbarui</dt>
                  <dd className="mt-0.5 text-ink-secondary">{letter.createdAtDisplay}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <ClipboardList /> Data Isian Surat
              </CardTitle>
            </CardHeader>
            <CardContent>
              {fieldEntries.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  Surat ini tidak memiliki isian tambahan selain data personel dan tanggal.
                </p>
              ) : (
                <dl className="divide-y divide-line">
                  {fieldEntries.map(([key, value]) => (
                    <div key={key} className="grid gap-1 py-2 sm:grid-cols-[200px_1fr] sm:gap-3">
                      <dt className="text-xs font-semibold text-ink-muted">{humanize(key)}</dt>
                      <dd className="whitespace-pre-line text-sm text-ink">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <Users /> Personel Tercantum
              </CardTitle>
              <span className="text-[12px] text-ink-muted">{letter.recipients.length} orang</span>
            </CardHeader>
            {letter.recipients.length === 0 ? (
              <CardContent>
                <p className="text-sm text-ink-muted">Template ini tidak memuat data personel.</p>
              </CardContent>
            ) : (
              <ul className="divide-y divide-line">
                {letter.recipients.map((person) => (
                  <li
                    key={`${person.position}-${person.identifier}`}
                    className="flex items-center gap-3 px-5 py-2.5"
                  >
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
                      {person.position}
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm text-ink">{person.name}</strong>
                      <span className="block text-xs text-ink-muted">
                        {person.identifier} · {person.kind === 'EMPLOYEE' ? 'Guru/Staf' : 'Siswa'}
                      </span>
                    </span>
                    <UserRound className="h-4 w-4 shrink-0 text-ink-muted" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <Archive /> Berkas Arsip
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {letter.files.length === 0 ? (
                <p className="text-sm text-ink-muted">Belum ada berkas yang tersimpan.</p>
              ) : (
                letter.files.map((file) => (
                  <div
                    key={file.format}
                    className={
                      file.format === 'PDF'
                        ? 'rounded-lg border border-violet-border bg-violet-soft p-3'
                        : 'rounded-lg border border-brand-border bg-brand-soft p-3'
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={file.format === 'PDF' ? 'violet' : 'brand'}>
                        {file.format}
                      </Badge>
                      <span className="text-[11px] text-ink-muted">{formatBytes(file.size)}</span>
                    </div>
                    <p className="mt-2 break-all text-[12px] font-semibold text-ink">
                      {file.filename}
                    </p>
                    <p className="mt-1 break-all font-mono text-[10.5px] text-ink-muted">
                      SHA-256 {file.sha256.slice(0, 24)}…
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-2 w-full"
                      onClick={() => void download(file.format === 'PDF' ? 'pdf' : 'docx')}
                      disabled={downloading !== null}
                    >
                      {downloading === (file.format === 'PDF' ? 'pdf' : 'docx') ? (
                        <Spinner />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                      Unduh {file.format}
                    </Button>
                  </div>
                ))
              )}
              <p className="flex gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-[11.5px] text-ink-muted">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" />
                Setiap unduhan diverifikasi checksum SHA-256 dan dicatat pada log audit.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <FileText /> Template Terpakai
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Nama template</span>
                <strong className="text-right text-ink">{letter.letterTypeLabel}</strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-muted">Versi</span>
                <strong className="tabular-nums text-ink">{letter.templateVersion ?? '-'}</strong>
              </div>
              {letter.template && typeof letter.template.originalFilename === 'string' ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">Berkas sumber</span>
                  <strong className="break-all text-right text-[12px] text-ink">
                    {letter.template.originalFilename}
                  </strong>
                </div>
              ) : null}
              <p className="rounded-lg border border-line bg-subtle px-3 py-2 text-[11.5px] text-ink-muted">
                Versi template dikunci saat surat dibuat. Unggahan template baru tidak mengubah
                dokumen historis.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan surat?</DialogTitle>
            <DialogDescription>
              Nomor surat {letter.letterNumber ?? 'ini'} akan ditandai batal dan tidak digunakan
              ulang. Dokumen arsip tetap tersimpan untuk audit.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Label htmlFor="cancel-reason" required>
              Alasan pembatalan
            </Label>
            <Textarea
              id="cancel-reason"
              rows={4}
              value={reason}
              maxLength={300}
              placeholder="Contoh: data pemohon salah, surat dibuat ganda..."
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="mt-1 flex items-center justify-between">
              <FieldError>{reasonError}</FieldError>
              <span className="text-[11px] text-ink-muted">{reason.length}/300</span>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Batal
            </Button>
            <Button variant="danger" onClick={submitCancel} disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? <Spinner /> : <Ban className="h-4 w-4" />}
              {cancelMutation.isPending ? 'Membatalkan...' : 'Batalkan Surat'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
