"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { inviteToPortal, revokePortalInvitation } from "./actions";

export interface InvitePanelLabels {
  email: string;
  emailHelper: string;
  send: string;
  sending: string;
  renew: string;
  pending: string;
  revoke: string;
  revokeConfirm: string;
  linkTitle: string;
  linkBody: string;
  linkField: string;
  copy: string;
  copied: string;
  /** Offered when the church can send e-mail. */
  byEmail?: string;
  emailed?: string;
  emailFailed?: string;
  errors: Record<string, string>;
}

/**
 * Staff side of an invitation: creates the secret link and shows it once.
 * Nothing is sent by the system: the inviter passes the link on themself. The
 * component stays mounted while the page refreshes, so the link is not lost.
 */
export function InvitePanel({
  personId,
  defaultEmail,
  pending,
  labels,
}: {
  personId: string;
  defaultEmail: string;
  /** The open invitation, if any; `labels.pending` describes it. */
  pending: { id: string; email: string } | null;
  labels: InvitePanelLabels;
}) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [created, setCreated] = useState<{ link: string; email: string; emailed: boolean | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setCopied(false);
    startTransition(async () => {
      try {
        const outcome = await inviteToPortal(personId, locale, formData);
        if (outcome.ok) setCreated({ link: outcome.link, email: outcome.email, emailed: outcome.emailed });
        else setError(outcome.fields?.email ?? outcome.error);
      } catch {
        setError("failed");
      }
    });
  }

  function revoke() {
    if (!pending || !window.confirm(labels.revokeConfirm)) return;
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await revokePortalInvitation(pending.id);
        if (outcome.ok) setCreated(null);
        else setError(outcome.error);
      } catch {
        setError("failed");
      }
    });
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>
      )}
      {created && (
        <div className="flex flex-col gap-3">
          <Notice tone="success" title={labels.linkTitle}>
            {labels.linkBody.replace("{email}", created.email)}
          </Notice>
          {created.emailed === true && labels.emailed && <Notice tone="info">{labels.emailed.replace("{email}", created.email)}</Notice>}
          {created.emailed === false && labels.emailFailed && <Notice tone="pending">{labels.emailFailed}</Notice>}
          <Input id="invitation_link" label={labels.linkField} value={created.link} readOnly onFocus={(event) => event.currentTarget.select()} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={copy}>
              {labels.copy}
            </Button>
            {copied && <span className="text-body-sm font-medium text-neutral-900">{labels.copied}</span>}
          </div>
        </div>
      )}
      {pending && !created && (
        <p className="text-body text-neutral-900">{labels.pending}</p>
      )}
      <form noValidate onSubmit={invite} className="flex flex-col gap-4">
        <Input
          id="invite_email"
          name="email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          label={labels.email}
          helper={labels.emailHelper}
          defaultValue={pending?.email ?? defaultEmail}
          maxLength={254}
          required
        />
        {labels.byEmail && (
          <label className="flex items-center gap-2 text-body-sm text-neutral-900">
            <input type="checkbox" name="by_email" defaultChecked className="size-4" /> {labels.byEmail}
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            {busy ? labels.sending : pending || created ? labels.renew : labels.send}
          </Button>
          {pending && (
            <Button type="button" variant="ghost" onClick={revoke} disabled={busy}>
              {labels.revoke}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
