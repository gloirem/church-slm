import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "./cn";
import { Icon } from "./icon";

interface FieldProps {
  /** Unique id; also used to link helper and error text. */
  id: string;
  label: string;
  helper?: string;
  error?: string;
  /** Text shown after the label of a non-required field, e.g. "(facultatif)". */
  optionalLabel?: string;
}

const CONTROL =
  "block min-h-11 w-full rounded-md border bg-neutral-0 px-3 py-2.5 text-body text-neutral-900 placeholder:text-neutral-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-600 read-only:bg-neutral-100";

function controlProps({ id, helper, error }: FieldProps) {
  const describedBy = [helper && `${id}-helper`, error && `${id}-error`].filter(Boolean).join(" ");
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
    className: cn(CONTROL, error ? "border-2 border-danger" : "border-neutral-500"),
  };
}

function FieldShell({ id, label, helper, error, optionalLabel, children }: FieldProps & { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">
        {label}
        {optionalLabel && <span className="font-normal text-neutral-600"> {optionalLabel}</span>}
      </label>
      {children}
      {helper && (
        <p id={`${id}-helper`} className="text-body-sm text-neutral-600">
          {helper}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-body-sm font-medium text-danger">
          <Icon name="alert" className="mt-0.5 size-4" />
          {error}
        </p>
      )}
    </div>
  );
}

/** `end`: a small control drawn inside the box, on the right (the eye of a password). */
export function Input({
  label,
  helper,
  error,
  optionalLabel,
  id,
  end,
  ...props
}: FieldProps & { end?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "id">) {
  const field = { id, label, helper, error, optionalLabel };
  return (
    <FieldShell {...field}>
      {end ? (
        <div className="relative">
          <input {...props} {...controlProps(field)} style={{ paddingRight: "3rem" }} />
          {end}
        </div>
      ) : (
        <input {...props} {...controlProps(field)} />
      )}
    </FieldShell>
  );
}

export function Textarea({
  label,
  helper,
  error,
  optionalLabel,
  id,
  rows = 4,
  ...props
}: FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">) {
  const field = { id, label, helper, error, optionalLabel };
  return (
    <FieldShell {...field}>
      <textarea rows={rows} {...props} {...controlProps(field)} />
    </FieldShell>
  );
}

export function Select({
  label,
  helper,
  error,
  optionalLabel,
  id,
  children,
  ...props
}: FieldProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, "id">) {
  const field = { id, label, helper, error, optionalLabel };
  return (
    <FieldShell {...field}>
      <select {...props} {...controlProps(field)}>
        {children}
      </select>
    </FieldShell>
  );
}
