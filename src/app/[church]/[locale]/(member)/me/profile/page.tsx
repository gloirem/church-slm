import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { buttonClasses } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { signOut } from "@/modules/auth/actions";
import { Panel } from "@/modules/cms/ui";
import { displayName, HOUSEHOLD_ROLES, INVERSE_KIND, isMemberStatus, RELATIONSHIP_KINDS, type RelationshipKind } from "@/modules/members/model";
import { getMemberStatusLabels, MemberStatusChip } from "@/modules/members/ui";
import { STAFF_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal.app");
  return { title: t("tabs.profile") };
}

const FACT = "flex flex-col gap-0.5";
const TERM = "text-body-sm text-neutral-600";
const VALUE = "text-body font-medium text-neutral-900";
const MISSING = "text-body text-neutral-600";

function Row({ href, icon, label }: { href: string; icon: IconName; label: string }) {
  return (
    <li>
      <Link href={href} className="member-row">
        <Icon name={icon} className="size-5 text-brand" />
        <span className="flex-1">{label}</span>
        <Icon name="chevron" className="size-4 text-neutral-500" />
      </Link>
    </li>
  );
}

/** "Moi": what the church has on record about the signed-in person, and the settings of the app. */
export default async function ProfilePage() {
  const [church, locale, t, a, m, h, common, admin, statusLabels, install] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("portal"),
    getTranslations("portal.app"),
    getTranslations("members"),
    getTranslations("households"),
    getTranslations("common"),
    getTranslations("admin"),
    getMemberStatusLabels(),
    getInstallLabels(),
  ]);
  await connection();
  const portal = await loadPortal(church.slug);
  if (portal.state === "preview" || portal.state === "signedOut") return null;
  if (portal.state === "failed") return <Notice tone="error">{t("failed")}</Notice>;

  const settings = (
    <>
      <ul className="member-rows">
        {portal.state === "ready" && <Row href="/me/edit" icon="edit" label={t("contact.edit")} />}
        {portal.state === "ready" && isModuleEnabled(church, "hr") && <Row href="/me/hr" icon="file" label={t("hr.title")} />}
        <Row href="/me/meetings" icon="users" label={t("meetings.title")} />
        <Row href="/me/data" icon="eye" label={t("data.title")} />
        <Row href="/reset-password" icon="lock" label={t("changePassword")} />
        {portal.staff && <Row href={STAFF_HOME} icon="chart" label={t("staffLink")} />}
        {church.externalSite && (
          <li>
            <a href={church.externalSite} target="_blank" rel="noopener noreferrer" className="member-row">
              <Icon name="globe" className="size-5 text-brand" />
              <span className="flex-1">{admin("visitSite")}</span>
              <Icon name="external" className="size-4 text-neutral-500" />
            </a>
          </li>
        )}
      </ul>
      <ul className="member-rows">
        <li className="member-row">
          <Icon name="globe" className="size-5 text-brand" />
          <span className="flex-1">{common("language")}</span>
          <LanguageSwitcher label={common("language")} names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }} />
        </li>
        <li>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="member-row w-full text-left text-danger">
              <Icon name="logout" className="size-5" />
              {admin("signOut")}
            </button>
          </form>
        </li>
      </ul>
    </>
  );
  const head = (name: string, detail: ReactNode) => (
    <section className="member-hero member-hero--profile">
      <span aria-hidden="true" className="member-avatar">{name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("")}</span>
      <div className="min-w-0">
        <h1>{name}</h1>
        {detail}
      </div>
    </section>
  );
  if (portal.state === "noRecord") {
    return (
      <>
        {head(a("tabs.profile"), <p>{portal.staff ? t("noRecord.staff") : t("noRecord.body", { church: church.name })}</p>)}
        <InstallApp labels={install} />
        {settings}
      </>
    );
  }

  const { person, member, household, links, baptism, attendance } = portal;
  const date = (value: string | null) => (value ? formatLongDate(value, locale, "UTC") : null);
  const status = member && isMemberStatus(member.status) ? member.status : null;
  const roleLabel = (role: string | null) =>
    role && (HOUSEHOLD_ROLES as readonly string[]).includes(role) ? h(`roles.${role as (typeof HOUSEHOLD_ROLES)[number]}`) : null;
  const kindLabel = (kind: string, recordedOnMe: boolean) => {
    const known = (RELATIONSHIP_KINDS as readonly string[]).includes(kind) ? (kind as RelationshipKind) : "other";
    return h(`kinds.${recordedOnMe ? known : INVERSE_KIND[known]}`);
  };

  const facts: [string, string | null][] = [
    [m("profile.number"), member?.member_number ?? null],
    [m("profile.branch"), portal.branchName],
    [m("profile.joined"), date(member?.joined_on ?? null)],
    [m("baptism.date"), date(baptism?.baptized_on ?? null)],
    [m("profile.born"), date(person.date_of_birth)],
    [m("profile.gender"), person.gender === "female" || person.gender === "male" ? m(`fields.${person.gender}`) : null],
  ];
  const contact: [string, string | null][] = [
    [m("profile.phone"), person.phone],
    [m("profile.email"), person.email],
    [m("profile.address"), person.address],
    [
      m("profile.language"),
      person.preferred_locale === "fr" || person.preferred_locale === "en" ? m(`fields.${person.preferred_locale}`) : null,
    ],
  ];

  const name = displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names });

  return (
    <>
      {head(name, <p>{[member?.member_number, portal.branchName].filter(Boolean).join(" · ")}</p>)}
      <div>
        {status ? <MemberStatusChip status={status} label={statusLabels[status]} /> : <Badge tone="neutral" icon="info">{t("notMember")}</Badge>}
      </div>
      <InstallApp labels={install} />
      {settings}
      <Panel title={t("record.title")} description={t("record.body")}>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {facts.map(([term, value]) => (
            <div key={term} className={FACT}>
              <dt className={TERM}>{term}</dt>
              <dd className={value ? VALUE : MISSING}>{value ?? m("profile.notGiven")}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title={t("contact.title")} description={t("contact.body")}>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {contact.map(([term, value]) => (
            <div key={term} className={FACT}>
              <dt className={TERM}>{term}</dt>
              <dd className={value ? `${VALUE} break-words` : MISSING}>{value ?? m("profile.notGiven")}</dd>
            </div>
          ))}
        </dl>
        <div>
          <Link href="/me/edit" className={buttonClasses("primary")}>
            <Icon name="edit" className="size-4" />
            {t("contact.edit")}
          </Link>
        </div>
      </Panel>

      <Panel title={t("attendance.title")} description={t("attendance.body")}>
        {attendance.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("attendance.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {attendance.slice(0, 10).map((row, index) => (
              <li key={`${row.held_on}-${index}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-neutral-900">{row.title}</p>
                <p className="text-body-sm text-neutral-600">{formatLongDate(row.held_on, locale, "UTC")}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={t("household.title")}>
        {household ? (
          <>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div className={FACT}>
                <dt className={TERM}>{h("family.household")}</dt>
                <dd className={VALUE}>{household.name}</dd>
              </div>
              <div className={FACT}>
                <dt className={TERM}>{m("profile.address")}</dt>
                <dd className={household.address ? VALUE : MISSING}>{household.address ?? m("profile.notGiven")}</dd>
              </div>
            </dl>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {household.people.map((mate) => (
                <li key={mate.personId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                  <p className="text-body font-medium text-neutral-900">
                    {displayName(mate)}
                    {mate.isMe && <span className="font-normal text-neutral-600"> · {t("household.me")}</span>}
                  </p>
                  {roleLabel(mate.role) && <p className="text-body-sm text-neutral-600">{roleLabel(mate.role)}</p>}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("household.none")}</p>
        )}
      </Panel>

      <Panel title={t("family.title")} description={t("family.body")}>
        {links.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{h("family.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {links.map((link) => (
              <li key={link.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                  <p className="text-body font-medium text-neutral-900">
                    {link.name ?? h("family.unknown")} · {kindLabel(link.kind, link.recordedOnMe)}
                  </p>
                  {link.phone && <p className="text-body-sm text-neutral-600">{link.phone}</p>}
                </div>
                {link.emergency && (
                  <Badge tone="warning" icon="phone">
                    {link.recordedOnMe ? h("family.emergency") : t("family.youAreEmergency")}
                  </Badge>
                )}
                {link.guardian && (
                  <Badge tone="info" icon="check">
                    {link.recordedOnMe ? h("family.guardian") : t("family.youAreGuardian")}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Notice tone="info">{t("correction", { church: church.name })}</Notice>
    </>
  );
}
