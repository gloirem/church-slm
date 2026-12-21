import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { createInterview, updateInterviewDetails } from "@/modules/interviews/actions";
import { sheetName } from "@/modules/interviews/model";
import { loadCounselors, loadInterviews } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";
import { loadPeople } from "@/modules/operations/queries";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/new">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Entretien" };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** 7.5's interview form: date, time, member or name, pastor, next follow-up, confidential notes, then the sheet. */
export default async function InterviewFormPage({ searchParams }: Props) {
  const [query, church, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getTranslations("interviews"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const editId = one(query.id);
  const [people, counselors, rows] = await Promise.all([editId ? Promise.resolve([]) : loadPeople(access), loadCounselors(access), editId ? loadInterviews(access) : Promise.resolve([])]);
  const editing = editId ? (rows ?? []).find((row) => row.id === editId) : undefined;
  if (editId && !editing) return <NoAccess />;
  const branches = [...access.branchesFor("care.appointments.manage"), ...access.branchesFor("care.interviews.all")];
  const now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: church.timeZone }).format(new Date());
  const presetMember = one(query.m);
  const presetName = one(query.x);
  const counselorNames = editing?.counselor_name && !counselors.includes(editing.counselor_name) ? [editing.counselor_name, ...counselors] : counselors;
  const back = editing ? `/app/care/appointments/${editing.id}` : "/app/care/appointments";

  return (
    <>
      <PageHeader
        title={editing ? "Modifier l’entretien" : "Ajouter un entretien"}
        description={editing ? sheetName(editing.person, editing.external_name) : "Suivi pastoral et rendez-vous — visibles uniquement par les responsables."}
        actions={
          <Link href={back} className={buttonClasses("secondary")}>
            Annuler
          </Link>
        }
      />
      <Panel>
        <ActionForm
          action={editing ? updateInterviewDetails.bind(null, editing.id) : createInterview}
          labels={formLabels}
          submitLabel="📄 Ouvrir la fiche d’entretien"
          connected
          redirectTo="/app/care/appointments/{id}"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Input id="interview_on" name="interview_on" type="date" label="Date" defaultValue={editing?.interview_on ?? todayIn(church.timeZone)} required />
            <Input id="interview_time" name="interview_time" type="time" label="Heure" defaultValue={editing?.interview_time?.slice(0, 5) ?? now} />
            {editing ? (
              <p className="text-body-sm text-neutral-700 md:col-span-2">
                <span className="font-semibold">Personne :</span> {sheetName(editing.person, editing.external_name)}
              </p>
            ) : (
              <>
                <Select id="person_id" name="person_id" label="Membre" defaultValue={presetMember}>
                  <option value="">— Sélectionner —</option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>{person.name}</option>
                  ))}
                </Select>
                <Input id="external_name" name="external_name" label="Nom (si non membre)" defaultValue={presetName} maxLength={160} />
              </>
            )}
            {counselorNames.length > 0 ? (
              <Select id="counselor_name" name="counselor_name" label="Pasteur / conseiller" helper="Pasteurs des églises (siège et extensions) et pasteurs déclarés dans Paramètres." defaultValue={editing?.counselor_name ?? ""}>
                <option value="">— Sélectionner —</option>
                {counselorNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </Select>
            ) : (
              <Input id="counselor_name" name="counselor_name" label="Pasteur / conseiller" defaultValue={editing?.counselor_name ?? ""} maxLength={120} />
            )}
            <Input id="next_followup_on" name="next_followup_on" type="date" label="Prochain suivi" defaultValue={editing?.next_followup_on ?? ""} />
          </div>
          <Textarea id="notes" name="notes" rows={4} label="Notes confidentielles" defaultValue={editing?.notes ?? ""} maxLength={8000} />
          {!editing && <input type="hidden" name="branch_id" value={branches[0]?.id ?? ""} />}
          <p className="text-caption text-neutral-600">L’entretien est enregistré, puis la fiche s’ouvre à l’en-tête de l’église pour en noter les détails. La fiche reste attachée à l’entretien et au profil de la personne.</p>
        </ActionForm>
      </Panel>
    </>
  );
}
