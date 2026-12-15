import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import type { DisposisiStatus, StatusAlur } from '@shared/types';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#0F42C0] text-white border border-transparent shadow-sm shadow-[#1F06AC]/20 hover:bg-[#1F06AC] active:bg-[#120B59]',
  secondary:
    'bg-[#EEF3FD] text-[#1F06AC] border border-[#5882E8]/40 hover:bg-[#5882E8]/25 active:bg-[#5882E8]/35',
  outline:
    'bg-white text-slate-900 border border-slate-300 hover:border-[#5882E8] hover:bg-[#EEF3FD]/60 active:bg-[#EEF3FD]',
  ghost:
    'bg-transparent text-slate-800 border border-transparent hover:bg-[#EEF3FD] hover:text-[#1F06AC] active:bg-[#5882E8]/20',
  danger:
    'bg-[#991B1B] text-white border border-transparent hover:bg-[#7F1D1D] active:bg-[#450A0A]',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[38px] px-3 py-1.5 text-sm',
  md: 'min-h-[44px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] px-5 py-2.5 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      type = 'button',
      className = '',
      children,
      ...rest
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-55 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, id, className = '', ...rest }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label htmlFor={inputId} className="block text-sm font-medium text-slate-900">
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? 'true' : undefined}
          className={`block w-full min-h-[44px] rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-[#0F42C0] ${
            error ? 'border-red-700 bg-red-50/30' : 'border-slate-300 hover:border-[#5882E8]'
          } ${className}`}
          {...rest}
        />
        {hint && !error ? <p className="text-xs text-slate-600">{hint}</p> : null}
        {error ? (
          <p role="alert" className="text-xs font-medium text-red-800">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
Input.displayName = 'Input';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, id, className = '', children, ...rest }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label htmlFor={selectId} className="block text-sm font-medium text-slate-900">
            {label}
          </label>
        ) : null}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? 'true' : undefined}
          className={`block w-full min-h-[44px] rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 transition-colors focus:border-[#0F42C0] ${
            error ? 'border-red-700' : 'border-slate-300 hover:border-[#5882E8]'
          } ${className}`}
          {...rest}
        >
          {children}
        </select>
        {error ? (
          <p role="alert" className="text-xs font-medium text-red-800">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
Select.displayName = 'Select';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, id, className = '', ...rest }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label htmlFor={textareaId} className="block text-sm font-medium text-slate-900">
            {label}
          </label>
        ) : null}
        <textarea
          ref={ref}
          id={textareaId}
          aria-invalid={error ? 'true' : undefined}
          className={`block w-full min-h-[96px] rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-[#0F42C0] ${
            error ? 'border-red-700' : 'border-slate-300 hover:border-[#5882E8]'
          } ${className}`}
          {...rest}
        />
        {error ? (
          <p role="alert" className="text-xs font-medium text-red-800">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';

export type BadgeTone = 'neutral' | 'navy' | 'gold' | 'success' | 'warning' | 'danger' | 'info';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-800 border-slate-300',
  navy: 'bg-[#0F42C0] text-white border-[#0F42C0]',
  gold: 'bg-[#E3EF4F] text-[#0F172A] border-[#C9D632]',
  success: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  warning: 'bg-amber-100 text-amber-900 border-amber-300',
  danger: 'bg-red-100 text-red-900 border-red-300',
  info: 'bg-[#EEF3FD] text-[#1F06AC] border-[#5882E8]/45',
};

export function Badge({
  tone = 'neutral',
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${BADGE_TONES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
}

const STATUS_META: Record<
  StatusAlur | DisposisiStatus,
  { label: string; tone: BadgeTone; kind: 'check' | 'clock' | 'warn' | 'error' }
> = {
  TERDAFTAR: { label: 'Terdaftar', tone: 'info', kind: 'clock' },
  PERLU_REVISI: { label: 'Perlu Revisi', tone: 'warning', kind: 'warn' },
  TERVERIFIKASI: { label: 'Terverifikasi', tone: 'navy', kind: 'check' },
  DISPOSISI_BARU: { label: 'Disposisi Baru', tone: 'info', kind: 'clock' },
  DISPOSISI_DIPROSES: { label: 'Disposisi Diproses', tone: 'warning', kind: 'clock' },
  DISAHKAN: { label: 'Disahkan', tone: 'success', kind: 'check' },
  DITOLAK: { label: 'Ditolak', tone: 'danger', kind: 'error' },
  DIBATALKAN: { label: 'Dibatalkan', tone: 'danger', kind: 'error' },
  BELUM: { label: 'Belum Disposisi', tone: 'neutral', kind: 'clock' },
  BARU: { label: 'Disposisi Baru', tone: 'info', kind: 'clock' },
  DIPROSES: { label: 'Diproses', tone: 'warning', kind: 'clock' },
  SELESAI: { label: 'Selesai', tone: 'success', kind: 'check' },
};

export function StatusBadge({ status }: { status: StatusAlur | DisposisiStatus }) {
  const meta = STATUS_META[status] ?? {
    label: status,
    tone: 'neutral' as BadgeTone,
    kind: 'clock' as const,
  };

  return (
    <Badge tone={meta.tone}>
      {meta.kind === 'check' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {meta.kind === 'clock' ? <Clock className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {meta.kind === 'warn' ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {meta.kind === 'error' ? <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      <span>{meta.label}</span>
    </Badge>
  );
}

export function Card({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-white text-slate-900 shadow-[0_8px_24px_-12px_rgba(31,6,172,0.12)] ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function GlassCard({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`glass-surface rounded-2xl text-slate-900 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const ALERT_STYLES: Record<AlertVariant, string> = {
  info: 'border-[#5882E8]/55 bg-[#EEF3FD] text-[#120B59]',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
  error: 'border-red-300 bg-red-50 text-red-950',
};

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function Alert({
  variant = 'info',
  title,
  children,
  onRetry,
  retryLabel = 'Coba Lagi',
  className = '',
}: AlertProps) {
  const role = variant === 'error' || variant === 'warning' ? 'alert' : 'status';

  return (
    <div
      role={role}
      className={`rounded-lg border p-3.5 text-sm ${ALERT_STYLES[variant]} ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0" aria-hidden="true">
          {variant === 'info' ? <Info className="h-4 w-4" /> : null}
          {variant === 'success' ? <CheckCircle2 className="h-4 w-4" /> : null}
          {variant === 'warning' ? <AlertCircle className="h-4 w-4" /> : null}
          {variant === 'error' ? <XCircle className="h-4 w-4" /> : null}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          {title ? <p className="font-semibold">{title}</p> : null}
          <div className="leading-relaxed">{children}</div>
          {onRetry ? (
            <div className="pt-1">
              <Button variant="outline" size="sm" onClick={onRetry}>
                {retryLabel}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
  preventBackdropClose?: boolean;
}

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClass = 'max-w-2xl',
  preventBackdropClose = false,
}: ModalDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-950/60"
        aria-hidden="true"
        onClick={() => {
          if (!preventBackdropClose) {
            onClose();
          }
        }}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl focus:outline-none ${maxWidthClass}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-heading text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-sm text-slate-600">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
