import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { CelebrationList } from "@/modules/members/celebration-list";
import { CELEBRATION_KINDS, CELEBRATION_PERIODS, celebrationKind, celebrationPeriod, todayIn } from "@/modules/members/celebrations";
import { fold } from "@/modules/members/people";
import { loadCelebrations } from "@/modules/members/celebrations-queries";

type Props = PageProps<"/[church]/[locale]/app/members/celebrations">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.celebrations");
  return { title: t("title") };
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Birthdays, wedding and baptism anniversaries to come, with a ready WhatsApp message for each. */
export default async function CelebrationsPage({ searchParams }: Props) {
  const [query, church, locale, t, m] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("members.celebrations"), getTranslations("members")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;

  const days = celebrationPeriod(first(query.days));
  const kind = celebrationKind(first(query.kind));
  const { rows, failed } = await loadCelebrations(access, days);
  const today = todayIn(church.timeZone);
  const search = (first(query.q) ?? "").trim().slice(0, 80);
  const wanted = fold(search).split(" ").filter(Boolean);
  const shown = rows.filter((row) => (!kind || row.kind === kind) && wanted.every((word) => fold(`${row.first_name} ${row.last_name} ${row.partner_name ?? ""}`).includes(word)));
  const todays = rows.filter((row) => row.occurs_on === today);
  const count = (value: (typeof CELEBRATION_KINDS)[number]) => rows.filter((row) => row.kind === value).length;
  const href = (next: { days?: number; kind?: string | null }) => {
    const params = new URLSearchParams();
    params.set("days", String(next.days ?? days));
    const k = next.kind === undefined ? kind : next.kind;
    if (k) params.set("kind", k);
    if (search) params.set("q", search);
    return `/app/members/celebrations?${params.toString()}`;
  };
  const chip = (active: boolean) => `rounded-full px-4 py-2 text-body-sm font-semibold transition-colors ${active ? "text-white shadow-elev-1" : "bg-neutral-0 text-neutral-700 hover:bg-neutral-100"}`;
  const activeStyle = { background: "var(--button-fill)" };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/members" className={buttonClasses("secondary")}>
            {m("profile.back")}
          </Link>
        }
      />
      {failed && <Notice tone="error">{m("list.failedBody")}</Notice>}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Kpi icon="gift" label={t("stats.today")} value={failed ? null : formatNumber(todays.length, locale)} note={todays.length ? todays.slice(0, 2).map((row) => row.first_name).join(", ") + (todays.length > 2 ? "…" : "") : t("stats.none")} />
        <Kpi icon="users" label={t("stats.birthdays", { days })} value={failed ? null : formatNumber(count("birthday"), locale)} />
        <Kpi icon="heart" label={t("stats.weddings", { days })} value={failed ? null : formatNumber(count("wedding"), locale)} />
        <Kpi icon="drop" label={t("stats.baptisms", { days })} value={failed ? null : formatNumber(count("baptism"), locale)} />
      </dl>

      <Panel>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <nav aria-label={t("choosePeriod")} className="flex flex-wrap gap-2">
            {CELEBRATION_PERIODS.map((option) => (
              <Link key={option} href={href({ days: option })} aria-current={option === days ? "page" : undefined} className={chip(option === days)} style={option === days ? activeStyle : undefined}>
                {option === 0 ? t("today") : option >= 90 ? t("months", { count: option === 90 ? 3 : 12 }) : t("period", { days: option })}
              </Link>
            ))}
          </nav>
          <nav aria-label={t("chooseKind")} className="flex flex-wrap gap-2">
            <Link href={href({ kind: null })} aria-current={!kind ? "page" : undefined} className={chip(!kind)} style={!kind ? activeStyle : undefined}>
              {t("kinds.all")} <span className="opacity-70">{rows.length}</span>
            </Link>
            {CELEBRATION_KINDS.map((option) => (
              <Link key={option} href={href({ kind: option })} aria-current={kind === option ? "page" : undefined} className={chip(kind === option)} style={kind === option ? activeStyle : undefined}>
                {t(`kinds.${option}s`)} <span className="opacity-70">{count(option)}</span>
              </Link>
            ))}
          </nav>
        </div>
        <form method="get" role="search" aria-label={t("find")} className="grid items-end gap-3 sm:grid-cols-[minmax(0,24rem)_auto]">
          <input type="hidden" name="days" value={days} />
          {kind && <input type="hidden" name="kind" value={kind} />}
          <Input id="q" name="q" type="search" label={t("find")} defaultValue={search} maxLength={80} />
          <button type="submit" className={buttonClasses("secondary", "justify-self-start")}>{t("findSubmit")}</button>
        </form>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <p className="text-body font-semibold text-neutral-800">{t("empty")}</p>
            <p className="max-w-xl text-body-sm text-neutral-600">{t("emptyBody")}</p>
          </div>
        ) : (
          <CelebrationList rows={shown} today={today} locale={locale} church={church.name} />
        )}
        <p className="text-caption text-neutral-600">{t("privacy")}</p>
      </Panel>
    </>
  );
}
