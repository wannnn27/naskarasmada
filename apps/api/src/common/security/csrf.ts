import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function signature(secret: string, session: unknown, nonce: string): string {
  return createHmac('sha256', secret)
    .update('sipena:csrf:v1:')
    .update(nonce)
    .update(':')
    .update(typeof session === 'string' ? session : '')
    .digest('hex');
}

export function issueCsrf(secret: string, session: unknown): string {
  const nonce = randomBytes(16).toString('hex');
  return nonce + signature(secret, session, nonce);
}

export function validCsrf(secret: string, session: unknown, token: unknown): token is string {
  if (typeof token !== 'string' || !/^[a-f0-9]{96}$/.test(token)) return false;
  const expected = signature(secret, session, token.slice(0, 32));
  return timingSafeEqual(Buffer.from(expected), Buffer.from(token.slice(32)));
}
