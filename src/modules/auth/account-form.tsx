"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { requestAccount } from "./account-actions";
import { accountSchema } from "./account-schema";

export interface AccountFormLabels {
  fields: Record<"first_name" | "last_name" | "phone", string>;
  phoneHelper: string;
  submit: string;
  submitting: string;
  doneTitle: string;
  done: string;
  errors: Record<string, string>;
}

const PROPS = {
  first_name: { autoComplete: "given-name", maxLength: 80 },
  last_name: { autoComplete: "family-name", maxLength: 80 },
  phone: { type: "tel", inputMode: "tel", autoComplete: "tel", maxLength: 40 },
} as const;

/** "Créer mon compte": name and number, then the church sends the link. Typed values are kept when it fails. */
export function AccountForm({ labels }: { labels: AccountFormLabels }) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = accountSchema.safeParse(Object.fromEntries(formData.entries()));
    setFailed(null);
    setErrors(parsed.success ? {} : Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
    if (!parsed.success) return;
    startTransition(async () => {
      try {
        const outcome = await requestAccount(formData);
        if (outcome.ok) return setSent(true);
        setErrors(outcome.fields ?? {});
        setFailed(outcome.error);
      } catch {
        setFailed("network");
      }
    });
  }

  if (sent) return <Notice tone="success" title={labels.doneTitle}>{labels.done}</Notice>;
  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {failed && <Notice tone="error">{labels.errors[failed] ?? labels.errors.network}</Notice>}
      {(["first_name", "last_name", "phone"] as const).map((name) => (
        <Input key={name} id={`account-${name}`} name={name} label={labels.fields[name]} helper={name === "phone" ? labels.phoneHelper : undefined} error={errors[name] ? labels.errors[errors[name]] : undefined} required {...PROPS[name]} />
      ))}
      <Button type="submit" loading={pending} className="w-full">
        {pending ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}
