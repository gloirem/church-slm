"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { submitInquiry } from "./actions";
import {
  inquirySchema,
  type InquiryError,
  type InquiryFieldError,
  type InquiryKind,
  type InquiryValues,
} from "./contact-schema";

export interface InquiryFormLabels {
  name: string;
  email: string;
  phone: string;
  phoneHelper: string;
  message: string;
  consent: string;
  optional: string;
  submit: string;
  submitting: string;
  sentTitle: string;
  sentBody: string;
  again: string;
  notConnected: string;
  errors: Record<InquiryFieldError | Exclude<InquiryError, "notConnected">, string>;
}

/**
 * Contact and visit form. With no database configured it says so plainly and
 * stays disabled; "sent" appears only after the server has confirmed.
 */
export function InquiryForm({
  kind,
  connected,
  labels,
}: {
  kind: InquiryKind;
  connected: boolean;
  labels: InquiryFormLabels;
}) {
  const { locale } = useAppPath();
  const [status, setStatus] = useState<"idle" | "sent" | InquiryError>("idle");
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InquiryValues>({
    resolver: zodResolver(inquirySchema),
    mode: "onTouched",
    defaultValues: { kind, name: "", email: "", phone: "", message: "", consent: false },
  });
  const fieldError = (message: string | undefined) =>
    message ? labels.errors[message as InquiryFieldError] : undefined;

  async function onSubmit(values: InquiryValues) {
    setStatus("idle");
    try {
      const result = await submitInquiry(locale, values);
      if (result.ok) reset();
      setStatus(result.ok ? "sent" : result.error);
    } catch {
      setStatus("network");
    }
  }

  if (status === "sent") {
    return (
      <div className="flex flex-col items-start gap-4">
        <Notice tone="success" title={labels.sentTitle}>
          {labels.sentBody}
        </Notice>
        <Button variant="secondary" onClick={() => setStatus("idle")}>
          {labels.again}
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
      {!connected && <Notice tone="pending">{labels.notConnected}</Notice>}
      {status !== "idle" && (
        <Notice tone="error">{status === "notConnected" ? labels.notConnected : labels.errors[status]}</Notice>
      )}
      <fieldset disabled={!connected} className="flex min-w-0 flex-col gap-5">
        <input type="hidden" {...register("kind")} />
        <Input
          id={`${kind}-name`}
          label={labels.name}
          autoComplete="name"
          error={fieldError(errors.name?.message)}
          {...register("name")}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            id={`${kind}-phone`}
            type="tel"
            inputMode="tel"
            label={labels.phone}
            helper={labels.phoneHelper}
            autoComplete="tel"
            error={fieldError(errors.phone?.message)}
            {...register("phone")}
          />
          <Input
            id={`${kind}-email`}
            type="email"
            inputMode="email"
            label={labels.email}
            optionalLabel={labels.optional}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            error={fieldError(errors.email?.message)}
            {...register("email")}
          />
        </div>
        <Textarea
          id={`${kind}-message`}
          label={labels.message}
          optionalLabel={kind === "visit" ? labels.optional : undefined}
          rows={5}
          error={fieldError(errors.message?.message)}
          {...register("message")}
        />
        <div className="flex flex-col gap-1.5">
          <label className="flex min-h-11 items-start gap-3 text-body-sm text-neutral-700">
            <input
              type="checkbox"
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? `${kind}-consent-error` : undefined}
              className="mt-0.5 size-5 shrink-0 rounded-sm border-neutral-500 accent-(--brand-primary)"
              {...register("consent")}
            />
            <span>{labels.consent}</span>
          </label>
          {errors.consent && (
            <p id={`${kind}-consent-error`} className="flex items-start gap-1.5 text-body-sm font-medium text-danger">
              <Icon name="alert" className="mt-0.5 size-4" />
              {fieldError(errors.consent.message)}
            </p>
          )}
        </div>
        <Button type="submit" loading={isSubmitting} className="self-stretch sm:self-start">
          {isSubmitting ? labels.submitting : labels.submit}
        </Button>
      </fieldset>
    </form>
  );
}
