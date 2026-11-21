/**
 * A business-rule failure that is safe to show to the user, as opposed to an
 * unexpected infrastructure error.
 */
export class BusinessError extends Error {
  readonly code: string;

  constructor(message: string, code = 'BUSINESS_RULE') {
    super(message);
    this.name = 'BusinessError';
    this.code = code;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof BusinessError) return error.message;
  if (error instanceof Error) {
    // PostgREST raises business errors with the message intact.
    return error.message;
  }
  if (typeof error === 'string') return error;
  return 'Something went wrong. No changes were saved.';
}

/** Normalises an identifier / code for exact matching. */
export function normalizeCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

/** Codes compared without separators, used only for duplicate warnings. */
export function looseCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Search-only comparison key: ignores case, spaces, hyphens and punctuation so
 * "OE-12345", "OE12345" and "OE 12345" all resolve to the same identifier.
 * Stored values are never changed — only the comparison uses this form.
 */
export function normalizeSearch(value: string): string {
  return value.toUpperCase().replace(/[\s\-_./]+/g, '');
}

/** True when the query is an exact normalized match for a stored identifier. */
export function matchesIdentifier(query: string, stored: string): boolean {
  const normalizedQuery = normalizeSearch(query);
  return normalizedQuery.length > 0 && normalizeSearch(stored) === normalizedQuery;
}

