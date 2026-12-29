import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { ContentStatus } from "@/services/supabase/types";
import type { ActionFormLabels } from "./action-form";
import { STATUS_STYLE } from "./workflow";

const ACTION_ERRORS = ["notConnected", "signedOut", "invalid", "notAllowed", "slugTaken", "duplicate", "refused", "conflict", "insufficient", "monthClosed", "pendingEntries", "noTransfer", "noStock", "duplicateReference", "failed"] as const;
const FIELD_ERRORS = [
  "tooLong",
  "frRequired",
  "required",
  "slugInvalid",
  "slugTaken",
  "urlInvalid",
  "dateInvalid",
  "timeInvalid",
  "numberInvalid",
  "optionInvalid",
  "endBeforeStart",
  "periodOutside",
  "meterBack",
  "meterTooFast",
  "tankOver",
  "meterDate",
  "sameHour",
  "futureDate",
  "pastDate",
  "aboveMeter",
  "gapReason",
  "belowPaid",
  "aboveAmount",
  "aboveReached",
  "percentInvalid",
  "checksMissing",
  "hoursDisagree",
  "stockShort",
  "serialUsed",
  "hrefInvalid",
  "colourInvalid",
  "phoneInvalid",
  "emailInvalid",
  "fileRequired",
  "fileTooLarge",
  "fileType",
  "amountInvalid",
  "tooShort",
  "witnessRequired",
  "sameAccount",
  "referenceInvalid",
  "referenceUsed",
  "criterionRequired",
  "nameTaken",
  "nameLetters",
  "nameShort",
  "phoneCountry",
  "yearUnlikely",
  "tooOld",
  "tooYoungToMarry",
  "beforeBirth",
  "baptismAge",
  "childrenCount",
  "samePhone",
] as const;

/** Labels every CMS form needs, resolved once per page on the server. */
export async function getFormLabels(): Promise<ActionFormLabels> {
  const t = await getTranslations("cms");
  return {
    saving: t("form.saving"),
    saved: t("form.saved"),
    failed: t("form.failed"),
    preview: t("form.preview"),
    network: t("form.network"),
    errors: Object.fromEntries(ACTION_ERRORS.map((key) => [key, t(`errors.${key}`)])) as ActionFormLabels["errors"],
    fields: Object.fromEntries(FIELD_ERRORS.map((key) => [key, t(`errors.${key}`)])),
  };
}

const STATUSES: readonly ContentStatus[] = ["draft", "in_review", "approved", "published", "archived"];

export async function getStatusLabels(): Promise<Record<ContentStatus, string>> {
  const t = await getTranslations("cms.status");
  return Object.fromEntries(STATUSES.map((status) => [status, t(status)])) as Record<ContentStatus, string>;
}

export function StatusChip({ status, label }: { status: ContentStatus; label: string }) {
  return (
    <Badge tone={STATUS_STYLE[status].tone} icon={STATUS_STYLE[status].icon}>
      {label}
    </Badge>
  );
}

export function Panel({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`flex flex-col gap-5 p-4 md:p-6 ${className ?? ""}`}>
      {title && (
        <div className="flex flex-col gap-1">
          <h2 className="text-h3 font-semibold text-neutral-900">{title}</h2>
          {description && <p className="text-body-sm text-neutral-600">{description}</p>}
        </div>
      )}
      {children}
    </Card>
  );
}

/** Shown instead of a screen the signed-in user holds no permission for. */
export async function NoAccess() {
  const t = await getTranslations("cms");
  return (
    <Notice tone="info" title={t("noAccess.title")}>
      {t("noAccess.body")}
    </Notice>
  );
}

/** Checkbox row in the style of the other fields. */
export function Checkbox({
  id,
  name,
  label,
  helper,
  defaultChecked,
  disabled,
}: {
  id: string;
  name: string;
  label: string;
  helper?: string;
  defaultChecked: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-body font-medium text-neutral-900">
        <input
          id={id}
          name={name}
          type="checkbox"
          defaultChecked={defaultChecked}
          disabled={disabled}
          className="size-5 shrink-0 accent-(--brand-primary)"
        />
        {label}
      </label>
      {helper && <p className="pl-8 text-body-sm text-neutral-600">{helper}</p>}
    </div>
  );
}
