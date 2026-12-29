import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { whatsappLink } from "@/modules/members/celebrations";
import { addComment, deleteComment, updateComment } from "./actions";
import { entrust, groupPeople, leaveNeed, setNeedStatus, withdrawFollowup, writeNews } from "./followup-actions";
import { NeedField } from "./followup-client";
import { ASSIGNMENT_LABEL, ASSIGNMENT_TONE, isLate, nudge, personValue } from "./followup-model";
import type { Account, Assignment, Need, NeedPerson } from "./followup-queries";
import { fdate } from "./model";
import { fold } from "./people";
import { interviewName, type CommentRow } from "./queries";

export const CARE = "/app/care/appointments";
export const personPage = (row: { person_id: string | null; external_name: string | null }) =>
  row.person_id ? `${CARE}/person?m=${row.person_id}` : `${CARE}/person?x=${encodeURIComponent(row.external_name ?? "")}`;

/** The three screens of the pastor's follow-up. */
export function CareTabs({ current, late = 0 }: { current: "interviews" | "needs" | "entrusted"; late?: number }) {
  const tabs = [
    { key: "interviews", href: CARE, label: "Entretiens" },
    { key: "needs", href: `${CARE}/needs`, label: "Groupes par besoin" },
    { key: "entrusted", href: `${CARE}/entrusted`, label: "Suivis confiés" },
  ] as const;
  return (
    <nav aria-label="Entretiens et suivi" className="flex flex-wrap gap-2 print:hidden">
      {tabs.map((tab) => (
        <Link key={tab.key} href={tab.href} aria-current={tab.key === current ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 text-body-sm font-bold", tab.key === current ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={tab.key === current ? { background: "var(--button-fill)" } : undefined}>
          {tab.label}
          {tab.key === "entrusted" && late > 0 && <span className="rounded-full bg-danger px-2 text-caption text-white">{late} en retard</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Whom the pastor chooses: those who serve first, then the members with a login. */
export function AccountSelect({ id, name, accounts, label, me, helper }: { id: string; name: string; accounts: Account[]; label: string; me?: string | null; helper?: string }) {
  const staff = accounts.filter((account) => account.staff);
  const members = accounts.filter((account) => !account.staff);
  const option = (account: Account) => <option key={account.id} value={account.id}>{account.id === me ? `Moi-même (${account.name})` : account.name}</option>;
  return (
    <Select id={id} name={name} label={label} defaultValue="" helper={helper} required>
      <option value="" disabled>— Choisir —</option>
      {staff.length > 0 && <optgroup label="Responsables et équipes">{staff.map(option)}</optgroup>}
      {members.length > 0 && <optgroup label="Membres ayant un compte">{members.map(option)}</optgroup>}
    </Select>
  );
}

/** Entrusts one person, or everyone still followed in a need. */
export function EntrustForm({ people = [], need, needs = [], accounts, me, today, formLabels, count = 1, idPrefix }: {
  people?: string[]; need?: { id: string; name: string }; needs?: { id: string; name: string }[]; accounts: Account[]; me: string | null; today: string; formLabels: ActionFormLabels; count?: number; idPrefix: string;
}) {
  return (
    <ActionForm action={entrust} labels={formLabels} submitLabel={count > 1 ? `Confier les ${count} personnes` : "Confier"} connected resetOnSuccess>
      {people.map((value) => <input key={value} type="hidden" name="people" value={value} />)}
      {need && <input type="hidden" name="need_id" value={need.id} />}
      <AccountSelect id={`${idPrefix}_to`} name="assignee" accounts={accounts} me={me} label="À qui ?" helper="Seules les personnes ayant un compte dans l’application apparaissent." />
      <Textarea id={`${idPrefix}_what`} name="instruction" rows={3} label="Ce que vous lui demandez" helper="Cette consigne sera lue par la personne choisie." placeholder="Ex. : l’appeler cette semaine et prier avec elle" maxLength={1000} required />
      <Input id={`${idPrefix}_due`} name="due_on" type="date" min={today} label="À faire avant le" optionalLabel="(facultatif)" />
      {!need && needs.length > 0 && (
        <Select id={`${idPrefix}_need`} name="need_id" label="Besoin concerné" optionalLabel="(facultatif)" defaultValue="">
          <option value="">— Aucun —</option>
          {needs.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
      )}
      {(need || needs.length > 0) && (
        <label className="flex items-start gap-2.5 text-body-sm text-neutral-900">
          <input type="checkbox" name="show_need" className="mt-0.5 size-5 shrink-0" />
          <span>Montrer aussi le besoin{need ? ` (« ${need.name} »)` : ""} à la personne choisie</span>
        </label>
      )}
      <p className="flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-body-sm text-neutral-700">
        <Icon name="eyeOff" className="mt-0.5 size-4 shrink-0" />
        Elle verra le nom, le téléphone, le quartier et votre consigne. Jamais vos notes ni la fiche d’entretien.
      </p>
    </ActionForm>
  );
}

/** One follow-up as the pastor reads it: to whom, what was asked, the news, and what to do next. */
export function AssignmentCard({ row, today, formLabels, link, canWithdraw, needName, showPerson = true }: { row: Assignment; today: string; formLabels: ActionFormLabels; link: string; canWithdraw: boolean; needName?: string; showPerson?: boolean }) {
  const late = isLate(row, today);
  const wa = row.status === "open" ? whatsappLink(row.assigneePhone, nudge(row.assignee, link)) : null;
  const name = interviewName(row);
  return (
    <li className={cn("flex flex-col gap-3 rounded-2xl border bg-neutral-0 p-4", late ? "border-danger/50" : "border-neutral-200")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showPerson && <Link href={personPage(row)} className="text-body font-bold text-neutral-900 hover:underline">{name}</Link>}
          <p className="text-body-sm text-neutral-700">Confié à <b className="text-neutral-900">{row.assignee}</b>{row.by && row.by !== row.assignee ? ` par ${row.by}` : ""}, le {fdate(row.created_at.slice(0, 10))}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {needName && <Badge tone="brand">{needName}</Badge>}
          {late ? <Badge tone="danger">En retard, prévu le {fdate(row.due_on)}</Badge> : <Badge tone={ASSIGNMENT_TONE[row.status]}>{ASSIGNMENT_LABEL[row.status]}</Badge>}
          {!late && row.status === "open" && row.due_on && <Badge>Avant le {fdate(row.due_on)}</Badge>}
        </div>
      </div>
      <p className="border-l-2 border-neutral-300 pl-3 text-body-sm whitespace-pre-line text-neutral-900">{row.instruction}</p>
      {row.news.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Nouvelles">
          {row.news.map((entry) => (
            <li key={entry.id} className={cn("rounded-xl p-3 text-body-sm", entry.author_profile_id === row.assignee_profile_id ? "bg-brand-soft" : "bg-neutral-50")}>
              <p className="whitespace-pre-line text-neutral-900">{entry.body}</p>
              <p className="mt-1 text-caption text-neutral-600">{entry.author_name}, le {fdate(entry.created_at.slice(0, 10))}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-start gap-2">
        {wa && <a href={wa} target="_blank" rel="noreferrer" className={buttonClasses("ghost")}><Icon name="chat" className="size-4" />Relancer sur WhatsApp</a>}
        <details className="min-w-0 flex-1 basis-56">
          <summary className={cn(buttonClasses("ghost"), "cursor-pointer list-none")}>{row.status === "open" ? "Répondre" : "Relancer ce suivi"}</summary>
          <div className="mt-3">
            <ActionForm action={writeNews.bind(null, row.id, row.status === "open" ? null : "open")} labels={formLabels} submitLabel={row.status === "open" ? "Envoyer" : "Relancer"} connected resetOnSuccess>
              <Textarea id={`answer_${row.id}`} name="body" rows={2} label={`Votre mot pour ${row.assignee}`} maxLength={2000} required />
            </ActionForm>
          </div>
        </details>
        {row.status === "open" && canWithdraw && <ActionForm action={withdrawFollowup.bind(null, row.id)} labels={formLabels} submitLabel="Reprendre" variant="ghost" confirm={`Retirer ce suivi à ${row.assignee} ? Cette personne ne le verra plus.`} connected quiet />}
      </div>
    </li>
  );
}

/** Someone's place in a need: followed, or resolved. */
export function NeedState({ row, formLabels }: { row: NeedPerson; formLabels: ActionFormLabels }) {
  return row.status === "open" ? (
    <ActionForm action={setNeedStatus.bind(null, row.id, "resolved")} labels={formLabels} submitLabel="Marquer résolu" variant="ghost" connected quiet />
  ) : (
    <ActionForm action={setNeedStatus.bind(null, row.id, "open")} labels={formLabels} submitLabel="Reprendre le suivi" variant="ghost" connected quiet />
  );
}

const Section = ({ id, title, count, children }: { id: string; title: string; count?: number; children: ReactNode }) => (
  <section aria-labelledby={id} className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-0 p-4 md:p-5">
    <h2 id={id} className="text-h3 font-bold text-neutral-900">{title}{count ? <span className="font-medium text-neutral-500"> {count}</span> : null}</h2>
    {children}
  </section>
);

/** What a pastor writes and decides about one person: notes, needs, and who follows up. On the sheet and on the person's page. */
export function PersonFollowup({ who, comments, needs, accounts, assignments, branchId, interviewId, today, me, canEditAll, formLabels, link }: {
  who: { person_id: string | null; external_name: string | null }; comments: CommentRow[]; needs: Need[]; accounts: Account[]; assignments: Assignment[];
  branchId: string; interviewId?: string; today: string; me: string | null; canEditAll: boolean; formLabels: ActionFormLabels; link: string;
}) {
  const names = [...needs].sort((a, b) => b.people.length - a.people.length).map((need) => need.name);
  const known = JSON.stringify(needs.map((need) => ({ key: need.name_key, text: need.name })));
  const places = needs.flatMap((need) => need.people.filter((row) => (who.person_id ? row.person_id === who.person_id : !row.person_id && fold(row.external_name) === fold(who.external_name))).map((row) => ({ need, row })));
  const noteForm = (note?: CommentRow) => (
    <ActionForm action={note ? updateComment.bind(null, note.id) : addComment} labels={formLabels} submitLabel="Enregistrer la note" connected resetOnSuccess={!note} warnOnLeave={!note}>
      {!note && (
        <>
          <input type="hidden" name="person_id" value={who.person_id ?? ""} />
          <input type="hidden" name="external_name" value={who.person_id ? "" : (who.external_name ?? "")} />
          <input type="hidden" name="branch_id" value={branchId} />
          <input type="hidden" name="interview_id" value={interviewId ?? ""} />
          <input type="hidden" name="known" value={known} />
        </>
      )}
      <Textarea id={`nb_${note?.id ?? "new"}`} name="body" rows={note ? 5 : 6} label="Note" placeholder="Ce que la personne partage, ce que vous conseillez, la suite à donner…" defaultValue={note?.body ?? ""} maxLength={4000} required />
      <NeedField id={`nl_${note?.id ?? "new"}`} name="label" label="Besoin" needs={names} defaultValue={note?.label ?? ""} helper="La personne rejoint d’elle-même le groupe de ce besoin." />
      <Input id={`nd_${note?.id ?? "new"}`} name="comment_on" type="date" label="Date" defaultValue={note?.comment_on ?? today} required />
    </ActionForm>
  );
  return (
    <>
      <Section id="notes-title" title="Notes du pasteur" count={comments.length}>
        <p className="-mt-2 text-body-sm text-neutral-600">Lues par les pasteurs de l’église seulement.</p>
        <div id="note">{noteForm()}</div>
        {comments.length > 0 && (
          <ul className="flex flex-col">
            {comments.map((note) => (
              <li key={note.id} className="flex flex-col gap-1.5 border-t border-neutral-200 py-3">
                <div className="flex flex-wrap items-center gap-2 text-caption text-neutral-600">
                  <Badge tone="warning">{needs.find((need) => need.name_key === fold(note.label))?.name ?? note.label}</Badge>
                  {interviewId && note.interview_id === interviewId && <Badge tone="brand">Cet entretien</Badge>}
                  <span>{fdate(note.comment_on)}, {note.author_name || "Pasteur"}</span>
                </div>
                <p className="text-body-sm whitespace-pre-wrap text-neutral-900">{note.body}</p>
                {(canEditAll || note.author_profile_id === me) && (
                  <div className="flex flex-wrap items-start gap-2">
                    <details className="min-w-0">
                      <summary className="flex min-h-9 cursor-pointer items-center text-caption font-semibold text-link">Modifier</summary>
                      <div className="mt-2">{noteForm(note)}</div>
                    </details>
                    <ActionForm action={deleteComment.bind(null, note.id)} labels={formLabels} submitLabel="Supprimer" variant="ghost" confirm="Supprimer cette note ?" connected quiet />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="needs-title" title="Groupes" count={places.length}>
        {places.length === 0 ? (
          <p className="text-body-sm text-neutral-600">Cette personne n’est dans aucun groupe pour l’instant.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {places.map(({ need, row }) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
                <span className="min-w-0">
                  <Link href={`${CARE}/needs?n=${need.id}`} target={interviewId ? "_blank" : undefined} className="text-body font-semibold text-neutral-900 hover:underline">{need.name}</Link>
                  <span className="block text-caption text-neutral-600">{row.status === "resolved" ? `Résolu le ${fdate(row.resolved_on)}` : `${need.people.filter((entry) => entry.status === "open").length} personne(s) suivie(s)`}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  <NeedState row={row} formLabels={formLabels} />
                  <ActionForm action={leaveNeed.bind(null, row.id)} labels={formLabels} submitLabel={`Retirer du groupe ${need.name}`} icon="close" iconOnly variant="ghost" confirm={`Retirer cette personne du groupe « ${need.name} » ? Ses notes restent.`} connected quiet />
                </span>
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-body-sm font-semibold text-link">+ Ajouter à un groupe</summary>
          <div className="mt-2">
            <ActionForm action={groupPeople} labels={formLabels} submitLabel="Ajouter au groupe" connected resetOnSuccess>
              <input type="hidden" name="people" value={personValue(who)} />
              <input type="hidden" name="branch_id" value={branchId} />
              <NeedField id="group_need" name="need" label="Besoin" needs={names.filter((name) => !places.some((place) => place.need.name === name))} />
            </ActionForm>
          </div>
        </details>
      </Section>

      <Section id="entrust-title" title="Confier le suivi" count={assignments.length}>
        {assignments.length > 0 && (
          <ul className="flex flex-col gap-3">
            {assignments.map((row) => <AssignmentCard key={row.id} row={row} today={today} formLabels={formLabels} link={link} canWithdraw={canEditAll || row.assigned_by === me} needName={needs.find((need) => need.id === row.need_id)?.name} showPerson={false} />)}
          </ul>
        )}
        <details open={assignments.length === 0}>
          <summary className="flex min-h-11 cursor-pointer items-center text-body-sm font-semibold text-link">+ Confier à quelqu’un</summary>
          <div className="mt-2">
            <EntrustForm people={[personValue(who)]} needs={places.map((place) => place.need)} accounts={accounts} me={me} today={today} formLabels={formLabels} idPrefix="one" />
          </div>
        </details>
      </Section>
    </>
  );
}
