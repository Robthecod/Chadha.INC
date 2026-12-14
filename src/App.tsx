import { useCallback, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AlertTriangle, Database, Loader2, RefreshCw } from 'lucide-react';
import { createAdapter } from '@/data/db';
import { resetLocalDemo } from '@/data/local/localAdapter';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/components/ui/Button';
import { ToastProvider } from '@/components/ui/Toast';
import { AppShell } from '@/components/layout/AppShell';
import { AppDataProvider } from '@/state/AppDataContext';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { NewTransactionPage } from '@/features/transactions/NewTransactionPage';
import { TransactionDetailPage } from '@/features/transactions/TransactionDetailPage';
import { SearchPage } from '@/features/search/SearchPage';
import { SuppliersPage } from '@/features/partners/SuppliersPage';
import { BuyersPage } from '@/features/partners/BuyersPage';
import { DocumentsPage } from '@/features/documents/DocumentsPage';
import { OrdersPage } from '@/features/orders/OrdersPage';
import { BillingPage } from '@/features/billing/BillingPage';
import { CataloguePage } from '@/features/products/catalogue/CataloguePage';
import { DataManagementPage } from '@/features/data/DataManagementPage';
import { HeroSplash } from '@/features/splash/SplashClient';

type InitState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

function StartupScreen({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-ink-900 text-[17px] font-semibold text-white">
        V
      </div>
      <div className="flex items-center gap-2 text-[13px] text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        {label}
      </div>
      <p className="text-[13px] text-slate-500">{hint}</p>
    </div>
  );
}

export default function App() {
  const [adapter] = useState(() => createAdapter());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<InitState>({ status: 'loading' });
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });

    adapter
      .init()
      .then(() => {
        if (!cancelled) setState({ status: 'ready' });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [adapter, attempt]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  const resetDemo = useCallback(async () => {
    try {
      await resetLocalDemo(window.localStorage);
      setAttempt((current) => current + 1);
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  if (state.status === 'loading') {
    return <StartupScreen label="Opening the workspace…" hint="Local workspace" />;
  }

  if (state.status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="surface w-full max-w-lg p-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 bg-rose-50">
            <AlertTriangle className="h-5 w-5 text-rose-600" />
          </div>
          <h1 className="mt-4 text-[16px] font-semibold text-slate-900">
            The workspace could not be opened
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">{state.message}</p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={retry}>
              Try again
            </Button>
            <Button variant="secondary" icon={<Database className="h-3.5 w-3.5" />} onClick={resetDemo}>
              Reset demo data
            </Button>
          </div>

          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-800">
            Resetting rebuilds the fictional sample data. Any products, transactions or documents
            you added to this workspace will be removed.
          </p>
        </div>
      </div>
    );
  }

  return (
    <AppDataProvider db={adapter}>
      <ToastProvider>
        <HashRouter>
          <HeroSplash onReady={() => setSplashDone(true)} />
          {splashDone ? (
            <AppShell>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/products/catalogue" element={<CataloguePage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/transactions" element={<TransactionsPage />} />
                <Route path="/sales" element={<TransactionsPage lockedType="sale" />} />
                <Route path="/sales-orders" element={<OrdersPage kind="sales" />} />
                <Route path="/purchase-orders" element={<OrdersPage kind="purchase" />} />
                <Route path="/billing" element={<BillingPage />} />
                <Route path="/transactions/new" element={<NewTransactionPage />} />
                <Route path="/transactions/:id" element={<TransactionDetailPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/suppliers" element={<SuppliersPage />} />
                <Route path="/buyers" element={<BuyersPage />} />
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/data" element={<DataManagementPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          ) : null}
        </HashRouter>
      </ToastProvider>
    </AppDataProvider>
  );
}
