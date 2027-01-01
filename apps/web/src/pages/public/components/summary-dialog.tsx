import { createPortal } from 'react-dom';
import { ClipboardCheck, FileDown, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { categoryLabel } from '@/lib/format';
import type { LetterPreview } from '@/lib/types';

export function SummaryDialog({
  open,
  onOpenChange,
  preview,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: LetterPreview | null;
  onEdit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-4.5 w-4.5 text-brand" /> Ringkasan Data Surat
          </DialogTitle>
          <DialogDescription>
            Ringkasan ini menampilkan data yang akan dimasukkan ke template, bukan halaman dokumen
            final. Periksa nama, nomor identitas, tanggal, dan keperluan sebelum mengunduh.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">
            DEMO · Nomor simulasi. Ringkasan ini tidak berlaku sebagai surat resmi.
          </p>
          {preview ? (
            <>
              <section className="rounded-xl border border-line bg-subtle p-4">
                <dl className="grid gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                      Jenis Surat
                    </dt>
                    <dd className="font-semibold text-ink">{preview.templateLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                      Kategori
                    </dt>
                    <dd className="font-semibold text-ink">{categoryLabel(preview.category)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                      Nomor Surat
                    </dt>
                    <dd className="font-semibold text-ink">
                      {preview.number}
                      {preview.number === 'Otomatis saat unduh' ? (
                        <span className="ml-2 text-[11px] font-medium text-ink-muted">
                          (otomatis)
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                      Tanggal Surat
                    </dt>
                    <dd className="font-semibold text-ink">{preview.letterDateDisplay}</dd>
                  </div>
                  {preview.archiveCode ? (
                    <div>
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                        Kode Klasifikasi
                      </dt>
                      <dd className="font-semibold text-ink">
                        {preview.archiveCode}
                        {preview.archiveCodeLabel ? (
                          <span className="ml-1 font-normal text-ink-muted">
                            · {preview.archiveCodeLabel}
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>

              {preview.recipients.length > 0 ? (
                <section>
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Personel ({preview.recipients.length})
                  </h3>
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {preview.recipients.map((person) => (
                      <li
                        key={`${person.position}-${person.identifier}`}
                        className="flex items-center gap-3 px-3 py-2"
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
                          {person.position}
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-[13px] text-ink">
                            {person.name}
                          </strong>
                          <span className="block text-xs text-ink-muted">
                            {person.identifier} ·{' '}
                            {person.kind === 'EMPLOYEE' ? 'Guru/Staf' : 'Siswa'}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {preview.fields.length > 0 ? (
                <section>
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Isian Surat
                  </h3>
                  <dl className="divide-y divide-line rounded-xl border border-line">
                    {preview.fields.map((field) => (
                      <div
                        key={field.name}
                        className="grid gap-1 px-3 py-2 sm:grid-cols-[180px_1fr] sm:gap-3"
                      >
                        <dt className="text-xs font-semibold text-ink-muted">{field.label}</dt>
                        <dd className="text-[13px] text-ink">{field.value || '-'}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}

              <section className="rounded-xl border border-brand-border bg-brand-soft px-4 py-3 text-[13px]">
                <p className="text-[11px] font-bold uppercase tracking-wide text-brand">
                  Penandatangan
                </p>
                <p className="mt-1 font-bold text-ink">{preview.signer.name}</p>
                <p className="text-xs text-ink-secondary">
                  {preview.signer.jabatan}
                  {preview.signer.nip ? ` · NIP ${preview.signer.nip}` : ''}
                </p>
              </section>
            </>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Kembali Edit
          </Button>
          <Button onClick={() => window.print()} disabled={!preview}>
            <FileDown className="h-4 w-4" /> Cetak / Simpan PDF
          </Button>
        </DialogFooter>
        {open &&
          preview &&
          createPortal(
            <article className="demo-print">
              <h1>{preview.templateLabel}</h1>
              <p>
                {preview.letterDateDisplay} · {preview.number}
              </p>
              {preview.recipients.map((p) => (
                <p key={p.identifier}>
                  {p.name} · {p.identifier}
                </p>
              ))}
              <dl>
                {preview.fields.map((f) => (
                  <div key={f.name}>
                    <dt>{f.label}</dt>
                    <dd>{f.value || '—'}</dd>
                  </div>
                ))}
              </dl>
              <strong>Demo SIPENA · Ringkasan ini tidak berlaku sebagai surat resmi.</strong>
            </article>,
            document.body,
          )}
      </DialogContent>
    </Dialog>
  );
}
