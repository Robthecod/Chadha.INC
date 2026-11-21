import { useCallback, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { AlertTriangle, Database, Loader2, RefreshCw } from 'lucide-react';
import { createAdapter } from '@/data/db';
import { resetLocalDemo } from '@/data/local/localAdapter';
import { isSupabaseConfigured, supabase } from '@/data/supabase/client';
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
import { LoginPage, type SignInOutcome } from '@/features/auth/LoginPage';
import { HeroSplash } from '@/features/splash/SplashClient';

type InitState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

/**
 * `loading` means Supabase is still restoring a persisted session from the
 * browser. Local workspace mode is always ready because there is no auth backend.
 */
type AuthState = { status: 'loading' } | { status: 'ready'; session: Session | null };

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Incorrect email or password.';
  if (lower.includes('email not confirmed')) {
    return 'This email has not been confirmed yet. Confirm the user in Supabase Auth, then try again.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Too many sign-in attempts. Wait a moment and try again.';
  }
  return message;
}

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
  const [auth, setAuth] = useState<AuthState>(() =>
    isSupabaseConfigured ? { status: 'loading' } : { status: 'ready', session: null },
  );
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<InitState>({ status: 'loading' });
  const [splashDone, setSplashDone] = useState(false);

  // Restore the persisted Supabase session and keep it in sync with sign-in,
  // sign-out, token refresh and cross-tab auth changes.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setAuth({ status: 'ready', session });
    });

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setAuth({ status: 'ready', session: data.session });
      })
      .catch(() => {
        if (active) setAuth({ status: 'ready', session: null });
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const session = auth.status === 'ready' ? auth.session : null;
  const userId = session?.user.id ?? null;

  // Do not touch the cloud database until a session exists: with RLS enabled an
  // anonymous request would fail. Re-run when the signed-in user changes.
  useEffect(() => {
    if (auth.status === 'loading') return;
    if (isSupabaseConfigured && !userId) return;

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
  }, [adapter, attempt, auth.status, userId]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  const resetDemo = useCallback(async () => {
    try {
      await resetLocalDemo(window.localStorage);
      setAttempt((current) => current + 1);
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  const handleSignIn = useCallback(
    async (email: string, password: string): Promise<SignInOutcome> => {
      if (!supabase) return { ok: false, message: 'Supabase is not configured.' };

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { ok: false, message: friendlyAuthError(error.message) };
      }
      if (data.session) setAuth({ status: 'ready', session: data.session });
      return { ok: true };
    },
    [],
  );

  const handleSignOut = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      // The server may be unreachable; still drop the local session so the
      // workspace does not remain open on this device.
      await supabase.auth.signOut({ scope: 'local' });
    }
    setAuth({ status: 'ready', session: null });
    window.location.hash = '#/';
  }, []);

  if (auth.status === 'loading') {
    return (
      <StartupScreen label="Restoring your Supabase session…" hint="Supabase cloud" />
    );
  }

  if (isSupabaseConfigured && !session) {
    return <LoginPage onSignIn={handleSignIn} />;
  }

  if (state.status === 'loading') {
    return (
      <StartupScreen
        label="Opening the workspace…"
        hint={adapter.mode === 'local' ? 'Local workspace' : 'Supabase cloud'}
      />
    );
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
            {adapter.mode === 'local' ? (
              <Button variant="secondary" icon={<Database className="h-3.5 w-3.5" />} onClick={resetDemo}>
                Reset demo data
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => void handleSignOut()}>
                Sign out
              </Button>
            )}
          </div>

          {adapter.mode === 'local' ? (
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-800">
              Resetting rebuilds the fictional sample data. Any products, transactions or documents
              you added to this workspace will be removed.
            </p>
          ) : (
            <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] leading-relaxed text-slate-600">
              Check <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in{' '}
              <code className="font-mono">.env.local</code>, confirm the migrations were applied and
              the signed-in user has a <code className="font-mono">profiles</code> row, then reload
              the page.
            </p>
          )}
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
            <AppShell
              onSignOut={isSupabaseConfigured ? handleSignOut : undefined}
              userEmail={session?.user.email ?? null}
            >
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
