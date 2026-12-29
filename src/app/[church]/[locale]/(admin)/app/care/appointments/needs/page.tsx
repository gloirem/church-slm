import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { groupPeople as addToNeed, leaveNeed, removeNeed, renameNeed } from "@/modules/interviews/followup-actions";
import { NeedField, PeoplePicker, type PickOption } from "@/modules/interviews/followup-client";
import { isLate, personValue } from "@/modules/interviews/followup-model";
import { loadAccounts, loadAssignments, loadNeeds, type Need } from "@/modules/interviews/followup-queries";
import { AssignmentCard, CARE, CareTabs, EntrustForm, NeedState, personPage } from "@/modules/interviews/followup-views";
import { fdate } from "@/modules/interviews/model";
import { groupPeople, personKey } from "@/modules/interviews/people";
import { interviewName, loadComments, loadInterviews } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";
import { loadPeople } from "@/modules/operations/queries";
import { requestOrigin } from "@/modules/website/site-files";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/needs">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Groupes par besoin" };
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** The people received, grouped by what they live through; a group can be entrusted whole. */
export default async function NeedsPage({ searchParams }: Props) {
  const [query, church, locale, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  const seesAll = access.can("care.interviews.all");
  if (!access.can("care.appointments.manage") && !seesAll) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">Aperçu : les groupes s’ouvriront dès que la base de données sera reliée.</Notice>;
  await connection();
  const [needs, accounts, interviews, comments, members, host] = await Promise.all([loadNeeds(access), loadAccounts(access), loadInterviews(access), loadComments(access), loadPeople(access), headers()]);
  const assignments = await loadAssignments(access, accounts);
  const today = todayIn(church.timeZone);
  const me = access.userId ?? null;
  const branchId = (access.branchesFor("care.appointments.manage")[0] ?? access.branchesFor("care.interviews.all")[0])?.id ?? "";
  const link = `${requestOrigin(church, host.get("host"))}${localizePath(locale, "/me/entrusted")}`;
  const received = groupPeople(interviews ?? [], comments);
  const visitors: PickOption[] = received.filter((row) => !row.personId).map((row) => ({ value: personValue({ person_id: null, external_name: row.externalName }), name: row.externalName, hint: "Non membre" }));
  const seen = new Set(received.flatMap((row) => (row.personId ? [row.personId] : [])));
  const options: PickOption[] = [...members.filter((row) => seen.has(row.id)).map((row) => ({ value: `m:${row.id}`, name: row.name, hint: "Déjà reçu" })), ...visitors, ...members.filter((row) => !seen.has(row.id)).map((row) => ({ value: `m:${row.id}`, name: row.name }))];
  const open = (need: Need) => need.people.filter((row) => row.status === "open");
  const late = assignments.filter((row) => isLate(row, today)).length;
  const selected = needs.find((need) => need.id === (Array.isArray(query.n) ? query.n[0] : query.n));

  if (selected) {
    const current = open(selected);
    const inside = new Set(selected.people.map((row) => personKey(row)));
    const entrusted = assignments.filter((row) => row.need_id === selected.id);
    const free = options.filter((option) => !inside.has(option.value.startsWith("m:") ? option.value : personKey({ person_id: null, external_name: option.value.slice(2) })));
    const lastNote = (key: string) => comments.find((note) => personKey(note) === key);
    return (
      <>
        <Link href={`${CARE}/needs`} className="flex min-h-11 w-max items-center text-body-sm font-semibold text-link underline underline-offset-4">← Tous les groupes</Link>
        <PageHeader title={selected.name} description={`${plural(current.length, "personne suivie", "personnes suivies")}${selected.people.length > current.length ? `, ${plural(selected.people.length - current.length, "situation résolue", "situations résolues")}` : ""}. Visible par les pasteurs seulement.`} />
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <div className="flex flex-col gap-6">
            <Panel title="Personnes du groupe">
              {selected.people.length === 0 ? (
                <p className="text-body-sm text-neutral-600">Personne dans ce groupe. Ajoutez quelqu’un ci-dessous.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-neutral-200">
                  {[...selected.people].sort((a, b) => a.status.localeCompare(b.status) || interviewName(a).localeCompare(interviewName(b))).map((row) => {
                    const note = lastNote(personKey(row));
                    const carer = assignments.find((entry) => entry.status === "open" && personKey(entry) === personKey(row));
                    return (
                      <li key={row.id} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <Link href={personPage(row)} className="text-body font-semibold text-neutral-900 hover:underline">{interviewName(row)}</Link>
                          <p className="flex flex-wrap items-center gap-1.5 text-body-sm text-neutral-700">
                            {row.status === "resolved" && <Badge tone="success">Résolu le {fdate(row.resolved_on)}</Badge>}
                            {carer && <Badge tone={isLate(carer, today) ? "danger" : "info"}>Confié à {carer.assignee}</Badge>}
                            {row.person?.phone && <a href={`tel:${row.person.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-9 items-center text-link">{row.person.phone}</a>}
                          </p>
                          {note && <p className="line-clamp-2 text-body-sm text-neutral-600">{fdate(note.comment_on)} : {note.body}</p>}
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-1">
                          <NeedState row={row} formLabels={formLabels} />
                          <ActionForm action={leaveNeed.bind(null, row.id)} labels={formLabels} submitLabel={`Retirer ${interviewName(row)} du groupe`} icon="close" iconOnly variant="ghost" confirm={`Retirer ${interviewName(row)} du groupe « ${selected.name} » ? Ses notes restent.`} connected quiet />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            {entrusted.length > 0 && (
              <Panel title="Suivis confiés pour ce besoin">
                <ul className="flex flex-col gap-3">
                  {entrusted.map((row) => <AssignmentCard key={row.id} row={row} today={today} formLabels={formLabels} link={link} canWithdraw={seesAll || row.assigned_by === me} />)}
                </ul>
              </Panel>
            )}
          </div>
          <div className="flex flex-col gap-6">
            {current.length > 0 && (
              <Panel title="Confier tout le groupe" description={`La personne choisie recevra ${current.length > 1 ? `les ${current.length} personnes encore suivies` : "la personne encore suivie"}, et donnera des nouvelles de chacune.`}>
                <EntrustForm need={selected} accounts={accounts} me={me} today={today} formLabels={formLabels} count={current.length} idPrefix="all" />
              </Panel>
            )}
            <Panel title="Ajouter des personnes">
              <ActionForm action={addToNeed} labels={formLabels} submitLabel="Ajouter au groupe" connected resetOnSuccess>
                <input type="hidden" name="need" value={selected.name} />
                <input type="hidden" name="needs_people" value="1" />
                <input type="hidden" name="branch_id" value={branchId} />
                <PeoplePicker options={free} label="Qui ?" />
              </ActionForm>
            </Panel>
            {(seesAll || selected.created_by === me) && (
              <Panel title="Nom du groupe" description="Donner le nom d’un autre groupe réunit les deux.">
                <ActionForm action={renameNeed.bind(null, selected.id)} labels={formLabels} submitLabel="Renommer" variant="secondary" connected redirectTo={`${CARE}/needs?n={id}`}>
                  <Input id="need_name" name="name" label="Nom" defaultValue={selected.name} maxLength={40} required />
                </ActionForm>
                {selected.people.length === 0 && <ActionForm action={removeNeed.bind(null, selected.id)} labels={formLabels} submitLabel="Supprimer ce groupe vide" variant="ghost" confirm={`Supprimer le groupe « ${selected.name} » ?`} connected quiet redirectTo={`${CARE}/needs`} />}
              </Panel>
            )}
          </div>
        </div>
      </>
    );
  }

  const rows = [...needs].sort((a, b) => open(b).length - open(a).length || a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="Groupes par besoin" description="Les personnes qui vivent la même situation, réunies pour prier, accompagner ou confier leur suivi. Visible par les pasteurs seulement." />
      <CareTabs current="needs" late={late} />
      {rows.length === 0 ? (
        <Notice tone="info">Aucun groupe pour l’instant. Écrivez une note avec un besoin, ou créez un groupe ci-dessous.</Notice>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((need) => {
            const people = open(need);
            const cared = new Set(assignments.filter((row) => row.status === "open").map((row) => personKey(row)));
            const alone = people.filter((row) => !cared.has(personKey(row))).length;
            return (
              <li key={need.id}>
                <Link href={`${CARE}/needs?n=${need.id}`} className="flex h-full flex-col gap-2 rounded-2xl border border-neutral-200 bg-neutral-0 p-4 hover:border-brand/40 hover:bg-brand-soft">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-body font-bold text-neutral-900">{need.name}</span>
                    <span className="text-h2 font-extrabold tabular-nums text-neutral-900">{people.length}</span>
                  </span>
                  <span className="line-clamp-2 text-body-sm text-neutral-700">{people.length ? people.slice(0, 4).map((row) => interviewName(row)).join(", ") + (people.length > 4 ? "…" : "") : "Personne à suivre en ce moment."}</span>
                  <span className="mt-auto flex flex-wrap gap-1.5 pt-1">
                    {people.length > 0 && (alone > 0 ? <Badge tone="warning">{plural(alone, "à confier", "à confier")}</Badge> : <Badge tone="info">Toutes confiées</Badge>)}
                    {need.people.length > people.length && <Badge tone="success">{plural(need.people.length - people.length, "résolue", "résolues")}</Badge>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Panel title="Réunir des personnes sous un même besoin" description="Choisissez un besoin connu ou écrivez-en un nouveau, puis cochez les personnes.">
        <ActionForm action={addToNeed} labels={formLabels} submitLabel="Enregistrer le groupe" connected resetOnSuccess redirectTo={`${CARE}/needs?n={id}`}>
          <input type="hidden" name="needs_people" value="1" />
          <input type="hidden" name="branch_id" value={branchId} />
          <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
            <NeedField id="need" name="need" label="Besoin" needs={rows.map((need) => need.name)} />
            <PeoplePicker options={options} label="Personnes" />
          </div>
        </ActionForm>
      </Panel>
    </>
  );
}
