import React, { useId } from 'react';

interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Panel({ children, padding = 'md', className = '', ...rest }: PanelProps) {
  const padMap = {
    none: '',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
  };
  return (
    <div
      className={`bg-white border border-[#E1E5E2] rounded-md ${padMap[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  className = '',
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  const variants: Record<ButtonVariant, string> = {
    primary: 'bg-[#172C43] text-white hover:bg-[#263F58] border border-[#172C43]',
    secondary: 'bg-[#3E6358] text-white hover:bg-[#315047] border border-[#3E6358]',
    outline: 'bg-white text-[#172C43] hover:bg-[#F5F6F4] border border-[#CBD2CE]',
    ghost: 'bg-transparent text-[#263F58] hover:bg-[#F5F6F4] border border-transparent',
    danger: 'bg-[#B42318] text-white hover:bg-[#912018] border border-[#B42318]',
  };
  const sizes: Record<ButtonSize, string> = {
    sm: 'px-3 py-1.5 text-xs font-medium',
    md: 'px-4 py-2 text-sm font-medium',
    lg: 'px-5 py-2.5 text-sm font-semibold',
  };
  return `inline-flex items-center justify-center gap-2 rounded-md whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6358] focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button className={buttonClasses({ variant, size, className })} {...rest}>
      {children}
    </button>
  );
}

type BadgeTone = 'neutral' | 'sage' | 'navy' | 'amber' | 'danger';

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    neutral: 'bg-[#F5F6F4] text-[#263F58] border-[#CBD2CE]',
    sage: 'bg-[#E8F0EB] text-[#23473D] border-[#B6CFC0]',
    navy: 'bg-[#172C43] text-white border-[#172C43]',
    amber: 'bg-[#FEF7E6] text-[#7A4600] border-[#E8C987]',
    danger: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded whitespace-nowrap shrink-0 ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-[#E1E5E2] mb-6">
      <div>
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#3E6358] mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-semibold text-[#172C43]">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-[#3E5266] max-w-2xl leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  label,
}: {
  value: number;
  max?: number;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return (
    <div>
      {label && (
        <div className="flex justify-between text-xs text-[#3E5266] mb-1.5">
          <span>{label}</span>
          <span className="font-medium text-[#172C43]">{pct}%</span>
        </div>
      )}
      <div
        className="w-full h-2 bg-[#E1E5E2] rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || 'Progress'}
      >
        <div
          className="h-full bg-[#3E6358] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function StepIndicator({
  currentStep,
  totalSteps,
  labels,
}: {
  currentStep: number;
  totalSteps: number;
  labels?: string[];
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-[#3E5266]">
        <span className="font-medium text-[#172C43]">
          Step {currentStep} of {totalSteps}
          {labels && labels[currentStep - 1] ? ` — ${labels[currentStep - 1]}` : ''}
        </span>
        <span>{Math.round((currentStep / totalSteps) * 100)}% complete</span>
      </div>
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: totalSteps }).map((_, idx) => {
          const active = idx + 1 <= currentStep;
          return (
            <div
              key={idx}
              className={`h-1.5 rounded-full ${active ? 'bg-[#3E6358]' : 'bg-[#E1E5E2]'}`}
            />
          );
        })}
      </div>
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }
>(({ label, error, id, className = '', ...rest }, ref) => {
  const autoId = useId();
  const inputId = id || autoId;
  const errorId = `${inputId}-err`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#172C43]">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full px-3 py-2 text-sm bg-white border border-[#CBD2CE] rounded-md text-[#172C43] placeholder:text-[#526577] focus:outline-none focus:border-[#3E6358] focus:ring-1 focus:ring-[#3E6358] ${className}`}
        {...rest}
      />
      {error && (
        <span id={errorId} role="alert" className="block text-xs text-[#991B1B]">
          {error}
        </span>
      )}
    </div>
  );
});
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }
>(({ label, error, id, className = '', ...rest }, ref) => {
  const autoId = useId();
  const inputId = id || autoId;
  const errorId = `${inputId}-err`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#172C43]">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full px-3 py-2 text-sm bg-white border border-[#CBD2CE] rounded-md text-[#172C43] placeholder:text-[#526577] focus:outline-none focus:border-[#3E6358] focus:ring-1 focus:ring-[#3E6358] ${className}`}
        {...rest}
      />
      {error && (
        <span id={errorId} role="alert" className="block text-xs text-[#991B1B]">
          {error}
        </span>
      )}
    </div>
  );
});
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
>(({ label, error, id, className = '', children, ...rest }, ref) => {
  const autoId = useId();
  const selectId = id || autoId;
  const errorId = `${selectId}-err`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#172C43]">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`w-full px-3 py-2 text-sm bg-white border border-[#CBD2CE] rounded-md text-[#172C43] focus:outline-none focus:border-[#3E6358] focus:ring-1 focus:ring-[#3E6358] ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error && (
        <span id={errorId} role="alert" className="block text-xs text-[#991B1B]">
          {error}
        </span>
      )}
    </div>
  );
});
Select.displayName = 'Select';
