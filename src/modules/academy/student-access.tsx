"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { ShareLink, type ShareLinkLabels } from "@/modules/auth/share-link";
import { studentAccessLink } from "./actions";

export interface StudentAccessLabels {
  phone: string;
  create: string;
  renew: string;
  ready: string;
  message: string;
  passwordMessage: string;
  share: ShareLinkLabels;
  errors: Record<string, string>;
}

/** Gives a student their access: a link made here, sent by WhatsApp by whoever made it. */
export function StudentAccess({ studentId, uid, phone, hasLogin, labels }: { studentId: string; uid: string; phone: string | null; hasLogin: boolean; labels: StudentAccessLabels }) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [made, setMade] = useState<{ link: string; phone: string | null; kind: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await studentAccessLink(studentId, locale, formData);
        if (outcome.ok) setMade(outcome);
        else setError(Object.values(outcome.fields ?? {})[0] ?? outcome.error);
      } catch {
        setError("failed");
      }
    });
  }
  if (made)
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="success">{labels.ready}</Notice>
        <ShareLink id={`student_link_${uid}`} link={made.link} phone={made.phone} message={made.kind === "password" ? labels.passwordMessage : labels.message} labels={labels.share} />
      </div>
    );
  return (
    <form noValidate onSubmit={create} className="flex flex-col gap-3">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Input id={`student_phone_${uid}`} name="phone" type="tel" inputMode="tel" autoComplete="off" label={labels.phone} defaultValue={phone ?? ""} maxLength={40} />
        </div>
        <Button type="submit" variant="secondary" loading={busy}>
          {hasLogin ? labels.renew : labels.create}
        </Button>
      </div>
    </form>
  );
}
