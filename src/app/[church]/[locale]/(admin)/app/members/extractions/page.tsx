import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatNumber } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/governance/client";
import { getMembersAccess } from "@/modules/members/access";
import { ageOn } from "@/modules/members/age";
import { todayIn } from "@/modules/members/celebrations";
import { CopyPhones } from "@/modules/members/copy-phones";
import { canExport } from "@/modules/members/lifecycle-queries";
import { first } from "@/modules/members/model";
import { CRITERIA, CRITERIA_GROUPS, extract, extractionHref, facet, FACETS, fullName, isChosen, isEmptyQuery, kindOf, OPERATORS, optionsOf, PRESETS, readQuery, sameQuery, toggle, type CriterionKey, type Facet } from "@/modules/members/people";
import { deleteFilter, saveFilter, updateFilter } from "@/modules/members/people-actions";
import { peopleLabels } from "@/modules/members/people-labels";
import { loadFilters, loadPeople } from "@/modules/members/people-queries";
import { QueryBuilder } from "@/modules/members/query-builder";

export const instant = false;

type Props = PageProps<"/[church]/[locale]/app/members/extractions">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.extractions");
  return { title: t("title") };
}

const CHIPS = 20;

/** Lists of people drawn from criteria joined by "and" and "or", as in the church's file. */
export default async function ExtractionsPage({ searchParams }: Props) {
  const [params, church, locale, m, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("members"), getFormLabels()]);
  const t = await getTranslations("members.extractions");
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{m("list.preview")}</Notice>;
  await connection();
  const [people, saved, exportable] = await Promise.all([loadPeople(access), loadFilters(access), canExport(access)]);
  if (!people) return <Notice tone="error" title={m("list.failed")}>{m("list.failedBody")}</Notice>;

  const today = todayIn(church.timeZone);
  const preset = PRESETS.find((row) => row.key === first(params.preset));
  const query = preset ? preset.query(today) : first(params.q) ? readQuery(first(params.q)) : PRESETS[0]!.query(today);
  const { found, unsure } = extract(people, query, today);
  const showUnsure = first(params.unsure) === "1" && unsure.length > 0;
  const list = showUnsure ? unsure : found;
  const text = JSON.stringify(query);
  const words = peopleLabels(m as Parameters<typeof peopleLabels>[0], locale);
  const strip = church.letterhead?.stripBranchPrefix;
  const branchLabel = (name: string) => (strip && name.startsWith(strip) ? name.slice(strip.length) : name);
  const current = saved.find((row) => row.id === first(params.filter)) ?? saved.find((row) => sameQuery(row.query, query));
  const canSave = access.can("persons.edit");

  const tab: Facet = (FACETS as readonly string[]).includes(first(params.by)) ? (first(params.by) as Facet) : "qualification";
  const everyChip = first(params.all) === "1";
  const chips = facet(people, query, tab, today);
  const keep = `&by=${tab}${everyChip ? "&all=1" : ""}`;
  const answer = (key: CriterionKey, value: string) => (key === "branch" ? branchLabel(value) : words.answer(key, value));
  const options = Object.fromEntries(
    (Object.keys(CRITERIA) as CriterionKey[])
      .filter((key) => kindOf(key) === "enum" || kindOf(key) === "multi")
      .map((key) => [key, optionsOf(key, people, today).map((value) => ({ value, label: answer(key, value) }))]),
  );
  const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-body-sm font-medium ${on ? "border-brand bg-brand-soft text-brand" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:border-brand"}`;
  const small = (on: boolean) => buttonClasses(on ? "primary" : "secondary", "min-h-10 px-3 py-1.5 text-body-sm");
  const said = (key: string) => (value: (typeof people)[number]) => (typeof value.fields[key] === "string" ? (value.fields[key] as string) : "");

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/members" className={buttonClasses("secondary")}>{m("profile.back")}</Link>} />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] [&>*]:min-w-0">
        <div className="flex flex-col gap-6 print:hidden">
          <Panel title={t("models")}>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((row) => (
                <Link key={row.key} href={`/app/members/extractions?preset=${row.key}`} scroll={false} className={small(sameQuery(row.query(today), query))}>{t(`presets.${row.key}`)}</Link>
              ))}
            </div>
            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-4">
              <h3 className="text-body font-semibold text-neutral-900">{t("mine")}</h3>
              {saved.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("mineNone")}</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {saved.map((row) => (
                    <li key={row.id}><Link href={extractionHref(row.query, `&filter=${row.id}`)} scroll={false} title={words.sentence(row.query)} className={small(row.id === current?.id)}>{row.name}</Link></li>
                  ))}
                </ul>
              )}
              {current && canSave && (
                <div className="flex flex-wrap items-start gap-3">
                  {!sameQuery(current.query, query) && !isEmptyQuery(query) && <ActionForm action={updateFilter.bind(null, current.id, text)} labels={formLabels} submitLabel={t("update", { name: current.name })} connected quiet />}
                  <ActionForm action={deleteFilter.bind(null, current.id)} labels={formLabels} submitLabel={t("delete", { name: current.name })} variant="ghost" confirm={t("deleteConfirm", { name: current.name })} connected quiet />
                </div>
              )}
              {canSave && !isEmptyQuery(query) && !saved.some((row) => sameQuery(row.query, query)) && (
                <details>
                  <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("save")}</summary>
                  <div className="mt-3">
                    <ActionForm action={saveFilter} labels={formLabels} submitLabel={t("saveSubmit")} connected resetOnSuccess>
                      <input type="hidden" name="query" value={text} />
                      <Input id="filter_name" name="name" label={t("name")} placeholder={t("namePlaceholder")} maxLength={80} required autoComplete="off" />
                    </ActionForm>
                  </div>
                </details>
              )}
            </div>
          </Panel>
          <Panel title={t("criteriaTitle")}>
            <QueryBuilder
              query={query}
              options={options}
              labels={{
                every: t("every"), oneOf: t("oneOf"), caseTitle: t.raw("caseTitle") as string, add: t("add"), addInCase: t("addInCase"), addCase: t("addCase"), clear: t("clear"), remove: t("remove"), removeCase: t("removeCase"),
                criterion: t("criterion"), condition: t("condition"), value: t("value"), second: t("second"), and: t("and"), years: t("years"), text: t("text"), working: t("working"),
                groups: Object.fromEntries(CRITERIA_GROUPS.map(([group]) => [group, t(`groups.${group}`)])),
                criteria: Object.fromEntries((Object.keys(CRITERIA) as CriterionKey[]).map((key) => [key, t(`criteria.${key}`)])),
                operators: Object.fromEntries(Object.entries(OPERATORS).flatMap(([kind, ops]) => ops.map((op) => [`${kind}_${op}`, t(`operators.${kind}_${op}` as "operators.enum_is")]))),
              }}
            />
          </Panel>
        </div>

        <div className="flex flex-col gap-6">
          <Panel title={t("quick")} description={t("quickBody")} className="print:hidden">
            <nav aria-label={t("quick")} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
              {FACETS.map((key) => (
                <Link key={key} href={extractionHref(query, `&by=${key}`)} scroll={false} aria-current={key === tab ? "page" : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-body-sm font-semibold ${key === tab ? "bg-brand-soft text-brand" : "text-neutral-700 hover:bg-neutral-100"}`}>
                  {t(`criteria.${key}`)}
                </Link>
              ))}
            </nav>
            <ul className="flex flex-wrap gap-2">
              {chips.values.slice(0, everyChip ? undefined : CHIPS).map((row) => {
                const on = isChosen(query, tab, row.value);
                return (
                  <li key={row.value}>
                    <Link href={extractionHref(toggle(query, tab, row.value), keep)} scroll={false} aria-current={on ? "true" : undefined} className={chip(on)}>
                      {answer(tab, row.value)}
                      <span className="text-caption font-semibold opacity-75">{formatNumber(row.count, locale)}</span>
                    </Link>
                  </li>
                );
              })}
              {chips.none > 0 && (
                <li>
                  <Link href={extractionHref(toggle(query, tab, null), keep)} scroll={false} aria-current={isChosen(query, tab, null) ? "true" : undefined} className={`${chip(isChosen(query, tab, null))} border-dashed`}>
                    {t("notSaid")}
                    <span className="text-caption font-semibold opacity-75">{formatNumber(chips.none, locale)}</span>
                  </Link>
                </li>
              )}
            </ul>
            {chips.values.length === 0 && chips.none === 0 && <p className="text-body-sm text-neutral-600">{t("noValue")}</p>}
            {chips.values.length > CHIPS && (
              <p><Link href={extractionHref(query, `&by=${tab}${everyChip ? "" : "&all=1"}`)} scroll={false} className="text-body-sm font-semibold text-link hover:underline">{everyChip ? t("fewer") : t("seeAll", { count: chips.values.length })}</Link></p>
            )}
          </Panel>

          <Panel>
            <h1 className="hidden text-h2 font-semibold print:block">{t("printTitle", { church: church.name })}</h1>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-display text-h1 font-bold text-neutral-900" role="status">{t("count", { count: found.length })}</p>
                <p className="text-body-sm text-neutral-700">{words.sentence(query)}</p>
                <p className="hidden text-body-sm print:block">{t("printedOn", { date: formatLongDate(today, locale, "UTC") })}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {exportable && list.length > 0 && (
                  <>
                    <a href={localizePath(locale, `/app/members/export?x=${encodeURIComponent(text)}${showUnsure ? "&unsure=1" : ""}`)} download className={buttonClasses("secondary")}>
                      <Icon name="file" className="size-4" />
                      {t("excel")}
                    </a>
                    {list.some((person) => person.phone) && <CopyPhones query={text} unsure={showUnsure} labels={{ copy: t("copy"), working: t("working"), copied: t.raw("copied") as string, byHand: t("byHand"), failed: t("copyFailed") }} />}
                  </>
                )}
                {list.length > 0 && <PrintButton label={t("print")} />}
              </div>
            </div>
            {unsure.length > 0 && (
              <Notice tone="info" className="print:hidden">
                {t("unsure", { count: unsure.length })}{" "}
                <Link href={extractionHref(query, `${keep}${showUnsure ? "" : "&unsure=1"}`)} scroll={false} className="font-semibold underline">{showUnsure ? t("backToFound") : t("showUnsure")}</Link>
              </Notice>
            )}
            {list.length === 0 ? (
              <p className="py-6 text-center text-body text-neutral-700">{t("none")}</p>
            ) : (
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[46rem] text-left text-body-sm print:min-w-0 print:text-[10px]">
                  <thead>
                    <tr className="border-b border-neutral-300 text-neutral-600">
                      <th scope="col" className="py-2 pr-2 font-medium tabular-nums">#</th>
                      {(["name", "gender", "age", "situation", "phone", "church", "departments", "quarter"] as const).map((key) => (
                        <th key={key} scope="col" className={`py-2 pr-3 font-medium ${key === "age" ? "text-right" : ""}`}>{t(`columns.${key}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((person, index) => (
                      <tr key={person.id} className="border-b border-neutral-200 align-top last:border-0">
                        <td className="py-2.5 pr-2 text-neutral-500 tabular-nums">{index + 1}</td>
                        <th scope="row" className="py-2.5 pr-3 font-medium">
                          <Link href={person.member ? `/app/members/${person.member}` : `/app/visitors/${person.id}`} className="text-neutral-900 hover:underline">{fullName(person)}</Link>
                        </th>
                        <td className="py-2.5 pr-3">{person.gender ? t(`short.${person.gender}`) : ""}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{person.born ? ageOn(person.born, today) : ""}</td>
                        <td className="py-2.5 pr-3">{said("etat_civil")(person)}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{person.phone}</td>
                        <td className="py-2.5 pr-3">{branchLabel(person.branch)}</td>
                        <td className="py-2.5 pr-3">{person.departments.map((row) => row.name).join(", ")}</td>
                        <td className="py-2.5">{said("quartier")(person)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
