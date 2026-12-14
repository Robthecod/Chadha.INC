import type { DataAdapter } from './adapter';
import { createLocalAdapter } from './local/localAdapter';
import { createDevFileStore } from './local/fileStore';

/**
 * Single place where the persistence strategy is decided.
 *
 * The workspace on this computer is the only storage path. Business data lives
 * in one folder so it can be moved to another computer as a whole.
 */
export function createAdapter(): DataAdapter {
  return createLocalAdapter(window.localStorage, createDevFileStore());
}

export const modeLabel = 'Local workspace';
