import { Input } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { formatDayAndMonth } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { commitTeam } from "./actions";
import type { TeamPerson } from "./model";

/** Who serves in the department, and who has signed the confidentiality commitment and the code of conduct. */
export function TeamCommitment({ team, lead, today, formLabels, locale, t }: { team: TeamPerson[]; lead: boolean; today: string; formLabels: ActionFormLabels; locale: string; t: (key: string, values?: Record<string, string | number>) => string }) {
  const signed = team.filter((person) => person.signed_on).length;
  return (
    <Panel title={t("tools.team.title")} description={t("tools.team.body")}>
      <p className="text-body text-neutral-900">{t("tools.team.count", { done: signed, count: team.length })}</p>
      <details>
        <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("tools.team.read")}</summary>
        <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-body-sm">{[1, 2, 3, 4, 5, 6, 7].map((n) => <li key={n}>{t(`tools.team.rules.r${n}`)}</li>)}</ul>
      </details>
      {team.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{t("tools.team.none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {team.map((person) => (
            <li key={person.person_id} className="flex flex-col gap-2 py-3">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0"><b className="block text-body text-neutral-900">{person.name}</b><span className="text-body-sm text-neutral-600">{[person.roles.map((role) => t(`roles.${role}`)).join(", "), person.phone].filter(Boolean).join(" · ")}</span></span>
                <Badge tone={person.signed_on ? "success" : "warning"}>{person.signed_on ? t("tools.team.signed", { date: formatDayAndMonth(person.signed_on, locale as "fr" | "en") }) : t("tools.team.unsigned")}</Badge>
              </p>
              {person.signed_on && !person.in_person && <p className="text-caption text-neutral-600">{t("tools.team.paper", { name: person.recorded_by ?? "—" })}</p>}
              {!person.signed_on && person.me && (
                <ActionForm action={commitTeam.bind(null, person.person_id, true)} labels={formLabels} submitLabel={t("tools.team.sign")} connected>
                  <label className="flex items-start gap-2 text-body-sm"><input type="checkbox" name="agree" required className="mt-0.5 size-5 shrink-0" /> {t("tools.team.agree")}</label>
                </ActionForm>
              )}
              {lead && !person.signed_on && !person.me && (
                <details>
                  <summary className="cursor-pointer text-body-sm font-medium text-link">{t("tools.team.onPaper")}</summary>
                  <ActionForm action={commitTeam.bind(null, person.person_id, true)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                    <input type="hidden" name="agree" value="on" />
                    <Input id={`cm_${person.person_id}`} name="signed_on" type="date" label={t("tools.team.date")} defaultValue={today} max={today} required />
                  </ActionForm>
                </details>
              )}
              {lead && person.signed_on && <ActionForm action={commitTeam.bind(null, person.person_id, false)} labels={formLabels} submitLabel={t("tools.team.withdraw")} variant="ghost" confirm={t("tools.team.withdrawConfirm", { name: person.name })} connected quiet />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
