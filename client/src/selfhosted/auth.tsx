import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * 自托管权限上下文：替代 @lark-apaas/client-toolkit/auth（内部 CASL + auth-sdk）。
 *
 * 启动时从 /api/auth/me 拉取当前账号的真实角色与权限点：
 * - owner：permissions=['*']，全部放行；
 * - 其余角色：按权限点集合 `action:subject` 判定，无权则菜单隐藏、页面拦截。
 */

interface PermissionPoint {
  action: string;
  subject: string;
  [key: string]: unknown;
}

interface Ability {
  can: (action: string, subject: string) => boolean;
}

interface AuthState {
  ability: Ability;
  isLoading: boolean;
  user: { id: string; name: string; roles: string[] } | null;
  roles: string[];
  permissions: string[];
  points: PermissionPoint[];
}

const AuthContext = createContext<AuthState>({
  ability: { can: () => false },
  isLoading: true,
  user: null,
  roles: [],
  permissions: [],
  points: [],
});

export const useAuth = (): AuthState => useContext(AuthContext);

/** 菜单 / 按钮级权限包裹：无权限时不渲染子项（隐藏菜单入口） */
export const Can: React.FC<{
  action?: string;
  subject?: string;
  children: React.ReactNode;
}> = ({ action = 'read', subject, children }) => {
  const { ability } = useAuth();
  if (!subject) return <>{children}</>;
  if (!ability.can(action, subject)) return null;
  return <>{children}</>;
};

export const CanRole: React.FC<{ role?: string; children: React.ReactNode }> = ({
  role,
  children,
}) => {
  const { roles } = useAuth();
  if (role && !roles.includes(role)) return null;
  return <>{children}</>;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthState['user']>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [points, setPoints] = useState<PermissionPoint[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        const u = d?.user ?? null;
        setUser(u ? { id: u.id, name: u.name, roles: u.roles ?? [] } : null);
        setRoles(u?.roles ?? []);
        setPermissions(u?.permissions ?? []);
        setPoints(u?.points ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setIsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const ability = useMemo<Ability>(() => {
    const hasWildcard = permissions.includes('*');
    return {
      can: (action: string, subject: string) => {
        if (hasWildcard) return true;
        return points.some((p) => p.action === action && p.subject === subject);
      },
    };
  }, [permissions, points]);

  const value = useMemo<AuthState>(
    () => ({ ability, isLoading, user, roles, permissions, points }),
    [ability, isLoading, user, roles, permissions, points],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
