"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { sendAccountLink } from "./account-actions";
import { ShareLink, type ShareLinkLabels } from "./share-link";

/** One request: make the person's link, then send it by WhatsApp to the number on their record. The link is shown once. */
export function AccountLink({ requestId, labels }: { requestId: string; labels: { make: string; ready: string; message: string; share: ShareLinkLabels; errors: Record<string, string>; network: string } }) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [made, setMade] = useState<{ link: string; phone: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function make() {
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await sendAccountLink(requestId, locale);
        if (outcome.ok) setMade(outcome);
        else setError(labels.errors[outcome.error] ?? labels.network);
      } catch {
        setError(labels.network);
      }
    });
  }

  if (made) {
    return (
      <div className="flex w-full flex-col gap-3">
        <Notice tone="success">{labels.ready}</Notice>
        <ShareLink id={`account_link_${requestId}`} link={made.link} phone={made.phone} message={labels.message} labels={labels.share} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="button" loading={busy} onClick={make} className="self-start">{labels.make}</Button>
    </div>
  );
}
