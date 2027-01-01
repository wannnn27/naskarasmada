import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { header, logo } from 'demo:templates';

export const decode = (data) =>
  Uint8Array.fromBase64
    ? Uint8Array.fromBase64(data)
    : Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
export function encode(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let result = '';
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
const marker = /{{\s*([#/]*\w+)\s*}}/g;
const replace = (text, context, escape = String) =>
  text.replace(marker, (_, key) => escape(context[key] ?? ''));
export function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '</w:t><w:br/><w:t xml:space="preserve">');
}
const rels = (id, type, target) =>
  strToU8(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`,
  );
export function renderWord(t, ctx) {
  // Keep the original page settings, inline logo and table XML. Allow only
  // plain text substitution in the built-ins, with no external relationships.
  const doc = t.xml
    .split(/(<w:tr\b[^>]*>[\s\S]*?<\/w:tr>)/g)
    .map((part) =>
      part.includes('{{#people}}')
        ? ctx.people.map((person) => replace(part, person, xmlEscape)).join('')
        : replace(part, ctx, xmlEscape),
    )
    .join('');
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      '_rels/.rels': rels('rId1', 'officeDocument', 'word/document.xml'),
      'word/_rels/document.xml.rels': rels('rId7', 'image', 'media/image1.png'),
      'word/document.xml': strToU8(doc),
      'word/media/image1.png': decode(logo),
    },
    { level: 0, mtime: new Date('2026-01-01T00:00:00Z') },
  );
}

function wrap(text, font, size, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (line && font.widthOfTextAtSize(line + char, size) > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}
export async function renderPdf(t, ctx) {
  const pdf = await PDFDocument.load(decode(header), { updateMetadata: false });
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const document = [];
  let page = pdf.getPage(0);
  let y = 188;
  const left = 85.05,
    width = 453.55,
    bottom = 785;
  const stamp = () => {
    page.drawText('DEMO SIPENA  /  TIDAK BERLAKU SEBAGAI SURAT RESMI', {
      x: left,
      y: 27,
      size: 9,
      font: bold,
      color: rgb(0.62, 0.1, 0.15),
    });
    page.drawText('Hal. ' + pdf.getPageCount(), { x: 508, y: 27, size: 9, font: regular });
  };
  stamp();
  function room(h) {
    if (y + h <= bottom) return;
    page = pdf.addPage([595.3, 841.9]);
    stamp();
    y = 52;
  }
  function layout(p, context, w) {
    const font = p.bold ? bold : regular;
    const text = replace(p.text, context);
    const lines = wrap(text, font, p.size, w);
    return { ...p, font, text, lines, height: lines.length * p.size * 1.28 };
  }
  function draw(p, x, top, w) {
    p.lines.forEach((text, i) => {
      const length = p.font.widthOfTextAtSize(text, p.size);
      const offset = p.align === 'right' ? w - length : p.align === 'center' ? (w - length) / 2 : 0;
      const baseline = 841.9 - top - p.size - i * p.size * 1.28;
      page.drawText(text, { x: x + offset, y: baseline, size: p.size, font: p.font });
      if (p.underline)
        page.drawLine({
          start: { x: x + offset, y: baseline - 1 },
          end: { x: x + offset + length, y: baseline - 1 },
          thickness: 0.6,
        });
    });
  }
  for (const block of t.layout) {
    if (!block.rows) {
      const p = layout(block, ctx, width - block.left);
      const h = p.before + p.after + p.height;
      if (h > bottom - 52) {
        for (const line of p.lines) {
          room(p.size * 1.28);
          draw({ ...p, lines: [line] }, left + p.left, y, width - p.left);
          y += p.size * 1.28;
        }
        document.push({ kind: 'paragraph', text: p.text, bold: p.bold, align: p.align });
        continue;
      }
      room(block.left > 240 && block.text.includes('tanggal_surat') ? 120 : h);
      draw(p, left + p.left, y + p.before, width - p.left);
      y += h;
      document.push({ kind: 'paragraph', text: p.text, bold: p.bold, align: p.align });
      continue;
    }
    const rows = [];
    for (const row of block.rows) {
      const repeat = row.some((cell) => cell.some((p) => p.text.includes('{{#people}}')));
      for (const person of repeat ? ctx.people : [ctx]) {
        const cols = row.map((cell, i) => cell.map((p) => layout(p, person, block.widths[i] - 10)));
        // Split tall rows by lines so a long address or note cannot run below the footer.
        const rowLines = cols.map((col) =>
          col.flatMap((p) =>
            p.lines.map((text) => ({ ...p, lines: [text], height: p.size * 1.28 })),
          ),
        );
        const padding = block.borders ? 8 : 2;
        while (rowLines.some((col) => col.length)) {
          const total =
            Math.max(...rowLines.map((col) => col.reduce((h, p) => h + p.height, 0))) + padding;
          room(Math.min(total, bottom - 52));
          const heights = [];
          const chunk = rowLines.map((col) => {
            let h = 0;
            let count = 0;
            while (count < col.length && h + col[count].height + padding <= bottom - y) {
              h += col[count++].height;
            }
            heights.push(h);
            return col.splice(0, count);
          });
          const height = Math.max(...heights) + padding;
          let x = left;
          chunk.forEach((col, i) => {
            const w = block.widths[i];
            if (block.borders)
              page.drawRectangle({
                x,
                y: 841.9 - y - height,
                width: w,
                height,
                borderColor: rgb(0.52, 0.52, 0.52),
                borderWidth: 0.4,
              });
            let top = y + (block.borders ? (height - heights[i]) / 2 : 1);
            for (const p of col) {
              draw(p, x + 5, top, w - 10);
              top += p.height;
            }
            x += w;
          });
          y += height;
        }
        rows.push(cols.map((col) => col.map((p) => p.text).join('\n')));
      }
    }
    document.push({ kind: 'table', rows });
  }
  return { document, bytes: await pdf.save({ useObjectStreams: false, objectsPerTick: Infinity }) };
}
