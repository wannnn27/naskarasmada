import { createRemoteJWKSet, jwtVerify } from 'jose';

let keys;
let lastIssuer;
function accessKeys(issuer) {
  if (issuer !== lastIssuer) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    lastIssuer = issuer;
  }
  return keys;
}

// Access is required even for HTML, readiness probes, and the Nest login page.
// The owner restriction is independent of the policy configured in the dashboard.
export async function allowed(request, env, resolver = accessKeys) {
  const { TU_ORIGIN, ACCESS_TEAM, ACCESS_AUD, OWNER_EMAIL } = env;
  if (
    !TU_ORIGIN ||
    !ACCESS_AUD ||
    !OWNER_EMAIL ||
    !/^[^@\s,]+@[^@\s,]+$/.test(OWNER_EMAIL) ||
    !ACCESS_TEAM ||
    !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(ACCESS_TEAM)
  )
    return false;
  const { origin, protocol } = new URL(request.url);
  const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!assertion || protocol !== 'https:' || origin !== TU_ORIGIN) return false;
  const issuer = 'https://' + ACCESS_TEAM + '.cloudflareaccess.com';
  try {
    const { payload } = await jwtVerify(assertion, resolver(issuer), {
      issuer,
      audience: ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub', 'email'],
    });
    return (
      typeof payload.email === 'string' && payload.email.toLowerCase() === OWNER_EMAIL.toLowerCase()
    );
  } catch {
    return false;
  }
}

export function upstream(request) {
  const headers = new Headers(request.headers);
  for (const key of [...headers.keys()]) {
    if (/^(cf-access-|x-forwarded-|forwarded$|authorization$)/i.test(key)) headers.delete(key);
  }
  const cookies = (request.headers.get('cookie') || '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => /^(esurat_session|esurat_csrf)=/.test(c));
  if (cookies.length) headers.set('cookie', cookies.join('; '));
  else headers.delete('cookie');
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) headers.set('x-forwarded-for', ip);
  headers.set('x-forwarded-proto', 'https');
  return new Request(request, { headers });
}
