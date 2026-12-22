"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { ACTIVITY_SITUATIONS, asksActivity, WORK_SITUATIONS, type WorkSituation } from "./model";

export interface WorkFieldLabels {
  optional: string;
  situation: string;
  situationHelper: string;
  situationNone: string;
  situations: Record<WorkSituation, string>;
  profession: string;
  professionHelper: string;
  /** Question and example for the activity, by situation. */
  activity: Record<(typeof ACTIVITY_SITUATIONS)[number], { label: string; helper: string }>;
}

/**
 * Work on the member form: the situation from a list, the trade, and — for a
 * liberal profession, an entrepreneur or someone without a job — a field to
 * say what activity or business they have. That field only shows when it is asked.
 */
export function WorkFields({
  labels,
  values,
}: {
  labels: WorkFieldLabels;
  values: { situation_pro?: string | null; profession?: string | null; activite?: string | null };
}) {
  const [situation, setSituation] = useState(values.situation_pro ?? "");
  const activity = asksActivity(situation) ? labels.activity[situation as (typeof ACTIVITY_SITUATIONS)[number]] : null;

  return (
    <>
      <Select
        id="situation_pro"
        name="situation_pro"
        label={labels.situation}
        helper={labels.situationHelper}
        optionalLabel={labels.optional}
        value={situation}
        onChange={(event) => setSituation(event.target.value)}
      >
        <option value="">{labels.situationNone}</option>
        {WORK_SITUATIONS.map((value) => (
          <option key={value} value={value}>
            {labels.situations[value]}
          </option>
        ))}
      </Select>
      <Input
        id="profession"
        name="profession"
        label={labels.profession}
        helper={labels.professionHelper}
        optionalLabel={labels.optional}
        defaultValue={values.profession ?? ""}
        maxLength={120}
        autoComplete="off"
      />
      {activity && (
        <div className="md:col-span-2">
          <Input
            key={situation}
            id="activite"
            name="activite"
            label={activity.label}
            helper={activity.helper}
            optionalLabel={labels.optional}
            defaultValue={values.activite ?? ""}
            maxLength={200}
            autoComplete="off"
          />
        </div>
      )}
    </>
  );
}
