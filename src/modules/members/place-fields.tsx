"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Input, Select } from "@/components/ui/field";
import { checkPhone, splitPhone } from "./phone";
import { DIAL, PHONE_RULES, PLACES, USUAL_COUNTRIES } from "./places";

export interface PlaceWords {
  optional: string;
  choose: string;
  usual: string;
  every: string;
  other: string;
  typeIt: string;
  provinceFirst: string;
  countryCode: string;
  phoneHelp: string;
  phoneAny: string;
  phoneWrong: string;
}

const Place = createContext<{ country: string; setCountry: (code: string) => void; province: string; setProvince: (name: string) => void; names: Record<string, string>; words: PlaceWords } | null>(null);
const usePlace = () => {
  const value = useContext(Place);
  if (!value) throw new Error("PlaceProvider is missing");
  return value;
};

/** The country chosen on the form decides the provinces, the cities and the telephone codes. */
export function PlaceProvider({ country: first, province: firstProvince, names, words, children }: { country: string; province: string; names: Record<string, string>; words: PlaceWords; children: ReactNode }) {
  const [country, setCountry] = useState(first);
  const [province, setProvince] = useState(firstProvince);
  return <Place value={{ country, setCountry, province, setProvince, names, words }}>{children}</Place>;
}

function CountryOptions({ names, usual, every, code = false }: { names: Record<string, string>; usual: string; every: string; code?: boolean }) {
  const label = (key: string) => (code ? `+${DIAL[key]} ${names[key]}` : names[key]);
  return (
    <>
      <optgroup label={usual}>{USUAL_COUNTRIES.map((key) => <option key={key} value={key}>{label(key)}</option>)}</optgroup>
      <optgroup label={every}>
        {Object.keys(names).filter((key) => !USUAL_COUNTRIES.includes(key)).sort((a, b) => names[a]!.localeCompare(names[b]!)).map((key) => <option key={key} value={key}>{label(key)}</option>)}
      </optgroup>
    </>
  );
}

export function CountryField({ id, name = id, label, helper }: { id: string; name?: string; label: string; helper?: string }) {
  const { country, setCountry, setProvince, names, words } = usePlace();
  return (
    <Select
      id={id}
      name={name}
      label={label}
      helper={helper}
      value={country}
      onChange={(event) => {
        setCountry(event.target.value);
        setProvince("");
      }}
    >
      {!names[country] && <option value={country}>{country || words.choose}</option>}
      <CountryOptions names={names} usual={words.usual} every={words.every} />
    </Select>
  );
}

const OTHER = "\u0000other";

/** A list with "Autre…", which opens a box to type; only the box is sent then. */
function ListOrText({ id, label, list, value, onPick, helper }: { id: string; label: string; list: string[]; value: string; onPick?: (value: string) => void; helper?: string }) {
  const { words } = usePlace();
  const [typed, setTyped] = useState(value !== "" && !list.includes(value));
  return (
    <div className="flex flex-col gap-2">
      <Select
        id={id}
        name={typed ? undefined : id}
        label={label}
        optionalLabel={words.optional}
        helper={helper}
        defaultValue={typed ? OTHER : value}
        onChange={(event) => {
          const other = event.target.value === OTHER;
          setTyped(other);
          onPick?.(other ? "" : event.target.value);
        }}
      >
        <option value="">{words.choose}</option>
        {list.map((item) => <option key={item} value={item}>{item}</option>)}
        <option value={OTHER}>{words.other}</option>
      </Select>
      {typed && <Input id={`${id}_other`} name={id} label={words.typeIt} defaultValue={list.includes(value) ? "" : value} maxLength={80} autoComplete="off" onBlur={(event) => onPick?.(event.target.value.trim())} />}
    </div>
  );
}

export function ProvinceField({ id, label, value }: { id: string; label: string; value: string }) {
  const { country, setProvince, words } = usePlace();
  const places = PLACES[country];
  if (!places) return <Input key={country} id={id} name={id} label={label} optionalLabel={words.optional} defaultValue={value} maxLength={80} autoComplete="off" />;
  return <ListOrText key={country} id={id} label={label} list={Object.keys(places).sort((a, b) => a.localeCompare(b, "fr"))} value={value} onPick={setProvince} />;
}

export function CityField({ id, label, value, country: first, province: firstProvince, helper }: { id: string; label: string; value: string; country: string; province: string; helper?: string }) {
  const { country, province, words } = usePlace();
  const here = country === first && province === firstProvince ? value : "";
  const cities = PLACES[country]?.[province];
  const key = `${country}/${province}`;
  if (!cities) return <Input key={key} id={id} name={id} label={label} optionalLabel={words.optional} helper={PLACES[country] && !province ? words.provinceFirst : undefined} defaultValue={here} maxLength={80} autoComplete="off" />;
  return <ListOrText key={key} id={id} label={label} list={cities} value={here} helper={helper} />;
}

/** The country code apart, then the number: checked for that country and written the same way for everybody. */
export function PhoneField({ id, name = id, label, value, helper, required = false }: { id: string; name?: string; label: string; value: string; helper?: string; required?: boolean }) {
  const place = usePlace();
  const { names, words } = place;
  const [start] = useState(() => splitPhone(value, place.country || "CD"));
  const [picked, setPicked] = useState<string | null>(value ? start.country : null);
  const country = picked ?? (DIAL[place.country] ? place.country : "CD");
  const written = checkPhone(start.country, start.national);
  const [number, setNumber] = useState(written.ok && written.value ? written.value.replace(/^\+\d+ /, "") : start.national);
  const [wrong, setWrong] = useState(false);
  const rule = PHONE_RULES[country];
  const say = (text: string) => text.replace("{country}", names[country] ?? country).replace("{code}", DIAL[country] ?? "").replace("{digits}", rule?.digits ?? "").replace("{example}", rule?.example ?? "");
  const box = "min-h-11 rounded-md border bg-neutral-0 px-3 py-2.5 text-body text-neutral-900 placeholder:text-neutral-500";
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">
        {label}
        {!required && words.optional && <span className="font-normal text-neutral-600"> {words.optional}</span>}
      </label>
      <div className="flex gap-2">
        <select name={`${name}_country`} aria-label={`${label} : ${words.countryCode}`} value={country} onChange={(event) => { setPicked(event.target.value); setWrong(false); }} className={cn(box, "w-32 shrink-0 border-neutral-500")}>
          <CountryOptions names={names} usual={words.usual} every={words.every} code />
        </select>
        <input
          id={id}
          name={name}
          type="tel"
          required={required}
          inputMode="tel"
          autoComplete="off"
          maxLength={32}
          placeholder={rule?.example}
          value={number}
          aria-invalid={wrong || undefined}
          aria-describedby={`${id}-helper`}
          onChange={(event) => { setNumber(event.target.value); setWrong(false); }}
          onBlur={() => {
            const answer = checkPhone(country, number);
            setWrong(!answer.ok);
            if (answer.ok) setNumber(answer.value.replace(/^\+\d+ /, ""));
          }}
          className={cn(box, "min-w-0 flex-1", wrong ? "border-2 border-danger" : "border-neutral-500")}
        />
        <input type="hidden" name={`${name}_before`} value={value} />
      </div>
      <p id={`${id}-helper`} className={cn("text-body-sm", wrong ? "font-medium text-danger" : "text-neutral-600")}>
        {wrong ? say(words.phoneWrong) : [rule ? say(words.phoneHelp) : say(words.phoneAny), helper].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}
