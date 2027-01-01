import { templates } from 'demo:templates';
import { demoCatalog } from '../src/pages/public/portfolio.ts';
import { identityFields } from '../../api/src/modules/letters/identity-fields.ts';
import { xmlEscape } from './documents.mjs';

export function check(ok, message = 'Isian surat tidak valid.', status = 422) {
  if (!ok) throw Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function plain(value, max, required = true) {
  check(typeof value === 'string' && value.length <= max && (!required || value.trim()));
  const text = value.trim().normalize('NFC').replace(/\r\n?/g, '\n').replaceAll('\t', ' ');
  check(
    !/[^\n\x20-\x7e\xa0-\xff‘’“”–—…•]/u.test(text),
    'Ada karakter yang belum didukung PDF demo.',
  );
  return text;
}

const tags = (text) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]);
function identities(t) {
  return t.personMode === 'NONE' ? [] : identityFields(t.category, tags(t.body ?? t.xml));
}

function custom(input) {
  const category = input.category;
  check(['GURU', 'MURID', 'UMUM'].includes(category));
  const label = plain(input.label, 90);
  const body = plain(input.body, 3200);
  const keys = tags(body);
  check(
    !/[{}]/.test(body.replace(/{{\s*[a-z][a-z0-9_]{0,39}\s*}}/g, '')) &&
      keys.every(
        (k) =>
          !(k in Object.prototype) &&
          !['people', 'index', 'kode_arsip', 'nomor_surat_custom', 'prototype'].includes(k),
      ),
    'Gunakan penanda seperti {{nama_kegiatan}}.',
  );
  check(keys.length <= 24 && body.split('\n').length <= 60, 'Maksimal 24 penanda dan 60 baris.');
  const personMode = category === 'UMUM' ? 'NONE' : 'SINGLE';
  const identity = identities({ category, personMode, body });
  const auto = [
    'nomor_surat',
    'tanggal_surat',
    'penandatangan_nama',
    'penandatangan_jabatan',
    ...identity.map((f) => f.name),
  ];
  const fields = [...new Set(keys)]
    .filter((k) => !auto.includes(k))
    .map((name) => ({
      name,
      label: name[0].toUpperCase() + name.slice(1).replaceAll('_', ' '),
      type: 'text',
      required: true,
      maxLength: 180,
      default: 'Contoh ' + name.replaceAll('_', ' '),
    }));
  check(fields.length <= 10, 'Gunakan maksimal 10 isian tambahan.');
  const key = 'demo_' + crypto.randomUUID();
  return {
    key,
    id: key,
    label,
    body,
    category,
    personMode,
    fields,
    description: plain(input.description ?? '', 180, false) || 'Template tambahan dari TU demo',
    signer: 'KEPSEK',
    maxPeople: null,
    icon: 'file-text',
    badge: 'Template TU',
    isBuiltin: false,
    version: 1,
    versionId: key,
    versionCreatedAt: new Date().toISOString(),
    sourceFilename: null,
  };
}

// Only plain paragraphs are accepted. Reuse the trusted letterhead, footer
// and page settings. Never copy relationships, raw XML or images from uploads.
function renderTemplate(t) {
  const lines = t.body.split('\n');
  const keys = tags(t.body);
  if (!keys.includes('nomor_surat')) lines.splice(1, 0, 'Nomor: {{nomor_surat}}');
  if (!keys.includes('tanggal_surat')) lines.push('', 'Wonosari, {{tanggal_surat}}');
  if (!keys.includes('penandatangan_nama'))
    lines.push('{{penandatangan_jabatan}}', '', '', '{{penandatangan_nama}}');
  const layout = lines.map((text, i) => ({
    text,
    bold: i === 0,
    align: i === 0 ? 'center' : 'left',
    size: 12,
    left: 0,
    before: 0,
    after: 6,
  }));
  const base = templates.surat_pengantar_umum.xml;
  const start = base.indexOf('</w:p>', base.indexOf('</w:drawing>')) + 6;
  const end = base.lastIndexOf('<w:p>', base.indexOf('DEMO SIPENA'));
  check(start > 6 && end > start);
  const xml =
    base.slice(0, start) +
    layout
      .map(
        (p) =>
          '<w:p><w:pPr><w:jc w:val="' +
          p.align +
          '"/></w:pPr><w:r>' +
          (p.bold ? '<w:rPr><w:b/></w:rPr>' : '') +
          '<w:t xml:space="preserve">' +
          xmlEscape(p.text) +
          '</w:t></w:r></w:p>',
      )
      .join('') +
    base.slice(end);
  return { ...t, layout, xml };
}

export async function catalog(db, owner, includeInactive) {
  const rows = (
    await db
      .prepare(
        'SELECT key,definition,active FROM demo_templates WHERE owner=? AND expires>unixepoch() ORDER BY expires DESC',
      )
      .bind(owner)
      .all()
  ).results;
  const active = new Map(rows.map((r) => [r.key, !!r.active]));
  const extra = rows.filter((r) => r.definition).map((r) => JSON.parse(r.definition));
  const items = [...extra, ...demoCatalog().items]
    .map((t) => {
      const item = {
        ...t,
        active: active.get(t.key) ?? true,
        identityFields: identities(t.isBuiltin ? templates[t.key] : t),
      };
      if (t.personMode === 'MULTIPLE') item.maxPeople = Math.min(3, t.maxPeople ?? 3);
      delete item.templateFile;
      delete item.contextDefaults;
      delete item.body;
      return item;
    })
    .filter((t) => includeInactive || t.active);
  return { items, publicGenerationEnabled: true, maxTemplateBytes: 1048576 };
}

export async function resolveTemplate(db, owner, key) {
  check(typeof key === 'string');
  const row = await db
    .prepare(
      'SELECT active,definition FROM demo_templates WHERE owner=? AND key=? AND expires>unixepoch()',
    )
    .bind(owner, key)
    .first();
  check(row?.active !== 0, 'Template tidak aktif.', 409);
  const t = row?.definition
    ? renderTemplate(JSON.parse(row.definition))
    : Object.hasOwn(templates, key) && templates[key];
  check(t, 'Template tidak tersedia.', 404);
  return { ...t, identityFields: identities(t) };
}

export async function saveTemplate(db, owner, input, key) {
  const create = !key;
  const t = create ? custom(input) : null;
  if (!create) check(typeof input.active === 'boolean');
  const write = create
    ? db
        .prepare(
          `INSERT INTO demo_templates(owner,key,definition,active,expires)
    SELECT ?,?,?,1,unixepoch()+86400 WHERE (SELECT count(*) FROM demo_templates WHERE owner=? AND definition IS NOT NULL AND expires>unixepoch())<5
    AND (SELECT count(*) FROM demo_templates)<5000`,
        )
        .bind(owner, t.key, JSON.stringify(t), owner)
    : Object.hasOwn(templates, key)
      ? db
          .prepare(
            `INSERT INTO demo_templates(owner,key,active,expires)
      VALUES(?,?,?,unixepoch()+86400) ON CONFLICT(owner,key) DO UPDATE SET active=excluded.active,expires=excluded.expires`,
          )
          .bind(owner, key, +input.active)
      : db
          .prepare(
            'UPDATE demo_templates SET active=? WHERE owner=? AND key=? AND expires>unixepoch()',
          )
          .bind(+input.active, owner, key);
  const [, result] = await db.batch([
    db.prepare(
      'DELETE FROM demo_templates WHERE rowid IN (SELECT rowid FROM demo_templates WHERE expires<=unixepoch() LIMIT 50)',
    ),
    write,
  ]);
  check(
    result.meta.changes,
    create ? 'Kuota template demo penuh. Maksimal 5 per sesi.' : 'Template tidak tersedia.',
    create ? 429 : 404,
  );
  return { key: t?.key ?? key };
}
