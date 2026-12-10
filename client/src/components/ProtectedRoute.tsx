import React from 'react';
import { useAuth } from '@lark-apaas/client-toolkit/auth';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Button } from '@client/src/components/ui/button';
import { ShieldAlert } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  action?: string;
  subject?: string;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  action = 'read',
  subject = 'Overview',
}) => {
  const { ability, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="h-10 w-40 rounded-md" />
          <Skeleton className="h-3 w-28 rounded" />
        </div>
      </div>
    );
  }

  if (!ability.can(action, subject)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
          <ShieldAlert className="h-8 w-8 text-muted-foreground" />
        </div>
        <div className="text-center">
          <div className="text-xl font-semibold tracking-tight text-foreground">
            无访问权限
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            当前账号没有权限访问此页面，请联系管理员分配角色后重试
          </div>
        </div>
        <Button onClick={() => window.location.reload()}>刷新重试</Button>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;
