import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthUserDTO } from '@shared/types';
import { ApiError, apiFetch } from '@/lib/api';

export interface RegisterPesertaPayload {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: AuthUserDTO | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUserDTO>;
  loginPeserta: (email: string, password: string) => Promise<AuthUserDTO>;
  registerPeserta: (payload: RegisterPesertaPayload) => Promise<AuthUserDTO>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<AuthUserDTO | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchCurrentUser = useCallback(async (): Promise<AuthUserDTO | null> => {
    try {
      const me = await apiFetch<AuthUserDTO>('/api/auth/me', { method: 'GET' });
      return me;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        return null;
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchCurrentUser()
      .then((me) => {
        if (!cancelled) {
          setUser(me);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchCurrentUser]);

  const refreshMe = useCallback(async () => {
    const me = await fetchCurrentUser();
    setUser(me);
    return me;
  }, [fetchCurrentUser]);

  const login = useCallback(async (username: string, password: string) => {
    const loggedInUser = await apiFetch<AuthUserDTO>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const loginPeserta = useCallback(async (email: string, password: string) => {
    const loggedInUser = await apiFetch<AuthUserDTO>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const registerPeserta = useCallback(async (payload: RegisterPesertaPayload) => {
    const createdUser = await apiFetch<AuthUserDTO>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setUser(createdUser);
    return createdUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session state even if logout request fails
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login,
      loginPeserta,
      registerPeserta,
      logout,
      refreshMe,
    }),
    [user, loading, login, loginPeserta, registerPeserta, logout, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
