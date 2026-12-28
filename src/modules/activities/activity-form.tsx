import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Checkbox } from "@/modules/cms/ui";
import { saveActivity } from "./actions";
import { SpeakerRows } from "./client";
import { CATEGORY_KEYS, type Activity, type Speaker } from "./model";

/** The sheet of an activity, to add one or to correct it. */
export async function ActivityForm({ activity, speakers, branches, formLabels, startsOn = "" }: { activity: Activity | null; speakers: Speaker[]; branches: { id: string; name: string }[]; formLabels: ActionFormLabels; startsOn?: string }) {
  const t = await getTranslations("activities");
  return (
    <ActionForm action={saveActivity.bind(null, activity?.id ?? null, activity?.starts_on ?? null)} labels={formLabels} submitLabel={activity ? t("form.save") : t("form.create")} connected warnOnLeave redirectTo={activity ? undefined : "/app/activities/{id}"}>
      <Input id="title" name="title" label={t("form.title")} defaultValue={activity?.title ?? ""} maxLength={160} required autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select id="category" name="category" label={t("form.category")} defaultValue={activity?.category ?? "seminaire"}>
          {CATEGORY_KEYS.map((key) => (
            <option key={key} value={key}>{t(`categories.${key}`)}</option>
          ))}
        </Select>
        <Input id="lead" name="lead" label={t("form.lead")} defaultValue={activity?.lead ?? ""} maxLength={160} autoComplete="off" />
        <Input id="starts_on" name="starts_on" type="date" label={t("form.startsOn")} defaultValue={activity?.starts_on ?? startsOn} required helper={activity ? t("form.startsOnNote") : undefined} />
        <Input id="ends_on" name="ends_on" type="date" label={t("form.endsOn")} defaultValue={activity?.ends_on ?? ""} helper={t("form.endsOnNote")} />
      </div>
      <Checkbox id="dates_to_confirm" name="dates_to_confirm" label={t("form.datesToConfirm")} defaultChecked={activity?.dates_to_confirm ?? false} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="theme" name="theme" label={t("form.theme")} defaultValue={activity?.theme ?? ""} maxLength={200} autoComplete="off" />
        <Input id="place" name="place" label={t("form.place")} defaultValue={activity?.place ?? ""} maxLength={200} autoComplete="off" />
        <Input id="audience" name="audience" label={t("form.audience")} defaultValue={activity?.audience ?? ""} maxLength={200} autoComplete="off" />
        <Input id="expected" name="expected" inputMode="numeric" label={t("form.expected")} defaultValue={activity?.expected === null || !activity ? "" : String(activity.expected)} autoComplete="off" />
      </div>
      <Textarea id="goal" name="goal" label={t("form.goal")} defaultValue={activity?.goal ?? ""} maxLength={500} rows={2} />
      <Textarea id="description" name="description" label={t("form.description")} defaultValue={activity?.description ?? ""} maxLength={2000} rows={4} />
      <Textarea id="notes" name="notes" label={t("form.notes")} defaultValue={activity?.notes ?? ""} maxLength={2000} rows={2} />
      <fieldset className="flex flex-col gap-3">
        <legend className="pb-1 text-body font-semibold text-neutral-900">{t("form.speakers")}</legend>
        <p className="text-body-sm text-neutral-600">{t("form.speakersNote")}</p>
        <SpeakerRows
          initial={speakers.map((speaker) => ({ name: speaker.name, from_on: speaker.from_on ?? "", to_on: speaker.to_on ?? "", topic: speaker.topic ?? "", contact: speaker.contact ?? "" }))}
          labels={{ name: t("form.speakerName"), from: t("form.speakerFrom"), to: t("form.speakerTo"), topic: t("form.speakerTopic"), contact: t("form.speakerContact"), add: t("form.speakerAdd"), remove: t("form.speakerRemove") }}
        />
      </fieldset>
      {activity ? (
        activity.status !== "done" && (
          <Select id="status" name="status" label={t("form.status")} defaultValue={activity.status}>
            <option value="planned">{t("form.statusPlanned")}</option>
            <option value="cancelled">{t("form.statusCancelled")}</option>
          </Select>
        )
      ) : branches.length > 1 ? (
        <Select id="branch_id" name="branch_id" label={t("form.branch")} defaultValue={branches[0]?.id}>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>{branch.name}</option>
          ))}
        </Select>
      ) : (
        <input type="hidden" name="branch_id" value={branches[0]?.id ?? ""} />
      )}
    </ActionForm>
  );
}
