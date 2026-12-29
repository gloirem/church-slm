"use client";

import { useState } from "react";
import { Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import type { ActionResult } from "@/modules/cms/actions";
import { HEADINGS, MODES, OUTCOMES } from "./model";

export interface DecisionLabels {
  outcome: string;
  outcomes: Record<string, string>;
  amount: string;
  requested: string;
  currency: string;
  heading: string;
  headings: Record<string, string>;
  mode: string;
  modes: Record<string, string>;
  kind: string;
  cash: string;
  inKind: string;
  description: string;
  comment: string;
  reason: string;
  partner: string;
  submit: string;
}

/** The answer to a request: only the boxes that belong to the chosen answer are shown. */
export function DecisionForm({ id, action, formLabels, labels, partners, full, defaults }: {
  id: string;
  action: (formData: FormData) => Promise<ActionResult>;
  formLabels: ActionFormLabels;
  labels: DecisionLabels;
  partners: { id: string; name: string }[];
  /** True for the leader, who also writes the aid; false for the pastor, who answers a written one. */
  full: boolean;
  defaults: { heading: string; mode: string; amount?: string; cash?: boolean };
}) {
  const [outcome, setOutcome] = useState("full");
  const [kind, setKind] = useState(defaults.cash === false ? "in_kind" : "cash");
  const granted = outcome === "full" || outcome === "partial";
  const outcomes = OUTCOMES.filter((value) => value !== "partial" || kind === "cash");
  return (
    <ActionForm action={action} labels={formLabels} submitLabel={labels.submit} connected resetOnSuccess={full}>
      <div className="grid gap-3 md:grid-cols-4">
        <Select id={`${id}_out`} name="outcome" label={labels.outcome} value={outcome} onChange={(event) => setOutcome(event.target.value)}>
          {outcomes.map((value) => <option key={value} value={value}>{labels.outcomes[value]}</option>)}
        </Select>
        {full && granted && (
          <>
            <Select id={`${id}_kind`} name="kind" label={labels.kind} value={kind} onChange={(event) => { setKind(event.target.value); if (event.target.value !== "cash") setOutcome("full"); }}>
              <option value="cash">{labels.cash}</option>
              <option value="in_kind">{labels.inKind}</option>
            </Select>
            <Select id={`${id}_head`} name="heading" label={labels.heading} defaultValue={defaults.heading}>
              {HEADINGS.map((value) => <option key={value} value={value}>{labels.headings[value]}</option>)}
            </Select>
            {kind === "cash" && (
              <>
                <Select id={`${id}_mode`} name="mode" label={labels.mode} defaultValue={defaults.mode}>
                  {MODES.filter((value) => value !== "in_kind").map((value) => <option key={value} value={value}>{labels.modes[value]}</option>)}
                </Select>
                {outcome === "partial" && <Input id={`${id}_req`} name="requested" inputMode="decimal" label={labels.requested} required />}
                <Input id={`${id}_amount`} name="amount" inputMode="decimal" label={labels.amount} defaultValue={defaults.amount} required />
                <Select id={`${id}_cur`} name="currency" label={labels.currency} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
              </>
            )}
          </>
        )}
        {!full && outcome === "partial" && <Input id={`${id}_amount`} name="amount" inputMode="decimal" label={labels.amount} required />}
        {outcome === "referred" && (
          <Select id={`${id}_partner`} name="partner_id" label={labels.partner} defaultValue="" required>
            <option value="" disabled>—</option>
            {partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
          </Select>
        )}
      </div>
      {full && granted && <Input id={`${id}_desc`} name="description" label={labels.description} minLength={3} maxLength={600} required />}
      <Textarea id={`${id}_note`} name="comment" label={granted || outcome === "referred" ? labels.comment : labels.reason} maxLength={600} rows={2} required={outcome === "deferred" || outcome === "refused" || (!full && outcome === "referred")} />
    </ActionForm>
  );
}
