import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "inverse" | "onPhoto";

const BASE =
  "btn inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 py-2.5 text-center text-body font-semibold transition-colors disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-white hover:bg-brand-hover active:bg-brand-hover [&:disabled:not([aria-busy])]:bg-neutral-200 [&:disabled:not([aria-busy])]:text-neutral-600",
  secondary:
    "btn-secondary border border-neutral-500 bg-neutral-0 text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200 [&:disabled:not([aria-busy])]:border-neutral-200 [&:disabled:not([aria-busy])]:text-neutral-600",
  ghost: "text-link hover:bg-brand-soft active:bg-brand-soft [&:disabled:not([aria-busy])]:text-neutral-600",
  danger: "bg-danger text-white hover:bg-danger-ink active:bg-danger-ink [&:disabled:not([aria-busy])]:bg-neutral-200 [&:disabled:not([aria-busy])]:text-neutral-600",
  inverse: "bg-neutral-0 text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200",
  /** Outline for use over a photograph or a dark band of the public site. */
  onPhoto: "border border-white/70 text-white hover:bg-white/10 active:bg-white/15",
};

/** Shared classes so links can look like buttons. */
export function buttonClasses(variant: ButtonVariant = "primary", className?: string): string {
  return cn(BASE, `btn-${variant}`, VARIANTS[variant], className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Keeps the label, adds a spinner and blocks a second tap. */
  loading?: boolean;
}

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, className)}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      )}
      {children}
    </button>
  );
}
