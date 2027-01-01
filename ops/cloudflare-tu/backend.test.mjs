import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { backend } from './backend.mjs';

const env = {
  TU_ORIGIN: 'https://tu.example.invalid',
  TU_DATABASE_URL: 'test-db',
  TU_JWT_SECRET: 'test-only',
  OWNER_EMAIL: 'owner@example.invalid',
};
function simulate() {
  return {
    running: false,
    starts: [],
    requests: [],
    probes: 0,
    healthy: true,
    failRequest: false,
    images: { tu: 'test-image' },
    start(options) {
      this.running = true;
      this.starts.push(options);
    },
    async setInactivityTimeout(ms) {
      this.timeout = ms;
    },
    getTcpPort(port) {
      assert.equal(port, 8080);
      return {
        fetch: async (request) => {
          if (typeof request === 'string') {
            this.probes++;
            return new Response(null, { status: this.healthy ? 200 : 503 });
          }
          this.requests.push(request);
          if (this.failRequest) throw Error('lost response');
          return new Response('ok');
        },
      };
    },
  };
}
const post = () =>
  new Request(env.TU_ORIGIN + '/api/letters/generate?test=1', {
    method: 'POST',
    body: 'test',
    headers: { host: 'tu.example.invalid' },
  });

test('one startup for concurrent calls, only runtime secrets, restart after idle', async () => {
  const c = simulate();
  const call = backend(c, env, async () => {});
  await Promise.all([call(post()), call(post())]);
  assert.equal(c.starts.length, 1);
  assert.deepEqual(c.starts[0].env, {
    DATABASE_URL: 'test-db',
    JWT_SECRET: 'test-only',
    WEB_ORIGIN: env.TU_ORIGIN,
    CORS_ORIGINS: env.TU_ORIGIN,
  });
  assert.equal(c.probes, 1);
  assert.equal(c.timeout, 300000);
  assert.equal(c.requests.length, 2);
  assert.equal(c.requests[0].url, 'http://container/api/letters/generate?test=1');
  assert.equal(c.requests[0].headers.has('host'), false);
  assert.equal(await c.requests[0].text(), 'test');
  c.running = false;
  await call(post());
  assert.equal(c.starts.length, 2);
  assert.equal(c.probes, 2);
});

test('no POST before readiness or replay on failed delivery', async () => {
  const c = simulate();
  const call = backend(c, env, async () => {});
  c.healthy = false;
  await assert.rejects(call(post()), /belum siap/);
  assert.equal(c.requests.length, 0);
  c.healthy = true;
  c.failRequest = true;
  await assert.rejects(call(post()), /lost response/);
  assert.equal(c.requests.length, 1);
  c.failRequest = false;
  assert.equal(await (await call(post())).text(), 'ok');
  assert.equal(c.requests.length, 2);
});
