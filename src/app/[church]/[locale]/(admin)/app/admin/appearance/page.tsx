import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch } from "@/lib/tenant/current";
import { saveAppearance } from "@/modules/appearance/actions";
import { AppearanceEditor, type EditorLabels } from "@/modules/appearance/editor";
import { BACKGROUNDS, CHART_PRESETS, CHART_STYLES, CORNERS, LOOKS, MENUS } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { AdminTabs } from "@/modules/administration/views";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("appearance");
  return { title: t("title") };
}

/** Administration → Apparence: the church's colours, charts and style, taken from its logo if wished. */
export default async function AppearancePage() {
  const [church, t, formLabels] = await Promise.all([getCurrentChurch(), getTranslations("appearance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId || !(access.can("settings.view") || access.can("settings.manage") || access.can("organization.edit"))) return <NoAccess />;
  const canEdit = access.can("settings.manage") || access.can("organization.edit");
  const appearance = await getAppearance(church.slug);
  const say = t as unknown as (key: string) => string;
  const map = <T extends string>(keys: readonly T[], prefix: string) => Object.fromEntries(keys.map((key) => [key, say(`${prefix}.${key}`)])) as Record<T, string>;
  const labels: EditorLabels = {
    looksTitle: t("looks.title"), looksHelp: t("looks.help"), lookChosen: (t.raw as (key: string) => string)("looks.chosen"), looks: map(LOOKS, "looks.names"), looksAbout: map(LOOKS, "looks.about"),
    logoTitle: t("logo.title"), logoHelp: t("logo.help"), logoChange: t("logo.change"), logoRemove: t("logo.remove"), logoNone: t("logo.none"),
    logoTooBig: t("logo.tooBig"), fromLogo: t("logo.fromLogo"), fromLogoDone: t("logo.fromLogoDone"), fromLogoNone: t("logo.fromLogoNone"),
    found: t("logo.found"), useAsPrimary: t("logo.useAsPrimary"), useAsAccent: t("logo.useAsAccent"),
    colorsTitle: t("colors.title"), primary: t("colors.primary"), primaryHelp: t("colors.primaryHelp"), accent: t("colors.accent"), accentHelp: t("colors.accentHelp"),
    heroFrom: t("colors.heroFrom"), heroTo: t("colors.heroTo"), menu: t("colors.menu"), menus: map(MENUS, "colors.menus"),
    chartsTitle: t("charts.title"), palette: t("charts.palette"), presets: map(Object.keys(CHART_PRESETS), "charts.presets"), presetLogo: t("charts.presetLogo"),
    chartStyle: t("charts.style"), chartStyles: map(CHART_STYLES, "charts.styles"),
    styleTitle: t("style.title"), corners: t("style.corners"), cornerOptions: map(CORNERS, "style.cornerOptions"), background: t("style.background"), backgrounds: map(BACKGROUNDS, "style.backgrounds"),
    preview: t("previewTitle"), previewHello: t("sample.hello"), previewMenu: t("sample.menu"), previewOther: t("sample.other"), previewButton: t("sample.button"),
    previewSecondary: t("sample.secondary"), previewMembers: t("sample.members"), previewVisitors: t("sample.visitors"), previewFamilies: t("sample.families"),
    previewChart: t("sample.chart"), reset: t("reset"), resetDone: t("resetDone"),
  };
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <AdminTabs current="appearance" />
      <ActionForm action={saveAppearance} labels={formLabels} submitLabel={t("save")} connected allowed={canEdit}>
        <AppearanceEditor
          initial={appearance.settings}
          theme={church.staff?.theme}
          initialLogo={appearance.logo}
          fallbackLogo={church.staff?.logo ?? null}
          labels={labels}
          canEdit={canEdit}
        />
      </ActionForm>
    </>
  );
}
