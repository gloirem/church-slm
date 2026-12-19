"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { signIn, type SignInError } from "./actions";
import { signInSchema, type SignInFieldError, type SignInValues } from "./sign-in-schema";

export interface SignInLabels {
  email: string;
  password: string;
  submit: string;
  submitting: string;
  errors: Record<SignInFieldError | SignInError, string>;
}

/** `next`: path of the application to open after sign-in (checked again on the server). */
export function SignInForm({ labels, next }: { labels: SignInLabels; next?: string }) {
  const { locale } = useAppPath();
  const [submitError, setSubmitError] = useState<SignInError | null>(null);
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
      const result = await signIn(locale, values, next);
      if (result) setSubmitError(result.error);
    } catch {
      setSubmitError("network");
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      {submitError && <Notice tone="error">{labels.errors[submitError]}</Notice>}
      <Input
        id="sign-in-email"
        type="email"
        label={labels.email}
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        error={fieldError(errors.email?.message)}
        {...register("email")}
      />
      <Input
        id="sign-in-password"
        type="password"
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
