"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { showPhone } from "@/modules/auth/phone";
import { ShareLink, type ShareLinkLabels } from "@/modules/auth/share-link";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { makePasswordLink, saveLoginPhone } from "./login-actions";

export interface LoginToolsLabels {
  open: string;
  phone: string;
  phoneHelper: string;
  save: string;
  password: string;
  passwordHelp: string;
  passwordConfirm: string;
  passwordReady: string;
  message: string;
  share: ShareLinkLabels;
}

/** Comptes: the number an account signs in with, and a link for a new password when it was forgotten. */
export function LoginTools({ profileId, phone, canHelp, labels, formLabels }: { profileId: string; phone: string | null; canHelp: boolean; labels: LoginToolsLabels; formLabels: ActionFormLabels }) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function newLink() {
    if (!window.confirm(labels.passwordConfirm)) return;
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await makePasswordLink(profileId, locale);
        if (outcome.ok) setLink(outcome.link);
        else setError(formLabels.errors[outcome.error] ?? formLabels.network);
      } catch {
        setError(formLabels.network);
      }
    });
  }

  return (
    <details className="mt-1.5">
      <summary className="cursor-pointer text-caption font-semibold text-brand">{labels.open}</summary>
      <div className="mt-3 flex flex-col gap-5 rounded-lg border border-neutral-200 p-4">
        <ActionForm action={saveLoginPhone.bind(null, profileId)} labels={formLabels} submitLabel={labels.save} variant="secondary" connected quiet>
          <Input id={`login_phone_${profileId}`} name="phone" type="tel" inputMode="tel" autoComplete="off" label={labels.phone} helper={labels.phoneHelper} defaultValue={phone ? showPhone(phone) : ""} maxLength={40} />
        </ActionForm>
        {canHelp && (
          <div className="flex flex-col gap-3">
            <p className="text-body-sm text-neutral-600">{labels.passwordHelp}</p>
            {error && <Notice tone="error">{error}</Notice>}
            {link ? (
              <>
                <Notice tone="success">{labels.passwordReady}</Notice>
                <ShareLink id={`password_link_${profileId}`} link={link} phone={phone} message={labels.message} labels={labels.share} />
              </>
            ) : (
              <Button type="button" variant="secondary" loading={busy} onClick={newLink} className="self-start">
                {labels.password}
              </Button>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
