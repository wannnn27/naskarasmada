import { Link } from 'react-router-dom';
import { cloudDemo } from '@/lib/cloud-demo';
import { useRef, useState } from 'react';
import { CheckCircle2, Copy, FileDown, FileText, Loader2, Pencil, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PdfPaper } from './pdf-paper';
import type { LetterPreview } from '@/lib/types';

type Format = 'docx' | 'pdf';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: LetterPreview;
  dirty: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<boolean>;
  editor: React.ReactNode;
  generating: Format | null;
  finalNumber?: string;
  finalPdf: Blob | null;
  loadingFinal: boolean;
  error: string | null;
  onDownload: (format: Format) => void;
  onRetryArchive?: () => void;
}

function LetterPaper({ preview, number }: { preview: LetterPreview; number?: string }) {
  const display = (text: string) =>
    number && preview.number === 'Otomatis saat unduh'
      ? text.replace('Otomatis saat unduh', number)
      : text;
  return (
    <article
      aria-label="Isi surat"
      className="mx-auto min-h-full max-w-[720px] space-y-2 whitespace-pre-wrap bg-white px-[7%] py-6 font-serif text-[14px] leading-relaxed text-black shadow-card [overflow-wrap:anywhere] sm:text-base"
    >
      {preview.document?.map((block, index) => {
        if (block.kind === 'image')
          return (
            <img
              key={index}
              className="mx-auto max-w-full"
              src={block.src}
              alt="Gambar pada surat"
            />
          );
        if (block.kind === 'table')
          return (
            <div key={index} className="my-3 overflow-x-auto">
              <table className="w-full border-collapse text-[0.93em] [overflow-wrap:break-word]">
                <tbody>
                  {block.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td
                          key={j}
                          className="max-w-64 border border-slate-400 px-1 py-1 align-top sm:px-2"
                        >
                          {display(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        return (
          <p
            key={index}
            style={{
              textAlign: block.align,
              fontWeight: block.bold ? 700 : 400,
            }}
          >
            {display(block.text)}
          </p>
        );
      })}
    </article>
  );
}

export function LetterPreviewDialog({
  open,
  onOpenChange,
  preview,
  dirty,
  refreshing,
  onRefresh,
  editor,
  generating,
  finalNumber,
  finalPdf,
  loadingFinal,
  error,
  onDownload,
  onRetryArchive,
}: Props) {
  const paper = useRef<HTMLDivElement>(null);
  const editorPanel = useRef<HTMLDivElement>(null);
  const [retry, setRetry] = useState(0);
  const busy = refreshing || !!generating;
  const refresh = async () => {
    if (await onRefresh()) {
      paper.current?.scrollTo(0, 0);
      paper.current?.scrollIntoView({ block: 'nearest' });
    }
  };
  const publicDraft = preview.number === 'Otomatis saat unduh';
  const source = finalPdf ?? (finalNumber && publicDraft ? undefined : preview.pdfBase64);
  const text = <LetterPaper preview={preview} number={finalNumber} />;
  const fallback = (
    <>
      <div className="mb-2 rounded-lg bg-white p-3 text-sm text-ink-secondary">
        Pratinjau teks saja. Tata letak cetak PDF belum tersedia.
        {!dirty && !finalNumber && (
          <Button
            size="sm"
            variant="outline"
            className="ml-2"
            disabled={busy}
            onClick={() => {
              if (source) setRetry((count) => count + 1);
              else void refresh();
            }}
          >
            Coba lagi
          </Button>
        )}
      </div>
      {text}
    </>
  );
  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(finalNumber!);
      toast.success('Nomor surat disalin.');
    } catch {
      toast.error('Nomor surat tidak dapat disalin otomatis.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] max-w-6xl flex-col overflow-hidden">
        <DialogHeader className="px-4 py-3 pr-12">
          <DialogTitle>
            {finalNumber ? 'Surat final' : 'Pratinjau surat'} · {preview.templateLabel}
          </DialogTitle>
          <DialogDescription>
            {finalNumber
              ? 'Isi sudah dikunci. Unduh ulang dengan nomor yang sama.'
              : publicDraft
                ? 'Nomor resmi muncul setelah unduhan. Tampilan Word dapat berbeda tergantung font dan aplikasi.'
                : 'Periksa tata letak PDF dan perbaiki isian bila perlu. Tampilan Word dapat berbeda tergantung font dan aplikasi.'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:overflow-hidden">
          <div ref={paper} className="min-w-0 bg-slate-100 p-2 sm:p-4 lg:overflow-auto">
            {source ? (
              <PdfPaper
                key={finalPdf ? 'download' : preview.previewHash + '-' + retry}
                source={source}
                fallback={fallback}
              >
                {text}
              </PdfPaper>
            ) : loadingFinal ? (
              <p role="status" className="p-4 text-sm">
                Memuat surat final…
              </p>
            ) : (
              fallback
            )}
          </div>
          <div
            ref={editorPanel}
            className="min-w-0 space-y-4 border-line px-4 py-4 lg:overflow-y-auto lg:border-l"
          >
            {finalNumber ? (
              <section className="space-y-2 rounded-xl bg-emerald-soft p-4 text-sm">
                <h3 className="flex items-center gap-1.5 font-semibold text-emerald">
                  <CheckCircle2 className="size-4" />{' '}
                  {onRetryArchive ? 'Unduhan siap' : 'Surat sudah diarsipkan'}
                </h3>
                <p className="font-bold [overflow-wrap:anywhere]">{finalNumber}</p>
                <Button variant="secondary" size="sm" onClick={copyNumber}>
                  <Copy className="size-4" />
                  Salin Nomor
                </Button>
                {cloudDemo && !onRetryArchive && (
                  <Button size="sm" variant="secondary" asChild className="ml-1">
                    <Link to="/arsip">Lihat arsip saya</Link>
                  </Button>
                )}
              </section>
            ) : (
              <>
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Pencil className="size-4 text-brand" />
                  Edit surat
                </h3>
                <fieldset disabled={!!generating} className="min-w-0 space-y-4">
                  {editor}
                </fieldset>
              </>
            )}
          </div>
        </div>
        <DialogFooter className="px-3 sm:px-4">
          {error && (
            <p role="alert" className="w-full text-sm font-semibold text-crimson">
              {error}
            </p>
          )}
          <p role="status" className="w-full text-xs text-ink-secondary sm:min-w-40 sm:flex-1">
            {dirty
              ? 'Ada perubahan. Perbarui pratinjau sebelum mengunduh.'
              : !finalNumber
                ? 'Draf belum diarsipkan. Unduh untuk mengarsipkan versi final.'
                : null}
          </p>
          {!finalNumber && !dirty && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto lg:hidden"
              onClick={() => editorPanel.current?.scrollIntoView({ block: 'start' })}
            >
              <Pencil className="size-3" /> Edit
            </Button>
          )}
          {onRetryArchive ? (
            <Button onClick={onRetryArchive} disabled={busy}>
              Coba arsipkan lagi
            </Button>
          ) : dirty ? (
            <Button onClick={() => void refresh()} disabled={busy}>
              <RefreshCw className={refreshing ? 'size-4 animate-spin' : 'size-4'} /> Perbarui
              pratinjau
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="flex-1 px-2 text-xs sm:flex-none sm:px-4 sm:text-sm"
                disabled={dirty || busy}
                onClick={() => onDownload('docx')}
              >
                {generating === 'docx' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FileText className="size-4" />
                )}
                <span>
                  Unduh Word<span className="hidden sm:inline"> (.docx)</span>
                </span>
              </Button>
              <Button
                className="flex-1 px-2 text-xs sm:flex-none sm:px-4 sm:text-sm"
                disabled={dirty || busy}
                onClick={() => onDownload('pdf')}
              >
                {generating === 'pdf' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FileDown className="size-4" />
                )}
                <span>
                  Unduh PDF<span className="hidden sm:inline"> (.pdf)</span>
                </span>
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
