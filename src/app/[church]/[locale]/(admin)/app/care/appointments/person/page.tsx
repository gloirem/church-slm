import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { addComment, deleteComment, updateComment } from "@/modules/interviews/actions";
import { fdate } from "@/modules/interviews/model";
import { fold, groupPeople, labelIndex } from "@/modules/interviews/people";
import { interviewName, loadComments, loadInterviews, loadPersonFile, type PersonFile } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { isWorkSituation } from "@/modules/members/model";
import { getWorkLabels } from "@/modules/members/ui";
import { todayIn } from "@/modules/members/celebrations";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/person">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Entretiens" };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const STATUS_75: Record<string, string> = { active: "Actif", inactive: "Inactif", moved: "Transféré", deceased: "Décédé", candidate: "Candidat" };
const ROLE_75: Record<string, string> = { leader: "Responsable", assistant: "Adjoint", secretary: "Secrétaire", treasurer: "Trésorier", coordinator: "Coordinateur", member: "Membre", volunteer: "Volontaire" };

const age = (born: string | null | undefined, today: string) => {
  if (!born) return null;
  const years = Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5, 10) ? 1 : 0);
  return years >= 0 && years < 130 ? years : null;
};

/** 7.5's groups of the member file, filled from what Church OS keeps. */
function fileGroups(file: PersonFile, branchName: string, today: string, situations: Record<string, string>): [string, [string, ReactNode][]][] {
  const p = file.person as Record<string, string | null> & PersonFile["person"];
  const x = file.person.custom_fields ?? {};
  const years = age(p.date_of_birth, today);
  return [
    ["Identité", [
      ["Nom", p.last_name], ["Post-nom", p.other_names], ["Prénom", p.first_name],
      ["Sexe", p.gender === "male" ? "Homme" : p.gender === "female" ? "Femme" : null],
      ["Date de naissance", p.date_of_birth ? `${fdate(p.date_of_birth)}${years !== null ? ` · ${years} ans` : ""}` : null],
      ["Pays", x.pays], ["Province", x.province], ["Ville", x.ville],
    ]],
    ["Contacts", [
      ["Téléphone", p.phone ? <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a> : null],
      ["Email", p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null],
    ]],
    ["Adresse", [["Adresse", p.address], ["Quartier", x.quartier]]],
    ["Famille", [
      ["Situation matrimoniale", x.etat_civil], ["Type de mariage", x.type_mariage], ["Téléphone du conjoint", x.tel_conjoint],
      ["Date de mariage", p.married_on ? fdate(p.married_on) : null], ["Famille", file.household],
    ]],
    ["Profession et études", [["Situation", isWorkSituation(x.situation_pro) ? situations[x.situation_pro] : x.situation_pro], ["Profession", x.profession], ["Activité ou entreprise", x.activite], ["Qualification", x.qualification]]],
    ["Vie dans l'église", [
      ["Statut", file.member ? (STATUS_75[file.member.status] ?? file.member.status) : "Visiteur"],
      ["Église", branchName || null],
      ["Baptême", x.forme_bapteme], ["Date de baptême", file.baptism ? fdate(file.baptism.baptized_on) : null],
      ["Affermissement SLM", x.affermissement], ["Église de provenance", x.eglise_provenance], ["Fonction exercée", x.fonction],
      ["Départements et fonctions", file.ministries.length ? (
        <span className="flex flex-col gap-1">
          {file.ministries.map((row) => (
            <span key={row.name}>
              <Badge tone="brand">{row.name}</Badge> <span className="text-neutral-600">{row.skills || ROLE_75[row.role] || ""}</span>
            </span>
          ))}
        </span>
      ) : null],
    ]],
    ["Notes et annexes", [["Notes", x.notes_75]]],
  ].map(([title, cells]) => [title as string, (cells as [string, ReactNode][]).filter(([, value]) => value !== null && value !== undefined && value !== "")]) as [string, [string, ReactNode][]][];
}

/** 7.5's person view: the full file, the pastors' comments, the history of interviews. */
export default async function InterviewPersonPage({ searchParams }: Props) {
  const [query, church, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getTranslations("interviews"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const memberId = one(query.m);
  const externalName = one(query.x).trim();
  if (!memberId && !externalName) return <NoAccess />;
  const [interviews, comments, file] = await Promise.all([loadInterviews(access), loadComments(access), memberId ? loadPersonFile(access, memberId) : Promise.resolve(null)]);
  const key = memberId ? `m:${memberId}` : `x:${fold(externalName)}`;
  const people = groupPeople(interviews ?? [], comments);
  const labels = labelIndex(comments, people);
  const person = people.find((entry) => entry.key === key) ?? { key, personId: memberId || null, externalName, interviews: [], comments: [], last: "", labels: [] };
  if (memberId && !file && person.interviews.length === 0 && person.comments.length === 0) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const name = file
    ? interviewName({ person: { first_name: file.person.first_name, last_name: file.person.last_name, other_names: (file.person as Record<string, string | null>).other_names }, external_name: null })
    : interviewName(person.interviews[0] ?? person.comments[0] ?? { person: null, external_name: externalName });
  const branchId = file?.person.primary_branch_id ?? person.interviews[0]?.branch_id ?? person.comments[0]?.branch_id ?? access.branchesFor("care.appointments.manage")[0]?.id ?? access.branchesFor("care.interviews.all")[0]?.id ?? "";
  const branchName = access.branches.find((branch) => branch.id === (file?.member?.branch_id ?? branchId))?.name ?? "";
  const phone = (file?.person as Record<string, string | null> | undefined)?.phone ?? person.interviews[0]?.person?.phone ?? "";
  const known = JSON.stringify(labels.list.map(({ key: k, text }) => ({ key: k, text })));
  const canEditAll = access.can("care.interviews.all");
  const newHref = memberId ? `/app/care/appointments/new?m=${memberId}` : `/app/care/appointments/new?x=${encodeURIComponent(externalName)}`;
  const memberRecord = file?.member ? (await access.supabase!.from("members").select("id").eq("person_id", memberId).maybeSingle()).data?.id : null;

  const commentForm = (comment?: (typeof comments)[number]) => (
    <ActionForm
      action={comment ? updateComment.bind(null, comment.id) : addComment}
      labels={formLabels}
      submitLabel="Enregistrer"
      connected
      resetOnSuccess={!comment}
    >
      {!comment && (
        <>
          <input type="hidden" name="person_id" value={memberId} />
          <input type="hidden" name="external_name" value={memberId ? "" : externalName} />
          <input type="hidden" name="branch_id" value={branchId} />
          <input type="hidden" name="known" value={known} />
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input id={`cd_${comment?.id ?? "new"}`} name="comment_on" type="date" label="Date" defaultValue={comment?.comment_on ?? today} required />
        <div className="flex flex-col gap-1.5">
          <Input id={`cl_${comment?.id ?? "new"}`} name="label" label="Besoin" helper="Un mot ou deux : Emploi, Mariage, Santé…" defaultValue={comment?.label ?? ""} list="besoins" maxLength={40} autoComplete="off" required />
        </div>
      </div>
      <Textarea id={`cb_${comment?.id ?? "new"}`} name="body" rows={5} label="Commentaire" helper="Ce que la personne a partagé, ce qui a été conseillé, la suite à donner…" defaultValue={comment?.body ?? ""} maxLength={4000} required />
    </ActionForm>
  );

  return (
    <>
      <datalist id="besoins">
        {labels.list.map((label) => (
          <option key={label.key} value={label.text} />
        ))}
      </datalist>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link href="/app/care/appointments" className="text-body-sm font-semibold text-link underline underline-offset-4">← Toutes les personnes</Link>
          <span className="text-caption font-bold tracking-wider text-neutral-500 uppercase">Entretiens</span>
          <h1 className="text-h1 font-bold text-neutral-900">{name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-700">
            {file ? (
              <>
                {file.member && <Badge tone="success">{STATUS_75[file.member.status] ?? file.member.status}</Badge>}
                {branchName && <Badge>{branchName}</Badge>}
              </>
            ) : (
              <Badge>Non membre</Badge>
            )}
            {phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>· {phone}</a>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="#commenter" className={buttonClasses("primary")}>💬 Ajouter un commentaire</a>
          <Link href={newHref} className={buttonClasses("secondary")}>+ Nouvel entretien</Link>
          {memberRecord && access.can("persons.edit") && (
            <Link href={`/app/members/${memberRecord}/edit`} className={buttonClasses("secondary")}>Modifier la fiche membre</Link>
          )}
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="flex flex-col p-4 md:p-6">
          <h2 className="text-h3 font-bold text-neutral-900">Fiche de la personne</h2>
          {file ? (
            fileGroups(file, branchName, today, (await getWorkLabels()).situations)
              .filter(([, cells]) => cells.length)
              .map(([title, cells]) => (
                <div key={title} className="border-t border-neutral-200 py-3.5 first-of-type:mt-3">
                  <h3 className="mb-2 text-caption font-bold tracking-wider text-neutral-500 uppercase">{title}</h3>
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                    {cells.map(([label, value]) => (
                      <div key={label} className={label === "Départements et fonctions" || label === "Notes" ? "sm:col-span-2" : undefined}>
                        <dt className="text-caption text-neutral-500">{label}</dt>
                        <dd className="text-body-sm whitespace-pre-wrap text-neutral-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              <dl>
                <dt className="text-caption text-neutral-500">Nom</dt>
                <dd className="text-body-sm text-neutral-900">{name}</dd>
              </dl>
              <p className="text-body-sm text-neutral-600">Cette personne n’a pas encore de fiche membre. Les informations détaillées apparaîtront ici dès qu’elle sera enregistrée comme membre.</p>
            </div>
          )}
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card className="flex flex-col gap-3 p-4 md:p-6">
            <h2 className="text-h3 font-bold text-neutral-900">
              Commentaires des pasteurs <span className="text-neutral-500">{person.comments.length}</span>
            </h2>
            {person.labels.length > 0 && (
              <p className="flex flex-wrap gap-1">
                {person.labels.map((label) => (
                  <Link key={label} href={`/app/care/appointments?need=${encodeURIComponent(label)}`}>
                    <Badge tone="warning">{labels.text(label)}</Badge>
                  </Link>
                ))}
              </p>
            )}
            <details id="commenter" className="rounded-xl border border-neutral-200 p-3" open={person.comments.length === 0}>
              <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">💬 Ajouter un commentaire</summary>
              <div className="mt-3">{commentForm()}</div>
            </details>
            {person.comments.length === 0 ? (
              <p className="py-4 text-center text-body-sm text-neutral-600">Aucun commentaire pour l’instant.</p>
            ) : (
              <ul className="flex flex-col">
                {person.comments.map((comment) => {
                  const own = canEditAll || comment.author_profile_id === access.userId;
                  return (
                    <li key={comment.id} className="flex flex-col gap-1.5 border-t border-neutral-200 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-caption text-neutral-600">
                        <Badge tone="warning">{labels.text(fold(comment.label))}</Badge>
                        <span>{fdate(comment.comment_on)} · {comment.author_name || "Pasteur"}</span>
                      </div>
                      <p className="text-body-sm whitespace-pre-wrap text-neutral-900">{comment.body}</p>
                      {own && (
                        <div className="flex flex-wrap items-start gap-2">
                          <details>
                            <summary className="cursor-pointer text-caption font-semibold text-link">Modifier</summary>
                            <div className="mt-2">{commentForm(comment)}</div>
                          </details>
                          <ActionForm action={deleteComment.bind(null, comment.id)} labels={formLabels} submitLabel="Supprimer" variant="ghost" confirm="Supprimer ce commentaire ?" connected quiet />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="flex flex-col gap-3 p-4 md:p-6">
            <h2 className="text-h3 font-bold text-neutral-900">
              Historique des entretiens <span className="text-neutral-500">{person.interviews.length}</span>
            </h2>
            {person.interviews.length === 0 ? (
              <p className="py-4 text-center text-body-sm text-neutral-600">Aucun entretien enregistré — seulement des commentaires.</p>
            ) : (
              <table className="w-full text-left text-body-sm">
                <thead>
                  <tr className="border-b border-neutral-300 text-neutral-600">
                    <th scope="col" className="py-2 pr-3 font-medium">Date</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Pasteur / conseiller</th>
                    <th scope="col" className="py-2 font-medium">Fiche</th>
                  </tr>
                </thead>
                <tbody>
                  {person.interviews.map((row) => (
                    <tr key={row.id} className="border-b border-neutral-200">
                      <td className="py-2 pr-3 whitespace-nowrap">{fdate(row.interview_on)}{row.interview_time ? ` · ${row.interview_time.slice(0, 5)}` : ""}</td>
                      <td className="py-2 pr-3">{row.counselor_name ?? ""}</td>
                      <td className="py-2">
                        <Link href={`/app/care/appointments/${row.id}`} className={buttonClasses(Object.keys((row.sheet as object) ?? {}).length ? "primary" : "ghost")}>
                          📄 {Object.keys((row.sheet as object) ?? {}).length ? "Fiche" : "Ouvrir"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
