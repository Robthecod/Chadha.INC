export function cn(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(' ');
}

/** Crypto-backed UUID so ids are stable and unique in both modes. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Deterministic UUID from a string key. Used only for sample-data ids so the
 * local demo and the generated SQL seed reference the same entities.
 * Not a security primitive.
 */
export function stableUuid(key: string): string {
  const chunk = (salt: string): string => {
    let hash = 0x811c9dc5;
    const input = `${salt}:${key}`;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  };

  const raw = chunk('a') + chunk('b') + chunk('c') + chunk('d');
  const withVersion =
    raw.slice(0, 12) + '4' + raw.slice(13, 16) + '8' + raw.slice(17);

  return [
    withVersion.slice(0, 8),
    withVersion.slice(8, 12),
    withVersion.slice(12, 16),
    withVersion.slice(16, 20),
    withVersion.slice(20, 32),
  ].join('-');
}

/** Today's date in local time as YYYY-MM-DD (no UTC drift). */
export function todayIsoDate(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function sortBy<T>(rows: T[], key: (row: T) => number | string, dir: 'asc' | 'desc' = 'asc'): T[] {
  return [...rows].sort((a, b) => {
    const av = key(a);
    const bv = key(b);
    if (typeof av === 'number' && typeof bv === 'number') {
      return dir === 'asc' ? av - bv : bv - av;
    }
    const cmp = String(av).localeCompare(String(bv), 'en', { numeric: true });
    return dir === 'asc' ? cmp : -cmp;
  });
}
