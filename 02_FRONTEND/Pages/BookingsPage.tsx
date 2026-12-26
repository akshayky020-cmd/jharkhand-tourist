import React, { Suspense, lazy } from 'react';

const CustomerAccountView = lazy(() =>
  import('../Components/CustomerAccountView.tsx').then((m) => ({ default: m.CustomerAccountView }))
);

interface BookingsPageProps {
  onOpenSupport: () => void;
}

export const BookingsPage: React.FC<BookingsPageProps> = ({ onOpenSupport }) => {
  return (
    <section className="jt-container max-w-6xl py-6 sm:py-8">
      <Suspense
        fallback={
          <div className="jt-skeleton h-64 w-full" />
        }
      >
        <CustomerAccountView onOpenSupport={onOpenSupport} />
      </Suspense>
    </section>
  );
};
