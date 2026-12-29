import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import type { Church } from "@/lib/tenant/types";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { todayIn, whatsappLink } from "@/modules/members/celebrations";
import { getWorkLabels } from "@/modules/members/ui";
import { loadPeople } from "@/modules/operations/queries";
import { AutoRefresh } from "./auto-refresh";
import { fdate } from "./model";
import { fold } from "./people";
import type { CommentRow, InterviewRow } from "./queries";
import { loadCounselors } from "./queries";
import { SOURCES, waited, workLine, type QueueRow } from "./queue";
import { actOnBooking, bookInterview } from "./queue-actions";

const STATUS_75: Record<string, string> = { active: "Membre actif", inactive: "Membre inactif", moved: "Transféré", deceased: "Décédé", candidate: "Candidat" };

interface Known {
  gender: string | null;
  date_of_birth: string | null;
  email: string | null;
  address: string | null;
  custom: Record<string, string>;
  household: string | null;
  member: { id: string; status: string; member_number: string; branch_id: string } | null;
  departments: string[];
  baptizedOn: string | null;
}

/** What the church knows of the people on the list (row-level security applies). */
async function loadKnown(access: MembersAccess, ids: string[]): Promise<Map<string, Known>> {
  const known = new Map<string, Known>();
  if (!access.supabase || ids.length === 0) return known;
  const db = access.supabase;
  const [persons, members, ministries, baptisms] = await Promise.all([
    db.from("persons").select("id, gender, date_of_birth, email, address, custom_fields, household:households(name)").in("id", ids),
    db.from("members").select("id, person_id, status, member_number, branch_id").in("person_id", ids).is("archived_at", null),
    db.from("ministry_members").select("person_id, ministry:ministries(name)").in("person_id", ids).is("left_on", null),
    db.from("baptisms").select("person_id, baptized_on").in("person_id", ids).is("archived_at", null),
  ]);
  for (const row of persons.data ?? []) {
    known.set(row.id, {
      gender: row.gender,
      date_of_birth: row.date_of_birth,
      email: row.email,
      address: row.address,
      custom: (row.custom_fields ?? {}) as Record<string, string>,
      household: (row.household as unknown as { name: string } | null)?.name ?? null,
      member: (members.data ?? []).find((entry) => entry.person_id === row.id) ?? null,
      departments: (ministries.data ?? []).filter((entry) => entry.person_id === row.id).map((entry) => (entry.ministry as unknown as { name: string } | null)?.name ?? "").filter(Boolean),
      baptizedOn: (baptisms.data ?? []).find((entry) => entry.person_id === row.id)?.baptized_on ?? null,
    });
  }
  return known;
}

const yearsOf = (born: string | null, today: string) => (born ? Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5, 10) ? 1 : 0) : null);
const longDay = (day: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/**
 * The waiting list of a day. The sheets line up by themselves: whoever is
 * inside, then those present by time of arrival, then those expected. Pressing
 * a card opens what the pastor needs to know of the person.
 */
export async function QueuePanel({ access, church, day, formLabels, interviews, comments }: {
  access: MembersAccess;
  church: Church;
  day: string;
  formLabels: ActionFormLabels;
  interviews: InterviewRow[];
  comments: CommentRow[];
}) {
  if (!access.supabase || !access.organizationId) return null;
  const today = todayIn(church.timeZone);
  const on = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today;
  const pastor = access.can("care.appointments.manage") || access.can("care.interviews.all");
  const [queue, { data: days }, people, counselors, work] = await Promise.all([
    access.supabase.rpc("interview_queue", { p_organization_id: access.organizationId, p_on: on }),
    access.supabase.rpc("interview_queue_days", { p_organization_id: access.organizationId }),
    access.can("persons.view") ? loadPeople(access) : Promise.resolve([]),
    loadCounselors(access),
    getWorkLabels(),
  ]);
  if (queue.error) console.error("[interview queue]", queue.error.code, queue.error.message);
  const rows = (queue.data ?? []) as unknown as QueueRow[];
  const known = pastor ? await loadKnown(access, [...new Set(rows.flatMap((row) => (row.person_id ? [row.person_id] : [])))]) : new Map<string, Known>();
  const now = new Date();
  const clock = (value: string | null) => (value ? new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: church.timeZone }).format(new Date(value)) : "");
  const branches = [...access.branchesFor("care.reception"), ...access.branchesFor("care.appointments.manage"), ...access.branchesFor("care.interviews.all")].filter((branch, index, all) => all.findIndex((other) => other.id === branch.id) === index);
  const names = [...new Set([...(church.receiving?.pastors ?? []), ...counselors])];
  const inside = rows.filter((row) => row.status === "in_progress");
  const present = rows.filter((row) => row.status === "arrived");
  const expected = rows.filter((row) => row.status === "booked");
  const past = rows.filter((row) => ["done", "missed", "cancelled"].includes(row.status));
  const otherDays = (days ?? []).filter((entry) => entry.booked_on !== today);
  const act = (row: QueueRow, action: Parameters<typeof actOnBooking>[1], label: string, variant: "primary" | "secondary" | "ghost" = "secondary", confirm?: string) => (
    <ActionForm key={action} action={actOnBooking.bind(null, row.id, action)} labels={formLabels} submitLabel={label} variant={variant} confirm={confirm} redirectTo={action === "start" ? "/app/care/appointments/{id}" : undefined} newTab={action === "start"} connected quiet />
  );

  const details = (row: QueueRow): [string, ReactNode][] => {
    const who = row.person_id ? known.get(row.person_id) : undefined;
    const before = interviews.filter((entry) => entry.id !== row.interview_id && (row.person_id ? entry.person_id === row.person_id : !entry.person_id && fold(entry.external_name) === fold(row.name)));
    const notes = comments.filter((entry) => (row.person_id ? entry.person_id === row.person_id : !entry.person_id && fold(entry.external_name) === fold(row.name)));
    const last = before[0];
    const years = yearsOf(who?.date_of_birth ?? null, today);
    const x = who?.custom ?? {};
    const cells: [string, ReactNode][] = [
      ["Motif du rendez-vous", row.topic],
      ["Profession / activité", workLine(x, work.situations) || row.occupation || (row.pastoral ? "Non précisée" : null)],
      ["Qualification", x.qualification],
      ["Âge et sexe", [years !== null ? `${years} ans` : "", who?.gender === "male" ? "Homme" : who?.gender === "female" ? "Femme" : ""].filter(Boolean).join(" · ")],
      ["État civil", x.etat_civil],
      ["Famille", who?.household],
      ["Téléphone", row.phone],
      ["Téléphone du conjoint", x.tel_conjoint],
      ["E-mail", who?.email ?? row.email],
      ["Adresse", [who?.address, x.quartier ?? row.district, x.ville].filter(Boolean).join(", ")],
      ["Dans l’église", who?.member ? [STATUS_75[who.member.status] ?? "Membre", who.member.member_number, access.branches.find((branch) => branch.id === who.member?.branch_id)?.name].filter(Boolean).join(" · ") : row.pastoral ? "Pas encore membre" : null],
      ["Église fréquentée", who?.member ? null : row.home_church],
      ["Souhaite devenir membre", row.wants_to_join ? "Oui" : null],
      ["Départements", who?.departments.join(", ")],
      ["Baptême", who?.baptizedOn ? fdate(who.baptizedOn) : x.forme_bapteme],
      ["Entretiens précédents", row.pastoral ? (last ? `${before.length} · dernier le ${fdate(last.interview_on)}${last.counselor_name ? ` avec ${last.counselor_name}` : ""}` : "Premier entretien") : null],
      ["Suivi prévu", last?.next_followup_on ? fdate(last.next_followup_on) : null],
      ["Besoins notés", [...new Set(notes.map((entry) => entry.label))].join(", ")],
      ["Dernière note du pasteur", notes[0] ? `${fdate(notes[0].comment_on)} — ${notes[0].body.slice(0, 220)}` : null],
      ["Inscription", `${SOURCES[row.source]}, le ${fdate(row.booked_at.slice(0, 10))}`],
    ];
    return cells.filter(([, value]) => value);
  };

  const card = (row: QueueRow, rank?: number) => {
    const who = row.person_id ? known.get(row.person_id) : undefined;
    const job = row.pastoral ? workLine(who?.custom, work.situations) || row.occupation : "";
    const tel = row.phone?.replace(/[^\d+]/g, "");
    const personHref = row.person_id ? `/app/care/appointments/person?m=${row.person_id}` : `/app/care/appointments/person?x=${encodeURIComponent(row.name)}`;
    const confirmation = `Bonjour ${row.name}, votre rendez-vous${row.counselor_name ? ` avec ${row.counselor_name}` : ""} est confirmé le ${longDay(row.booked_on)}${row.booked_time ? ` à ${row.booked_time.replace(":", "h")}` : ""}. ${church.name}`;
    const wa = whatsappLink(row.phone, row.status === "booked" ? confirmation : "");
    return (
      <li key={row.id} className={cn("rounded-2xl border bg-neutral-0", row.status === "in_progress" ? "border-brand border-[1.5px]" : "border-neutral-200")}>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-3.5 md:p-4 [&::-webkit-details-marker]:hidden">
            <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full text-h3 font-bold tabular-nums", rank ? "text-white" : "bg-neutral-100 text-neutral-600")} style={rank ? { background: "var(--button-fill)" } : undefined}>
              {rank ?? <Icon name={row.status === "in_progress" ? "chat" : row.status === "done" ? "check" : "clock"} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-body font-bold text-neutral-900">{row.name}</span>
              {job && <span className="text-body-sm text-neutral-700">{job}</span>}
              <span className="text-body-sm text-neutral-600">
                {[row.booked_time ? `Rendez-vous ${row.booked_time}` : "Sans heure fixée", row.counselor_name].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 empty:hidden md:flex-col md:items-end">
              {row.status === "arrived" && (
                <>
                  <Badge tone="success">Arrivé à {clock(row.arrived_at)}</Badge>
                  <span className="text-caption text-neutral-600">attend : {waited(row.arrived_at, now)}</span>
                </>
              )}
              {row.status === "in_progress" && <Badge tone="brand">En entretien · {waited(row.started_at, now)}</Badge>}
              {row.status === "done" && <Badge>Reçu à {clock(row.started_at)}</Badge>}
              {row.status === "missed" && <Badge tone="warning">Absent</Badge>}
              {row.status === "cancelled" && <Badge>Annulé</Badge>}
            </span>
            </span>
            <Icon name="chevron" className="size-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-90" />
          </summary>
          <div className="flex flex-col gap-4 border-t border-neutral-200 p-3.5 md:p-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {details(row).map(([label, value]) => (
                <div key={label} className={label === "Motif du rendez-vous" || label === "Dernière note du pasteur" ? "sm:col-span-2 lg:col-span-3" : undefined}>
                  <dt className="text-caption text-neutral-600">{label}</dt>
                  <dd className="text-body-sm font-medium break-words whitespace-pre-line text-neutral-900">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              {tel && <a href={`tel:${tel}`} className={buttonClasses("secondary")}><Icon name="phone" className="size-4" />Appeler</a>}
              {wa && <a href={wa} target="_blank" rel="noreferrer" className={buttonClasses("secondary")}><Icon name="chat" className="size-4" />{row.status === "booked" ? "Confirmer sur WhatsApp" : "WhatsApp"}</a>}
              {row.pastoral && <Link href={personHref} className={buttonClasses("secondary")}>Fiche complète</Link>}
            </div>
            {["booked", "arrived", "missed", "cancelled"].includes(row.status) && (
              <details className="rounded-xl border border-neutral-200 p-3">
                <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">Reporter ou annuler</summary>
                <div className="mt-3 flex flex-col gap-3">
                  <ActionForm action={actOnBooking.bind(null, row.id, "move")} labels={formLabels} submitLabel="Reporter" variant="secondary" connected quiet>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input id={`on_${row.id}`} name="on" type="date" label="Nouveau jour" min={today} required />
                      <Input id={`time_${row.id}`} name="time" type="time" label="Heure" />
                    </div>
                  </ActionForm>
                  <div className="flex flex-wrap gap-2">
                    {row.status === "arrived" && act(row, "undo", "Pas encore arrivé", "ghost")}
                    {row.status !== "cancelled" && act(row, "cancel", "Annuler le rendez-vous", "ghost", `Annuler le rendez-vous de ${row.name} ?`)}
                  </div>
                </div>
              </details>
            )}
          </div>
        </details>
        <div className="flex flex-wrap gap-2 px-3.5 pb-3.5 empty:hidden md:px-4 md:pb-4">
          {row.status === "booked" && on === today && act(row, "arrive", "Arrivé")}
          {row.pastoral && row.status === "arrived" && act(row, "start", "Commencer l’entretien", rank === 1 && inside.length === 0 ? "primary" : "secondary")}
          {row.status === "booked" && on <= today && act(row, "missed", "Absent", "ghost")}
          {row.status === "missed" && on === today && act(row, "arrive", "Finalement arrivé")}
          {row.pastoral && row.interview_id && <Link href={`/app/care/appointments/${row.interview_id}`} target="_blank" className={buttonClasses(row.status === "in_progress" ? "primary" : "secondary")}>Ouvrir la fiche d’entretien</Link>}
          {row.pastoral && row.status === "in_progress" && act(row, "finish", "Terminer")}
        </div>
      </li>
    );
  };
  const group = (title: string, list: QueueRow[], numbered = false) =>
    list.length > 0 && (
      <section className="flex flex-col gap-2.5">
        <h3 className="text-body-sm font-bold text-neutral-700">{title} <span className="font-medium text-neutral-600">({list.length})</span></h3>
        <ol className="flex flex-col gap-2.5">{list.map((row, index) => card(row, numbered ? index + 1 : undefined))}</ol>
      </section>
    );
  const dayChip = (value: string, label: string, count?: number) => (
    <Link key={value} href={value === today ? "/app/care/appointments" : `/app/care/appointments?day=${value}`} aria-current={value === on ? "date" : undefined} className={cn("rounded-full border-[1.5px] px-3 py-1.5 text-body-sm font-bold", value === on ? "border-transparent text-white" : "border-neutral-300 text-neutral-800 hover:bg-neutral-50")} style={value === on ? { background: "var(--button-fill)" } : undefined}>
      {label}{count ? ` · ${count}` : ""}
    </Link>
  );

  return (
    <Panel title="File d’attente" description={`${longDay(on).replace(/^./, (first) => first.toUpperCase())}. Les fiches se rangent toutes seules par heure d’arrivée.`}>
      <AutoRefresh seconds={30} />
      <nav aria-label="Jours" className="flex flex-wrap gap-2">
        {dayChip(today, "Aujourd’hui", (days ?? []).find((entry) => entry.booked_on === today)?.total)}
        {on !== today && !otherDays.some((entry) => entry.booked_on === on) && dayChip(on, fdate(on))}
        {otherDays.map((entry) => dayChip(entry.booked_on, fdate(entry.booked_on), entry.total))}
      </nav>
      {queue.error && <p role="alert" className="text-body text-danger-ink">La file d’attente n’a pas pu être chargée. Réessayez.</p>}
      {!queue.error && rows.length === 0 && <p className="py-4 text-center text-body text-neutral-600">Aucun rendez-vous ce jour.</p>}
      {group("En entretien", inside)}
      {group("Présents, par ordre d’arrivée", present, true)}
      {group("Attendus", expected)}
      {past.length > 0 && (
        <details>
          <summary className="cursor-pointer text-body-sm font-bold text-neutral-700">Reçus, absents et annulés ({past.length})</summary>
          <ol className="mt-2.5 flex flex-col gap-2.5">{past.map((row) => card(row))}</ol>
        </details>
      )}
      {branches.length > 0 && (
        <details className="rounded-xl border border-neutral-200 p-3.5">
          <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">+ Inscrire une personne dans la file</summary>
          <div className="mt-4">
            <ActionForm action={bookInterview} labels={formLabels} submitLabel="Inscrire" connected resetOnSuccess>
              <input type="hidden" name="branch_id" value={branches[0].id} />
              <label className="flex items-center gap-2.5 text-body font-semibold text-neutral-900">
                <input type="checkbox" name="arrived" className="size-5" defaultChecked={on === today} /> La personne est déjà arrivée
              </label>
              <div className="grid gap-4 md:grid-cols-2">
                {people.length > 0 && (
                  <Select id="q_person" name="person_id" label="Membre" defaultValue="">
                    <option value="">— Pas dans la liste —</option>
                    {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </Select>
                )}
                <Input id="q_name" name="name" label={people.length ? "Nom (si non membre)" : "Nom complet"} maxLength={160} />
                <Input id="q_phone" name="phone" type="tel" label="Téléphone" maxLength={40} />
                <Input id="q_occupation" name="occupation" label="Profession ou activité" maxLength={160} />
                <Input id="q_on" name="on" type="date" label="Jour" min={today} defaultValue={on < today ? today : on} />
                <Input id="q_time" name="time" type="time" label="Heure du rendez-vous" />
                <Select id="q_with" name="with" label="Pasteur" defaultValue="">
                  <option value="">— Peu importe —</option>
                  {names.map((name) => <option key={name} value={name}>{name}</option>)}
                </Select>
              </div>
              {pastor && <Textarea id="q_topic" name="topic" rows={2} label="Motif" helper="Seuls les pasteurs le lisent." maxLength={1200} />}
            </ActionForm>
          </div>
        </details>
      )}
    </Panel>
  );
}
