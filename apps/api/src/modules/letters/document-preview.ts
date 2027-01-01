import PizZip from 'pizzip';
import { SaxesParser } from 'saxes';

type Block =
  | {
      kind: 'paragraph';
      text: string;
      align: 'left' | 'right' | 'center' | 'justify';
      bold: boolean;
    }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'image'; src: string };

// Extract only visible text and embedded raster images. Never send raw OOXML,
// relationships, or template HTML to the browser.
export function documentPreview(docx: Buffer): Block[] {
  const zip = new PizZip(docx);
  const blocks: Block[] = [];
  const parts = Object.keys(zip.files).filter((name) =>
    /^word\/(header|footer)\d*\.xml$/.test(name),
  );
  const order = [
    ...parts.filter((p) => p.includes('header')),
    'word/document.xml',
    ...parts.filter((p) => p.includes('footer')),
  ];
  let imageBudget = 2 * 1024 * 1024;

  for (const part of order) {
    const images = new Map<string, string>();
    const rels = zip.file(part.replace('word/', 'word/_rels/') + '.rels');
    if (rels) {
      const parser = new SaxesParser();
      parser.on('opentag', ({ attributes: a }) => {
        if (/^media\/[\w.-]+\.(png|jpe?g)$/i.test(a.Target)) images.set(a.Id, 'word/' + a.Target);
      });
      parser.write(rels.asText()).close();
    }

    let rows: string[][] = [];
    let row: string[] = [];
    let cell: string[] = [];
    let depth = 0;
    let inText = false;
    let text = '';
    let bold = false;
    let align: 'left' | 'right' | 'center' | 'justify' = 'left';
    const parser = new SaxesParser();
    parser.on('opentag', ({ name, attributes: a }) => {
      const val = String(a['w:val']);
      if (name === 'w:tbl') depth++;
      if (name === 'w:t') inText = true;
      if (name === 'w:br') text += '\n';
      if (name === 'w:tab') text += '\t';
      if (name === 'w:b' && !text && val !== '0' && val !== 'false') bold = true;
      if (name === 'w:jc') {
        align = val === 'center' || val === 'right' ? val : val === 'both' ? 'justify' : 'left';
      }
      if (name === 'w:ind' && Number(a['w:left']) > 3600) align = 'right';
      if (name === 'a:blip' && imageBudget > 0) {
        const path = images.get(a['r:embed']);
        const bytes = path && zip.file(path)?.asNodeBuffer();
        if (bytes && bytes.length <= imageBudget) {
          imageBudget -= bytes.length;
          const type = /png$/i.test(path) ? 'png' : 'jpeg';
          blocks.push({
            kind: 'image',
            src: 'data:image/' + type + ';base64,' + bytes.toString('base64'),
          });
        }
      }
    });
    parser.on('text', (value) => {
      if (inText) text += value;
    });
    parser.on('closetag', ({ name }) => {
      if (name === 'w:t') inText = false;
      if (name === 'w:p') {
        if (text.trim()) {
          if (depth) cell.push(text);
          else blocks.push({ kind: 'paragraph', text, align, bold });
        }
        text = '';
        align = 'left';
        bold = false;
      }
      if (depth === 1 && name === 'w:tc') {
        row.push(cell.join('\n'));
        cell = [];
      }
      if (depth === 1 && name === 'w:tr') {
        rows.push(row);
        row = [];
      }
      if (name === 'w:tbl' && --depth === 0) {
        blocks.push({ kind: 'table', rows });
        rows = [];
      }
    });
    parser.write(zip.file(part)!.asText()).close();
  }
  return blocks;
}
