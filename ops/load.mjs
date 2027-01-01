// Staging loopback saja. Tidak menerima URL target atau kredensial dari CLI.
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { root, origin, env } from './stage.mjs';
import { request, probe } from './probe.mjs';
const ca = fs.readFileSync(path.join(root, 'cert.pem'));
const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
const run = randomUUID();
const username = 'uji_' + run;
const password = randomUUID() + 'A8';
const report = { at: new Date(), run, steps: [] };
const headers = { origin };
async function hit(route, status = 200, data, timeout = 10000) {
  const result = await request(origin, route, {
    ca,
    headers,
    body: data ? JSON.stringify(data) : null,
    timeout,
  });
  assert.equal(
    result.status,
    status,
    route.split('?')[0] + ' status ' + result.status + ' expected ' + status,
  );
  return result;
}
function cookies(result) {
  const lines = result.headers['set-cookie'];
  assert(
    lines.length &&
      lines.every((line) => /; Secure/i.test(line) && /; SameSite=Strict/i.test(line)),
  );
  headers.cookie = lines.map((line) => line.split(';')[0]).join('; ');
  headers['x-csrf-token'] = JSON.parse(result.bytes).csrfToken;
  assert(headers['x-csrf-token']);
}
async function batch(label, count, concurrency, task, budget) {
  const start = performance.now(),
    times = [],
    errors = [];
  let n = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (n < count) {
        const i = n++;
        try {
          times.push((await task(i)).ms);
        } catch (e) {
          errors.push(e.message);
        }
      }
    }),
  );
  times.sort((a, b) => a - b);
  const elapsed = performance.now() - start;
  const percentile = (p) => times[Math.ceil(p * times.length) - 1];
  const metrics = {
    label,
    count,
    concurrency,
    errors: errors.length,
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    max: times.at(-1),
    rps: +((times.length * 1000) / elapsed).toFixed(2),
    budget,
  };
  report.steps.push(metrics);
  console.log(metrics);
  assert(!errors.length, errors[0]);
  assert(metrics.p95 <= budget, label + ' p95 melebihi ambang');
}
let user;
try {
  await probe(origin, ca);
  assert.equal(
    await prisma.user.count({ where: { username: { in: ['uat_admin', 'uat_operator'] } } }),
    2,
  );
  const payload = {
    templateKey: 'surat_pengantar_umum',
    tanggalSurat: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }),
    fields: {
      tujuan: 'UAT Tata Usaha',
      alamat_tujuan: 'Wonosari',
      jenis_barang: 'Dokumen latihan',
      jumlah_barang: '1 berkas',
      keterangan_pengantar: 'SIMULASI - TIDAK BERLAKU',
    },
  };
  await hit('/api/docs', 404);
  await hit('/api/letters/history', 401);
  await hit('/api/public/search?q=abc&kategori=guru', 401);
  assert.equal(JSON.parse((await hit('/api/letters/types')).bytes).publicGenerationEnabled, false);
  headers['content-type'] = 'application/json';
  await hit('/api/letters/preview', 403, payload);
  cookies(await hit('/api/auth/csrf'));
  await hit('/api/letters/preview', 422, payload);
  user = await prisma.user.create({
    data: {
      username,
      passwordHash: await argon2.hash(password),
      role: 'OPERATOR',
      active: true,
      mustChangePassword: false,
    },
  });
  const login = await hit('/api/auth/login', 200, { username, password });
  cookies(login);
  assert(
    login.headers['set-cookie'].some(
      (line) => line.startsWith('esurat_session=') && line.includes('HttpOnly'),
    ),
  );
  await hit('/api/users', 403);
  await hit('/api/archives', 403);
  const numbers = new Set(),
    ids = [];
  await batch(
    'DOCX',
    8,
    4,
    async (i) => {
      const r = await hit(
        '/api/letters/generate',
        201,
        { ...payload, requestId: run + '-' + i },
        20000,
      );
      assert.equal(r.bytes.subarray(0, 2).toString(), 'PK');
      const number = r.headers['x-letter-number'];
      assert(number.includes('/UAT/'));
      numbers.add(number);
      await hit('/api/letters/' + r.headers['x-letter-id'] + '/confirm-download', 204, {
        receipt: r.headers['x-download-receipt'],
      });
      ids.push(r.headers['x-letter-id']);
      return r;
    },
    8000,
  );
  assert.equal(numbers.size, 8);
  const routes = [
    '/api/dashboard/overview',
    '/api/letters/history',
    '/api/letters/types',
    '/api/auth/me',
  ];
  for (const concurrency of [1, 5, 15]) {
    await batch('GET', 100, concurrency, (i) => hit(routes[i % 4]), 2000);
  }
  // Two requests for the same artifact must share its bytes. A second document
  // may finish immediately on fast hosts or be refused while the worker is busy.
  const pdfPath = (id) => '/api/letters/' + id + '/download?format=pdf';
  const pairs = await Promise.all(
    ids.slice(0, 2).map(async (id) => {
      const results = await Promise.all(
        [0, 1].map(() => request(origin, pdfPath(id), { ca, headers, timeout: 100000 })),
      );
      for (const r of results) {
        if (r.status === 200) assert.equal(r.bytes.subarray(0, 5).toString(), '%PDF-');
        else {
          assert.equal(r.status, 503);
          assert.match(r.bytes.toString(), /sedang sibuk/);
        }
      }
      const ok = results.filter((r) => r.status === 200);
      if (ok.length === 2) assert(ok[0].bytes.equals(ok[1].bytes));
      return results.map((r) => ({ status: r.status, ms: r.ms }));
    }),
  );
  assert(pairs.some((pair) => pair.every((r) => r.status === 200)));
  report.pdf = pairs;
  console.log('PDF', pairs);
  await hit('/api/auth/logout', 200, {});
  await hit('/api/auth/me', 401);
  report.passed = true;
} finally {
  if (user)
    await prisma.user.update({
      where: { id: user.id },
      data: { active: false, tokenVersion: { increment: 1 } },
    });
  await prisma.$disconnect();
  fs.writeFileSync(path.join(root, 'load-' + run + '.json'), JSON.stringify(report, null, 2));
}
