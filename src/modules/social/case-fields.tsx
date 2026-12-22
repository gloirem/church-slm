"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { CASE_DETAILS, DETAIL_LABELS, LINKS } from "./schedule";

/** The kind of request, with the fields that belong to it only. */
export function CaseTypeFields({ types, label, today }: { types: { value: string; label: string }[]; label: string; today: string }) {
  const [type, setType] = useState(types[0]?.value ?? "");
  return (
    <>
      <Select id="nc_type" name="type" label={label} value={type} onChange={(event) => setType(event.target.value)}>
        {types.map((row) => <option key={row.value} value={row.value}>{row.label}</option>)}
      </Select>
      {(CASE_DETAILS[type] ?? []).map((key) =>
        key === "link" ? (
          <Select key={key} id={`nc_${key}`} name={key} label={DETAIL_LABELS[key]} defaultValue="member">
            {Object.entries(LINKS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </Select>
        ) : key === "quote_currency" ? (
          <Select key={key} id={`nc_${key}`} name={key} label={DETAIL_LABELS[key]} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
        ) : (
          <Input key={key} id={`nc_${key}`} name={key} label={DETAIL_LABELS[key]} maxLength={200} {...(key === "died_on" ? { type: "date", max: today } : key === "quote" ? { inputMode: "decimal" as const } : {})} />
        ),
      )}
    </>
  );
}
