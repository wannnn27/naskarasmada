import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(process.env.LOCALAPPDATA, 'SIPENA', 'Staging');
export const repo = fileURLToPath(new URL('../', import.meta.url));
export const api = path.join(repo, 'apps/api');
export const origin = 'https://127.0.0.1:56486';
const secret = () => randomBytes(32).toString('hex') + 'Aa9';
const file = (name) => path.join(root, name);
const main = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (main && process.argv[2] === 'init') {
  for (const name of ['pgpass', 'jwt']) fs.writeFileSync(file(name), secret(), { flag: 'wx' });
  const users = ['admin', 'operator'].map((role) => 'uat_' + role + ' ' + secret()).join('\n');
  fs.writeFileSync(file('akun-uat.txt'), users + '\n', { flag: 'wx' });
  process.exit(0);
}
const preparing = main && process.argv[2] === 'prepare';
if (preparing && !fs.existsSync(file('runtime-pass')))
  fs.writeFileSync(file('runtime-pass'), secret(), { flag: 'wx' });
const runtime = fs.readFileSync(file('runtime-pass'), 'utf8').trim();
const pw = preparing ? fs.readFileSync(file('pgpass'), 'utf8').trim() : runtime;
const url =
  'postgresql://' +
  (preparing ? 'sipena_stage' : 'sipena_web') +
  ':' +
  pw +
  '@127.0.0.1:56484/sipena_stage';
export const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|pathext|systemroot|temp|tmp|windir|comspec|appdata|localappdata|userprofile|programdata|programfiles|programfiles\(x86\)|commonprogramfiles|systemdrive|homedrive|homepath|username|os)$/i.test(
        k,
      ),
    ),
  ),
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '56485',
  DATABASE_URL: url,
  DATABASE_URL_UNPOOLED: url,
  JWT_SECRET: fs.readFileSync(file('jwt'), 'utf8').trim(),
  COOKIE_SECURE: '1',
  COOKIE_SAME_SITE: 'strict',
  WEB_ORIGIN: origin,
  CORS_ORIGINS: origin,
  SWAGGER_ENABLED: '0',
  PUBLIC_LETTERS_ENABLED: '0',
  TRUST_PROXY: '0',
  STORAGE_ROOT: file('storage'),
  NUMBER_SUFFIX: 'UAT',
  HEADMASTER_NIP: '190000000000000001',
  SCHOOL_NAME: 'SIPENA UAT - DATA LATIHAN',
  LIBREOFFICE_PATH: path.join(root, '../LibreOffice-26.8.3/program/soffice.com'),
  SEED_FIXTURE_DIR: path.join(api, 'prisma/fixtures/master'),
  ALLOW_REAL_MASTER_SEED: '0',
  SIPENA_ISOLATED: '1',
};
if (main && process.argv[2] === 'prepare') {
  const run = (binary, args, extra = {}) =>
    execFileSync(binary, args, {
      cwd: api,
      env: { ...env, ...extra },
      stdio: 'inherit',
      windowsHide: true,
    });
  const first = !fs.existsSync(file('seeded'));
  if (!fs.existsSync(file('created'))) {
    run(
      'C:/Program Files/PostgreSQL/18/bin/createdb.exe',
      ['-h', '127.0.0.1', '-p', '56484', '-U', 'sipena_stage', 'sipena_stage'],
      { PGPASSWORD: pw },
    );
    fs.writeFileSync(file('created'), 'ok');
  }
  run(process.execPath, [
    path.join(repo, 'node_modules/prisma/build/index.js'),
    'migrate',
    'deploy',
  ]);
  run(
    'C:/Program Files/PostgreSQL/18/bin/psql.exe',
    [
      '-X',
      '-w',
      '-v',
      'ON_ERROR_STOP=1',
      '-h',
      '127.0.0.1',
      '-p',
      '56484',
      '-U',
      'sipena_stage',
      '-d',
      'sipena_stage',
      '-f',
      path.join(repo, 'ops/runtime-role.sql'),
    ],
    { PGPASSWORD: pw, WEB_PASSWORD: runtime },
  );
  if (first) {
    const [admin, operator] = fs
      .readFileSync(file('akun-uat.txt'), 'utf8')
      .trim()
      .split('\n')
      .map((s) => s.split(' ')[1]);
    run(
      process.execPath,
      [path.join(repo, 'node_modules/ts-node/dist/bin.js'), '--transpile-only', 'prisma/seed.ts'],
      {
        SEED_ADMIN_USERNAME: 'uat_admin',
        SEED_OPERATOR_USERNAME: 'uat_operator',
        SEED_ADMIN_PASSWORD: admin,
        SEED_OPERATOR_PASSWORD: operator,
      },
    );
    fs.writeFileSync(file('seeded'), 'ok');
  }
}
