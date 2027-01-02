import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatClockTime, formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { addDays, presenceRates, rehearsalRef, rehearsalsBetween, type Moment, type TeamPart } from "@/modules/worship/model";
import { loadWorship, loadWorshipDepartments } from "@/modules/worship/queries";
import { rehearsalLine, SongSheet } from "@/modules/worship/views";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("worship.me");
  return { title: t("title") };
}

/** For the choir and the musicians: when to rehearse, and the approved songs with their words, notes and scores. */
export default async function MyWorshipPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("worship")]);
  await connection();
  const access = await getMembersAccess(church.slug);
  const departments = await loadWorshipDepartments(access);
  const department = departments.find((row) => row.id === query.m) ?? departments[0];
  const today = todayIn(church.timeZone);
  const data = department ? await loadWorship(access, department.id, today) : null;
  if (!department || !data) return <EmptyState title={t("me.none")} />;
  const base = `/me/worship?m=${department.id}`;
  const day = (value: string) => formatLongDate(`${value}T12:00:00Z`, locale, "UTC");

  // The staff reads everything; here they see what the choir sees.
  const lists = data.programmes.filter((row) => row.status === "approved");
  const songs = new Map(data.songs.map((song) => [song.id, song]));
  const list = lists.find((row) => row.id === query.programme);
  const song = typeof query.song === "string" ? songs.get(query.song) : undefined;
  if (song) {
    const pick = list?.songs.find((row) => row.song_id === song.id);
    return (
      <>
        <Link href={list ? `${base}&programme=${list.id}` : base} className="inline-flex min-h-11 items-center text-body-sm font-semibold text-link">‹ {t("me.all")}</Link>
        <PageHeader title={song.title} />
        <SongSheet song={song} files={data.files.filter((file) => file.song_id === song.id)} songKey={pick?.song_key} />
      </>
    );
  }
  const me = data.people.find((row) => row.is_me)?.person_id;
  const next = rehearsalsBetween(data.slots, data.rehearsals, today, addDays(today, 21)).slice(0, 5);
  const rate = me ? presenceRates(data.marks).get(me) : undefined;
  const coming = (list ? [list] : lists.filter((row) => row.held_on >= today).reverse());
  const learn = data.practice.flatMap((row) => songs.get(row.song_id) ?? []);
  const songRow = (id: string, title: string, note: string, programme?: string) => (
    <li key={`${programme}-${id}`}>
      <Link href={`${base}${programme ? `&programme=${programme}` : ""}&song=${id}`} className="member-row">
        <span className="min-w-0 flex-1">
          <span className="block">{title}</span>
          {note && <span className="block text-body-sm font-normal text-neutral-600">{note}</span>}
        </span>
        <span aria-hidden className="text-neutral-500">›</span>
      </Link>
    </li>
  );
  return (
    <>
      <PageHeader title={t("me.title")} description={department.name} />
      {departments.length > 1 && (
        <nav aria-label={t("choose")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {departments.map((row) => <Link key={row.id} href={`/me/worship?m=${row.id}`} aria-current={row.id === department.id ? "page" : undefined} className="service-chip">{row.name}</Link>)}
        </nav>
      )}
      <section aria-labelledby="lists" className="flex flex-col gap-4">
        <h2 id="lists" className="text-h3 font-extrabold tracking-tight text-neutral-900">{t("me.programmes")}</h2>
        {coming.length === 0 && <p className="text-body text-neutral-600">{t("me.programmesNone")}</p>}
        {coming.map((row) => {
          const mine = row.team.filter((member) => member.person_id === me).map((member) => t(`parts.${member.part as TeamPart}`));
          return (
            <article key={row.id} className="flex flex-col gap-2">
              <h3 className="text-body-lg font-bold text-neutral-900">
                {row.title}
                <span className="block text-body-sm font-normal text-neutral-600">{[day(row.held_on), row.starts_at && formatClockTime(row.starts_at.slice(0, 5), locale)].filter(Boolean).join(" · ")}</span>
              </h3>
              {mine.length > 0 && <p><Badge tone="info">{t("me.yourPart", { parts: mine.join(", ") })}</Badge></p>}
              {row.note && <p className="text-body-sm whitespace-pre-line text-neutral-700">{row.note}</p>}
              <ol className="member-rows">
                {row.songs.map((pick, index) => {
                  const item = songs.get(pick.song_id);
                  const key = pick.song_key || item?.song_key;
                  return item ? songRow(item.id, `${index + 1}. ${item.title}`, [t(`moments.${pick.moment as Moment}`), key && t("me.key", { key }), pick.lead_person_id && t("programmes.leads", { name: data.names.get(pick.lead_person_id) ?? t("nobody") }), pick.note].filter(Boolean).join(" · "), row.id) : null;
                })}
              </ol>
            </article>
          );
        })}
      </section>
      <Panel title={t("me.next")}>
        {next.length ? (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {next.map((row) => (
              <li key={rehearsalRef(row)} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className={`block font-semibold text-neutral-900 first-letter:uppercase ${row.cancelled ? "line-through" : ""}`}>{day(row.held_on)}</span>
                  <span className="text-body-sm text-neutral-600">{rehearsalLine(row, locale)}</span>
                </span>
                {row.cancelled && <Badge tone="danger">{t("rehearsals.cancelled")}</Badge>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("me.nextNone")}</p>
        )}
        {rate && rate.present + rate.absent > 0 && <p className="text-body-sm text-neutral-700">{t("me.mine", { percent: rate.percent })}</p>}
      </Panel>
      {learn.length > 0 && (
        <section aria-labelledby="learn" className="flex flex-col gap-2">
          <h2 id="learn" className="text-h3 font-extrabold tracking-tight text-neutral-900">{t("me.learn")}</h2>
          <ul className="member-rows">{learn.map((item) => songRow(item.id, item.title, [item.author, item.song_key && t("me.key", { key: item.song_key })].filter(Boolean).join(" · ")))}</ul>
        </section>
      )}
    </>
  );
}
