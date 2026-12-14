import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * 自托管权限上下文：替代 @lark-apaas/client-toolkit/auth（内部 CASL + auth-sdk）。
 * 当前后端只有单一管理员角色，权限点在服务端兼容层统一放开为 manage/all，
 * 前端只需保证「登录后不误报无权限」，因此这里按登录态放行。
 * 后续要做多角色，把 roles 换成真实权限点即可，调用方无需改动。
 */

interface Ability {
  can: (action: string, subject: string) => boolean;
}

interface AuthState {
  ability: Ability;
  isLoading: boolean;
  user: { id: string; name: string; roles: string[] } | null;
}

const allowAll: Ability = { can: () => true };

const AuthContext = createContext<AuthState>({
  ability: allowAll,
  isLoading: false,
  user: null,
});

export const useAuth = (): AuthState => useContext(AuthContext);

export const Can: React.FC<{
  action?: string;
  subject?: string;
  children: React.ReactNode;
}> = ({ children }) => <>{children}</>;

export const CanRole: React.FC<{ role?: string; children: React.ReactNode }> = ({ children }) => (
  <>{children}</>
);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthState['user']>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        setUser(d?.user ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setIsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<AuthState>(() => ({ ability: allowAll, isLoading, user }), [isLoading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;