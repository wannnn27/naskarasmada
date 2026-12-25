import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const archive = 'sipena.tar.gz';
const out = path.resolve(process.argv[2] || 'release');
fs.mkdirSync(out, { recursive: true });
const files = [
  'package.json',
  'package-lock.json',
  'apps/api/package.json',
  'apps/web/package.json',
  'apps/api/prisma/schema.prisma',
  'ops/probe.mjs',
];
for (const [dir, pattern] of [
  ['apps/api/dist', /\.js$/],
  ['apps/web/dist', /\.(?:js|css|png|svg|html|woff2)$/],
  ['apps/api/assets/templates', /\.docx$/],
  ['apps/api/prisma/migrations', /\.(sql|toml)$/],
]) {
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const file = dir + '/' + name.replaceAll('\\', '/');
    const stat = fs.lstatSync(file);
    assert(!stat.isSymbolicLink());
    if (stat.isFile() && pattern.test(name) && !file.includes('/.')) files.push(file);
  }
}
for (const name of ['apps/web/dist/index.html', 'apps/api/dist/main.js'])
  assert(files.includes(name));
assert.equal(files.filter((n) => n.endsWith('.docx')).length, 13);
const target = path.join(out, archive);
execFileSync('tar', ['-czf', target, ...files.sort()], { windowsHide: true });
const listed = execFileSync('tar', ['-tzf', target], { encoding: 'utf8', windowsHide: true })
  .trim()
  .split(/\r?\n/);
assert.deepEqual(listed, files);
const digest = createHash('sha256').update(fs.readFileSync(target)).digest('hex');
fs.writeFileSync(target + '.sha256', digest + '  ' + archive + '\n');
console.log(files.length + ' berkas, SHA-256 ' + digest);
