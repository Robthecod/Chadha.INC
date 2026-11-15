import { BusinessError } from '@/lib/errors';

/**
 * The dev server mirrors local workspace state to data/local-state.json. This
 * keeps real catalogue data in the project folder instead of only in one
 * browser profile. Set this key to "1" (the UI test does) to force the
 * localStorage-only path.
 */
export const DISABLE_FILE_STORE_KEY = 'vertex-erp:disable-file-store';

const ENDPOINT = '/__local-data/state';
const SAVE_ERROR =
  'The workspace could not be saved to data/local-state.json. Check that the Vite dev server is running and the project folder is writable.';

export interface RemoteStateStore {
  load(): Promise<string | null>;
  save(raw: string): Promise<void>;
  clear(): Promise<void>;
}

/**
 * Returns a file-store client when the workspace is open in a browser. The
 * endpoint exists only while the Vite dev/preview server is serving the app;
 * on a static host the client disables itself and localStorage remains the
 * storage backend.
 */
export function createDevFileStore(): RemoteStateStore | null {
  if (typeof window === 'undefined') return null;

  try {
    if (window.localStorage.getItem(DISABLE_FILE_STORE_KEY) === '1') return null;
  } catch {
    return null;
  }

  let available: boolean | null = null;

  return {
    async load(): Promise<string | null> {
      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          cache: 'no-store',
          headers: { accept: 'application/json' },
        });
      } catch {
        available = false;
        return null;
      }

      const contentType = response.headers.get('content-type') ?? '';

      if (response.status === 404) {
        available = true;
        return null;
      }

      if (!response.ok) {
        throw new BusinessError(
          `The workspace file could not be read (${response.status}).`,
          'LOCAL_FILE_READ_FAILED',
        );
      }

      // A static host answers unknown paths with index.html. In that case the
      // file endpoint is not available, so fall back to browser storage.
      if (!contentType.includes('application/json')) {
        available = false;
        return null;
      }

      available = true;
      return response.text();
    },

    async save(raw: string): Promise<void> {
      if (available === false) return;

      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: raw,
        });
      } catch {
        throw new BusinessError(SAVE_ERROR, 'LOCAL_FILE_WRITE_FAILED');
      }

      if (response.status === 404 || response.status === 405) {
        available = false;
        return;
      }

      if (!response.ok) {
        throw new BusinessError(SAVE_ERROR, 'LOCAL_FILE_WRITE_FAILED');
      }

      available = true;
    },

    async clear(): Promise<void> {
      if (available === false) return;

      let response: Response;
      try {
        response = await fetch(ENDPOINT, { method: 'DELETE' });
      } catch {
        throw new BusinessError(
          'The workspace file could not be cleared. Check that the Vite dev server is running.',
          'LOCAL_FILE_WRITE_FAILED',
        );
      }

      if (response.status === 404 || response.status === 405) {
        available = false;
        return;
      }

      if (!response.ok) {
        throw new BusinessError(
          'The workspace file could not be cleared. Check that the Vite dev server is running.',
          'LOCAL_FILE_WRITE_FAILED',
        );
      }
    },
  };
}
