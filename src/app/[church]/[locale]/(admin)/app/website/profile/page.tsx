import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type { Locale } from "@/i18n/config";
import { getCurrentChurch } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { saveProfile } from "@/modules/cms/actions";
import { BrandFields } from "@/modules/cms/brand-fields";
import { LocaleTabs } from "@/modules/cms/locale-tabs";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("profile") };
}

/** Platform default brand (globals.css), used when the church sets no colour. */
const DEFAULT_BRAND = { primary: "#24476B", accent: "#9A5522" };
const SOCIAL = ["facebook", "youtube", "instagram", "whatsapp_channel"] as const;

export default async function ProfilePage() {
  const [church, t, common, formLabels] = await Promise.all([
    getCurrentChurch(),
    getTranslations("cms"),
    getTranslations("common"),
    getFormLabels(),
  ]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;
  const [profile, media] = await Promise.all([access.source.profile(), access.source.allMedia()]);
  const canWrite = access.canForChurch("cms.publish");
  const images = media.filter((asset) => asset.mime_type.startsWith("image/"));

  const i18n = (value: unknown, language: Locale) => ((value ?? {}) as Record<string, string>)[language] ?? "";
  const social = (profile?.social ?? {}) as Record<string, string>;
  const label = (name: string) => t(`fields.${name}`);
  const optional = common("optional");

  const languagePanel = (language: Locale) => (
    <>
      <Input
        id={`welcome_headline_${language}`}
        name={`welcome_headline_${language}`}
        label={label("welcome_headline")}
        defaultValue={i18n(profile?.welcome_headline, language)}
        maxLength={120}
        readOnly={!canWrite}
      />
      <Textarea
        id={`welcome_message_${language}`}
        name={`welcome_message_${language}`}
        label={label("welcome_message")}
        defaultValue={i18n(profile?.welcome_message, language)}
        maxLength={400}
        rows={3}
        readOnly={!canWrite}
      />
      <Input
        id={`pastor_name_${language}`}
        name={`pastor_name_${language}`}
        label={label("pastor_name")}
        defaultValue={i18n(profile?.pastor_name_i18n, language) || (language === "fr" ? (profile?.pastor_name ?? "") : "")}
        maxLength={120}
        readOnly={!canWrite}
      />
      <Input
        id={`pastor_title_${language}`}
        name={`pastor_title_${language}`}
        label={label("pastor_title")}
        defaultValue={i18n(profile?.pastor_title, language)}
        maxLength={120}
        readOnly={!canWrite}
      />
      <Textarea
        id={`pastor_message_${language}`}
        name={`pastor_message_${language}`}
        label={label("pastor_message")}
        defaultValue={i18n(profile?.pastor_message, language)}
        maxLength={1200}
        rows={5}
        readOnly={!canWrite}
      />
    </>
  );

  const imageSelect = (name: "logo_media_id" | "hero_media_id") => (
    <Select id={name} name={name} label={label(name)} helper={t(`help.${name}`)} defaultValue={profile?.[name] ?? ""} disabled={!canWrite}>
      <option value="">{t("profile.noImage")}</option>
      {images.map((asset) => (
        <option key={asset.id} value={asset.id}>
          {asset.storage_path.split("/").pop()}
        </option>
      ))}
    </Select>
  );

  return (
    <>
      <PageHeader title={t("areas.profile")} description={t("overview.about.profile")} />
      <ActionForm
        action={saveProfile}
        labels={formLabels}
        submitLabel={t("editor.save")}
        connected={access.connected}
        allowed={canWrite}
        warnOnLeave
        className="gap-6"
      >
        <Panel title={t("profile.welcome")} description={t("profile.welcomeHint")}>
          <LocaleTabs
            label={t("editor.languages")}
            names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
            panels={{ fr: languagePanel("fr"), en: languagePanel("en") }}
          />
        </Panel>

        <Panel title={t("profile.contact")}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Input
              id="address_fr"
              name="address_fr"
              label={label("address_fr")}
              defaultValue={i18n(profile?.address_i18n, "fr") || (profile?.address ?? "")}
              maxLength={300}
              readOnly={!canWrite}
            />
            <Input
              id="address_en"
              name="address_en"
              label={label("address_en")}
              defaultValue={i18n(profile?.address_i18n, "en")}
              maxLength={300}
              readOnly={!canWrite}
            />
            <Input
              id="landmark_fr"
              name="landmark_fr"
              label={label("landmark_fr")}
              helper={t("help.landmark")}
              optionalLabel={optional}
              defaultValue={i18n(profile?.landmark, "fr")}
              maxLength={200}
              readOnly={!canWrite}
            />
            <Input
              id="landmark_en"
              name="landmark_en"
              label={label("landmark_en")}
              optionalLabel={optional}
              defaultValue={i18n(profile?.landmark, "en")}
              maxLength={200}
              readOnly={!canWrite}
            />
            <Input id="phone" name="phone" type="tel" label={label("phone")} defaultValue={profile?.phone ?? ""} maxLength={32} readOnly={!canWrite} />
            <Input id="whatsapp" name="whatsapp" label={label("whatsapp")} helper={t("help.whatsapp")} defaultValue={profile?.whatsapp ?? ""} maxLength={120} readOnly={!canWrite} />
            <Input id="email" name="email" type="email" label={label("email")} defaultValue={profile?.email ?? ""} maxLength={254} readOnly={!canWrite} />
            {SOCIAL.map((network) => (
              <Input
                key={network}
                id={network}
                name={network}
                type="url"
                label={label(network)}
                optionalLabel={optional}
                defaultValue={social[network] ?? ""}
                placeholder="https://"
                maxLength={300}
                readOnly={!canWrite}
              />
            ))}
          </div>
        </Panel>

        <Panel title={t("profile.brand")} description={t("profile.brandHint")}>
          <BrandFields
            primary={profile?.brand_primary ?? ""}
            accent={profile?.brand_accent ?? ""}
            defaults={{ primary: church.brand.primary ?? DEFAULT_BRAND.primary, accent: church.brand.accent ?? DEFAULT_BRAND.accent }}
            labels={{
              primary: label("brand_primary"),
              accent: label("brand_accent"),
              helper: t("brand.helper"),
              picker: t("brand.picker"),
              pass: t.raw("brand.pass"),
              fail: t.raw("brand.fail"),
              adjusted: t.raw("brand.adjusted"),
              invalid: t("brand.invalid"),
              empty: t("brand.empty"),
              preview: t("brand.preview"),
              sampleEyebrow: t("brand.sampleEyebrow"),
              sampleTitle: church.name,
              sampleButton: t("brand.sampleButton"),
              sampleLink: t("brand.sampleLink"),
            }}
          />
          <div className="grid gap-5 border-t border-neutral-200 pt-5 sm:grid-cols-2">
            {imageSelect("logo_media_id")}
            {imageSelect("hero_media_id")}
          </div>
        </Panel>
      </ActionForm>
    </>
  );
}
