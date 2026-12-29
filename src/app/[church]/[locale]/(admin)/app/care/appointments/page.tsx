import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { fdate } from "@/modules/interviews/model";
import { isLate } from "@/modules/interviews/followup-model";
import { loadAssignments } from "@/modules/interviews/followup-queries";
import { CareTabs } from "@/modules/interviews/followup-views";
import { QueuePanel } from "@/modules/interviews/queue-panel";
import { workLine } from "@/modules/interviews/queue";
import { fold, groupPeople, labelIndex } from "@/modules/interviews/people";
import { interviewName, loadComments, loadInterviews } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { getWorkLabels } from "@/modules/members/ui";
import { todayIn } from "@/modules/members/celebrations";

type Props = PageProps<"/[church]/[locale]/app/care/appointments">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("interviews");
  return { title: t("title") };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** SLM App 7.5's interview page: every person received, the needs the pastors noted, their latest comment. */
export default async function InterviewsPage({ searchParams }: Props) {
  const [query, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("interviews")]);
  const access = await getMembersAccess(church.slug);
  const pastor = access.can("care.appointments.manage") || access.can("care.interviews.all");
  if (!pastor && !access.can("care.reception")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const formLabels = await getFormLabels();
  // The reception desk: the day's list, nothing of the register.
  if (!pastor) {
    return (
      <>
        <PageHeader title="Entretiens" description="Accueil des personnes qui viennent voir un pasteur." />
        <QueuePanel access={access} church={church} day={one(query.day)} formLabels={formLabels} interviews={[]} comments={[]} />
      </>
    );
  }
  const [interviews, comments, assignments] = await Promise.all([loadInterviews(access), loadComments(access), loadAssignments(access, [])]);
  const today = todayIn(church.timeZone);
  const people = groupPeople(interviews ?? [], comments);
  const labels = labelIndex(comments, people);
  const search = fold(one(query.q));
  const selected = one(query.need);
  const nameOf = (person: (typeof people)[number]) => {
    const source = person.interviews[0] ?? person.comments[0];
    return source ? interviewName(source) : person.externalName;
  };
  const phoneOf = (person: (typeof people)[number]) => person.interviews[0]?.person?.phone ?? person.comments[0]?.person?.phone ?? "";
  let rows = people;
  if (selected) rows = rows.filter((person) => person.labels.includes(selected));
  if (search) rows = rows.filter((person) => fold([nameOf(person), phoneOf(person), person.externalName, ...person.comments.map((comment) => `${comment.label} ${comment.body}`)].join(" ")).includes(search));
  rows = [...rows].sort((a, b) => b.last.localeCompare(a.last) || nameOf(a).localeCompare(nameOf(b)));
  const { situations } = await getWorkLabels();
  const workOf = (person: (typeof people)[number]) => workLine(person.interviews[0]?.person?.custom_fields as Record<string, string> | undefined, situations);
  const month = today.slice(0, 7);
  const href = (params: Record<string, string>) => {
    const next = new URLSearchParams({ ...(search ? { q: one(query.q) } : {}), ...(selected ? { need: selected } : {}), ...params });
    for (const [key, value] of [...next.entries()]) if (!value) next.delete(key);
    const text = next.toString();
    return `/app/care/appointments${text ? `?${text}` : ""}`;
  };
  const personHref = (person: (typeof people)[number]) =>
    person.personId ? `/app/care/appointments/person?m=${person.personId}` : `/app/care/appointments/person?x=${encodeURIComponent(person.externalName)}`;
  const chip = (active: boolean) => `rounded-full border-[1.5px] px-3 py-1.5 text-body-sm font-bold ${active ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50"}`;

  return (
    <>
      <PageHeader
        title="Entretiens"
        description="Suivi pastoral — chaque personne reçue, sa fiche complète et les notes des pasteurs. Visible uniquement par les responsables."
        actions={
          <Link href="/app/care/appointments/new" className={buttonClasses("primary")}>
            <Icon name="plus" className="size-4" />
            Nouvel entretien
          </Link>
        }
      />
      <CareTabs current="interviews" late={assignments.filter((row) => isLate(row, today)).length} />
      {interviews === null && <Notice tone="error">{t("failed")}</Notice>}

      <QueuePanel access={access} church={church} day={one(query.day)} formLabels={formLabels} interviews={interviews ?? []} comments={comments} />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Kpi label="Personnes suivies" value={formatNumber(people.length, locale)} />
        <Kpi label="Entretiens ce mois" value={formatNumber((interviews ?? []).filter((row) => row.interview_on.startsWith(month)).length, locale)} />
        <Kpi label="Notes du pasteur" value={formatNumber(comments.length, locale)} />
        <Kpi label="Besoins notés" value={formatNumber(labels.list.length, locale)} />
      </dl>

      <Panel>
        <form className="flex flex-wrap gap-2" role="search">
          {selected && <input type="hidden" name="need" value={selected} />}
          <label className="sr-only" htmlFor="q">Rechercher</label>
          <input id="q" name="q" type="search" defaultValue={one(query.q)} placeholder="Rechercher une personne, un besoin, un mot dans les notes…" className="min-w-0 flex-1 rounded-full border border-neutral-300 bg-neutral-0 px-4 py-2.5 text-body-sm" />
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {labels.list.length ? (
            <>
              <span className="mr-1 text-caption font-bold tracking-wider text-neutral-600 uppercase">Besoins notés par les pasteurs :</span>
              <Link href={href({ need: "" })} className={chip(!selected)} style={!selected ? { background: "var(--button-fill)" } : undefined}>
                Tous <i className="not-italic opacity-70">{people.length}</i>
              </Link>
              {labels.list.map((label) => (
                <Link key={label.key} href={href({ need: selected === label.key ? "" : label.key })} className={chip(selected === label.key)} style={selected === label.key ? { background: "var(--button-fill)" } : undefined}>
                  {label.text} <i className="not-italic opacity-70">{label.count}</i>
                </Link>
              ))}
            </>
          ) : (
            <span className="text-caption font-bold tracking-wider text-neutral-600 uppercase">Les besoins apparaîtront ici dès que les pasteurs auront écrit des notes.</span>
          )}
        </div>

        {selected && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning-soft bg-warning-soft px-4 py-2.5 text-body-sm text-warning-ink">
            <b>{labels.text(selected)}</b> · {rows.length} personne(s)
            <Link href={href({ need: "" })} className="font-semibold underline underline-offset-4">✕ Retirer le filtre</Link>
          </div>
        )}

        {rows.length === 0 ? (
          <p className="py-8 text-center text-body text-neutral-600">{people.length ? "Aucune personne ne correspond." : "Aucun entretien enregistré."}</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-body-sm">
              <thead>
                <tr className="border-b border-neutral-300 text-neutral-600">
                  <th scope="col" className="py-2 pr-3 font-medium">Personne</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Besoins et dernière note</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Dernière activité</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Entretiens</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Notes</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">Écrire</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((person) => {
                  const lastComment = person.comments[0];
                  return (
                    <tr key={person.key} className="border-b border-neutral-200 align-top hover:bg-neutral-50">
                      <th scope="row" className="py-2.5 pr-3 font-semibold text-neutral-900">
                        <Link href={personHref(person)} className="hover:underline">{nameOf(person)}</Link>{" "}
                        {!person.personId && <Badge>Non membre</Badge>}
                        {workOf(person) && <span className="block text-caption font-normal text-neutral-700">{workOf(person)}</span>}
                        {phoneOf(person) && <span className="block text-caption font-normal text-neutral-600">{phoneOf(person)}</span>}
                      </th>
                      <td className="py-2.5 pr-3">
                        {person.labels.length ? (
                          <span className="flex flex-wrap gap-1">
                            {person.labels.map((key) => (
                              <Badge key={key} tone={key === selected ? "warning" : "brand"}>{labels.text(key)}</Badge>
                            ))}
                          </span>
                        ) : (
                          <span className="text-neutral-500">—</span>
                        )}
                        {lastComment && (
                          <span className="mt-1 block text-caption text-neutral-600">
                            « {lastComment.body.slice(0, 90)}
                            {lastComment.body.length > 90 ? "…" : ""} »
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-neutral-700">{fdate(person.last)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{person.interviews.length}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{person.comments.length}</td>
                      <td className="py-2.5 text-right">
                        <Link href={`${personHref(person)}#note`} className={buttonClasses("ghost")}>📝 Écrire une note</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
