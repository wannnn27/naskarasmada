import { catalog, check, plain, resolveTemplate, saveTemplate } from './catalog.mjs';
import { version } from 'demo:templates';
import { decode, encode, renderPdf, renderWord } from './documents.mjs';
import { demoPeople } from '../src/pages/public/portfolio.ts';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
const json = (data, status = 200, extra = {}) =>
  Response.json(data, { status, headers: { ...headers, ...extra } });
async function digest(input) {
  return encode(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))),
  );
}
function date(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  check(
    typeof iso === 'string' && !isNaN(d) && d.toISOString().slice(0, 10) === iso,
    'Tanggal tidak valid.',
  );
  return d.toLocaleDateString('id-ID', { dateStyle: 'long', timeZone: 'UTC' });
}
function prepare(input, t) {
  const ids = input.personIds ?? (input.personId ? [input.personId] : []);
  const manual = input.manualPeople;
  check(
    Array.isArray(ids) &&
      (manual === undefined || (Array.isArray(manual) && !ids.length && t.personMode !== 'NONE')),
  );
  const rows = manual ?? ids;
  check(
    t.personMode === 'NONE'
      ? !rows.length
      : rows.length >= 1 &&
          rows.length <= (t.personMode === 'SINGLE' ? 1 : Math.min(3, t.maxPeople || 3)),
  );
  const options = demoPeople(t.category.toLowerCase(), '').items;
  const people = rows.map((row, i) => {
    if (manual) {
      check(row && typeof row === 'object');
      const values = { index: i + 1 };
      for (const f of t.identityFields) {
        const value = plain(row[f.name] ?? '', f.maxLength, f.required);
        if (value && ['nip', 'nis', 'nisn'].includes(f.name)) check(/^\d+$/.test(value));
        values[f.name] = value;
      }
      return values;
    }
    const p = options.find((o) => o.identifier === row);
    check(p, 'Pilih personel demo.');
    return {
      index: i + 1,
      nama: p.name,
      nip: row,
      nis: row,
      nisn: row,
      jabatan: 'Guru (simulasi)',
      golongan: 'III/a',
      kelas: 'XI',
    };
  });
  check(
    new Set(people.map((p) => p.nip || p.nis)).size === people.length,
    'Personel tidak boleh sama.',
  );
  const number =
    input.nomorSuratCustom?.trim() ||
    'DEMO/' + input.requestId.slice(0, 8).toUpperCase() + '/' + input.tanggalSurat.slice(0, 4);
  check(
    /^[a-zA-Z0-9][a-zA-Z0-9./ _-]{2,99}$/.test(number),
    'Gunakan 3–100 karakter untuk nomor surat.',
  );
  const context = {
    ...t.contextDefaults,
    ...people[0],
    people,
    nomor_surat: number,
    tanggal_surat: date(input.tanggalSurat),
  };
  const fields = {};
  for (const field of t.fields) {
    const raw = input.fields?.[field.name] ?? '';
    check(
      typeof raw === 'string' &&
        (!field.required || raw.trim()) &&
        raw.length <= (field.maxLength ?? 500) &&
        (!field.options || field.options.includes(raw)),
      'Periksa isian ' + field.label + '.',
    );
    const value = raw.trim().normalize('NFC').replace(/\r\n?/g, '\n').replaceAll('\t', ' ');
    check(value.split('\n').length <= 24, 'Gunakan maksimal 24 baris untuk ' + field.label + '.');
    check(
      !/[^\n\x20-\x7e\xa0-\xff‘’“”–—…•]/u.test(value),
      'Karakter pada ' + field.label + ' belum didukung PDF demo.',
    );
    fields[field.name] = value;
    context[field.name] = field.type === 'date' && value ? date(value) : value;
  }
  check(
    !input.fields.tanggal_mulai ||
      !input.fields.tanggal_selesai ||
      input.fields.tanggal_mulai <= input.fields.tanggal_selesai,
    'Periksa rentang tanggal.',
  );
  context.penandatangan_nama =
    t.signer === 'PEMOHON'
      ? people[0].nama
      : t.signer === 'WALI'
        ? context.nama_wali
        : 'Kepala Sekolah Contoh';
  context.penandatangan_jabatan =
    t.signer === 'PEMOHON'
      ? 'Pemohon'
      : t.signer === 'WALI'
        ? 'Orang Tua / Wali'
        : 'Kepala Sekolah';
  const details = {
    letterTypeKey: t.key,
    letterDate: input.tanggalSurat,
    archiveCode: t.defaultCode ?? '',
    templateVersion: t.version ?? 1,
    payload: {
      fields,
      ...(manual
        ? {
            manualPeople: people.map((p) =>
              Object.fromEntries(t.identityFields.map((f) => [f.name, p[f.name]])),
            ),
          }
        : {}),
    },
    recipients: people.map((p) => ({
      identifier: p.nip || p.nis,
      name: p.nama,
      snapshot: t.category === 'GURU' ? { jabatan: p.jabatan } : { kelas: p.kelas },
    })),
  };
  return { context, number, details };
}

async function history(db, owner) {
  return (
    await db
      .prepare(
        `SELECT f.letter,coalesce(l.number,f.number) AS number,f.label,f.format,f.confirmed,l.parent,l.family,l.details
    FROM demo_files f LEFT JOIN demo_letters l ON f.owner=l.owner AND f.letter=l.letter
    WHERE f.owner=? AND f.confirmed IS NOT NULL AND f.expires>unixepoch() ORDER BY f.confirmed DESC, f.rowid DESC`,
      )
      .bind(owner)
      .all()
  ).results;
}
function detail(rows, id) {
  const row = rows.find((r) => r.letter === id);
  check(row?.details, 'Surat tidak tersedia untuk diperbaiki.', 404);
  const next = rows.find((r) => r.parent === id);
  return {
    ...JSON.parse(row.details),
    id,
    letterNumber: row.number,
    status: 'GENERATED',
    family: row.family,
    latestRevision: next ? { id: next.letter } : null,
    files: rows.filter((r) => r.letter === id).map((r) => ({ format: r.format.toUpperCase() })),
  };
}
function fileResponse(file) {
  return new Response(decode(file.data), {
    headers: {
      ...headers,
      'Content-Type':
        file.format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': 'attachment; filename="' + file.filename + '"',
      'X-Letter-Id': file.letter,
      'X-Letter-Number': file.number,
      'X-Download-Receipt': file.receipt,
    },
  });
}
async function api(req, db) {
  const url = new URL(req.url);
  const path = url.pathname.slice(4);
  const get = req.method === 'GET';
  const session = req.headers
    .get('Cookie')
    ?.match(/(?:^|;\s*)__Host-sipena-demo=([a-f0-9-]{36})(?:;|$)/)?.[1];
  const token = session || crypto.randomUUID();
  const owner = await digest('archive:' + token);
  const cookie =
    '__Host-sipena-demo=' + token + '; HttpOnly; Secure; Path=/; SameSite=Strict; Max-Age=86400';
  if (get && path === '/auth/csrf')
    return json({ csrfToken: await digest('csrf:' + token) }, 200, {
      'Set-Cookie': cookie,
    });
  if (get && (path === '/letters/types' || path === '/letter-templates'))
    return json(await catalog(db, owner, path === '/letter-templates'));
  const lookup = /^\/letters\/history\/([0-9a-f-]{36})$/.exec(path);
  if (get && lookup) return json(detail(await history(db, owner), lookup[1]));
  if (get && path === '/archives') {
    const rows = session ? await history(db, owner) : [];
    return json({
      items: rows.map(({ letter, number, label, format, confirmed, parent, details }) => ({
        letter,
        number,
        label,
        format,
        confirmed,
        revision: !!parent,
        editable: !!details,
        superseded: rows.some((r) => r.parent === letter),
      })),
    });
  }
  const download = /^\/archives\/([0-9a-f-]{36})\/(pdf|docx)$/.exec(path);
  if (get && session && download) {
    const saved = await db
      .prepare(
        'SELECT * FROM demo_files WHERE owner=? AND letter=? AND format=? AND confirmed IS NOT NULL AND expires>unixepoch()',
      )
      .bind(owner, download[1], download[2])
      .first();
    check(saved, 'Arsip tidak ditemukan.', 404);
    if (saved.number.startsWith('@'))
      saved.number = (
        await db
          .prepare('SELECT number FROM demo_letters WHERE owner=? AND letter=?')
          .bind(owner, saved.letter)
          .first()
      ).number;
    return fileResponse(saved);
  }
  check(req.method === 'POST', 'Rute tidak ditemukan.', 404);
  check(
    session &&
      req.headers.get('Origin') === url.origin &&
      req.headers.get('X-CSRF-Token') === (await digest('csrf:' + token)),
    'CSRF tidak valid.',
    403,
  );
  check(
    req.headers.get('Content-Type')?.startsWith('application/json') &&
      Number(req.headers.get('Content-Length') ?? Infinity) <= 32768,
    'Permintaan terlalu besar.',
    413,
  );
  const input = await req.json().catch(() => null);
  check(input && typeof input === 'object');
  const toggle = /^\/letter-templates\/([a-z0-9_-]+)\/toggle$/.exec(path);
  if (path === '/letter-templates' || toggle)
    return json(await saveTemplate(db, owner, input, toggle?.[1]));
  const confirm = /^\/letters\/([0-9a-f-]{36})\/confirm-download$/.exec(path);
  if (confirm) {
    check(typeof input.receipt === 'string');
    const updated = await db
      .prepare(
        `UPDATE demo_files SET confirmed=COALESCE(confirmed,unixepoch()),expires=COALESCE(confirmed,unixepoch())+86400
        WHERE owner=?1 AND letter=?2 AND receipt=?3 AND expires>unixepoch()
        AND (confirmed IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM demo_letters a JOIN demo_letters b ON a.owner=b.owner AND a.parent=b.parent AND a.letter!=b.letter
          JOIN demo_files f ON b.owner=f.owner AND b.letter=f.letter
          WHERE a.owner=?1 AND a.letter=?2 AND f.confirmed IS NOT NULL AND f.expires>unixepoch()
        )) RETURNING letter`,
      )
      .bind(owner, confirm[1], input.receipt)
      .first();
    check(updated, 'Unduhan kedaluwarsa atau sudah ada revisi lain.', 409);
    return new Response(null, {
      status: 204,
      headers: { ...headers, 'Set-Cookie': cookie },
    });
  }
  check(path === '/letters/preview' || path === '/letters/generate', 'Rute tidak ditemukan.', 404);
  const id = input.requestId;
  check(
    typeof id === 'string' &&
      /^[0-9a-f-]{36}$/.test(id) &&
      typeof input.tanggalSurat === 'string' &&
      input.fields &&
      typeof input.fields === 'object' &&
      typeof (input.nomorSuratCustom ?? '') === 'string',
  );
  const t = await resolveTemplate(db, owner, input.templateKey);
  const { context, number, details } = prepare(input, t);
  const parent = input.revisionOfId ?? null;
  let family = id;
  if (parent !== null) {
    check(typeof parent === 'string' && parent !== id);
    const source = detail(await history(db, owner), parent);
    check(
      source.letterTypeKey === t.key && (!source.latestRevision || source.latestRevision.id === id),
      'Gunakan versi surat terbaru.',
      409,
    );
    family = source.family;
  }
  const hash = await digest(JSON.stringify([version, owner, id, t.key, context, parent, details]));
  if (path === '/letters/preview') {
    const { bytes, document } = await renderPdf(t, context);
    return json({
      templateKey: t.key,
      templateLabel: t.label,
      category: t.category,
      number,
      previewHash: hash,
      document,
      pdfBase64: encode(bytes),
    });
  }
  check(input.previewHash === hash, 'Data berubah. Perbarui pratinjau.', 409);
  const format = input.output;
  check(format === 'docx' || format === 'pdf');
  const filename = 'DEMO-' + t.key + '-' + id.slice(0, 8) + '.' + format;
  const data = format === 'pdf' ? (await renderPdf(t, context)).bytes : renderWord(t, context);
  // D1 batch keeps per-visitor quotas and retries atomic. Only a confirmed
  // receipt promotes the bytes from a pending download to a visible archive.
  const [, , , result] = await db.batch([
    db.prepare(
      'DELETE FROM demo_files WHERE rowid IN (SELECT rowid FROM demo_files WHERE expires<=unixepoch() LIMIT 50)',
    ),
    db
      .prepare(
        `INSERT OR IGNORE INTO demo_files(owner,letter,format,receipt,number,hash,label,filename,data,expires)
      SELECT ?,?,?,?,?,?,?,?,?,unixepoch()+900 WHERE
      (SELECT count(*) FROM demo_files WHERE owner=?)<30 AND (SELECT count(*) FROM demo_files)<1150`,
      )
      .bind(
        owner,
        id,
        format,
        crypto.randomUUID(),
        // File keys must be unique across downloads. The visible number
        // is reserved for the revision family in demo_letters.
        parent ? '@' + id : number,
        hash,
        t.label,
        filename,
        encode(data),
        owner,
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO demo_letters(owner,letter,parent,family,number,details)
      SELECT owner,letter,?,?,?,? FROM demo_files WHERE owner=? AND letter=? AND format=? AND hash=?`,
      )
      .bind(parent, family, number, JSON.stringify(details), owner, id, format, hash),
    db
      .prepare('SELECT * FROM demo_files WHERE owner=? AND letter=? AND format=?')
      .bind(owner, id, format),
  ]);
  const file = result.results[0];
  check(file, 'Kuota arsip demo penuh. Coba lagi nanti.', 429);
  check(file.hash === hash, 'Surat sudah berubah.', 409);
  return fileResponse({ ...file, number });
}
export default {
  async fetch(req, env) {
    if (!new URL(req.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await api(req, env.DB);
    } catch (error) {
      if (error instanceof Response) return error;
      if (String(error).includes('demo_conflict'))
        return json(
          {
            message: 'Nomor sudah digunakan. Perbaiki nomor dan perbarui pratinjau.',
          },
          409,
        );
      console.error('Demo API', error.name);
      return json({ message: 'Layanan demo belum tersedia. Coba lagi.' }, 503);
    }
  },
};
