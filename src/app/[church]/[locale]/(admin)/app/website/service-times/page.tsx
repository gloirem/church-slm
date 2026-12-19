import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { formatWeekday } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { ActionForm } from "@/modules/cms/action-form";
import { deleteRow, saveServiceTime } from "@/modules/cms/actions";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import type { Row } from "@/modules/website/sources/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms.areas");
  return { title: t("serviceTimes") };
}

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export default async function ServiceTimesPage() {
  const [church, locale, t, common, formLabels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("cms"),
    getTranslations("common"),
    getFormLabels(),
  ]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view")) return <NoAccess />;
  const slots = await access.source.serviceSchedules();
  const canWrite = access.can("cms.publish");

  const fields = (slot: Row<"schedule"> | null) => {
    const id = slot?.id ?? "new";
    const label = (slot?.label ?? {}) as { fr?: string; en?: string };
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Select id={`weekday-${id}`} name="weekday" label={t("fields.weekday")} defaultValue={slot?.weekday ?? 0} disabled={!canWrite}>
          {WEEKDAYS.map((weekday) => (
            <option key={weekday} value={weekday}>
              {formatWeekday(weekday, locale)}
            </option>
          ))}
        </Select>
        <Input
          id={`start-${id}`}
          name="start_time"
          type="time"
          label={t("fields.start_time")}
          defaultValue={slot?.start_time.slice(0, 5) ?? ""}
          readOnly={!canWrite}
          required
        />
        <Input
          id={`end-${id}`}
          name="end_time"
          type="time"
          label={t("fields.end_time")}
          optionalLabel={common("optional")}
          defaultValue={slot?.end_time?.slice(0, 5) ?? ""}
          readOnly={!canWrite}
        />
        <Input id={`label-fr-${id}`} name="label_fr" label={t("fields.label_fr")} defaultValue={label.fr ?? ""} maxLength={80} readOnly={!canWrite} />
        <Input id={`label-en-${id}`} name="label_en" label={t("fields.label_en")} defaultValue={label.en ?? ""} maxLength={80} readOnly={!canWrite} />
        <Checkbox id={`active-${id}`} name="is_active" label={t("fields.is_active")} defaultChecked={slot?.is_active ?? true} disabled={!canWrite} />
      </div>
    );
  };

  return (
    <>
      <PageHeader title={t("areas.serviceTimes")} description={t("overview.about.serviceTimes")} />
      {slots.length === 0 && <p className="text-body text-neutral-600">{t("serviceTimes.empty")}</p>}
      {slots.map((slot) => (
        <Panel key={slot.id}>
          <ActionForm
            action={saveServiceTime.bind(null, slot.id)}
            labels={formLabels}
            submitLabel={t("editor.save")}
            connected={access.connected}
            allowed={canWrite}
          >
            {fields(slot)}
          </ActionForm>
          {canWrite && (
            <ActionForm
              action={deleteRow.bind(null, "service_schedules", slot.id)}
              labels={formLabels}
              submitLabel={t("serviceTimes.delete")}
              variant="ghost"
              quiet
              icon="trash"
              connected={access.connected}
              confirm={t("serviceTimes.confirmDelete")}
              className="border-t border-neutral-200 pt-3"
            />
          )}
        </Panel>
      ))}
      {canWrite && (
        <Panel title={t("serviceTimes.add")} description={t("serviceTimes.note")}>
          <ActionForm
            action={saveServiceTime.bind(null, null)}
            labels={formLabels}
            submitLabel={t("serviceTimes.add")}
            icon="plus"
            connected={access.connected}
            resetOnSuccess
          >
            {fields(null)}
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
