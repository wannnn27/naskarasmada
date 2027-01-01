import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SignJWT, generateKeyPair } from 'jose';
import { allowed, upstream } from './access.mjs';

const env = {
  ACCESS_TEAM: 'tu-test',
  ACCESS_AUD: 'sipena-test',
  OWNER_EMAIL: 'owner@example.invalid',
  TU_ORIGIN: 'https://tu.example.invalid',
};
const issuer = 'https://tu-test.cloudflareaccess.com';
const pair = await generateKeyPair('RS256');
const resolver = () => pair.publicKey;
function sign(email = env.OWNER_EMAIL, aud = env.ACCESS_AUD, exp = '2m') {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject('owner-test')
    .setIssuer(issuer)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(pair.privateKey);
}
const request = (jwt, origin = env.TU_ORIGIN) =>
  new Request(origin + '/api/auth/me', { headers: { 'Cf-Access-Jwt-Assertion': jwt } });
test('allow the one configured owner at the TU origin', async () => {
  assert(await allowed(request(await sign()), env, resolver));
});
test('deny unknown users, wrong audience, wrong origins, expired or absent assertions', async () => {
  for (const r of [
    request(await sign('other@example.invalid')),
    request(await sign(undefined, 'demo')),
    request(await sign(), 'https://demo.example.invalid'),
    request(await sign(undefined, undefined, 1)),
    request(''),
    request('malformed'),
  ])
    assert.equal(await allowed(r, env, resolver), false);
  const jwt = await sign();
  for (const key of Object.keys(env)) {
    assert.equal(await allowed(request(jwt), { ...env, [key]: '' }, resolver), false);
  }
  const unrelated = await generateKeyPair('RS256');
  assert.equal(await allowed(request(jwt), env, () => unrelated.publicKey), false);
});
test('forward only application cookies and remove client-supplied proxy headers', () => {
  const r = upstream(
    new Request(env.TU_ORIGIN, {
      headers: {
        'Cf-Access-Jwt-Assertion': 'test',
        'X-Forwarded-For': '192.0.2.90',
        'Cf-Connecting-IP': '192.0.2.1',
        cookie:
          'CF_Authorization=test; esurat_session=abc; esurat_csrf=xyz; __Host-sipena-demo=example',
      },
    }),
  );
  assert.equal(r.headers.get('cookie'), 'esurat_session=abc; esurat_csrf=xyz');
  assert.equal(r.headers.get('x-forwarded-for'), '192.0.2.1');
  assert.equal(r.headers.has('Cf-Access-Jwt-Assertion'), false);
});
