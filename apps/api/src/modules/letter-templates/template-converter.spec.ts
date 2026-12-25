import PizZip from 'pizzip';
import { compileTemplate, TemplateConversionError } from './template-converter';
import { DocxValidationError, inspectTemplate, openDocx } from './template-inspector';

function buildDocx(documentXml: string, extra: Record<string, string> = {}): Buffer {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
  );
  zip.file('word/document.xml', documentXml);
  for (const [name, content] of Object.entries(extra)) {
    zip.file(name, content);
  }
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
}

describe('compileTemplate', () => {
  it('mengonversi sintaks Jinja/docxtpl menjadi placeholder Docxtemplater', () => {
    const source = buildDocx(
      '<w:document><w:body>' +
        '<w:p>Nomor: {{ nomor_surat }}</w:p>' +
        '<w:p>{%tr for person in people %}</w:p>' +
        '<w:p>{{ loop.index }}. {{ person.nama }} - {{ person.nip }}</w:p>' +
        '<w:p>{%tr endfor %}</w:p>' +
        '<w:p>{%p if keperluan %}{{ keperluan }}{%p endif %}</w:p>' +
        '</w:body></w:document>',
    );

    const first = compileTemplate(source);
    expect(first.converted).toBe(true);
    expect(first.notes).toEqual(
      expect.arrayContaining(['loop people (person)', 'kondisi keperluan']),
    );

    const compiledXml = new PizZip(first.buffer).files['word/document.xml']!.asText();
    expect(compiledXml).toContain('{{nomor_surat}}');
    expect(compiledXml).toContain('{{#people}}');
    expect(compiledXml).toContain('{{index}}');
    expect(compiledXml).toContain('{{nama}}');
    expect(compiledXml).toContain('{{nip}}');
    expect(compiledXml).toContain('{{/people}}');
    expect(compiledXml).toContain('{{#keperluan}}');
    expect(compiledXml).toContain('{{/keperluan}}');
    expect(compiledXml).not.toContain('{%');

    // Idempoten: kompilasi ulang tidak mengubah berkas.
    const second = compileTemplate(first.buffer);
    expect(second.converted).toBe(false);
    expect(second.buffer.equals(first.buffer)).toBe(true);
  });

  it('memproses placeholder di header dan footer', () => {
    const source = buildDocx('<w:document><w:body>{{ nomor_surat }}</w:body></w:document>', {
      'word/header1.xml': '<w:hdr>{{ tanggal_surat }}</w:hdr>',
      'word/footer1.xml': '<w:ftr>{%p if nama %}{{ nama }}{%p endif %}</w:ftr>',
    });
    const result = compileTemplate(source);
    const zip = new PizZip(result.buffer);
    expect(zip.files['word/header1.xml']!.asText()).toContain('{{tanggal_surat}}');
    expect(zip.files['word/footer1.xml']!.asText()).toContain('{{#nama}}');
  });

  it('menolak blok yang tidak tertutup, penutup tanpa pembuka, dan sintaks Jinja lain', () => {
    expect(() => compileTemplate(buildDocx('<w:body>{%tr for p in people %}</w:body>'))).toThrow(
      TemplateConversionError,
    );
    expect(() => compileTemplate(buildDocx('<w:body>{%p endif %}</w:body>'))).toThrow(
      TemplateConversionError,
    );
    expect(() => compileTemplate(buildDocx('<w:body>{{ x | upper }}</w:body>'))).not.toThrow();
    expect(() => compileTemplate(buildDocx('<w:body>{% set x = 1 %}</w:body>'))).toThrow(
      TemplateConversionError,
    );
    expect(() => compileTemplate(buildDocx('<w:body>{{ person.nama() }}</w:body>'))).toThrow(
      TemplateConversionError,
    );
  });

  it('menolak tag XML mentah', () => {
    expect(() => compileTemplate(buildDocx('<w:body>{{@isi}}</w:body>'))).toThrow(
      TemplateConversionError,
    );
  });

  it('menolak berkas yang bukan DOCX', () => {
    expect(() => compileTemplate(Buffer.from('bukan zip'))).toThrow(TemplateConversionError);
    expect(() => compileTemplate(buildDocx('x').subarray(0, 2))).toThrow(TemplateConversionError);
  });
});

describe('inspectTemplate dan openDocx', () => {
  it('memisahkan variabel kustom dari field personel di dalam loop', () => {
    const docx = buildDocx(
      '<w:body>' +
        '{{nomor_surat}} {{tanggal_surat}} {{keperluan}}' +
        '{{#people}}{{nama}} {{nip}} {{index}}{{/people}}' +
        '</w:body>',
    );
    const inspection = inspectTemplate(docx);
    expect(inspection.variables).toEqual(['keperluan', 'nomor_surat', 'tanggal_surat']);
    expect(inspection.personFields).toEqual(['index', 'nama', 'nip']);
    expect(inspection.loops).toEqual(['people']);
    expect(inspection.hasJinjaControlTags).toBe(false);
  });

  it('mendeteksi tag kontrol Jinja yang belum dikonversi', () => {
    const docx = buildDocx('<w:body>{%tr for p in people %}{{ nama }}{%tr endfor %}</w:body>');
    const inspection = inspectTemplate(docx);
    expect(inspection.hasJinjaControlTags).toBe(true);
  });

  it('menolak DOCX tidak valid, makro, path traversal, dan tautan eksternal', () => {
    expect(() => openDocx(Buffer.alloc(0))).toThrow(DocxValidationError);
    expect(() => openDocx(Buffer.from('bukan zip'))).toThrow(DocxValidationError);
    expect(() => openDocx(buildDocx('<w:body/>', { 'word/vbaProject.bin': 'x' }))).toThrow(/macro/);
    expect(() =>
      openDocx(buildDocx('<w:body/>', { 'word/embeddings/oleObject1.bin': 'x' })),
    ).toThrow(/macro/);
    expect(() => openDocx(buildDocx('<w:body/>', { '../evil.xml': 'x' }))).toThrow(/path/);
    expect(() =>
      openDocx(
        buildDocx('<w:body/>', {
          'word/_rels/document.xml.rels':
            '<Relationships><Relationship TargetMode="External" Target="http://evil"/></Relationships>',
        }),
      ),
    ).toThrow(/eksternal/);
  });

  it('menolak DOCX tanpa word/document.xml', () => {
    const zip = new PizZip();
    zip.file('word/styles.xml', '<w:styles/>');
    const buffer = zip.generate({ type: 'nodebuffer' }) as Buffer;
    expect(() => openDocx(buffer)).toThrow(/document\.xml/);
  });
});

describe('pemeriksaan DOCX sebelum konversi', () => {
  it.each([
    "<Relationship TargetMode='External' Target='https://example.test'/>",
    '<Relationship TargetMode="Ext&#101;rnal" Target="file"/>',
    '<Relationship Target="https://example.test"/>',
    '<!DOCTYPE x><Relationships/>',
  ])('menolak relasi eksternal dan DTD', (xml) => {
    const file = buildDocx('<w:body/>', { 'word/_rels/document.xml.rels': xml });
    expect(() => compileTemplate(file)).toThrow(TemplateConversionError);
  });
  it('menolak ukuran dekompresi yang tidak sesuai dengan metadata', () => {
    const file = buildDocx('<w:body/>');
    const central = file.lastIndexOf(Buffer.from('PK\x01\x02'));
    file.writeUInt32LE(1, central + 24);
    expect(() => compileTemplate(file)).toThrow(TemplateConversionError);
  });
});
