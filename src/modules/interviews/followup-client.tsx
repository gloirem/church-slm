"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { fold } from "./people";

const FIELD = "block min-h-11 w-full rounded-md border border-neutral-500 bg-neutral-0 px-3 py-2.5 text-body text-neutral-900 placeholder:text-neutral-500";

/** The need of a note or of a group: one press on a known one, or a new one typed. */
export function NeedField({ id, name, label, needs, defaultValue = "", helper }: { id: string; name: string; label: string; needs: string[]; defaultValue?: string; helper?: string }) {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => {
    // The form empties itself after saving; what is chosen here goes with it.
    const form = document.getElementById(id)?.closest("form");
    const clear = () => setValue(defaultValue);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, [id, defaultValue]);
  const typed = fold(value);
  const exact = needs.some((need) => fold(need) === typed);
  const shown = needs.filter((need) => !typed || exact || fold(need).includes(typed)).slice(0, 10);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">{label}</label>
      <input id={id} name={name} value={value} onChange={(event) => setValue(event.target.value)} maxLength={40} autoComplete="off" placeholder="Emploi, Mariage, Santé…" className={FIELD} />
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Besoins connus">
          {shown.map((need) => {
            const on = fold(need) === typed;
            return (
              <button key={need} type="button" aria-pressed={on} onClick={() => setValue(on ? "" : need)} className={cn("min-h-9 rounded-full border-[1.5px] px-3 text-body-sm font-semibold", on ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={on ? { background: "var(--button-fill)" } : undefined}>
                {need}
              </button>
            );
          })}
        </div>
      )}
      {helper && <p className="text-body-sm text-neutral-600">{helper}</p>}
    </div>
  );
}

/** Several needs at once: press the known ones, or type a new one. What is still being typed counts too. */
export function NeedsField({ id, label, needs, helper }: { id: string; label: string; needs: string[]; helper?: string }) {
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => {
    const form = document.getElementById(id)?.closest("form");
    const clear = () => { setChosen([]); setTyped(""); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, [id]);
  const has = (need: string) => chosen.some((entry) => fold(entry) === fold(need));
  const toggle = (need: string) => { setChosen((list) => (list.some((entry) => fold(entry) === fold(need)) ? list.filter((entry) => fold(entry) !== fold(need)) : [...list, need])); setTyped(""); };
  const add = () => {
    const name = typed.trim();
    if (!name) return;
    if (has(name)) setTyped("");
    else toggle(needs.find((need) => fold(need) === fold(name)) ?? name);
  };
  const others = needs.filter((need) => !has(need) && fold(need).includes(fold(typed))).slice(0, 12);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-semibold text-neutral-900">{label}</label>
      {chosen.map((need) => <input key={need} type="hidden" name="also" value={need} />)}
      <div className="flex gap-2">
        <input id={id} name="also" value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} maxLength={40} autoComplete="off" placeholder={others.length > 0 ? "Choisissez ci-dessous ou écrivez" : "Écrivez le nom d’un groupe"} className={FIELD} />
        {typed.trim() && <button type="button" onClick={add} className="min-h-11 shrink-0 rounded-md border border-neutral-500 px-3 text-body-sm font-semibold text-neutral-900">Ajouter</button>}
      </div>
      {(chosen.length > 0 || others.length > 0) && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Groupes">
          {chosen.map((need) => (
            <button key={need} type="button" aria-pressed="true" onClick={() => toggle(need)} className="flex min-h-9 items-center gap-1.5 rounded-full border-[1.5px] border-transparent px-3 text-body-sm font-semibold text-white" style={{ background: "var(--button-fill)" }}>
              {need}<Icon name="close" className="size-3.5" />
            </button>
          ))}
          {others.map((need) => (
            <button key={need} type="button" aria-pressed="false" onClick={() => toggle(need)} className="min-h-9 rounded-full border-[1.5px] border-neutral-300 bg-neutral-0 px-3 text-body-sm font-semibold text-neutral-800 hover:bg-neutral-50">+ {need}</button>
          ))}
        </div>
      )}
      {helper && <p className="text-body-sm text-neutral-600">{helper}</p>}
    </div>
  );
}

export interface PickOption { value: string; name: string; hint?: string }

/** Several people from a long list: type a few letters, press the names. */
export function PeoplePicker({ options, label }: { options: PickOption[]; label: string }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<PickOption[]>([]);
  useEffect(() => {
    const form = document.getElementById("people_search")?.closest("form");
    const clear = () => { setChosen([]); setQuery(""); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const words = fold(query).split(" ").filter(Boolean);
  const matches = options.filter((option) => words.every((word) => fold(`${option.name} ${option.hint ?? ""}`).includes(word)));
  const shown = matches.slice(0, 40);
  const has = (value: string) => chosen.some((option) => option.value === value);
  const toggle = (option: PickOption) => setChosen((list) => (list.some((entry) => entry.value === option.value) ? list.filter((entry) => entry.value !== option.value) : [...list, option]));
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="people_search" className="text-body-sm font-semibold text-neutral-900">{label}</label>
      <input id="people_search" name="people_search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} autoComplete="off" placeholder="Tapez un nom" className={FIELD} />
      {chosen.map((option) => <input key={option.value} type="hidden" name="people" value={option.value} />)}
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Personnes choisies">
          {chosen.map((option) => (
            <li key={option.value}>
              <button type="button" onClick={() => toggle(option)} aria-label={`Retirer ${option.name}`} className="flex min-h-9 items-center gap-1.5 rounded-full px-3 text-body-sm font-semibold text-white" style={{ background: "var(--button-fill)" }}>
                {option.name}<Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ul className="max-h-72 divide-y divide-neutral-200 overflow-y-auto rounded-xl border border-neutral-200">
        {shown.map((option) => (
          <li key={option.value}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-neutral-50">
              <input type="checkbox" checked={has(option.value)} onChange={() => toggle(option)} className="size-5 shrink-0" />
              <span className="min-w-0 flex-1 text-body-sm font-medium text-neutral-900">{option.name}</span>
              {option.hint && <span className="shrink-0 text-caption text-neutral-600">{option.hint}</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-4 text-center text-body-sm text-neutral-600">Personne ne correspond.</li>}
      </ul>
      <p role="status" className="text-body-sm text-neutral-600">
        {chosen.length > 0 ? `${chosen.length} ${chosen.length > 1 ? "personnes choisies" : "personne choisie"}. ` : ""}
        {matches.length > shown.length ? `${matches.length} noms : tapez quelques lettres pour raccourcir la liste.` : ""}
      </p>
    </div>
  );
}

const SHEET = /^\/app\/care\/appointments\/[0-9a-f]{8}-[0-9a-f-]{27}$/i;

/** An interview sheet has the whole page: the menus of the workspace step aside. */
export function SheetPageMode() {
  const { path } = useAppPath();
  if (!SHEET.test(path)) return null;
  return <style>{".staff>.staff-aside,.staff-topbar,.staff>nav,.staff main>footer{display:none!important}.staff main{max-width:none!important;padding:0!important}"}</style>;
}

/** Leaves the sheet: its own page closes; opened any other way, back to the person. */
export function CloseSheet({ href, label }: { href: string; label: string }) {
  const { locale } = useAppPath();
  return (
    <button
      type="button"
      className="b75 ghost"
      onClick={() => {
        window.close();
        window.setTimeout(() => window.location.assign(localizePath(locale, href)), 150);
      }}
    >
      {label}
    </button>
  );
}

/** The sheet and, beside it, the pastor's notes: a column on a wide screen, a drawer on a tablet or a phone. */
export function SheetWithNotes({ bar, notes, count, children }: { bar: ReactNode; notes: ReactNode; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className="f75 sheet-page">
      <div className="fibar print:hidden">
        {bar}
        <button type="button" aria-expanded={open} aria-controls="sheet-notes" onClick={() => setOpen(!open)} className="b75 gold xl:hidden">
          📝 Notes du pasteur{count > 0 ? ` (${count})` : ""}
        </button>
      </div>
      <div className="sheet-page__body">
        <div className="fiscroll">{children}</div>
        {open && <button type="button" aria-label="Fermer les notes" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-black/40 xl:hidden print:hidden" />}
        <aside id="sheet-notes" aria-label="Notes du pasteur et suivi" data-open={open || undefined} className="sheet-page__notes print:hidden">
          <button type="button" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 self-end px-2 text-body-sm font-semibold text-neutral-700 xl:hidden">
            <Icon name="close" className="size-4" /> Fermer
          </button>
          {notes}
        </aside>
      </div>
    </div>
  );
}
