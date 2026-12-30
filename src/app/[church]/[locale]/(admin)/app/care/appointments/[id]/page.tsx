import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { saveInterview } from "@/modules/interviews/actions";
import { fdate, interviewNumber, NEXT_STEPS, ORIENTATIONS, readSheet, sheetName } from "@/modules/interviews/model";
import { personKey } from "@/modules/interviews/people";
import { loadComments, loadInterviews } from "@/modules/interviews/queries";
import { CloseSheet, SheetWithNotes } from "@/modules/interviews/followup-client";
import { loadAccounts, loadAssignments, loadNeeds } from "@/modules/interviews/followup-queries";
import { PersonFollowup } from "@/modules/interviews/followup-views";
import { requestOrigin } from "@/modules/website/site-files";
import { headers } from "next/headers";
import { localizePath } from "@/lib/routing";
import { getMembersAccess } from "@/modules/members/access";
import { getWorkLabels } from "@/modules/members/ui";
import { workLine } from "@/modules/interviews/queue";
import { todayIn } from "@/modules/members/celebrations";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Fiche d’entretien pastoral" };
}

/** 7.5's boxes, in order: [key, section heading, box label]. */
const BOXES: [string, string, string][] = [
  ["demande", "2. Demande exprimée", "Ce que la personne exprime, avec ses propres mots"],
  ["deroulement", "3. Déroulement de l’entretien", "Contexte, situation actuelle, faits marquants"],
  ["discernement", "", "Discernement spirituel et observations du pasteur"],
  ["ecritures", "4. Parole et prière", "Écritures partagées (livre, chapitre, versets)"],
  ["priere", "", "Prière et ministère (prière, onction, délivrance, réconciliation…)"],
  ["conseils", "5. Conseils et engagements", "Conseils donnés"],
  ["engagements", "", "Engagements pris par la personne"],
];
const STATUS_75: Record<string, string> = { active: "Actif", inactive: "Inactif", moved: "Transféré", deceased: "Décédé", candidate: "Candidat" };

const age = (born: string | null | undefined, today: string) => {
  if (!born) return null;
  const years = Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5, 10) ? 1 : 0);
  return years >= 0 && years < 130 ? years : null;
};

/**
 * The interview sheet as SLM App v7.5 draws it ("Fiche d'entretien
 * pastoral"), on the church's letterhead; saved with the interview. It has a
 * page of its own, with the pastor's notes and the follow-up beside it.
 */
export default async function InterviewSheetPage({ params }: Props) {
  const [{ id }, church, formLabels, t] = await Promise.all([params, getCurrentChurch(), getFormLabels(), getTranslations("interviews")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const rows = (await loadInterviews(access)) ?? [];
  const c = rows.find((row) => row.id === id);
  if (!c || !access.supabase) return <NoAccess />;

  const f = readSheet(c.sheet);
  const status = c.person_id
    ? ((await access.supabase.from("members").select("status").eq("person_id", c.person_id).maybeSingle()).data?.status ?? null)
    : null;
  const { data: booking } = await access.supabase.from("interview_bookings").select("phone, occupation").eq("interview_id", c.id).maybeSingle();
  const today = todayIn(church.timeZone);
  const name = sheetName(c.person, c.external_name);
  const years = age(c.person?.date_of_birth, today);
  const custom = (c.person?.custom_fields ?? {}) as Record<string, string>;
  const branch = access.branches.find((row) => row.id === c.branch_id)?.name ?? "";
  const letterhead = church.letterhead;
  const branchShort = letterhead?.stripBranchPrefix ? branch.replace(letterhead.stripBranchPrefix, "") : branch;
  const same = rows.filter((row) => personKey(row) === personKey(c) && row.status !== "Annulée");
  const { number } = interviewNumber(c, same);
  const previous = same
    .filter((row) => row.id !== c.id && `${row.interview_on}|${row.interview_time ?? ""}|${row.created_at}` < `${c.interview_on}|${c.interview_time ?? ""}|${c.created_at}`)
    .sort((a, b) => `${b.interview_on}|${b.interview_time ?? ""}`.localeCompare(`${a.interview_on}|${a.interview_time ?? ""}`));
  const last = previous[0];
  const lastSheet = last ? readSheet(last.sheet) : null;
  const suite = f.suite ?? (c.next_followup_on ? ["Nouveau rendez-vous"] : []);
  const personHref = c.person_id ? `/app/care/appointments/person?m=${c.person_id}` : `/app/care/appointments/person?x=${encodeURIComponent(c.external_name ?? "")}`;
  const [locale, accounts, needs, allNotes, host] = await Promise.all([getCurrentLocale(), loadAccounts(access), loadNeeds(access), loadComments(access), headers()]);
  const notes = allNotes.filter((row) => personKey(row) === personKey(c));
  const assignments = await loadAssignments(access, accounts, personKey(c));
  const info: [string, string][] = [
    ["Date", fdate(c.interview_on) + (c.interview_time ? ` à ${c.interview_time.slice(0, 5)}` : "")],
    ["Personne reçue", name],
    ["Téléphone", c.person?.phone ?? booking?.phone ?? ""],
    ["Statut", c.person_id ? (status ? (STATUS_75[status] ?? "Membre") : "Visiteur") : "Non membre"],
    ["Âge / état civil", [years !== null ? `${years} ans` : "", custom.etat_civil ?? ""].filter(Boolean).join(" · ")],
    ["Profession / activité", workLine(custom, (await getWorkLabels()).situations) || (booking?.occupation ?? "")],
    ["Pasteur / conseiller", c.counselor_name ?? ""],
    ["Motif", c.topic ?? ""],
    ["Statut du suivi", c.status ?? ""],
  ];

  return (
    <SheetWithNotes
      count={notes.length}
      bar={
        <>
          <b>📄 Fiche d’entretien</b>
          <span className="fcstate">{name}</span>
          <div className="r">
            <Link href={`/app/care/appointments/new?id=${c.id}`} className="b75 ghost">Modifier l’entretien</Link>
            <PrintButton label="🖨 Imprimer" />
            <CloseSheet href={personHref} label="Fermer" />
          </div>
        </>
      }
      notes={
        <PersonFollowup
          who={c}
          comments={notes}
          needs={needs}
          accounts={accounts}
          assignments={assignments}
          branchId={c.branch_id}
          interviewId={c.id}
          today={today}
          me={access.userId ?? null}
          canEditAll={access.can("care.interviews.all")}
          timeZone={church.timeZone}
          formLabels={formLabels}
          link={`${requestOrigin(church, host.get("host"))}${localizePath(locale, "/me/entrusted")}`}
        />
      }
    >
        <ActionForm action={saveInterview.bind(null, c.id)} labels={formLabels} submitLabel="Enregistrer la fiche" connected warnOnLeave className="flex flex-col gap-4">
          <input type="hidden" name="interview_on" value={c.interview_on} />
          <input type="hidden" name="interview_time" value={c.interview_time?.slice(0, 5) ?? ""} />
          <input type="hidden" name="counselor_name" value={c.counselor_name ?? ""} />
          <input type="hidden" name="next_followup_on" value={c.next_followup_on ?? ""} />
          <input type="hidden" name="notes" value={c.notes ?? ""} />
          <div className="fiche">
            <div className="fhead">
              {church.staff?.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={church.staff.logo} alt="" />
              )}
              <div>
                <div className="fegl">{church.name.toUpperCase()}</div>
                <div className="fsub">
                  {letterhead?.line ?? church.name}
                  {branchShort ? ` — ${branchShort}` : ""}
                </div>
                {letterhead?.address && <div className="fadr">{letterhead.address}</div>}
              </div>
              <div className="fconf">
                CONFIDENTIEL<span>Pastorale · Entretien</span>
              </div>
            </div>
            <h2 className="ftitle">Fiche d’entretien pastoral</h2>
            {number > 1 && <div className="fnum">{number}ᵉ entretien</div>}
            <div className="fsubt">Entretien confidentiel · réservé au pasteur et aux responsables autorisés</div>

            <h3 className="fsec">1. Informations générales</h3>
            <div className="finfo">
              {info.map(([label, value]) => [
                <div key={`${label}-l`} className="fcl">{label}</div>,
                <div key={`${label}-v`} className="fcv">{value}</div>,
              ])}
              <div className="fcl">Lieu de l’entretien</div>
              <div className="fcv">
                <input name="sheet_lieu" defaultValue={f.lieu ?? ""} placeholder="Bureau pastoral, domicile…" maxLength={200} />
              </div>
            </div>

            {last ? (
              <div className="fprev">
                <div className="fprh">
                  <b>{number}ᵉ entretien</b> · {previous.length} entretien(s) précédent(s)
                </div>
                <div className="fprl">
                  Dernière visite : <b>{fdate(last.interview_on)}</b> — {last.topic || "Entretien"}
                  {last.counselor_name ? ` · ${last.counselor_name}` : ""}{" "}
                  <Link href={`/app/care/appointments/${last.id}`} className="b75 ghost sm print:hidden">Voir cette fiche</Link>
                </div>
                {lastSheet?.points && (
                  <div className="fprb">
                    <span>Points à vérifier (prévus lors de la dernière visite)</span>
                    <div className="whitespace-pre-wrap">{lastSheet.points}</div>
                  </div>
                )}
                {lastSheet?.engagements && (
                  <div className="fprb">
                    <span>Engagements pris lors de la dernière visite</span>
                    <div className="whitespace-pre-wrap">{lastSheet.engagements}</div>
                  </div>
                )}
                {!lastSheet?.points && !lastSheet?.engagements && <div className="fprb muted">La fiche précédente ne contient ni points à vérifier ni engagements.</div>}
                {previous.length > 1 && (
                  <div className="fprall">
                    Historique :{" "}
                    {previous.map((row, index) => (
                      <span key={row.id}>
                        {index > 0 && " · "}
                        <Link href={`/app/care/appointments/${row.id}`}>
                          {fdate(row.interview_on)} — {row.topic || "Entretien"}
                        </Link>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="fprev first">Premier entretien avec cette personne.</div>
            )}

            {BOXES.map(([key, section, label]) => (
              <div key={key}>
                {section && <h3 className="fsec">{section}</h3>}
                <div className="fbox">
                  <div className="fbl">{label}</div>
                  <textarea
                    name={`sheet_${key}`}
                    rows={3}
                    placeholder="Saisir ici…"
                    maxLength={4000}
                    defaultValue={(f as Record<string, string | undefined>)[key] ?? (key === "deroulement" ? (c.notes ?? "") : "")}
                  />
                </div>
              </div>
            ))}

            <h3 className="fsec">6. Suivi</h3>
            <div className="fbox">
              <div className="fbl">Orientation</div>
              <div className="fcks">
                {ORIENTATIONS.map((value) => (
                  <label key={value} className="fck">
                    <input type="checkbox" name="sheet_orientation" value={value} defaultChecked={f.orientation?.includes(value)} /> {value}
                  </label>
                ))}
              </div>
              <div className="fbl">Suite à donner</div>
              <div className="fcks">
                {NEXT_STEPS.map((value) => (
                  <label key={value} className="fck">
                    <input type="checkbox" name="sheet_suite" value={value} defaultChecked={suite.includes(value)} /> {value}
                  </label>
                ))}
              </div>
              <div className="fbl">
                Prochain rendez-vous : <b>{c.next_followup_on ? fdate(c.next_followup_on) : "—"}</b>
              </div>
            </div>
            <div className="fbox">
              <div className="fbl">Points à vérifier au prochain entretien</div>
              <textarea name="sheet_points" rows={3} placeholder="Saisir ici…" maxLength={4000} defaultValue={f.points ?? ""} />
            </div>

            <div className="fsig">
              <div>
                <b>Le pasteur / conseiller</b>
                <br />
                {c.counselor_name ?? ""}
              </div>
              <div>
                <b>Fait à {letterhead?.city ?? ""}, le</b>
                <br />
                {fdate(c.interview_on || today)}
              </div>
            </div>
            <div className="ffoot">Document confidentiel — couvert par le secret pastoral. Ne pas copier ni diffuser.</div>
          </div>
        </ActionForm>
        <DeleteRecord kind="interview" id={c.id} allowed={true} redirectTo="/app/care/appointments" />
    </SheetWithNotes>
  );
}
