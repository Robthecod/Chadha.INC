import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
      </label>
      {children}
      {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

const controlBase =
  'rounded-2xl border border-slate-300 bg-white px-3.5 text-[13px] text-slate-900 shadow-sm transition-all duration-150 placeholder:text-slate-400 hover:border-slate-400 hover:shadow-lifted focus:border-accent-500 focus:outline-none focus:ring-4 focus:ring-accent-500/20 disabled:bg-slate-50 disabled:text-slate-500 disabled:hover:border-slate-300 disabled:hover:shadow-sm';

/**
 * A control fills its container unless the caller sets a width. Plain class
 * joining would keep both, and the full width would win by stylesheet order.
 */
const widthClass = (className?: string) =>
  className && /(^|\s)(w-|max-w-|min-w-|flex-1)/.test(className) ? '' : 'w-full';

export function Input({
  className,
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      className={cn(
        controlBase,
        widthClass(className),
        'h-10',
        invalid && 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/20',
        className,
      )}
      {...rest}
    />
  );
}

export function Select({
  className,
  invalid,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      className={cn(
        controlBase,
        widthClass(className),
        'h-10 appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9',
        "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
        invalid && 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/20',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  invalid,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      className={cn(
        controlBase,
        widthClass(className),
        'min-h-[76px] resize-y py-2 leading-relaxed',
        invalid && 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/20',
        className,
      )}
      {...rest}
    />
  );
}

export function Checkbox({
  label,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cn('inline-flex items-center gap-2 text-[13px] text-slate-700', className)}>
      <input
        type="checkbox"
        className="h-4 w-4 rounded-md border-slate-300 text-ink-900 accent-ink-900"
        {...rest}
      />
      {label}
    </label>
  );
}
