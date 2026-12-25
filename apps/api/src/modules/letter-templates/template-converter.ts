import type PizZip from 'pizzip';
import { DocxValidationError, openDocx } from './docx-archive';

/**
 * Konversi template DOCX lama (Jinja/docxtpl) menjadi template Docxtemplater.
 *
 * Sintaks yang didukung:
 * - `{{ variabel }}`              -> tag Docxtemplater (sama)
 * - `{%tr for x in people %}`     -> `{{#people}}` pada baris tabel
 * - `{%tr endfor %}`              -> `{{/people}}`
 * - `{%p if kondisi %}`           -> `{{#kondisi}}` (paragraph loop)
 * - `{%p endif %}`                -> `{{/kondisi}}`
 * - `{{ person.field }}`          -> `{{field}}`
 * - `{{ loop.index }}`            -> `{{index}}` (indeks 1-based dari data)
 * - `{{ student.field }}`         -> `{{field}}`
 *
 * Template baru yang sudah memakai sintaks Docxtemplater dilewatkan tanpa
 * perubahan (idempoten), sehingga aman dijalankan berulang pada berkas yang
 * sudah dikompilasi.
 */
export class TemplateConversionError extends Error {}

const DOCUMENT_PART_RE = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

const JINJA_TAG_RE = /\{%\s*(?:(tr|p|r)\s+)?(for|if|endfor|endif)\b([^%]*?)%\}/g;

interface OpenBlock {
  kind: 'loop' | 'condition';
  expression: string;
}

function convertXmlPart(xml: string, notes: string[]): string {
  const blocks: OpenBlock[] = [];
  let previous = '';
  let current = xml;

  // Beberapa pass agar tag bersarang (loop + kondisi) stabil setelah replace.
  for (let pass = 0; pass < 20 && current !== previous; pass += 1) {
    previous = current;
    current = current.replace(
      JINJA_TAG_RE,
      (match, _scope: string | undefined, keyword: string, rest: string) => {
        if (keyword === 'for') {
          const parsed = /^\s*([A-Za-z_]\w*)\s+in\s+([A-Za-z_]\w*)\s*$/.exec(rest);
          if (!parsed) {
            throw new TemplateConversionError(
              `Tag loop tidak dikenali: ${match.trim()}. Gunakan "{%tr for item in people %}".`,
            );
          }
          blocks.push({ kind: 'loop', expression: parsed[2] });
          notes.push(`loop ${parsed[2]} (${parsed[1]})`);
          return `{{#${parsed[2]}}}`;
        }
        if (keyword === 'if') {
          const condition = rest.trim().split(/\s+/)[0];
          if (!/^[A-Za-z_]\w*$/.test(condition)) {
            throw new TemplateConversionError(
              `Kondisi tidak dikenali: ${match.trim()}. Hanya nama variabel tunggal yang didukung.`,
            );
          }
          blocks.push({ kind: 'condition', expression: condition });
          notes.push(`kondisi ${condition}`);
          return `{{#${condition}}}`;
        }
        const expectedKind = keyword === 'endfor' ? 'loop' : 'condition';
        const open = blocks.pop();
        if (!open || open.kind !== expectedKind) {
          throw new TemplateConversionError(
            `Tag penutup ${match.trim()} tidak memiliki pembuka yang sesuai.`,
          );
        }
        return `{{/${open.expression}}}`;
      },
    );
  }

  if (blocks.length > 0) {
    throw new TemplateConversionError(
      `Masih ada blok yang belum ditutup: ${blocks.map((item) => item.expression).join(', ')}`,
    );
  }
  if (current.includes('{%') || current.includes('%}')) {
    throw new TemplateConversionError(
      'Masih ditemukan sintaks Jinja yang tidak didukung. Gunakan {{ variabel }}, {%tr for %}, atau {%p if %}.',
    );
  }

  // Field bersarang dari docxtpl: person.nama, student.nis, dst.
  current = current.replace(
    /\{\{\s*(?:person|student|item)\.([A-Za-z_]\w*)\s*\}\}/g,
    (_match, field: string) => `{{${field}}}`,
  );
  current = current.replace(
    /\{\{\s*loop\.(index0|index|revindex0|revindex)\s*\}\}/g,
    (_match, kind: string) => (kind === 'index' ? '{{index}}' : `{{${kind}}}`),
  );
  current = current.replace(
    /\{\{\s*(?:person|student|item)\.([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*\}\}/g,
    (_match, first: string, second: string) => `{{${first}_${second}}}`,
  );

  const dangling = /\{\{\s*(?:person|student|item|loop)\.[^}]*\}\}/.exec(current);
  if (dangling) {
    throw new TemplateConversionError(
      `Ekspresi tidak didukung: ${dangling[0]}. Gunakan field sederhana tanpa pemanggilan fungsi.`,
    );
  }

  // Docxtemplater tidak memangkas spasi di dalam tag: `{{ nama }}` akan dicari
  // sebagai key " nama ". Normalisasi menjadi `{{nama}}`.
  current = current.replace(/\{\{([^{}]*)\}\}/g, (_match, inner: string) => {
    const trimmed = inner.trim();
    if (trimmed.startsWith('@') || Object.hasOwn(Object.prototype, trimmed)) {
      throw new TemplateConversionError('Tag XML mentah atau properti internal tidak diizinkan');
    }
    return trimmed ? `{{${trimmed}}}` : '';
  });

  return current;
}

export interface CompileTemplateResult {
  buffer: Buffer;
  notes: string[];
  converted: boolean;
}

/**
 * Kompilasi template DOCX (Jinja lama maupun Docxtemplater) menjadi DOCX yang
 * dapat dirender Docxtemplater. Semua part XML dokumen diproses agar
 * placeholder di header/footer juga ikut dikonversi.
 */
export function compileTemplate(source: Buffer): CompileTemplateResult {
  let zip: PizZip;
  try {
    zip = openDocx(source);
  } catch (error) {
    if (error instanceof DocxValidationError) throw new TemplateConversionError(error.message);
    throw error;
  }

  const notes: string[] = [];
  let changed = false;
  for (const name of Object.keys(zip.files)) {
    if (!DOCUMENT_PART_RE.test(name)) continue;
    const file = zip.files[name];
    if (!file || file.dir) continue;
    const original = file.asText();
    if (!original.includes('{')) continue;
    const converted = convertXmlPart(original, notes);
    if (converted !== original) {
      zip.file(name, converted);
      changed = true;
    }
  }

  const buffer = zip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }) as Buffer;

  return { buffer, notes, converted: changed };
}
