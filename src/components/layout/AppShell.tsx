import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  Cloud,
  ClipboardList,
  Database,
  FolderOpen,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  ReceiptText,
  ScanSearch,
  Search,
  Settings as SettingsIcon,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppData } from '@/state/AppDataContext';

const navigation = [
  {
    label: 'Operations',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
      { to: '/sales', label: 'Sales', icon: Receipt },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/sales-orders', label: 'Sales Orders', icon: ClipboardList },
      { to: '/purchase-orders', label: 'Purchase Orders', icon: ShoppingCart },
      { to: '/billing', label: 'Billing', icon: ReceiptText },
      { to: '/search', label: 'Transaction Search', icon: ScanSearch },
    ],
  },
  {
    label: 'Partners',
    items: [
      { to: '/companies', label: 'Companies', icon: Building2 },
      { to: '/suppliers', label: 'Suppliers', icon: Truck },
      { to: '/buyers', label: 'Buyers', icon: Handshake },
    ],
  },
  {
    label: 'Records',
    items: [
      { to: '/documents', label: 'Documents', icon: FolderOpen },
      { to: '/data', label: 'Backup & data', icon: Database },
    ],
  },
  {
    label: 'System',
    items: [{ to: '/settings', label: 'Settings', icon: SettingsIcon }],
  },
];

function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      className={cn('h-7 w-7 text-accent-700', className)}
    >
      <path
        d="M16 3.5 27 9.8v12.4L16 28.5 5 22.2V9.8L16 3.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M10 12.5h12M10 19.5h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark />
      <div className="leading-tight">
        <p className="text-[14px] font-semibold tracking-[-0.01em] text-slate-900">Chadha INC</p>
        {!compact ? <p className="mt-0.5 text-[13px] text-slate-500">Components ERP</p> : null}
      </div>
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Workspace">
      {navigation.map((group, index) => (
        <div key={group.label} className={index > 0 ? 'mt-5' : undefined}>
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">{group.label}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'relative flex h-[38px] items-center gap-2.5 rounded-xl px-3 text-[14px] transition-all duration-150',
                        isActive
                          ? 'bg-slate-100 font-semibold text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:translate-x-0.5 hover:bg-slate-50 hover:text-slate-900',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cn(
                            'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition-colors',
                            isActive ? 'bg-ink-900' : 'bg-transparent',
                          )}
                          aria-hidden
                        />
                        <Icon
                          className={cn('h-4 w-4 shrink-0', isActive ? 'text-slate-900' : 'text-slate-500')}
                          strokeWidth={1.7}
                        />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function WorkspaceFooter({
  onSignOut,
  userEmail,
}: {
  onSignOut?: () => void;
  userEmail: string | null;
}) {
  const { mode } = useAppData();
  const local = mode === 'local';

  return (
    <div className="border-t border-slate-100 px-4 py-3.5">
      <div className="flex items-center gap-2">
        {local ? (
          <Database className="h-3.5 w-3.5 text-accent-700" strokeWidth={1.8} />
        ) : (
          <Cloud className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.8} />
        )}
        <p className="text-[13px] font-medium text-slate-800">
          {local ? 'Local workspace' : 'Cloud workspace'}
        </p>
      </div>
      <p className="mt-1 text-[13px] leading-4 text-slate-500">
        {local ? 'Saved on this computer. Not cloud storage.' : 'Connected to Supabase.'}
      </p>
      {!local && onSignOut ? (
        <>
          {userEmail ? (
            <p className="mt-2 truncate text-[13px] text-slate-500" title={userEmail}>
              {userEmail}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onSignOut}
            className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white/60 px-2.5 text-[13px] font-medium text-slate-700 transition-colors hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/30"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} />
            Sign out
          </button>
        </>
      ) : null}
    </div>
  );
}

function WorkspaceStatus() {
  const { mode } = useAppData();
  const local = mode === 'local';

  return (
    <div className="flex items-center gap-2 text-[13px] text-slate-600">
      <span
        className={cn('h-1.5 w-1.5 rounded-full', local ? 'bg-accent-600' : 'bg-emerald-600')}
        aria-hidden
      />
      {local ? 'Local workspace' : 'Cloud workspace'}
    </div>
  );
}

export function AppShell({
  children,
  onSignOut,
  userEmail,
}: {
  children: ReactNode;
  onSignOut?: () => void;
  userEmail?: string | null;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#eef1f2]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col p-3 lg:flex">
        <div className="flex h-full flex-col overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-card">
          <div className="flex h-[68px] shrink-0 items-center px-5">
            <Link to="/" aria-label="Chadha INC dashboard">
              <Brand />
            </Link>
          </div>
          <Navigation />
          <WorkspaceFooter onSignOut={onSignOut} userEmail={userEmail ?? null} />
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-ink-950/30"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div className="relative flex h-full w-[280px] flex-col overflow-hidden rounded-r-[26px] border-r border-slate-200 bg-white shadow-pop">
            <div className="flex h-16 items-center justify-between px-5">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/70"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Navigation onNavigate={() => setMobileOpen(false)} />
            <WorkspaceFooter onSignOut={onSignOut} userEmail={userEmail ?? null} />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-[244px]">
        <header className="sticky top-0 z-20 flex h-12 items-center bg-[#eef1f2] px-4 lg:relative lg:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-700 hover:bg-slate-200/70 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2 lg:hidden">
            <BrandMark className="h-6 w-6" />
            <p className="text-[14px] font-semibold text-slate-900">Chadha INC</p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/search')}
            className="hidden h-8 w-[480px] absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-md border border-slate-300 bg-white/65 px-3 text-left text-[13px] text-slate-500 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/25 lg:flex"
            aria-label="Search parts, codes and references"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.8} />
            Search parts, codes and references
          </button>

          <div className="ml-auto flex items-center gap-4">
            <WorkspaceStatus />
          </div>
        </header>

        <main className="min-h-[calc(100vh-56px)] border-slate-200 bg-white px-4 py-5 sm:px-6 lg:mr-2 lg:mb-2 lg:rounded-2xl lg:border lg:px-6 lg:py-6">
          <div className="mx-auto w-full max-w-[1360px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
