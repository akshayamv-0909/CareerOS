import React from 'react';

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
    secondary: 'bg-[#527C70] text-white hover:bg-[#43685E] border border-[#527C70]',
    outline: 'bg-white text-[#172C43] hover:bg-[#F5F6F4] border border-[#E1E5E2]',
    ghost: 'bg-transparent text-[#263F58] hover:bg-[#F5F6F4] border border-transparent',
    danger: 'bg-[#B42318] text-white hover:bg-[#912018] border border-[#B42318]',
  };
  const sizes: Record<ButtonSize, string> = {
    sm: 'px-3 py-1.5 text-xs font-medium',
    md: 'px-4 py-2 text-sm font-medium',
    lg: 'px-5 py-2.5 text-sm font-semibold',
  };
  return `inline-flex items-center justify-center gap-2 rounded-md whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-[#527C70]/40 disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`;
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
    <button
      className={buttonClasses({ variant, size, className })}
      {...rest}
    >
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
    neutral: 'bg-[#F5F6F4] text-[#263F58] border-[#E1E5E2]',
    sage: 'bg-[#E8F0EB] text-[#2D5247] border-[#C9DBD1]',
    navy: 'bg-[#172C43] text-white border-[#172C43]',
    amber: 'bg-[#FEF7E6] text-[#8A5300] border-[#F4DFB0]',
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
          <p className="text-xs font-semibold uppercase tracking-wider text-[#527C70] mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-semibold text-[#172C43]">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-[#4A6075] max-w-2xl leading-relaxed">{description}</p>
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
        <div className="flex justify-between text-xs text-[#4A6075] mb-1.5">
          <span>{label}</span>
          <span className="font-medium text-[#172C43]">{pct}%</span>
        </div>
      )}
      <div className="w-full h-2 bg-[#E1E5E2] rounded-full overflow-hidden">
        <div
          className="h-full bg-[#527C70] transition-all duration-300"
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
      <div className="flex items-center justify-between text-xs text-[#4A6075]">
        <span className="font-medium text-[#172C43]">
          Step {currentStep} of {totalSteps}
          {labels && labels[currentStep - 1] ? ` — ${labels[currentStep - 1]}` : ''}
        </span>
        <span>{Math.round((currentStep / totalSteps) * 100)}% complete</span>
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}>
        {Array.from({ length: totalSteps }).map((_, idx) => {
          const active = idx + 1 <= currentStep;
          return (
            <div
              key={idx}
              className={`h-1.5 rounded-full ${active ? 'bg-[#527C70]' : 'bg-[#E1E5E2]'}`}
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
>(({ label, error, className = '', ...rest }, ref) => (
  <label className="block space-y-1.5">
    {label && <span className="block text-xs font-medium text-[#172C43]">{label}</span>}
    <input
      ref={ref}
      className={`w-full px-3 py-2 text-sm bg-white border border-[#E1E5E2] rounded-md text-[#172C43] placeholder:text-[#7A8C9E] focus:outline-none focus:border-[#527C70] focus:ring-1 focus:ring-[#527C70] ${className}`}
      {...rest}
    />
    {error && <span className="block text-xs text-[#991B1B]">{error}</span>}
  </label>
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }
>(({ label, error, className = '', ...rest }, ref) => (
  <label className="block space-y-1.5">
    {label && <span className="block text-xs font-medium text-[#172C43]">{label}</span>}
    <textarea
      ref={ref}
      className={`w-full px-3 py-2 text-sm bg-white border border-[#E1E5E2] rounded-md text-[#172C43] placeholder:text-[#7A8C9E] focus:outline-none focus:border-[#527C70] focus:ring-1 focus:ring-[#527C70] ${className}`}
      {...rest}
    />
    {error && <span className="block text-xs text-[#991B1B]">{error}</span>}
  </label>
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }
>(({ label, className = '', children, ...rest }, ref) => (
  <label className="block space-y-1.5">
    {label && <span className="block text-xs font-medium text-[#172C43]">{label}</span>}
    <select
      ref={ref}
      className={`w-full px-3 py-2 text-sm bg-white border border-[#E1E5E2] rounded-md text-[#172C43] focus:outline-none focus:border-[#527C70] focus:ring-1 focus:ring-[#527C70] ${className}`}
      {...rest}
    >
      {children}
    </select>
  </label>
));
Select.displayName = 'Select';
