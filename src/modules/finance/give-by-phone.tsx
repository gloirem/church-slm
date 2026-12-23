"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { OPERATOR_NAMES, spacedPhone, type GiftDesk, type Operator } from "./model";

export interface GiveLabels {
  choose: string;
  sendTo: string;
  holder: string;
  copy: string;
  copied: string;
  steps: string[];
  sent: string;
}

const Chosen = createContext<Operator | null>(null);

/** Choose the operator, read the church's number, send from one's own phone, then note the gift (`children`). */
export function GiveByPhone({ numbers, labels, children }: { numbers: GiftDesk["numbers"]; labels: GiveLabels; children?: ReactNode }) {
  const [chosen, setChosen] = useState<Operator | null>(numbers.length === 1 ? numbers[0].provider : null);
  const [copied, setCopied] = useState(false);
  const number = numbers.find((row) => row.provider === chosen);
  async function copy() {
    if (!number) return;
    try {
      await navigator.clipboard.writeText(number.phone);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-3 text-body font-semibold text-neutral-900">{labels.choose}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {numbers.map((row) => (
            <button key={row.provider} type="button" aria-pressed={row.provider === chosen} onClick={() => { setChosen(row.provider); setCopied(false); }} className="give-operator" data-operator={row.provider}>
              {OPERATOR_NAMES[row.provider]}
            </button>
          ))}
        </div>
      </fieldset>
      {number && (
        <>
          <div className="give-number">
            <p>{labels.sendTo}</p>
            <p className="give-number__phone">{spacedPhone(number.phone)}</p>
            <p>
              {labels.holder} <b>{number.holder}</b>
            </p>
            <button type="button" onClick={copy} className="student-go">
              <span aria-live="polite">{copied ? labels.copied : labels.copy}</span>
            </button>
          </div>
          <ol className="flex flex-col gap-3">
            {labels.steps.map((step, index) => (
              <li key={step} className="flex items-start gap-3 text-body text-neutral-900">
                <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-body-sm font-bold">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          {children && (
            <details className="give-declare">
              <summary>
                {labels.sent}
                <Icon name="chevron" className="size-5 rotate-90" />
              </summary>
              <div className="pt-4">
                <Chosen value={number.provider}>{children}</Chosen>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

/** Inside the declaration form: carries the operator chosen above. */
export function ChosenOperator() {
  return <input type="hidden" name="provider" value={useContext(Chosen) ?? ""} readOnly />;
}
