import { spawn } from 'node:child_process';
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { env, repo, root, origin, api } from './stage.mjs';
import { probe } from './probe.mjs';

const file = (name) => path.join(root, name);
const dist = path.join(repo, 'apps/web/dist');
const cert = fs.readFileSync(file('cert.pem'));
const key = fs.readFileSync(file('key.pem'));
const index = fs
  .readFileSync(path.join(dist, 'index.html'), 'utf8')
  .replace(
    '<body>',
    '<body><div style="background:#ffe599;color:#312300;text-align:center;padding:4px;font:600 14px system-ui">LATIHAN TU · Data sintetis · Dokumen tidak berlaku</div>',
  );
const stats = { requests: 0, errors: 0, throttled: 0, slow: 0 };
const gateway = https.createServer({ cert, key, minVersion: 'TLSv1.2' }, (req, res) => {
  const start = performance.now();
  res.on('finish', () => {
    stats.requests++;
    if (res.statusCode >= 500) stats.errors++;
    if (res.statusCode === 429) stats.throttled++;
    if (performance.now() - start > 2000) stats.slow++;
  });
  const reject = (status) => {
    res.writeHead(status);
    res.end();
  };
  if (req.headers.host !== '127.0.0.1:56486') return reject(400);
  const route = req.url.split('?')[0];
  if (route.startsWith('/api/') || route === '/health' || route === '/health/ready') {
    const headers = { ...req.headers, host: '127.0.0.1:56485', 'x-forwarded-proto': 'https' };
    delete headers['x-forwarded-for'];
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: 56485,
        method: req.method,
        path: req.url,
        headers,
        timeout: 110000,
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.on('error', () => res.destroy());
        response.pipe(res);
      },
    );
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => (res.headersSent ? res.destroy() : reject(502)));
    req.pipe(upstream);
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method)) return reject(405);
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  if (/^\/assets\/[\w.-]+\.(js|css|woff2|svg|png)$/.test(route) || route === '/smada.png') {
    const type = {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
    };
    fs.readFile(path.join(dist, route), (err, data) => {
      if (err) return reject(404);
      res.setHeader('Content-Type', type[path.extname(route)]);
      res.end(data);
    });
    return;
  }
  if (!/^\/[a-zA-Z0-9_/-]*$/.test(route)) return reject(404);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(index);
});
let child,
  stopping = false,
  timer,
  failures = 0,
  alert = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  gateway.close();
  gateway.closeAllConnections();
  child?.kill();
  fs.rmSync(file('gateway.pid'), { force: true });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
async function tick() {
  let state;
  try {
    state = await probe(origin, cert);
  } catch {
    state = { status: 'down' };
  }
  failures = state.status === 'ok' ? 0 : failures + 1;
  const record = { at: new Date(), ...state, failures, ...stats };
  const append = (name, data) => {
    if (fs.existsSync(file(name)) && fs.statSync(file(name)).size > 5 * 1024 * 1024)
      fs.renameSync(file(name), file(name + '.previous'));
    fs.appendFileSync(file(name), JSON.stringify(data) + '\n');
  };
  append('monitor.ndjson', record);
  if ((!alert && failures >= 3) || (alert && !failures)) {
    alert = !!failures;
    append('alerts.ndjson', { ...record, event: alert ? 'ALERT' : 'RECOVERED' });
  }
  return state.status === 'ok';
}
gateway.listen(56486, '127.0.0.1', async () => {
  fs.rmSync(file('stop'), { force: true });
  child = spawn(process.execPath, [path.join(api, 'dist/main.js')], {
    cwd: api,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  child.on('exit', () => {
    if (!stopping) console.error('API berhenti, periksa monitoring');
  });
  let ready = false;
  for (let i = 0; i < 35 && !stopping; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      await probe(origin, cert);
      ready = true;
      break;
    } catch {
      if (child.exitCode !== null) break;
    }
  }
  if (!ready) {
    shutdown();
    process.exitCode = 1;
    return;
  }
  Object.assign(stats, { requests: 0, errors: 0, throttled: 0, slow: 0 });
  fs.writeFileSync(file('gateway.pid'), String(process.pid));
  await tick();
  timer = setInterval(tick, 15000);
  const check = setInterval(() => {
    if (fs.existsSync(file('stop')) || stopping) {
      clearInterval(check);
      shutdown();
    }
  }, 500);
});
