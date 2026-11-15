import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { useAppData } from '@/state/AppDataContext';

interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Loads data whenever its declared dependencies change or the app-wide refresh
 * version increments after a mutation.
 */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]): AsyncState<T> & {
  reload: () => void;
} {
  const { version } = useAppData();
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: true, error: null });
  const [localVersion, setLocalVersion] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true, error: null }));

    loaderRef
      .current()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ data: null, loading: false, error: errorMessage(error) });
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, localVersion]);

  const reload = useCallback(() => setLocalVersion((current) => current + 1), []);

  return { ...state, reload };
}
