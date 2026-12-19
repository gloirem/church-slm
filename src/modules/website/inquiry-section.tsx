import { getTranslations } from "next-intl/server";
import { isSupabaseConfigured } from "@/services/supabase/config";
import type { InquiryKind } from "./contact-schema";
import { LazyInquiryForm } from "./inquiry-form-lazy";

/** The contact or visit form with its labels resolved on the server. */
export async function InquirySection({ kind, church }: { kind: InquiryKind; church: string }) {
  const [t, common] = await Promise.all([getTranslations("forms.inquiry"), getTranslations("common")]);
  const error = (key: string) => t(`errors.${key}`);

  return (
    <LazyInquiryForm
      kind={kind}
      connected={isSupabaseConfigured()}
      labels={{
        name: t("name"),
        email: t("email"),
        phone: t("phone"),
        phoneHelper: t("phoneHelper"),
        message: kind === "visit" ? t("visitMessage") : t("message"),
        consent: t("consent", { church }),
        optional: common("optional"),
        submit: kind === "visit" ? t("submitVisit") : t("submit"),
        submitting: t("submitting"),
        sentTitle: t("sentTitle"),
        sentBody: t("sentBody", { church }),
        again: t("again"),
        notConnected: t("notConnected"),
        errors: {
          nameRequired: error("nameRequired"),
          nameTooLong: error("nameTooLong"),
          emailInvalid: error("emailInvalid"),
          phoneInvalid: error("phoneInvalid"),
          contactRequired: error("contactRequired"),
          messageRequired: error("messageRequired"),
          messageTooLong: error("messageTooLong"),
          consentRequired: error("consentRequired"),
          invalid: error("invalid"),
          rateLimited: error("rateLimited"),
          network: error("network"),
        },
      }}
    />
  );
}
