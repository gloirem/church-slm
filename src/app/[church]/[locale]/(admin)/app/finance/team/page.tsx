import type { Metadata } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { saveTeamPost, startTeam } from "@/modules/finance/detail-actions";
import { FinanceNav } from "@/modules/finance/nav";
import { loadTeam } from "@/modules/finance/queries";
import { DECISIONS, DUTIES, isDuty, levelFor, STARTING_POSTS } from "@/modules/finance/team";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("team.title") };
}

const VIEWS = ["posts", "chart", "decisions"] as const;
type Post = Awaited<ReturnType<typeof loadTeam>>["posts"][number];

/** Who does what in the finances: the posts, whom each answers to, and which role takes which decision. */
export default async function FinanceTeamPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const view = VIEWS.find((key) => key === query.view) ?? "posts";
  const { posts, roles } = await loadTeam(access);
  const canManage = access.can("finance.manage");
  const titles = new Map(posts.map((post) => [post.id, post.post]));
  const shownRoles = roles.filter((role) => role.people.length > 0 || ["treasurer", "finance_officer", "senior_pastor", "board_chair", "board_member", "auditor"].includes(role.code));
  const tone = { E: "bg-success-soft text-success-ink", V: "bg-info-soft text-info-ink", A: "bg-warning-soft text-warning-ink", C: "bg-neutral-100 text-neutral-700" } as const;
  const fields = (post: Post | null) => {
    const id = post?.id ?? "new";
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id={`post_${id}`} name="post" label={t("team.post")} defaultValue={post?.post ?? ""} maxLength={120} required autoComplete="off" />
          <Input id={`holder_${id}`} name="holder" label={t("team.holder")} helper={t("team.holderHelper")} defaultValue={post?.holder ?? ""} maxLength={120} autoComplete="off" />
          <Select id={`duty_${id}`} name="duty" label={t("team.duty")} defaultValue={post?.duty ?? "treasurer"}>
            {DUTIES.map((key) => (
              <option key={key} value={key}>
                {t(`team.duties.${key}`)}
              </option>
            ))}
          </Select>
          <Select id={`under_${id}`} name="reports_to" label={t("team.reportsTo")} defaultValue={post?.reports_to ?? ""}>
            <option value="">{t("team.nobody")}</option>
            {posts
              .filter((row) => row.id !== post?.id)
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {row.post}
                </option>
              ))}
          </Select>
          <Input id={`phone_${id}`} name="phone" type="tel" label={t("team.phone")} defaultValue={post?.phone ?? ""} maxLength={40} autoComplete="off" />
          <Select id={`active_${id}`} name="active" label={t("recurring.state")} defaultValue={post && !post.active ? "off" : "on"}>
            <option value="on">{t("team.active")}</option>
            <option value="off">{t("team.inactive")}</option>
          </Select>
        </div>
        <Textarea id={`duties_${id}`} name="duties" rows={4} label={t("team.dutiesLabel")} helper={t("team.dutiesHelper")} defaultValue={post?.duties ?? ""} maxLength={2000} />
      </>
    );
  };
  const branch = (post: Post, seen: Set<string>): ReactNode => {
    if (seen.has(post.id)) return null;
    seen.add(post.id);
    const under = posts.filter((row) => row.reports_to === post.id && !seen.has(row.id));
    return (
      <li key={post.id} className="flex flex-col gap-2">
        <div className={`w-fit max-w-full rounded-lg border-l-4 bg-neutral-50 px-4 py-2.5 ${post.active ? "" : "opacity-60"}`} style={{ borderLeftColor: `var(--chart-${DUTIES.indexOf(isDuty(post.duty) ? post.duty : "treasurer") + 1})` }}>
          <p className="text-body font-semibold text-neutral-900">{post.holder || post.post}</p>
          <p className="text-caption text-neutral-600">{[post.holder ? post.post : null, isDuty(post.duty) ? t(`team.duties.${post.duty}`) : null, post.active ? null : t("team.inactive")].filter(Boolean).join(" · ")}</p>
        </div>
        {under.length > 0 && <ul className="ml-4 flex flex-col gap-2 border-l border-neutral-300 pl-4 md:ml-6 md:pl-6">{under.map((row) => branch(row, seen))}</ul>}
      </li>
    );
  };
  const seen = new Set<string>();
  const roots = posts.filter((post) => !post.reports_to);
  const chart = [...roots, ...posts].map((post) => branch(post, seen));

  return (
    <>
      <PageHeader title={t("team.title")} description={t("team.body")} />
      <FinanceNav current="team" access={access} />
      <nav aria-label={t("team.title")} className="flex flex-wrap gap-2">
        {VIEWS.map((key) => (
          <Link key={key} href={`/app/finance/team?view=${key}`} aria-current={key === view ? "page" : undefined} className={buttonClasses(key === view ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {t(`team.views.${key}`)}
          </Link>
        ))}
      </nav>
      {posts.length === 0 && view !== "decisions" && (
        <Panel title={t("team.start")} description={t("team.startBody")}>
          {canManage && <ActionForm action={startTeam.bind(null, STARTING_POSTS.map((post) => ({ key: post.key, duty: post.duty, under: post.under, post: t(`team.posts.${post.key}.post`), duties: t(`team.posts.${post.key}.duties`) })))} labels={formLabels} submitLabel={t("team.startSubmit")} connected quiet />}
        </Panel>
      )}
      {view === "posts" && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {posts.map((post) => (
              <Panel key={post.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-h3 font-semibold text-neutral-900">{post.post}</h2>
                    <p className="text-body-sm text-neutral-600">{[post.holder ?? t("team.vacant"), post.phone, post.reports_to ? t("team.under", { post: titles.get(post.reports_to) ?? "—" }) : t("team.top")].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className="flex gap-2">
                    {isDuty(post.duty) && <Badge tone="info">{t(`team.duties.${post.duty}`)}</Badge>}
                    {!post.active && <Badge tone="neutral">{t("team.inactive")}</Badge>}
                  </span>
                </div>
                {post.duties && (
                  <ul className="list-disc pl-5 text-body-sm text-neutral-800">
                    {post.duties.split("\n").filter((line) => line.trim()).map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                )}
                {canManage && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("recurring.edit")}</summary>
                    <div className="pt-3">
                      <ActionForm action={saveTeamPost.bind(null, post.id)} labels={formLabels} submitLabel={t("recurring.save")} connected>
                        {fields(post)}
                      </ActionForm>
                    </div>
                  </details>
                )}
              </Panel>
            ))}
          </div>
          {canManage && posts.length > 0 && (
            <Panel title={t("team.new")}>
              <ActionForm action={saveTeamPost.bind(null, null)} labels={formLabels} submitLabel={t("team.add")} connected resetOnSuccess>
                {fields(null)}
              </ActionForm>
            </Panel>
          )}
        </>
      )}
      {view === "chart" && posts.length > 0 && (
        <Panel title={t("team.views.chart")} description={t("team.chartBody")}>
          <ul className="flex flex-col gap-3">{chart}</ul>
          <p className="flex flex-wrap gap-4 text-caption text-neutral-700">
            {DUTIES.map((key, index) => (
              <span key={key} className="flex items-center gap-1.5">
                <span className="size-3 rounded-sm" style={{ background: `var(--chart-${index + 1})` }} />
                {t(`team.duties.${key}`)}
              </span>
            ))}
          </p>
        </Panel>
      )}
      {view === "decisions" && (
        <>
          <Panel title={t("team.views.decisions")} description={t("team.decisionsBody")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-body-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-left align-bottom text-caption text-neutral-700">
                    <th className="py-2 pr-3 font-medium">{t("team.decision")}</th>
                    {shownRoles.map((role) => (
                      <th key={role.code} className="px-2 py-2 text-center font-medium">
                        {role.name[locale] ?? role.name.fr ?? role.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DECISIONS.map((decision) => (
                    <tr key={decision.key} className="border-b border-neutral-200 last:border-0">
                      <td className="py-2 pr-3 text-neutral-900">{t(`team.decisions.${decision.key}`)}</td>
                      {shownRoles.map((role) => {
                        const level = levelFor(decision, role.rights);
                        return (
                          <td key={role.code} className="px-2 py-2 text-center">
                            {level ? (
                              <abbr title={t(`team.levels.${level}`)} className={`inline-flex size-7 items-center justify-center rounded-md font-semibold no-underline ${tone[level]}`}>
                                {t(`team.letters.${level}`)}
                              </abbr>
                            ) : (
                              <span className="text-neutral-400">–</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="flex flex-wrap gap-4 text-caption text-neutral-700">
              {(["E", "V", "A", "C"] as const).map((level) => (
                <span key={level} className="flex items-center gap-1.5">
                  <span className={`inline-flex size-6 items-center justify-center rounded font-semibold ${tone[level]}`}>{t(`team.letters.${level}`)}</span>
                  {t(`team.levels.${level}`)}
                </span>
              ))}
            </p>
            <Notice tone="info">{t("team.separation")}</Notice>
          </Panel>
          <Panel title={t("team.people")} description={t("team.peopleBody")}>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {shownRoles.map((role) => (
                <li key={role.code} className="flex flex-wrap justify-between gap-2 py-2 text-body-sm">
                  <span className="font-medium text-neutral-900">{role.name[locale] ?? role.name.fr ?? role.code}</span>
                  <span className={role.people.length > 0 ? "text-neutral-800" : "text-warning-ink"}>{role.people.length > 0 ? role.people.join(", ") : t("team.nobodyYet")}</span>
                </li>
              ))}
            </ul>
            {access.can("access.manage") && (
              <Link href="/app/admin/roles" className="text-body-sm font-semibold text-link underline underline-offset-4">
                {t("team.openRoles")}
              </Link>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
