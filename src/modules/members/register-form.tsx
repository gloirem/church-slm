"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Badge, SyncChip } from "@/components/ui/status-chip";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import type { ActionFormLabels } from "@/modules/cms/action-form";
import type { DuplicateMatch, RegisterResult } from "./actions";

export interface RegisterLabels extends ActionFormLabels {
  submit: string;
  duplicatesTitle: string;
  duplicatesBody: string;
  alreadyMember: string;
  notMember: string;
  matched: Record<string, string>;
  confirmNew: string;
}

/**
 * Registration form. The state shown is always the server's answer. When the
 * person may already be on file the server returns the matching records
 * instead of saving; the user opens one, or confirms that this is someone else.
 * Typed values are kept throughout.
 */
export function RegisterForm({
  action,
  labels,
  connected,
  allowed,
  redirectBase = "/app/members",
  children,
}: {
  action: (formData: FormData) => Promise<RegisterResult>;
  labels: RegisterLabels;
  connected: boolean;
  allowed: boolean;
  /** Where the new record opens: `<redirectBase>/<id>`. */
  redirectBase?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const { locale } = useAppPath();
  const form = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<RegisterResult | "network" | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);

  /** Marks the fields the server refused and returns "Label — reason" lines. */
  function showFieldErrors(fields: Record<string, string>): string[] {
    const element = form.current;
    if (!element) return [];
    for (const control of element.querySelectorAll("[aria-invalid]")) control.removeAttribute("aria-invalid");
    return Object.entries(fields).map(([name, key]) => {
      const input = element.elements.namedItem(name);
      const label = input instanceof HTMLElement && "labels" in input ? (input as HTMLInputElement).labels?.[0] : null;
      if (input instanceof HTMLElement) input.setAttribute("aria-invalid", "true");
      const message = labels.fields[key] ?? labels.errors.invalid;
      return label?.textContent ? `${label.textContent.trim()} — ${message}` : message;
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setResult(null);
    setProblems([]);
    startTransition(async () => {
      try {
        const outcome = await action(formData);
        setResult(outcome);
        if (outcome.ok) {
          if (outcome.id) router.replace(localizePath(locale, `${redirectBase}/${outcome.id}`));
          return;
        }
        if (outcome.error === "duplicates") {
          setDuplicates(outcome.duplicates);
          return;
        }
        setProblems(showFieldErrors(outcome.fields ?? {}));
      } catch {
        setResult("network");
      }
    });
  }

  const asked = result !== null && result !== "network" && !result.ok && result.error === "duplicates";
  const failed = result !== null && !asked && (result === "network" || !result.ok);
  const message =
    result === "network"
      ? labels.network
      : result && !result.ok && result.error !== "duplicates"
        ? labels.errors[result.error]
        : null;

  return (
    <form ref={form} noValidate onSubmit={onSubmit} className="flex flex-col gap-8">
      {children}

      {duplicates.length > 0 && (
        <Notice tone="pending" title={labels.duplicatesTitle}>
          <p>{labels.duplicatesBody}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {duplicates.map((match) => (
              <li key={match.personId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold">{match.name}</span>
                {match.phone && <span>{match.phone}</span>}
                <Badge tone={match.isMember ? "info" : "neutral"}>{match.isMember ? labels.alreadyMember : labels.notMember}</Badge>
                <span>({labels.matched[match.matchedOn] ?? match.matchedOn})</span>
              </li>
            ))}
          </ul>
          <label htmlFor="confirm_new" className="mt-3 flex min-h-11 items-center gap-3 font-medium">
            <input id="confirm_new" name="confirm_new" type="checkbox" className="size-5 shrink-0 accent-(--brand-primary)" />
            {labels.confirmNew}
          </label>
        </Notice>
      )}

      {failed && (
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
        <Button type="submit" loading={pending} disabled={!connected || !allowed}>
          {pending ? labels.saving : labels.submit}
        </Button>
        {failed && !pending && (
          <span role="status">
            <SyncChip status="failed" label={labels.failed} />
          </span>
        )}
      </div>
      {!connected && <p className="text-body-sm text-neutral-600">{labels.preview}</p>}
    </form>
  );
}
