import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { IMPORT_MAX_ROWS } from "@/modules/members/csv";
import { ImportPanel } from "@/modules/members/import-panel";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.import");
  return { title: t("title") };
}

const TEMPLATE = "Nom;Prénom;Postnom;Sexe;Date de naissance;Téléphone;E-mail;Adresse;Date d’adhésion;Statut\r\n";
const DETAILS = ["email", "phone", "name", "namesRequired", "dateInvalid", "optionInvalid", "other"] as const;
const DETAIL_KEYS: Record<string, (typeof DETAILS)[number]> = {
  "first name and last name are required": "namesRequired",
  "date not recognised (use YYYY-MM-DD)": "dateInvalid",
  "status or gender not recognised": "optionInvalid",
};

/** Brings an existing member list (a spreadsheet saved as CSV) onto the register. */
export default async function ImportPage() {
  const [church, t, m, formLabels] = await Promise.all([
    getCurrentChurch(),
    getTranslations("members.import"),
    getTranslations("members"),
    getFormLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.create")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;
  const branches = access.branchesFor("persons.create");
  const details: Record<string, string> = Object.fromEntries(DETAILS.map((key) => [key, t(`details.${key}`)]));
  for (const [message, key] of Object.entries(DETAIL_KEYS)) details[message] = t(`details.${key}`);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description", { max: IMPORT_MAX_ROWS })}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {m("profile.back")}
          </Link>
        }
      />
      <Panel title={t("prepare")}>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-body text-neutral-900">
          <li>{t("step1")}</li>
          <li>{t("step2")}</li>
          <li>{t("step3")}</li>
        </ol>
        <div>
          <a href={`data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(TEMPLATE)}`} download="modele-membres.csv" className={buttonClasses("secondary")}>
            {t("template")}
          </a>
        </div>
      </Panel>
      <Panel title={t("file")}>
        <ImportPanel
          branches={branches}
          labels={{
            branch: m("fields.branch"),
            file: t("chooseFile"),
            fileHelper: t("chooseFileHelper"),
            paste: t("paste"),
            pasteHelper: t("pasteHelper"),
            check: t("check"),
            checking: t("checking"),
            confirm: t("confirm", { count: "{count}" }),
            importing: t("importing"),
            checked: t("checked"),
            done: t("done"),
            nothingReady: t("nothingReady"),
            unknownColumns: t("unknownColumns"),
            line: t("line"),
            person: t("person"),
            result: t("result"),
            outcomes: { ready: t("outcomes.ready"), created: t("outcomes.created"), duplicate: t("outcomes.duplicate"), error: t("outcomes.error") },
            details,
            problems: { missingNames: t("problems.missingNames"), tooMany: t("problems.tooMany", { max: IMPORT_MAX_ROWS }), empty: t("problems.empty") },
            errors: formLabels.errors,
          }}
        />
      </Panel>
    </>
  );
}
