import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ensureCsrf, setSessionCsrf } from '@/lib/api';
import { SessionProvider, useSession } from './session';

it('membersihkan cache surat dan token lama saat sesi diakhiri setelah ganti password', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(['session'], { id: 'demo', role: 'ADMIN' });
  client.setQueryData(['letter-detail', 'example'], { id: 'example' });
  setSessionCsrf('before');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ csrfToken: 'after' })));
  try {
    const { result } = renderHook(useSession, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <SessionProvider>{children}</SessionProvider>
        </QueryClientProvider>
      ),
    });
    act(() => result.current.setUser(null));
    expect(client.getQueryData(['session'])).toBeNull();
    expect(client.getQueryData(['letter-detail', 'example'])).toBeUndefined();
    expect(await ensureCsrf()).toBe('after');
  } finally {
    setSessionCsrf(null);
    vi.unstubAllGlobals();
    client.clear();
  }
});
