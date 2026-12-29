"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { SyncChip } from "@/components/ui/status-chip";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import type { ActionError, ActionResult } from "./actions";

export interface ActionFormLabels {
  saving: string;
  saved: string;
  failed: string;
  /** Shown under a disabled button while no database is connected. */
  preview: string;
  network: string;
  errors: Record<ActionError, string>;
  /** Messages for field error keys returned by the server. */
  fields: Record<string, string>;
}

/**
 * Form around a server action. The state shown is always the server's answer:
 * "saving" while the request runs, "saved" only once it confirmed, "not saved"
 * with the reason otherwise. Typed values are kept when a save fails.
 */
export function ActionForm({
  action,
  labels,
  submitLabel,
  children,
  variant = "primary",
  icon,
  iconOnly = false,
  connected,
  allowed = true,
  redirectTo,
  newTab = false,
  resetOnSuccess = false,
  confirm,
  warnOnLeave = false,
  quiet = false,
  className,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  labels: ActionFormLabels;
  submitLabel: string;
  children?: ReactNode;
  variant?: ButtonVariant;
  icon?: IconName;
  /** Square button showing only the icon; the label stays available to screen readers. */
  iconOnly?: boolean;
  connected: boolean;
  /** False disables the button (for example at the end of a list for "move down"). */
  allowed?: boolean;
  /** Path to open after success; `{id}` is replaced by the saved row's id. */
  redirectTo?: string;
  /** Opens `redirectTo` in a page of its own, leaving this one where it is. */
  newTab?: boolean;
  resetOnSuccess?: boolean;
  /** Question asked before a destructive action. */
  confirm?: string;
  warnOnLeave?: boolean;
  /** Leaves out the "saving is disabled" line, for secondary buttons next to a main form. */
  quiet?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { locale } = useAppPath();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | "network" | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!warnOnLeave || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [warnOnLeave, dirty]);

  /** Marks the fields the server refused and returns "Label: reason" lines. */
  function showFieldErrors(fields: Record<string, string>): string[] {
    const element = form.current;
    if (!element) return [];
    for (const control of element.querySelectorAll("[aria-invalid]")) control.removeAttribute("aria-invalid");
    return Object.entries(fields).map(([name, key]) => {
      const control = element.elements.namedItem(name);
      const input = control instanceof RadioNodeList ? control[0] : control;
      const label = input instanceof HTMLElement && "labels" in input ? (input as HTMLInputElement).labels?.[0] : null;
      if (input instanceof HTMLElement) input.setAttribute("aria-invalid", "true");
      const message = labels.fields[key] ?? labels.errors.invalid;
      return label?.textContent ? `${label.textContent.trim()} — ${message}` : message;
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const formData = new FormData(event.currentTarget);
    setResult(null);
    setProblems([]);
    // Browsers only allow a new page during the press itself; without one, this page goes there.
    const page = newTab && redirectTo ? window.open("", "_blank") : null;
    startTransition(async () => {
      try {
        const outcome = await action(formData);
        setResult(outcome);
        if (!outcome.ok) {
          page?.close();
          setProblems(showFieldErrors(outcome.fields ?? {}));
          return;
        }
        setDirty(false);
        showFieldErrors({});
        if (resetOnSuccess) form.current?.reset();
        if (redirectTo && outcome.id) {
          const target = localizePath(locale, redirectTo.replace("{id}", outcome.id));
          if (page) page.location.replace(target);
          else router.replace(target);
        } else page?.close();
      } catch {
        page?.close();
        setResult("network");
      }
    });
  }

  const failed = result !== null && (result === "network" || !result.ok);
  const message = result === "network" ? labels.network : result && !result.ok ? labels.errors[result.error] : null;

  return (
    <form
      ref={form}
      noValidate
      onSubmit={onSubmit}
      onChange={() => setDirty(true)}
      className={cn(children ? "flex flex-col gap-5" : "inline-flex flex-col items-start gap-1", className)}
    >
      {children}
      {failed && !iconOnly && (
        <Notice tone="error" title={labels.failed}>
          <p>{message}</p>
          {problems.length > 0 && (
            <ul className="mt-1 list-disc pl-4">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant={variant}
          loading={pending}
          disabled={!connected || !allowed}
          aria-label={iconOnly ? submitLabel : undefined}
          title={iconOnly ? submitLabel : undefined}
          className={iconOnly ? "size-11 px-0" : undefined}
        >
          {icon && !pending && <Icon name={icon} className="size-4" />}
          {!iconOnly && (pending ? labels.saving : submitLabel)}
        </Button>
        {!iconOnly && result !== null && !pending && (
          <span role="status">
            <SyncChip status={failed ? "failed" : "saved"} label={failed ? labels.failed : labels.saved} />
          </span>
        )}
        {iconOnly && failed && (
          <span role="alert" className="text-caption font-medium text-danger">
            {message}
          </span>
        )}
      </div>
      {!connected && !iconOnly && !quiet && <p className="text-body-sm text-neutral-600">{labels.preview}</p>}
    </form>
  );
}
