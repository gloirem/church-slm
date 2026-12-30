import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { loadAccounts, loadAssignments, loadNeeds } from "@/modules/interviews/followup-queries";
import { EntrustBody, GroupsBody, NoteForm, NoteList, placesOf } from "@/modules/interviews/followup-views";
import { requestOrigin } from "@/modules/website/site-files";
import { headers } from "next/headers";
import { localizePath } from "@/lib/routing";
import { fdate } from "@/modules/interviews/model";
import { fold, groupPeople } from "@/modules/interviews/people";
import { PersonDesk } from "@/modules/interviews/person-desk";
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
    ["Contacts et adresse", [
      ["Téléphone", p.phone ? <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a> : null],
      ["Email", p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null],
      ["Adresse", p.address], ["Quartier", x.quartier],
    ]],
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
        <span className="flex flex-wrap gap-x-3 gap-y-1">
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
  const person = people.find((entry) => entry.key === key) ?? { key, personId: memberId || null, externalName, interviews: [], comments: [], last: "", labels: [] };
  if (memberId && !file && person.interviews.length === 0 && person.comments.length === 0) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const name = file
    ? interviewName({ person: { first_name: file.person.first_name, last_name: file.person.last_name, other_names: (file.person as Record<string, string | null>).other_names }, external_name: null })
    : interviewName(person.interviews[0] ?? person.comments[0] ?? { person: null, external_name: externalName });
  const branchId = file?.person.primary_branch_id ?? person.interviews[0]?.branch_id ?? person.comments[0]?.branch_id ?? access.branchesFor("care.appointments.manage")[0]?.id ?? access.branchesFor("care.interviews.all")[0]?.id ?? "";
  const branchName = access.branches.find((branch) => branch.id === (file?.member?.branch_id ?? branchId))?.name ?? "";
  const phone = (file?.person as Record<string, string | null> | undefined)?.phone ?? person.interviews[0]?.person?.phone ?? "";
  const canEditAll = access.can("care.interviews.all");
  const newHref = memberId ? `/app/care/appointments/new?m=${memberId}` : `/app/care/appointments/new?x=${encodeURIComponent(externalName)}`;
  const memberRecord = file?.member ? (await access.supabase!.from("members").select("id").eq("person_id", memberId).maybeSingle()).data?.id : null;

  const [locale, accounts, needs, host] = await Promise.all([getCurrentLocale(), loadAccounts(access), loadNeeds(access), headers()]);
  const assignments = await loadAssignments(access, accounts, person.key);
  const who = { person_id: memberId || null, external_name: memberId ? null : externalName };
  const groups = file ? fileGroups(file, branchName, today, (await getWorkLabels()).situations).filter(([, cells]) => cells.length) : [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-h2 font-bold text-neutral-900">{name}</h1>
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
          <Link href="/app/care/appointments" className={buttonClasses("ghost")}>← Toutes les personnes</Link>
          <Link href={newHref} className={buttonClasses("secondary")}>+ Nouvel entretien</Link>
          {memberRecord && access.can("persons.edit") && (
            <Link href={`/app/members/${memberRecord}/edit`} className={buttonClasses("secondary")}>Modifier la fiche membre</Link>
          )}
        </div>
      </div>

      <PersonDesk
        file={
          <>
            {file ? (
              groups.map(([title, cells]) => (
                <div key={title} className="border-t border-neutral-200 pt-1.5">
                  <h3 className="mb-0.5 text-caption font-bold tracking-wider text-neutral-500 uppercase">{title}</h3>
                  <dl className="grid grid-cols-[repeat(auto-fill,minmax(7.75rem,1fr))] gap-x-3 gap-y-1">
                    {cells.map(([label, value]) => (
                      <div key={label} className={label === "Départements et fonctions" || label === "Notes" ? "col-span-full" : ["Adresse", "Email", "Type de mariage"].includes(label) ? "col-span-2" : undefined}>
                        <dt className="text-caption leading-tight text-neutral-500">{label}</dt>
                        <dd className="text-body-sm leading-snug break-words whitespace-pre-wrap text-neutral-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))
            ) : (
              <p className="text-body-sm text-neutral-600">{name} n’a pas encore de fiche membre. Les informations détaillées apparaîtront ici dès l’enregistrement comme membre.</p>
            )}
          </>
        }
        write={
          <>
            <h2 className="text-body font-bold text-neutral-900">Écrire une note <span className="block text-caption font-normal text-neutral-600">Lue par les pasteurs de l’église seulement.</span></h2>
            <NoteForm compact who={who} branchId={branchId} needs={needs} today={today} formLabels={formLabels} />
          </>
        }
        parts={[
          {
            key: "notes", label: "Notes", count: person.comments.length,
            body: person.comments.length === 0 ? <p className="text-body-sm text-neutral-600">Aucune note pour l’instant.</p> : <NoteList notes={person.comments} needs={needs} accounts={accounts} today={today} timeZone={church.timeZone} me={access.userId ?? null} canEditAll={canEditAll} formLabels={formLabels} />,
          },
          { key: "groups", label: "Groupes", count: placesOf(who, needs).length, body: <GroupsBody who={who} needs={needs} branchId={branchId} formLabels={formLabels} /> },
          { key: "entrust", label: "Confier", count: assignments.length, body: <EntrustBody who={who} needs={needs} accounts={accounts} assignments={assignments} today={today} me={access.userId ?? null} canEditAll={canEditAll} formLabels={formLabels} link={`${requestOrigin(church, host.get("host"))}${localizePath(locale, "/me/entrusted")}`} /> },
          {
            key: "interviews", label: "Entretiens", count: person.interviews.length,
            body: person.interviews.length === 0 ? (
              <p className="text-body-sm text-neutral-600">Aucun entretien enregistré pour l’instant.</p>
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
                      <Link href={`/app/care/appointments/${row.id}`} target="_blank" className={buttonClasses(Object.keys((row.sheet as object) ?? {}).length ? "primary" : "ghost")}>
                        📄 {Object.keys((row.sheet as object) ?? {}).length ? "Fiche" : "Ouvrir"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            ),
          },
        ]}
      />
    </>
  );
}
