// Bundle only the 13 built-in templates, never local storage or uploaded files.
import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { DOMParser } from '@xmldom/xmldom';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const dir = fileURLToPath(new URL('.', import.meta.url));
const out = new URL('../dist-cloudflare/', import.meta.url);
const registry = await build({
  absWorkingDir: dir,
  entryPoints: ['../../api/src/modules/letter-templates/builtin-registry.ts'],
  bundle: true,
  write: false,
  format: 'esm',
});
const { BUILTIN_TEMPLATES } = await import(
  'data:text/javascript;base64,' + Buffer.from(registry.outputFiles[0].contents).toString('base64')
);
const children = (node, tag) => Array.from(node.childNodes).filter((n) => n.tagName === tag);
const first = (node, tag) => node.getElementsByTagName(tag).item(0);
function paragraph(node) {
  const prop = (tag, key = 'val') => first(node, 'w:' + tag)?.getAttribute('w:' + key);
  return {
    text: Array.from(node.getElementsByTagName('*'))
      .map((n) => (n.tagName === 'w:t' ? n.textContent : n.tagName === 'w:br' ? '\n' : ''))
      .join(''),
    size: Number(prop('sz')) / 2 || 12,
    before: Number(prop('spacing', 'before')) / 20 || 0,
    after: Number(prop('spacing', 'after')) / 20 || 0,
    left: Number(prop('ind', 'left')) / 20 || 0,
    bold: !!first(node, 'w:b') && prop('b') !== '0',
    underline: prop('u') === 'single',
    align: prop('jc') || 'left',
  };
}
function table(node) {
  return {
    widths: children(first(node, 'w:tblGrid'), 'w:gridCol').map(
      (n) => Number(n.getAttribute('w:w')) / 20,
    ),
    borders: first(node, 'w:top')?.getAttribute('w:val') === 'single',
    rows: children(node, 'w:tr').map((row) =>
      children(row, 'w:tc').map((cell) => children(cell, 'w:p').map(paragraph)),
    ),
  };
}
const templates = {};
let logo;
for (const t of BUILTIN_TEMPLATES) {
  const data = await readFile(
    new URL('../../api/assets/templates/' + t.templateFile, import.meta.url),
  );
  const files = unzipSync(data);
  const image = Buffer.from(files['word/media/image1.png']);
  if (logo && !image.equals(logo)) throw Error('Unexpected letterhead');
  logo = image;
  const root = new DOMParser().parseFromString(
    strFromU8(files['word/document.xml']),
    'application/xml',
  );
  const body = first(root, 'w:body');
  // No staff identifiers or signature credentials in a public demonstration.
  let skip = false;
  for (const n of children(body, 'w:p')) {
    if (n.textContent.includes('{%p if penandatangan_id')) skip = true;
    if (skip) body.removeChild(n);
    if (n.textContent.includes('{%p endif')) skip = false;
  }
  const blocks = Array.from(body.childNodes).filter((n) => ['w:p', 'w:tbl'].includes(n.tagName));
  const head = blocks.findIndex((n) => first(n, 'w:drawing'));
  if (head < 0 || skip) throw Error(t.key);
  const layout = blocks
    .slice(head + 1)
    .map((n) => (n.tagName === 'w:tbl' ? table(n) : paragraph(n)));
  const xml = root.toString();
  const marked = xml.replace(
    /<w:sectPr[ >]/,
    (m) =>
      '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="A31D30"/><w:sz w:val="18"/></w:rPr><w:t>DEMO SIPENA — TIDAK BERLAKU SEBAGAI SURAT RESMI</w:t></w:r></w:p>' +
      m,
  );
  if (!marked.includes('DEMO SIPENA') || marked.includes('{%'))
    throw Error('Unsupported template ' + t.key);
  templates[t.key] = { ...t, layout, xml: marked };
}
const pdf = await PDFDocument.create();
pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'));
pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'));
pdf.setTitle('SIPENA - Surat demonstrasi');
const page = pdf.addPage([595.3, 841.9]);
page.drawImage(await pdf.embedPng(logo), {
  x: 85.05,
  y: 841.9 - 74 - 111,
  width: 453.5,
  height: 111,
});
const header = Buffer.from(await pdf.save({ useObjectStreams: false })).toString('base64');
const data = JSON.stringify({ templates, logo: logo.toString('base64'), header });
const version = createHash('sha256').update(data).digest('hex');
await build({
  absWorkingDir: dir,
  entryPoints: ['worker.mjs'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  minify: true,
  outfile: fileURLToPath(new URL('_worker.js', out)),
  plugins: [
    {
      name: 'demo-templates',
      setup(b) {
        b.onResolve({ filter: /^demo:templates$/ }, () => ({ path: 'catalog', namespace: 'demo' }));
        b.onLoad({ filter: /.*/, namespace: 'demo' }, () => ({
          contents:
            'export const version="' + version + '"; export const {templates,logo,header}=' + data,
        }));
      },
    },
  ],
});
await writeFile(
  new URL('_routes.json', out),
  JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }),
);
