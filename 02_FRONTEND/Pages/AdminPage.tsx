import React, { Suspense, lazy } from 'react';

const AdminDashboard = lazy(() =>
  import('../Admin/Dashboard/AdminDashboard.tsx').then((m) => ({ default: m.AdminDashboard }))
);

interface AdminPageProps {
  onExitAdmin: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({ onExitAdmin }) => {
  return (
    <div className="jt-admin-page">
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl px-4 py-12">
            <div className="jt-skeleton h-56 w-full" />
          </div>
        }
      >
        <AdminDashboard onExitAdmin={onExitAdmin} />
      </Suspense>
    </div>
  );
};
