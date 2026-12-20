import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { PAYMENT_METHODS, PROVIDERS } from "./model";

/** How the money came: cash, mobile money (operator and transaction reference), bank, other. */
export async function PaymentFields({ id, defaultMethod = "cash" }: { id: string; defaultMethod?: string }) {
  const t = await getTranslations("finance");
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Select id={`pm_${id}`} name="payment_method" label={t("payment.method")} defaultValue={defaultMethod}>
        {PAYMENT_METHODS.map((method) => (
          <option key={method} value={method}>
            {t(`payment.methods.${method}`)}
          </option>
        ))}
      </Select>
      <Select id={`pp_${id}`} name="payment_provider" label={t("payment.provider")} helper={t("payment.providerHelper")} defaultValue="">
        <option value="">—</option>
        {PROVIDERS.map((provider) => (
          <option key={provider} value={provider}>
            {t(`payment.providers.${provider}`)}
          </option>
        ))}
      </Select>
      <Input id={`pr_${id}`} name="payment_reference" label={t("payment.reference")} helper={t("payment.referenceHelper")} maxLength={80} autoComplete="off" />
    </div>
  );
}

/** "M-Pesa · QX7ABC123", "Banque · VIR-889", "Espèces". */
export async function paymentLabel(row: { payment_method: string | null; payment_provider: string | null; payment_reference: string | null }) {
  const t = await getTranslations("finance");
  if (!row.payment_method) return null;
  const how = row.payment_provider && row.payment_method !== "cash" ? t(`payment.providers.${row.payment_provider as (typeof PROVIDERS)[number]}`) : t(`payment.methods.${row.payment_method as (typeof PAYMENT_METHODS)[number]}`);
  return [how, row.payment_reference].filter(Boolean).join(" · ");
}
