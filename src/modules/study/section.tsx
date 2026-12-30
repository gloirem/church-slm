import { getTranslations } from "next-intl/server";
import { getCurrentLocale } from "@/lib/tenant/current";
import { Panel } from "@/modules/cms/ui";
import { type StudyLabels, StudyPanel } from "./study-panel";

/** Public-domain Bibles and dictionaries, plain files on the church website. */
const LIBRARY = process.env.NEXT_PUBLIC_BIBLE_LIBRARY_URL ?? "https://saltnlightm.com/bibliotheque";

export async function StudySection({ insertInto, opened = false }: { insertInto?: string; opened?: boolean }) {
  const [t, locale] = await Promise.all([getTranslations("planning.study"), getCurrentLocale()]);
  return (
    <Panel title={t("title")} description={t("body")}>
      <StudyPanel library={LIBRARY} labels={t.raw("labels") as StudyLabels} insertInto={insertInto} opened={opened} locale={locale} />
    </Panel>
  );
}
