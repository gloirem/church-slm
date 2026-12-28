"use client";

import { useRef, useState, useTransition } from "react";
import { Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { changeGridExpense, openGridExpense, saveGridReceipt } from "./detail-actions";
import type { GridCell } from "./book";

export interface GridLabels {
  day: string;
  totalIn: string;
  totalOut: string;
  balance: string;
  other: string;
  total: string;
  failed: string;
  saving: string;
  /** "{category}, {day}" */
  cell: string;
  expenseTitle: string;
  expenseBody: string;
  subject: string;
  beneficiary: string;
  amount: string;
  rubric: string;
  chooseRubric: string;
  justification: string;
  justificationHelper: string;
  send: string;
  cancel: string;
}

/**
 * One month of one cash box: a row by day, a column by category. A cell is
 * saved when you leave it; Enter goes down one day. A new expense first asks
 * what it is for, since it becomes a request to be signed.
 */
export function GridTable({ days, incomes, expenses, cells, other, opening, currency, accountId, editable, rubrics, labels, formLabels, locale }: { days: { day: string; number: number; weekday: string; long: string; sunday: boolean; today: boolean; future: boolean }[]; incomes: string[]; expenses: { key: string; label: string }[]; cells: GridCell[]; other: { day: string; amount: number }[]; opening: number; currency: "USD" | "CDF"; accountId: string; editable: boolean; rubrics: { key: string; label: string }[]; labels: GridLabels; formLabels: ActionFormLabels; locale: string }) {
  const table = useRef<HTMLTableElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [expense, setExpense] = useState<{ day: string; long: string; key: string; label: string; amount: string } | null>(null);
  const number = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", { minimumFractionDigits: 0, maximumFractionDigits: currency === "CDF" ? 0 : 2 });
  const show = (value: number) => (value ? number.format(value) : "");
  const byKey = new Map(cells.map((cell) => [`${cell.direction}|${cell.day}|${cell.key}`, cell]));
  const extra = new Map(other.map((row) => [row.day, Number(row.amount)]));
  const value = (direction: string, day: string, key: string) => Number(byKey.get(`${direction}|${day}|${key}`)?.amount ?? 0);
  const sumOf = (direction: "in" | "out", keys: string[], day: string) => keys.reduce((sum, key) => sum + value(direction, day, key), 0);
  const outKeys = expenses.map((row) => row.key);
  const round = (amount: number) => Math.round(amount * 100) / 100;
  const moves = days.map((day) => sumOf("in", incomes, day.day) - sumOf("out", outKeys, day.day) + (extra.get(day.day) ?? 0));
  const balanceAt = (index: number) => round(moves.slice(0, index + 1).reduce((sum, move) => sum + move, Number(opening)));

  const back = (input: HTMLInputElement, before: string) => {
    input.value = before;
    setVersion((n) => n + 1);
  };
  function leave(input: HTMLInputElement, direction: "in" | "out", day: (typeof days)[number], key: string, label: string) {
    const before = value(direction, day.day, key);
    const text = input.value.trim();
    const typed = text === "" ? 0 : Number(text.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
    if (Number.isFinite(typed) && Math.abs(typed - before) < 0.005) return;
    const cell = byKey.get(`${direction}|${day.day}|${key}`);
    if (direction === "out" && !cell?.request_id) {
      back(input, show(before));
      if (!Number.isFinite(typed) || typed <= 0) return;
      setProblem(null);
      setExpense({ day: day.day, long: day.long, key, label, amount: text });
      dialog.current?.showModal();
      return;
    }
    setProblem(null);
    start(async () => {
      const result = await (direction === "in" ? saveGridReceipt(accountId, currency, day.day, key, text) : changeGridExpense(cell!.request_id!, text)).catch(() => null);
      if (result?.ok) return;
      back(input, show(before));
      const reason = result === null ? formLabels.network : (result.fields?.cell && formLabels.fields[result.fields.cell]) || formLabels.errors[result.error];
      setProblem(`${labels.cell.replace("{category}", label).replace("{day}", day.long)} : ${reason}`);
    });
  }
  function down(event: React.KeyboardEvent<HTMLInputElement>, column: string, index: number) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    for (let next = index + 1; next < days.length; next += 1) {
      const input = table.current?.querySelector<HTMLInputElement>(`[data-cell="${CSS.escape(`${column}|${next}`)}"]`);
      if (input) {
        input.focus();
        input.select();
        return;
      }
    }
    event.currentTarget.blur();
  }
  const cellFor = (direction: "in" | "out", day: (typeof days)[number], index: number, key: string, label: string) => {
    const cell = byKey.get(`${direction}|${day.day}|${key}`);
    const amount = Number(cell?.amount ?? 0);
    const open = editable && !cell?.locked && !day.future;
    return (
      <td key={`${direction}${key}`} className={`border-l border-neutral-200 p-0.5 text-right ${cell?.pending ? "bg-warning-soft" : ""}`}>
        {open ? (
          <input
            key={`${amount}-${version}`}
            data-cell={`${direction}${key}|${index}`}
            defaultValue={show(amount)}
            inputMode="decimal"
            placeholder="0"
            autoComplete="off"
            aria-label={labels.cell.replace("{category}", label).replace("{day}", day.long)}
            onBlur={(event) => leave(event.currentTarget, direction, day, key, label)}
            onKeyDown={(event) => down(event, `${direction}${key}`, index)}
            onFocus={(event) => event.currentTarget.select()}
            className="h-9 w-24 rounded border border-transparent bg-transparent px-1.5 text-right tabular-nums placeholder:text-neutral-400 hover:border-neutral-300 focus:border-brand focus:bg-neutral-0 focus:outline-none"
          />
        ) : (
          <span className="flex h-9 min-w-24 items-center justify-end gap-1 px-1.5 tabular-nums">
            {show(amount)}
            {cell?.locked && !cell.pending && amount > 0 && <span className="text-success-ink">✓</span>}
          </span>
        )}
      </td>
    );
  };
  const head = "border-l border-neutral-200 px-2 py-2 text-right align-bottom font-medium";
  const strong = "border-l border-neutral-300 bg-neutral-50 px-2 text-right font-semibold whitespace-nowrap tabular-nums";
  return (
    <div className="flex flex-col gap-3">
      <p className="min-h-6 text-body-sm font-medium" role="status">
        {problem ? <span className="text-danger">{problem}</span> : pending ? <span className="text-neutral-600">{labels.saving}</span> : null}
      </p>
      <div className="max-h-[75vh] overflow-auto rounded-lg border border-neutral-200">
        <table ref={table} className="w-full border-collapse text-body-sm">
          <thead className="sticky top-0 z-20 bg-neutral-100 text-caption text-neutral-700">
            <tr>
              <th className="sticky left-0 z-10 bg-neutral-100 px-2 py-2 text-left align-bottom font-medium">{labels.day}</th>
              {incomes.map((key) => (
                <th key={key} className={head}>{key}</th>
              ))}
              <th className={`${head} font-semibold text-neutral-900`}>{labels.totalIn}</th>
              {expenses.map((row) => (
                <th key={row.key} className={head}>{row.label}</th>
              ))}
              <th className={`${head} font-semibold text-neutral-900`}>{labels.totalOut}</th>
              {other.length > 0 && <th className={head}>{labels.other}</th>}
              <th className={`${head} font-semibold text-neutral-900`}>{labels.balance}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => {
              const received = sumOf("in", incomes, day.day);
              const spent = sumOf("out", outKeys, day.day);
              const moved = extra.get(day.day) ?? 0;
              const running = balanceAt(index);
              return (
                <tr key={day.day} className={`border-t border-neutral-200 ${day.sunday ? "bg-info-soft" : ""} ${day.future ? "text-neutral-500" : ""}`}>
                  <th scope="row" className={`sticky left-0 z-10 px-2 py-1 text-left font-medium whitespace-nowrap ${day.sunday ? "bg-info-soft" : "bg-neutral-0"} ${day.today ? "border-l-4 border-l-brand" : ""}`}>
                    <span className="font-semibold tabular-nums">{day.number}</span> <span className="text-caption text-neutral-600">{day.weekday}</span>
                  </th>
                  {incomes.map((key) => cellFor("in", day, index, key, key))}
                  <td className={`${strong} text-success-ink`}>{show(received)}</td>
                  {expenses.map((row) => cellFor("out", day, index, row.key, row.label))}
                  <td className={`${strong} text-danger-ink`}>{show(spent)}</td>
                  {other.length > 0 && <td className="border-l border-neutral-200 px-2 text-right tabular-nums">{show(moved)}</td>}
                  <td className={`${strong} ${running < 0 ? "text-danger-ink" : ""}`}>{day.future && !received && !spent && !moved ? "" : number.format(running)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-20 bg-neutral-100 font-semibold tabular-nums">
            <tr>
              <td className="sticky left-0 bg-neutral-100 px-2 py-2">{labels.total}</td>
              {incomes.map((key) => (
                <td key={key} className="border-l border-neutral-200 px-2 text-right">{show(round(days.reduce((sum, day) => sum + value("in", day.day, key), 0)))}</td>
              ))}
              <td className="border-l border-neutral-300 px-2 text-right text-success-ink">{show(round(days.reduce((sum, day) => sum + sumOf("in", incomes, day.day), 0)))}</td>
              {expenses.map((row) => (
                <td key={row.key} className="border-l border-neutral-200 px-2 text-right">{show(round(days.reduce((sum, day) => sum + value("out", day.day, row.key), 0)))}</td>
              ))}
              <td className="border-l border-neutral-300 px-2 text-right text-danger-ink">{show(round(days.reduce((sum, day) => sum + sumOf("out", outKeys, day.day), 0)))}</td>
              {other.length > 0 && <td className="border-l border-neutral-200 px-2 text-right">{show(round(other.reduce((sum, row) => sum + Number(row.amount), 0)))}</td>}
              <td className="border-l border-neutral-300 px-2 text-right">{number.format(balanceAt(days.length - 1))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <dialog ref={dialog} onClose={() => setExpense(null)} className="m-auto w-[min(34rem,94vw)] rounded-xl border border-neutral-200 bg-neutral-0 p-5 text-neutral-900 backdrop:bg-black/50">
        {expense && (
          <div className="flex flex-col gap-4">
            <h2 className="text-h3 font-semibold">{labels.expenseTitle.replace("{category}", expense.label).replace("{day}", expense.long)}</h2>
            <p className="text-body-sm text-neutral-700">{labels.expenseBody}</p>
            <ActionForm
              action={async (formData) => {
                const result = await openGridExpense(accountId, currency, expense.day, expense.key, formData);
                if (result.ok) dialog.current?.close();
                return result;
              }}
              labels={formLabels}
              submitLabel={labels.send}
              connected
            >
              <Input id="g_subject" name="subject" label={labels.subject} maxLength={160} required autoComplete="off" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="g_amount" name="amount" inputMode="decimal" label={`${labels.amount} (${currency})`} defaultValue={expense.amount} required autoComplete="off" />
                <Select id="g_rubric" name="rubric" label={labels.rubric} defaultValue="" required>
                  <option value="" disabled>{labels.chooseRubric}</option>
                  {rubrics.map((row) => (
                    <option key={row.key} value={row.key}>{row.label}</option>
                  ))}
                </Select>
              </div>
              <Input id="g_beneficiary" name="beneficiary" label={labels.beneficiary} maxLength={160} autoComplete="off" />
              <Textarea id="g_justification" name="justification" rows={3} label={labels.justification} helper={labels.justificationHelper} maxLength={600} required />
            </ActionForm>
            <button type="button" className="self-start text-body-sm font-semibold text-link underline underline-offset-4" onClick={() => dialog.current?.close()}>{labels.cancel}</button>
          </div>
        )}
      </dialog>
    </div>
  );
}
