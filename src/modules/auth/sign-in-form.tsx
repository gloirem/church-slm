"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PasswordInput, type RevealLabels } from "@/components/ui/password-input";
import { useAppPath } from "@/i18n/navigation";
import { signIn, type SignInError } from "./actions";
import { signInSchema, type SignInFieldError, type SignInValues } from "./sign-in-schema";

export interface SignInLabels {
  login: string;
  password: string;
  reveal: RevealLabels;
  submit: string;
  submitting: string;
  errors: Record<SignInFieldError | SignInError, string>;
}

export interface ProfileTile {
  key: string;
  label: string;
}

/**
 * `next`: path of the application to open after sign-in (checked again on the server).
 * `profiles`: the "Profil" list; the choice only picks the page that opens.
 */
export function SignInForm({ labels, next, profiles, profilesLabel, profilesPlaceholder }: { labels: SignInLabels; next?: string; profiles?: ProfileTile[]; profilesLabel?: string; profilesPlaceholder?: string }) {
  const { locale } = useAppPath();
  const [submitError, setSubmitError] = useState<SignInError | null>(null);
  const [profile, setProfile] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), mode: "onTouched" });

  const fieldError = (message: string | undefined) =>
    message ? labels.errors[message as SignInFieldError] : undefined;

  async function onSubmit(values: SignInValues) {
    setSubmitError(null);
    try {
      // Redirects to the workspace on success; otherwise returns an error key.
      // `?next=` comes from a page that needed a sign-in; the server accepts known paths only.
      const wanted = next ?? (profile ? undefined : (new URLSearchParams(window.location.search).get("next") ?? undefined));
      const result = await signIn(locale, values, wanted, profile ?? undefined);
      if (result) setSubmitError(result.error);
    } catch {
      setSubmitError("network");
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      {profiles && profiles.length > 0 && (
        <Select id="sign-in-profile" label={profilesLabel ?? ""} value={profile ?? ""} onChange={(event) => setProfile(event.target.value || null)}>
          <option value="">{profilesPlaceholder}</option>
          {profiles.map((tile) => (
            <option key={tile.key} value={tile.key}>
              {tile.label}
            </option>
          ))}
        </Select>
      )}
      {submitError && <Notice tone="error">{labels.errors[submitError]}</Notice>}
      <Input
        id="sign-in-login"
        type="text"
        label={labels.login}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={fieldError(errors.login?.message)}
        {...register("login")}
      />
      <PasswordInput
        id="sign-in-password"
        reveal={labels.reveal}
        label={labels.password}
        autoComplete="current-password"
        error={fieldError(errors.password?.message)}
        {...register("password")}
      />
      <Button type="submit" loading={isSubmitting} className="w-full">
        {isSubmitting ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}
