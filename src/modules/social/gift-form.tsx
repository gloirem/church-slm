"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { receiveGift } from "./actions";
import { HEADINGS } from "./model";

/** A gift in goods or in money (Formulaire 10): the boxes follow the kind of gift. */
export function GiftForm({ formLabels, labels, headings, items, today }: { formLabels: ActionFormLabels; labels: Record<string, string>; headings: Record<string, string>; items: { name: string; unit: string }[]; today: string }) {
  const [kind, setKind] = useState("goods");
  const goods = kind === "goods";
  return (
    <ActionForm action={receiveGift} labels={formLabels} submitLabel={labels.submit} connected resetOnSuccess>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select id="gf_kind" name="kind" label={labels.kind} value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="goods">{labels.goods}</option>
          <option value="cash">{labels.cash}</option>
        </Select>
        <Input id="gf_date" name="moved_on" type="date" label={labels.date} defaultValue={today} max={today} required />
        <Input id="gf_donor" name="donor" label={labels.donor} helper={labels.donorHelper} maxLength={160} />
        <Input id="gf_with" name="received_with" label={labels.receivedWith} maxLength={160} minLength={2} required />
        {goods && (
          <>
            <Input id="gf_item" name="item" label={labels.item} list="gf_items" maxLength={120} required />
            <Input id="gf_qty" name="quantity" inputMode="decimal" label={labels.quantity} required />
            <Input id="gf_unit" name="unit" label={labels.unit} helper={labels.unitHelper} maxLength={30} />
            <Input id="gf_exp" name="expires_on" type="date" label={labels.expires} />
          </>
        )}
        <Input id="gf_value" name="value" inputMode="decimal" label={goods ? labels.value : labels.amount} required={!goods} />
        <Select id="gf_cur" name="currency" label={labels.currency} defaultValue="USD"><option value="USD">USD</option><option value="CDF">CDF</option></Select>
        <Select id="gf_wish" name="wish" label={labels.wish} defaultValue="">
          <option value="">{labels.free}</option>
          {HEADINGS.map((heading) => <option key={heading} value={heading}>{headings[heading]}</option>)}
        </Select>
        <Input id="gf_note" name="note" label={labels.note} maxLength={300} />
      </div>
      <datalist id="gf_items">{items.map((item) => <option key={item.name} value={item.name}>{item.unit}</option>)}</datalist>
      <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="receipt_given" className="size-5" /> {labels.receiptGiven}</label>
    </ActionForm>
  );
}
