import type { DecisionLabels } from "./decision-form";
import { HEADINGS, MODES, OUTCOMES } from "./model";

type T = (key: string) => string;
export const decisionLabels = (t: T, submit: string): DecisionLabels => ({
  outcome: t("aids.decision"),
  outcomes: Object.fromEntries(OUTCOMES.map((key) => [key, t(`tools.decision.outcomes.${key}`)])),
  amount: t("tools.decision.amount"),
  requested: t("tools.decision.requested"),
  currency: t("fields.currency"),
  heading: t("fields.heading"),
  headings: Object.fromEntries(HEADINGS.map((key) => [key, t(`headings.${key}`)])),
  mode: t("fields.mode"),
  modes: Object.fromEntries(MODES.map((key) => [key, t(`modes.${key}`)])),
  kind: t("decision.kind"),
  cash: t("decision.cash"),
  inKind: t("aids.inKind"),
  description: t("fields.description"),
  comment: t("tools.decision.comment"),
  reason: t("tools.decision.reason"),
  partner: t("tools.decision.partner"),
  submit,
});
