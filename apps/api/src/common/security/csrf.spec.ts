import { randomBytes } from 'node:crypto';
import { issueCsrf, validCsrf } from './csrf';

describe('CSRF', () => {
  const secret = randomBytes(32).toString('hex');
  it('mengikat token ke sesi dan merotasinya setelah login', () => {
    const anonymous = issueCsrf(secret, undefined);
    const token = issueCsrf(secret, 'session-a');
    expect(validCsrf(secret, undefined, anonymous)).toBe(true);
    expect(validCsrf(secret, 'session-a', anonymous)).toBe(false);
    expect(validCsrf(secret, 'session-a', token)).toBe(true);
    expect(validCsrf(secret, 'session-b', token)).toBe(false);
    expect(validCsrf(secret, 'session-a', '0'.repeat(96))).toBe(false);
    expect(validCsrf(secret, 'session-a', {})).toBe(false);
  });
});
