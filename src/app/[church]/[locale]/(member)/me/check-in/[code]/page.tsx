import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { selfCheckIn } from "@/modules/attendance/actions";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { isCheckInCode, MEMBER_HOME } from "@/modules/portal/model";

type Props = PageProps<"/[church]/[locale]/me/check-in/[code]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.checkIn");
  return { title: t("title") };
}

/** Where the QR code shown at church opens: one button, "I am here". */
export default async function CheckInPage({ params }: Props) {
  const [{ code }, t, formLabels] = await Promise.all([params, getTranslations("portal.checkIn"), getFormLabels()]);
  if (!isCheckInCode(code)) notFound();
  return (
    <>
      <PageHeader title={t("title")} description={t("body")} />
      <Panel>
        <ActionForm action={selfCheckIn.bind(null, code)} labels={formLabels} submitLabel={t("submit")} connected redirectTo={MEMBER_HOME} />
        <p className="text-body-sm text-neutral-600">{t("refused")}</p>
        <div>
          <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        </div>
      </Panel>
    </>
  );
}
