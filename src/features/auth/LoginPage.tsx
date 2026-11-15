import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LockKeyhole, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';

export type SignInOutcome = { ok: true } | { ok: false; message: string };

export function LoginPage({
  onSignIn,
}: {
  onSignIn: (email: string, password: string) => Promise<SignInOutcome>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your email and password.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const outcome = await onSignIn(trimmedEmail, password);
      if (!outcome.ok) {
        setError(outcome.message);
        setPassword('');
      }
    } catch {
      setError('Could not reach Supabase. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-ink-950 p-10 text-white lg:flex">
        <div className="relative flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[15px] font-semibold tracking-tight text-ink-950">
            V
          </div>
          <div className="leading-tight">
            <p className="text-[13px] font-semibold tracking-[-0.01em]">Chadha INC</p>
            <p className="text-[13px] text-slate-500">
              Components ERP
            </p>
          </div>
        </div>

        <div className="relative max-w-sm">
          <p className="text-[13px] font-semibold text-slate-500">
            Workspace access
          </p>
          <h2 className="mt-3 text-[30px] font-semibold leading-[1.15] tracking-[-0.025em]">
            Stock, purchasing and dispatch in one ledger.
          </h2>
          <p className="mt-3 text-[13px] leading-relaxed text-slate-500">
            Every receipt, transfer and dispatch is recorded as an append-only movement, so the
            balance always has a trail.
          </p>
        </div>

        <div className="relative space-y-2 text-[13px] text-slate-500">
          <p>Fictional Indian automotive parts trading and export business.</p>
          <p className="text-slate-500">Prototype · sample data only</p>
        </div>

        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full border border-white/5"
          aria-hidden
        />
      </aside>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-900 text-[15px] font-semibold text-white">
              V
            </div>
            <div className="leading-tight">
              <p className="text-[13px] font-semibold text-slate-900">Chadha INC</p>
              <p className="text-[13px] text-slate-500">
                Components ERP
              </p>
            </div>
          </div>

          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
            <LockKeyhole className="h-4 w-4" strokeWidth={1.9} />
          </div>
          <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            Sign in
          </h1>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
            Use your Supabase account to open the workspace.
          </p>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
                placeholder="you@company.com"
              />
            </Field>

            <Field label="Password" htmlFor="password">
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-10"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  aria-invalid={error ? true : undefined}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-slate-500 transition-colors hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-800"
              >
                {error}
              </p>
            ) : null}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-6 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
            <p className="text-[13px] font-semibold text-slate-500">
              Accounts
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
              Users are managed in Supabase Auth. Create or confirm a user under
              <span className="font-medium text-slate-800"> Authentication → Users</span> in your
              Supabase project, then sign in with that email and password.
            </p>
          </div>

          <p className="mt-4 flex items-start gap-1.5 text-[13px] leading-relaxed text-slate-500">
            <ShieldAlert className="mt-px h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>
              The session is stored by Supabase in this browser and refreshed automatically. Access
              to data is enforced by row level security, not by this screen.
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
