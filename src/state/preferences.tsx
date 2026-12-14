import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ThemeMode = 'light' | 'dark';

export type LandingTab =
  | '/'
  | '/transactions'
  | '/sales'
  | '/products'
  | '/inventory'
  | '/sales-orders'
  | '/purchase-orders'
  | '/settings';

export const LANDING_TABS: { value: LandingTab; label: string }[] = [
  { value: '/', label: 'Dashboard' },
  { value: '/transactions', label: 'Transactions' },
  { value: '/sales', label: 'Sales' },
  { value: '/products', label: 'Products' },
  { value: '/inventory', label: 'Inventory' },
  { value: '/sales-orders', label: 'Sales Orders' },
  { value: '/purchase-orders', label: 'Purchase Orders' },
  { value: '/settings', label: 'Settings' },
];

export type ShortcutActionId =
  | 'add-product'
  | 'add-transaction'
  | 'new-sales-order'
  | 'new-purchase-order'
  | 'search-products'
  | 'open-settings'
  | 'add-row';

export const SHORTCUT_ACTIONS: {
  id: ShortcutActionId;
  label: string;
  description: string;
}[] = [
  { id: 'add-product', label: 'Add new product', description: 'Opens the product form.' },
  { id: 'add-transaction', label: 'Add new transaction', description: 'Opens a new stock transaction.' },
  { id: 'new-sales-order', label: 'Create sales order', description: 'Opens a new sales order.' },
  { id: 'new-purchase-order', label: 'Create purchase order', description: 'Opens a new purchase order.' },
  { id: 'search-products', label: 'Search products', description: 'Jumps to the product list search.' },
  { id: 'open-settings', label: 'Open settings', description: 'Opens this page.' },
  { id: 'add-row', label: 'Add another product row', description: 'Adds a row in any document form.' },
];

/**
 * Alt+Shift is never used by browsers or the operating systems, so these keys
 * do not fight the address bar, tab handling or window shortcuts. The row key
 * uses Ctrl+Enter (Cmd+Enter on a Mac), which no browser claims.
 */
export const DEFAULT_SHORTCUTS: Record<ShortcutActionId, string> = {
  'add-product': 'alt+shift+p',
  'add-transaction': 'alt+shift+t',
  'new-sales-order': 'alt+shift+s',
  'new-purchase-order': 'alt+shift+o',
  'search-products': 'alt+shift+f',
  'open-settings': 'alt+shift+g',
  'add-row': 'mod+enter',
};

/** Keys the browser or the operating system always keeps for itself. */
const RESERVED_COMBOS = new Set([
  'mod+n', 'mod+t', 'mod+w', 'mod+s', 'mod+p', 'mod+f', 'mod+r', 'mod+o', 'mod+q',
  'mod+shift+n', 'mod+shift+t', 'mod+shift+w', 'mod+shift+i', 'mod+shift+j',
  'mod+shift+c', 'mod+shift+p', 'ctrl+shift+i', 'ctrl+shift+j', 'ctrl+shift+c',
  'f5', 'f11', 'f12', 'alt+f4', 'escape', 'tab', 'enter', 'backspace', 'delete',
]);

export type ExportFormat = 'pdf' | 'docx' | 'xlsx';
export type TableDensity = 'comfortable' | 'compact';

export interface Preferences {
  theme: ThemeMode;
  landingTab: LandingTab;
  shortcuts: Record<ShortcutActionId, string>;
  exportFormat: ExportFormat;
  /** Include product photos in generated files when a record has one. */
  exportPhotos: boolean;
  tableDensity: TableDensity;
  confirmDestructive: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  landingTab: '/',
  shortcuts: { ...DEFAULT_SHORTCUTS },
  exportFormat: 'pdf',
  exportPhotos: true,
  tableDensity: 'comfortable',
  confirmDestructive: true,
};

const STORAGE_KEY = 'chadha-inc-erp.preferences.v1';

export const isMacPlatform =
  typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

const MODIFIER_ORDER = ['mod', 'ctrl', 'alt', 'shift', 'meta'];

/** Canonical form: modifiers in a fixed order, then one lower-case key. */
export function normalizeCombo(combo: string): string {
  const parts = combo
    .toLowerCase()
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
  const key = parts.pop() ?? '';
  const modifiers = MODIFIER_ORDER.filter((modifier) => parts.includes(modifier));
  return [...modifiers, key].join('+');
}

/** Reads a key event as the same canonical form used by stored shortcuts. */
export function eventToCombo(event: KeyboardEvent | React.KeyboardEvent): string | null {
  const key = event.key?.toLowerCase();
  if (!key || ['control', 'alt', 'shift', 'meta', 'os'].includes(key)) return null;

  const modifiers: string[] = [];
  if (isMacPlatform) {
    if (event.metaKey) modifiers.push('mod');
    if (event.ctrlKey) modifiers.push('ctrl');
  } else {
    if (event.ctrlKey) modifiers.push('mod');
    if (event.metaKey) modifiers.push('meta');
  }
  if (event.altKey) modifiers.push('alt');
  if (event.shiftKey) modifiers.push('shift');

  const printable = key === ' ' ? 'space' : key;
  return normalizeCombo([...modifiers, printable].join('+'));
}

const LABELS: Record<string, string> = {
  mod: isMacPlatform ? '⌘' : 'Ctrl',
  ctrl: isMacPlatform ? '⌃' : 'Ctrl',
  alt: isMacPlatform ? '⌥' : 'Alt',
  shift: isMacPlatform ? '⇧' : 'Shift',
  meta: isMacPlatform ? '⌘' : 'Win',
  space: 'Space',
};

export function formatShortcut(combo: string): string {
  const parts = normalizeCombo(combo).split('+');
  const key = parts.pop() ?? '';
  const modifiers = parts.map((part) => LABELS[part] ?? part);
  const keyLabel = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
  return [...modifiers, keyLabel].join(isMacPlatform ? '' : '+');
}

/** Why a combination cannot be used, or null when it is free. */
export function shortcutConflict(
  combo: string,
  preferences: Preferences,
  exceptAction?: ShortcutActionId,
): string | null {
  const normalized = normalizeCombo(combo);
  if (!normalized || normalized.endsWith('+')) return 'Press a key with the modifier.';
  if (RESERVED_COMBOS.has(normalized)) {
    return 'That key belongs to the browser or the operating system.';
  }
  const owner = SHORTCUT_ACTIONS.find(
    (action) =>
      action.id !== exceptAction &&
      normalizeCombo(preferences.shortcuts[action.id]) === normalized,
  );
  if (owner) return `Already used by “${owner.label}”.`;
  return null;
}

function readPreferences(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const shortcuts = { ...DEFAULT_SHORTCUTS };
    for (const action of SHORTCUT_ACTIONS) {
      const value = parsed.shortcuts?.[action.id];
      if (typeof value === 'string' && value.trim()) shortcuts[action.id] = normalizeCombo(value);
    }
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      shortcuts,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

interface PreferencesValue {
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  setShortcut: (action: ShortcutActionId, combo: string) => void;
  resetShortcuts: () => void;
  shortcutLabel: (action: ShortcutActionId) => string;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(readPreferences);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // A full or blocked storage must not stop the app from working.
    }
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark');
    document.documentElement.style.colorScheme = preferences.theme;
  }, [preferences]);

  const setPreference = useCallback(
    <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
      setPreferences((current) => ({ ...current, [key]: value }));
    },
    [],
  );

  const setShortcut = useCallback((action: ShortcutActionId, combo: string) => {
    setPreferences((current) => ({
      ...current,
      shortcuts: { ...current.shortcuts, [action]: normalizeCombo(combo) },
    }));
  }, []);

  const resetShortcuts = useCallback(() => {
    setPreferences((current) => ({ ...current, shortcuts: { ...DEFAULT_SHORTCUTS } }));
  }, []);

  const shortcutLabel = useCallback(
    (action: ShortcutActionId) => formatShortcut(preferences.shortcuts[action]),
    [preferences.shortcuts],
  );

  const value = useMemo(
    () => ({ preferences, setPreference, setShortcut, resetShortcuts, shortcutLabel }),
    [preferences, setPreference, setShortcut, resetShortcuts, shortcutLabel],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
}
