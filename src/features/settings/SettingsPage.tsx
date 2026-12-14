import { useEffect, useState } from 'react';
import { Check, Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { PageHeader } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Field, Select, Checkbox } from '@/components/ui/Field';
import { cn } from '@/lib/utils';
import {
  DEFAULT_SHORTCUTS,
  LANDING_TABS,
  SHORTCUT_ACTIONS,
  eventToCombo,
  formatShortcut,
  shortcutConflict,
  usePreferences,
  type ExportFormat,
  type LandingTab,
  type ShortcutActionId,
  type TableDensity,
  type ThemeMode,
} from '@/state/preferences';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="surface p-5">
      <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
      {description ? <p className="mt-1 max-w-[70ch] text-[13px] leading-relaxed text-slate-500">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ThemeCard({
  mode,
  active,
  onSelect,
}: {
  mode: ThemeMode;
  active: boolean;
  onSelect: () => void;
}) {
  const dark = mode === 'dark';
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'focus-ring flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors',
        active ? 'border-accent-500 bg-accent-50' : 'border-slate-200 bg-white hover:border-slate-300',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-md border',
          dark ? 'border-ink-800 bg-ink-900 text-slate-100' : 'border-slate-200 bg-white text-slate-700',
        )}
      >
        {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-900">
          {dark ? 'Dark' : 'Light'}
          {active ? <Check className="h-3.5 w-3.5 text-accent-700" /> : null}
        </span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-slate-500">
          {dark ? 'Comfortable in low light.' : 'The original appearance.'}
        </span>
      </span>
    </button>
  );
}

export function SettingsPage() {
  const { preferences, setPreference, setShortcut, resetShortcuts } = usePreferences();
  const [recording, setRecording] = useState<ShortcutActionId | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        setRecording(null);
        setShortcutError(null);
        return;
      }

      const combo = eventToCombo(event);
      if (!combo) return;

      const conflict = shortcutConflict(combo, preferences, recording);
      if (conflict) {
        setShortcutError(conflict);
        return;
      }

      setShortcut(recording, combo);
      setShortcutError(null);
      setRecording(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording, preferences, setShortcut]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="How the app looks and behaves on this computer. Changes save as you make them."
      />

      <Section
        title="Appearance"
        description="Choose a theme for the screens you work in. Printing and exported documents always use the light style, so a catalogue or invoice never comes out dark."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <ThemeCard mode="light" active={preferences.theme === 'light'} onSelect={() => setPreference('theme', 'light')} />
          <ThemeCard mode="dark" active={preferences.theme === 'dark'} onSelect={() => setPreference('theme', 'dark')} />
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-slate-500">
          <Palette className="h-3.5 w-3.5" /> Applies to tables, dialogs and document previews. Exports are unchanged.
        </p>
      </Section>

      <Section title="Startup" description="Choose the tab that opens when the app starts. Links and reloads keep the page you are on.">
        <div className="max-w-xs">
          <Field label="Default landing tab">
            <Select
              value={preferences.landingTab}
              onChange={(event) => setPreference('landingTab', event.target.value as LandingTab)}
            >
              {LANDING_TABS.map((tab) => (
                <option key={tab.value} value={tab.value}>
                  {tab.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      <Section
        title="Keyboard shortcuts"
        description="Click a shortcut, then press the keys you want. Keys used by the browser or the operating system are refused, and no two actions can share one shortcut."
      >
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {SHORTCUT_ACTIONS.map((action) => {
            const isRecording = recording === action.id;
            return (
              <div key={action.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-slate-800">{action.label}</p>
                  <p className="text-[12px] text-slate-500">{action.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Change shortcut for ${action.label}`}
                    onClick={() => {
                      setShortcutError(null);
                      setRecording(isRecording ? null : action.id);
                    }}
                    className={cn(
                      'focus-ring min-w-[92px] rounded-md border px-2.5 py-1.5 text-center font-mono text-[12px]',
                      isRecording
                        ? 'border-accent-500 bg-accent-50 text-accent-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400',
                    )}
                  >
                    {isRecording ? 'Press keys…' : formatShortcut(preferences.shortcuts[action.id])}
                  </button>
                  {preferences.shortcuts[action.id] !== DEFAULT_SHORTCUTS[action.id] ? (
                    <button
                      type="button"
                      onClick={() => setShortcut(action.id, DEFAULT_SHORTCUTS[action.id])}
                      className="text-[12px] text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800"
                    >
                      Default
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {shortcutError ? <p className="field-error mt-2">{shortcutError}</p> : null}
        <div className="mt-3">
          <Button size="sm" variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={resetShortcuts}>
            Restore all defaults
          </Button>
        </div>
      </Section>

      <Section title="Documents and tables" description="Defaults for exports and lists. Every export still asks which format it should use.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default export format" hint="Used to preselect the format when you export.">
            <Select
              value={preferences.exportFormat}
              onChange={(event) => setPreference('exportFormat', event.target.value as ExportFormat)}
            >
              <option value="pdf">PDF</option>
              <option value="docx">Word (DOCX)</option>
              <option value="xlsx">Excel (XLSX)</option>
            </Select>
          </Field>
          <Field label="Table display" hint="Compact fits more rows on one screen.">
            <Select
              value={preferences.tableDensity}
              onChange={(event) => setPreference('tableDensity', event.target.value as TableDensity)}
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4">
          <Checkbox
            checked={preferences.confirmDestructive}
            onChange={(event) => setPreference('confirmDestructive', event.target.checked)}
            label="Ask before deleting, cancelling or resetting anything"
          />
        </div>
      </Section>
    </div>
  );
}
