import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { DataAdapter } from '@/data/adapter';

interface AppDataValue {
  db: DataAdapter;
  mode: 'local' | 'supabase';
  /** Bumped after every successful mutation so all screens refetch. */
  version: number;
  refresh: () => void;
}

const AppDataContext = createContext<AppDataValue | null>(null);

export function AppDataProvider({ db, children }: { db: DataAdapter; children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((current) => current + 1), []);
  const value = useMemo(
    () => ({ db, mode: db.mode, version, refresh }),
    [db, version, refresh],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataValue {
  const context = useContext(AppDataContext);
  if (!context) throw new Error('useAppData must be used inside AppDataProvider');
  return context;
}
