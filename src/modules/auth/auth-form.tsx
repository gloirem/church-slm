"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PasswordInput, type RevealLabels } from "@/components/ui/password-input";
import { useAppPath } from "@/i18n/navigation";
import { acceptInvitation, requestPasswordReset, setPasswordByLink, signUpForInvitation, updatePassword } from "./actions";
import { AUTH_FIELDS, AUTH_SCHEMAS, type AuthFormKind, type AuthFormResult } from "./schemas";

export interface AuthFormLabels {
  fields: Record<"email" | "password" | "confirm", string>;
  passwordHelper: string;
  reveal: RevealLabels;
  submit: string;
  submitting: string;
  errors: Record<string, string>;
  notices: Record<string, string>;
}

const FIELD_PROPS = {
  email: { type: "email", autoComplete: "email", inputMode: "email", autoCapitalize: "none", spellCheck: false },
  password: { autoComplete: "new-password" },
  confirm: { autoComplete: "new-password" },
} as const;

/**
 * Forms that create or recover a login: "forgot my password", "choose a new
 * password", "create my account" (invitation). The message shown is always the
 * server's answer; typed values are kept when a request fails.
 */
export function AuthForm({ kind, token, labels }: { kind: AuthFormKind; token?: string; labels: AuthFormLabels }) {
  const { locale } = useAppPath();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Exclude<AuthFormResult, undefined> | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(
      [...new FormData(event.currentTarget).entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
    const parsed = AUTH_SCHEMAS[kind].safeParse(values);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setResult(null);
    startTransition(async () => {
      try {
        const outcome =
          kind === "forgot"
            ? await requestPasswordReset(locale, values)
            : kind === "reset"
              ? await updatePassword(locale, values)
              : kind === "link"
                ? await setPasswordByLink(locale, token ?? "", values)
                : await signUpForInvitation(locale, token ?? "", values);
        if (outcome) setResult(outcome);
      } catch {
        setResult({ error: "network" });
      }
    });
  }

  if (result && "notice" in result) {
    return (
      <Notice tone="success">{labels.notices[result.notice]}</Notice>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {result && (
        <Notice tone="error">{labels.errors[result.error] ?? labels.errors.failed}</Notice>
      )}
      {AUTH_FIELDS[kind].map((name) => {
        const field = {
          id: `${kind}-${name}`,
          name,
          label: labels.fields[name],
          helper: name === "password" ? labels.passwordHelper : undefined,
          error: fieldErrors[name] ? (labels.errors[fieldErrors[name]] ?? labels.errors.invalid) : undefined,
        };
        return name === "email" ? <Input key={name} {...field} {...FIELD_PROPS.email} /> : <PasswordInput key={name} reveal={labels.reveal} {...field} {...FIELD_PROPS[name]} />;
      })}
      <Button type="submit" loading={pending} className="w-full">
        {pending ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}

/** "Join" button for a person who is already signed in. */
export function AcceptInvitationButton({
  token,
  labels,
}: {
  token: string;
  labels: Pick<AuthFormLabels, "submit" | "submitting" | "errors">;
}) {
  const { locale } = useAppPath();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function accept() {
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await acceptInvitation(locale, token);
        if (outcome && "error" in outcome) setError(outcome.error);
      } catch {
        setError("network");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>
      )}
      <Button type="button" onClick={accept} loading={pending} className="w-full">
        {pending ? labels.submitting : labels.submit}
      </Button>
    </div>
  );
}
