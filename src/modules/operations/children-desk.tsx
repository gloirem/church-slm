"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { checkInChild, releaseChild } from "./actions";
import type { ReleaseOutcome } from "./model";

export interface DeskLabels {
  child: string;
  droppedBy: string;
  optional: string;
  checkIn: string;
  working: string;
  codeTitle: string;
  codeBody: string;
  contact: string;
  noContact: string;
  code: string;
  release: string;
  lostCode: string;
  overrideReason: string;
  overrideHelper: string;
  overrideSubmit: string;
  outcomes: Record<ReleaseOutcome, string>;
  errors: Record<string, string>;
}

/** Checks a child in and shows the pickup code once, large enough to copy onto a label. */
export function CheckInForm({ sessionId, options, labels }: { sessionId: string; options: { id: string; name: string }[]; labels: DeskLabels }) {
  const [busy, startTransition] = useTransition();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError(null);
    setCode(null);
    startTransition(async () => {
      try {
        const outcome = await checkInChild(sessionId, formData);
        if (outcome.ok) {
          setCode(outcome.code);
          form.reset();
        } else setError(outcome.error);
      } catch {
        setError("failed");
      }
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      {code && (
        <Notice tone="success" title={labels.codeTitle}>
          <p className="text-display font-semibold tracking-widest tabular-nums">{code}</p>
          <p>{labels.codeBody}</p>
        </Notice>
      )}
      <Select id="child_person_id" name="child_person_id" label={labels.child} defaultValue="" required>
        <option value="" disabled>
          —
        </option>
        {options.map((child) => (
          <option key={child.id} value={child.id}>
            {child.name}
          </option>
        ))}
      </Select>
      <Input id="dropped_by_name" name="dropped_by_name" label={labels.droppedBy} optionalLabel={labels.optional} maxLength={160} autoComplete="off" />
      <div>
        <Button type="submit" loading={busy}>
          {busy ? labels.working : labels.checkIn}
        </Button>
      </div>
    </form>
  );
}

/** Releases a child: the database answers "released" or says why not, and keeps the line either way. */
export function ReleaseForm({ checkinId, contacts, labels }: { checkinId: string; contacts: { id: string; name: string }[]; labels: DeskLabels }) {
  const [busy, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<ReleaseOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setOutcome(null);
    startTransition(async () => {
      try {
        const result = await releaseChild(checkinId, formData);
        if (result.ok) setOutcome(result.outcome);
        else setError(result.fields?.relationship_id ? "invalid" : result.error);
      } catch {
        setError("failed");
      }
    });
  }

  if (contacts.length === 0) return <Notice tone="pending">{labels.noContact}</Notice>;
  const released = outcome === "released" || outcome === "released_override";
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      {outcome && <Notice tone={released ? "success" : "error"}>{labels.outcomes[outcome]}</Notice>}
      {!released && (
        <>
          <Select id={`rel_${checkinId}`} name="relationship_id" label={labels.contact} defaultValue={contacts[0].id} required>
            {contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
              </option>
            ))}
          </Select>
          <Input id={`code_${checkinId}`} name="code" label={labels.code} inputMode="numeric" maxLength={6} autoComplete="off" />
          <div>
            <Button type="submit" loading={busy}>
              {busy ? labels.working : labels.release}
            </Button>
          </div>
          <details className="rounded-md border border-neutral-200 p-3">
            <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{labels.lostCode}</summary>
            <div className="mt-3 flex flex-col gap-3">
              <Input id={`why_${checkinId}`} name="override_reason" label={labels.overrideReason} helper={labels.overrideHelper} maxLength={300} />
              <div>
                <Button type="submit" variant="secondary" loading={busy}>
                  {labels.overrideSubmit}
                </Button>
              </div>
            </div>
          </details>
        </>
      )}
    </form>
  );
}
