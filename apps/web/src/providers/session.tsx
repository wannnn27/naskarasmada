import { cloudDemo } from '@/lib/cloud-demo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { ApiError, ensureCsrf, request, setSessionCsrf } from '@/lib/api';
import type { SessionUser } from '@/lib/types';

interface SessionContextValue {
  user: SessionUser | null;
  loading: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  setUser: (user: SessionUser | null) => void;
  logout: () => Promise<void>;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

async function fetchSession(): Promise<SessionUser | null> {
  try {
    return await request<SessionUser>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ['session'],
    initialData:
      cloudDemo && sessionStorage.getItem('sipena-demo-admin') === '1'
        ? {
            id: 'demo',
            username: 'admin.demo',
            role: 'ADMIN' as const,
            mustChangePassword: false,
          }
        : undefined,
    enabled: import.meta.env.MODE !== 'preview',
    queryFn: fetchSession,
    retry: false,
    staleTime: 60_000,
  });

  React.useEffect(() => {
    if (cloudDemo || import.meta.env.MODE !== 'preview') void ensureCsrf().catch(() => undefined);
  }, []);

  const setUser = React.useCallback(
    (user: SessionUser | null) => {
      if (cloudDemo) {
        if (user) sessionStorage.setItem('sipena-demo-admin', '1');
        else sessionStorage.removeItem('sipena-demo-admin');
      }
      queryClient.setQueryData(['session'], user);
      if (!user) {
        setSessionCsrf(null);
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== 'session',
        });
        queryClient.getMutationCache().clear();
      }
    },
    [queryClient],
  );

  React.useEffect(() => {
    function expire() {
      if (!queryClient.getQueryData(['session'])) return;
      setUser(null);
    }
    window.addEventListener('sipena:unauthorized', expire);
    return () => window.removeEventListener('sipena:unauthorized', expire);
  }, [queryClient, setUser]);

  const refresh = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['session'] });
  }, [queryClient]);

  const logout = React.useCallback(async () => {
    if (import.meta.env.MODE === 'preview') {
      setUser(null);
      return;
    }
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      await ensureCsrf(true).catch(() => undefined);
    }
  }, [setUser]);

  const user = session.data ?? null;

  const value = React.useMemo<SessionContextValue>(
    () => ({
      user,
      loading: session.isLoading,
      isStaff: user?.role === 'ADMIN' || user?.role === 'OPERATOR',
      isAdmin: user?.role === 'ADMIN',
      refresh,
      setUser,
      logout,
    }),
    [user, session.isLoading, refresh, setUser, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession harus dipakai di dalam SessionProvider');
  return context;
}
