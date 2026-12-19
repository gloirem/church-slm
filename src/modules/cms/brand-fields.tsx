"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Badge } from "@/components/ui/status-chip";
import { checkBrandColour } from "@/lib/tenant/theme";

export interface BrandLabels {
  primary: string;
  accent: string;
  helper: string;
  picker: string;
  /** Contains `{ratio}`. */
  pass: string;
  fail: string;
  /** Contains `{colour}`. */
  adjusted: string;
  invalid: string;
  empty: string;
  preview: string;
  sampleEyebrow: string;
  sampleTitle: string;
  sampleButton: string;
  sampleLink: string;
}

function ColourInput({
  name,
  label,
  value,
  fallback,
  onChange,
  labels,
}: {
  name: string;
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
  labels: BrandLabels;
}) {
  const check = checkBrandColour(value);
  const ratio = check ? check.ratio.toLocaleString(undefined, { minimumFractionDigits: 1 }) : "";

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-body-sm font-semibold text-neutral-900">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          type="color"
          aria-label={`${label} — ${labels.picker}`}
          value={check ? value : fallback}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-neutral-500 bg-neutral-0 p-1"
        />
        <input
          id={name}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
          placeholder="#RRGGBB"
          maxLength={7}
          spellCheck={false}
          autoCapitalize="characters"
          aria-describedby={`${name}-check`}
          aria-invalid={value !== "" && !check ? true : undefined}
          className="block min-h-11 w-full rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 font-mono text-body uppercase"
        />
      </div>
      <div id={`${name}-check`} role="status" className="flex flex-col items-start gap-1 text-body-sm text-neutral-600">
        {value === "" ? (
          <p>{labels.empty}</p>
        ) : !check ? (
          <p className="font-medium text-danger">{labels.invalid}</p>
        ) : check.passes ? (
          <Badge tone="success" icon="check">
            {labels.pass.replace("{ratio}", ratio)}
          </Badge>
        ) : (
          <>
            <Badge tone="warning" icon="alert">
              {labels.fail.replace("{ratio}", ratio)}
            </Badge>
            <p>{labels.adjusted.replace("{colour}", check.applied)}</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Brand colour inputs with a WCAG AA check against white text and a live
 * sample. The sample uses the colour the site would really apply: a colour
 * that fails is shown darkened, exactly as `brandCssVars` does.
 */
export function BrandFields({
  primary: initialPrimary,
  accent: initialAccent,
  defaults,
  labels,
}: {
  primary: string;
  accent: string;
  defaults: { primary: string; accent: string };
  labels: BrandLabels;
}) {
  const [primary, setPrimary] = useState(initialPrimary);
  const [accent, setAccent] = useState(initialAccent);
  const appliedPrimary = checkBrandColour(primary)?.applied ?? defaults.primary;
  const appliedAccent = checkBrandColour(accent)?.applied ?? defaults.accent;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <ColourInput name="brand_primary" label={labels.primary} value={primary} fallback={defaults.primary} onChange={setPrimary} labels={labels} />
        <ColourInput name="brand_accent" label={labels.accent} value={accent} fallback={defaults.accent} onChange={setAccent} labels={labels} />
        <p className="text-body-sm text-neutral-600">{labels.helper}</p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="eyebrow text-neutral-600">{labels.preview}</p>
        <div aria-hidden="true" className="overflow-hidden rounded-lg border border-neutral-200">
          <div className="flex flex-col items-start gap-3 bg-neutral-50 p-5">
            <span className="h-0.5 w-10" style={{ background: appliedAccent }} />
            <p className="eyebrow" style={{ color: appliedAccent }}>
              {labels.sampleEyebrow}
            </p>
            <p className="font-serif text-h2 font-semibold">{labels.sampleTitle}</p>
            <div className="flex flex-wrap items-center gap-4">
              <span
                className="inline-flex min-h-11 items-center rounded-md px-5 text-body font-semibold text-white"
                style={{ background: appliedPrimary }}
              >
                {labels.sampleButton}
              </span>
              <span className="inline-flex items-center gap-1 text-body font-semibold" style={{ color: appliedPrimary }}>
                {labels.sampleLink}
                <Icon name="chevron" className="size-4" />
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-4 text-white" style={{ background: appliedPrimary }}>
            <span className="font-serif text-h3 font-semibold">{labels.sampleTitle}</span>
            <span className="rounded-md bg-white px-3 py-1.5 text-body-sm font-semibold text-neutral-900">
              {labels.sampleButton}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
