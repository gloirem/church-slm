import { getTranslations } from "next-intl/server";
import { getFormLabels } from "@/modules/cms/ui";
import { DeleteButton, type DeleteLabels } from "./delete-button";
import type { RecycleKind } from "./model";

/**
 * "Supprimer" for a record created by mistake. `allowed`: whether to offer it
 * to this reader; the database checks the right again for the very record.
 * `redirectTo`: where to go once the page's own record is gone.
 */
export async function DeleteRecord({ kind, id, allowed, redirectTo }: { kind: RecycleKind; id: string; allowed: boolean; redirectTo?: string }) {
  if (!allowed) return null;
  const [t, form] = await Promise.all([getTranslations("recycle"), getFormLabels()]);
  const raw = t.raw as (key: string) => unknown;
  const labels: DeleteLabels = {
    open: t("open"), checking: t("checking"), title: raw("title") as string, body: t("body"), attached: raw("attached") as string, linksKept: raw("linksKept") as string,
    blocked: raw("blocked") as string, blockedHelp: t("blockedHelp"), reason: t("reason"), confirm: t("confirm"), cancel: t("cancel"),
    words: raw("words") as Record<string, string>, refusals: raw("refusals") as Record<string, string>, errors: form.errors,
  };
  return <DeleteButton kind={kind} id={id} redirectTo={redirectTo} labels={labels} />;
}
