import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, clearSession, readSession, setAccessTokenReader, setUnauthorizedHandler, writeSession } from "@/lib/api";
import type { PublicUser, Session } from "@/lib/types";

type AuthContextValue = {
  session: Session | null;
  user: PublicUser | null;
  isLoading: boolean;
  error: Error | null;
  login: (input: { email: string; password: string }) => Promise<PublicUser>;
  register: (input: { email: string; password: string; firstName: string; lastName: string }) => Promise<PublicUser>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => readSession());

  useEffect(() => {
    setAccessTokenReader(() => session?.accessToken ?? null);
  }, [session]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      setSession(null);
      queryClient.clear();
    });
  }, [queryClient]);

  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api.me(),
    enabled: Boolean(session),
    retry: false,
  });

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: me.data ?? null,
      isLoading: Boolean(session) && me.isLoading,
      error: me.error instanceof Error ? me.error : null,
      async login(input) {
        const result = await api.login(input);
        const next = { accessToken: result.accessToken, expiresAt: result.expiresAt };
        writeSession(next);
        setSession(next);
        queryClient.setQueryData(["me"], result.user);
        return result.user;
      },
      async register(input) {
        const result = await api.register(input);
        const next = { accessToken: result.accessToken, expiresAt: result.expiresAt };
        writeSession(next);
        setSession(next);
        queryClient.setQueryData(["me"], result.user);
        return result.user;
      },
      async logout() {
        try {
          if (session) {
            await api.logout();
          }
        } finally {
          clearSession();
          setSession(null);
          queryClient.clear();
        }
      },
    }),
    [me.data, me.error, me.isLoading, queryClient, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return value;
}
