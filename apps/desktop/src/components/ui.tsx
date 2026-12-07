/* Small shadcn-style primitives. Visual values come only from theme tokens. */
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { cn } from '../lib/cn';
import { MODULES } from '../modules';
import { Bhavan, Branch, Gate, Parliament } from './Art';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-ink hover:brightness-110',
        secondary: 'border border-primary/60 text-primary hover:bg-primary/5',
        ghost: 'text-ink hover:bg-surface-2',
        danger: 'bg-danger text-white hover:brightness-110',
      },
      size: { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-11 px-5' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('frame rounded-theme border border-line bg-surface p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('font-display text-lg text-ink', className)} {...props} />;
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-theme border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/40',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-sm font-semibold text-ink', className)} {...props} />;
}

export function Field({ label, hint, error, htmlFor, children }: { label: string; hint?: string; error?: string | null; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export function Badge({ className, tone = 'muted', ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: 'muted' | 'accent' | 'success' | 'warning' }) {
  const tones = {
    muted: 'bg-surface-2 text-ink-muted',
    accent: 'bg-accent/20 text-ink',
    success: 'bg-success/15 text-success',
    warning: 'bg-warning/15 text-warning',
  };
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold', tones[tone], className)} {...props} />;
}

/** Title banner at the top of every page, with that section's artwork on the right. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  const { pathname } = useLocation();
  const mod = MODULES.find((m) => pathname === m.path || pathname.startsWith(m.path + '/'));
  const Scene = ({ syllabus: Gate, planner: Parliament, tracker: Parliament, calendar: Gate, mains: Parliament } as Record<string, typeof Gate>)[mod?.key ?? ''] ?? Bhavan;
  return (
    <div className="relative mb-6 flex min-h-36 items-center border-b border-line pb-4">
      <Scene className="deco-art pointer-events-none absolute bottom-0 right-0 h-40 w-[45%]" />
      <Branch className="deco-rich pointer-events-none absolute -right-10 -top-5 h-24" />
      <div className="relative max-w-[55%] border-l-[3px] border-accent-ink pl-4">
        {mod && mod.label !== title && <p className="text-xs font-semibold uppercase tracking-[0.3em] text-ink-muted">{mod.label}</p>}
        <h1 className="font-display text-5xl text-primary">{title}</h1>
        {subtitle && <p className="mt-1 font-display text-base italic text-ink-muted">{subtitle}</p>}
        {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'error'; children: React.ReactNode }) {
  const tones = { info: 'border-line bg-surface-2', success: 'border-success/30 bg-success/10 text-success', error: 'border-danger/30 bg-danger/10 text-danger' };
  return <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-theme border px-4 py-3 text-sm', tones[tone])}>{children}</div>;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-ink-muted" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" />
      {label}
    </div>
  );
}
