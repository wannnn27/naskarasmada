// Integration check. Use a fresh visitor session and synthetic data only.
import { DOMParser } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
const root = new URL(process.argv[2] || 'http://127.0.0.1:8789').origin;
const run = await build({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['src/pages/public/portfolio.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const { demoCatalog, demoPeople } = await import(
  'data:text/javascript;base64,' + Buffer.from(run.outputFiles[0].contents).toString('base64')
);
async function session() {
  const csrf = await fetch(root + '/api/auth/csrf');
  assert.equal(csrf.status, 200);
  return {
    token: (await csrf.json()).csrfToken,
    cookie: csrf.headers.get('set-cookie').split(';')[0],
  };
}
let { cookie, token } = await session();
const call = async (path, body, code = 200, auth = true) => {
  const r = await fetch(root + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Origin: root,
      ...(auth ? { Cookie: cookie, 'X-CSRF-Token': token } : {}),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status !== code) throw Error(path + ' ' + r.status + ' ' + (await r.text()).slice(0, 150));
  return r;
};
const list = async (auth = true) => (await (await call('/archives', null, 200, auth)).json()).items;
const preview = async (d) => (await call('/letters/preview', d)).json();
for (const t of demoCatalog().items) {
  const id = crypto.randomUUID();
  const people = demoPeople(t.category.toLowerCase(), '').items;
  const fields = Object.fromEntries(t.fields.map((f) => [f.name, f.default]));
  const draft = {
    templateKey: t.key,
    requestId: id,
    tanggalSurat: '2027-01-01',
    fields,
  };
  if (t.personMode === 'MULTIPLE') draft.personIds = people.map((p) => p.identifier);
  if (t.personMode === 'SINGLE') draft.personId = people[0].identifier;
  const old = await preview(draft);
  assert.equal(
    (await PDFDocument.load(Buffer.from(old.pdfBase64, 'base64'))).getPageCount() >= 1,
    true,
  );
  assert(!JSON.stringify(old.document).includes('{{'));
  if (t.personMode === 'MULTIPLE')
    for (const p of people) assert(JSON.stringify(old.document).includes(p.name));
  console.log(t.key, old.document.length, 'blocks');
  if (t.key !== 'surat_pengantar_umum' && process.argv[3] !== '--all-downloads') continue;
  draft.nomorSuratCustom = 'EDIT/' + id.slice(0, 8);
  const corrected = await preview(draft);
  assert.equal(corrected.number, draft.nomorSuratCustom);
  const before = (await list()).length;
  assert(!(await list()).some((f) => f.letter === id));
  await call('/letters/generate', { ...draft, output: 'pdf', previewHash: old.previewHash }, 409);
  for (const [i, format] of ['pdf', 'docx'].entries()) {
    const r = await call('/letters/generate', {
      ...draft,
      output: format,
      previewHash: corrected.previewHash,
    });
    const data = Buffer.from(await r.arrayBuffer());
    if (!i) assert.equal(data.toString('base64') === corrected.pdfBase64, true);
    else {
      const xml = strFromU8(unzipSync(data)['word/document.xml']);
      assert(xml.includes(corrected.number) && xml.includes('DEMO SIPENA') && !xml.includes('{{'));
      if (t.personMode === 'MULTIPLE') for (const p of people) assert(xml.includes(p.name));
    }
    const receipt = r.headers.get('x-download-receipt');
    assert.equal((await list()).length, before + i);
    await call('/letters/' + id + '/confirm-download', { receipt }, 204);
    await call('/letters/' + id + '/confirm-download', { receipt }, 204);
    assert.equal((await list()).length, before + i + 1);
    const path = '/archives/' + id + '/' + format;
    assert.equal(Buffer.from(await (await call(path)).arrayBuffer()).equals(data), true);
    assert.equal((await list(false)).length, 0);
    await call(path, null, 404, false);
  }
}
console.log('Archive confirmation, byte equality, session isolation OK.');
// Use a new visitor so the full two-format suite stays below the quota.
({ cookie, token } = await session());
const types = async (auth = true) =>
  (await (await call('/letters/types', null, 200, auth)).json()).items;
const defaults = await types();
assert.equal(defaults.length, 13);
const identity = [{ nama: 'Rani Demo', nip: '0001', jabatan: 'Guru Contoh' }];
const t = defaults.find((t) => t.key === 'izin_guru');
assert(t.identityFields.find((f) => f.name === 'nip'));
const first = {
  requestId: crypto.randomUUID(),
  templateKey: t.key,
  manualPeople: identity,
  tanggalSurat: '2027-01-01',
  fields: Object.fromEntries(t.fields.map((f) => [f.name, f.default])),
};
const create = async (input, output = 'pdf') => {
  const pdf = await preview(input);
  const r = await call('/letters/generate', {
    ...input,
    previewHash: pdf.previewHash,
    output,
  });
  assert.equal(r.headers.get('x-letter-number'), pdf.number);
  const data = Buffer.from(await r.arrayBuffer());
  if (output === 'pdf') assert(data.equals(Buffer.from(pdf.pdfBase64, 'base64')));
  else {
    const xml = strFromU8(unzipSync(data)['word/document.xml']);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    for (const tag of ['w:body', 'w:drawing', 'w:sectPr'])
      assert.equal(doc.getElementsByTagName(tag).length, 1);
    assert(xml.includes('DEMO SIPENA') && xml.includes('A &amp; B') && !xml.includes('{{'));
  }
  const receipt = r.headers.get('x-download-receipt');
  return (code = 204) =>
    call('/letters/' + input.requestId + '/confirm-download', { receipt }, code);
};
const history = '/letters/history/' + first.requestId;
const confirm = await create(first);
await call(history, null, 404);
await confirm();
await call(history, null, 404, false);
const source = await (await call(history)).json();
assert.equal(source.payload.manualPeople[0].nama, identity[0].nama);
const revision = {
  ...first,
  requestId: crypto.randomUUID(),
  revisionOfId: first.requestId,
  nomorSuratCustom: source.letterNumber,
  fields: { ...first.fields, keperluan: 'Revisi contoh' },
};
const other = { ...revision, requestId: crypto.randomUUID() };
const accept = await create(revision);
const reject = await create(other);
assert.equal((await (await call(history)).json()).latestRevision, null);
await accept();
await reject(409);
assert.equal((await (await call(history)).json()).latestRevision.id, revision.requestId);
await call('/letters/preview', other, 409);
assert((await list()).some((r) => r.letter === revision.requestId && r.revision && !r.superseded));
const custom = {
  label: 'Surat Uji Demo',
  category: 'UMUM',
  body: 'SURAT DEMO\nNomor {{nomor_surat}}\nKepada {{tujuan}}\n{{tanggal_surat}}',
};
await call('/letter-templates', { ...custom, body: '{{constructor}}' }, 422);
const { key } = await (await call('/letter-templates', custom)).json();
assert((await types()).find((t) => t.key === key));
assert(!(await types(false)).find((t) => t.key === key));
const draft = {
  templateKey: key,
  requestId: crypto.randomUUID(),
  tanggalSurat: first.tanggalSurat,
  fields: { tujuan: 'A & B' },
};
await call('/letter-templates/' + key + '/toggle', { active: false });
assert(!(await types()).find((t) => t.key === key));
await call('/letters/preview', draft, 409);
await call('/letter-templates/' + key + '/toggle', { active: true });
for (const format of ['pdf', 'docx']) {
  const confirmCustom = await create(draft, format);
  await confirmCustom();
}
console.log('Manual identity, revisions, template publication, PDF and Word OK.');
