"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { unsubscribe } from "./public-actions";

export function UnsubscribeForm({ token, labels }: { token: string; labels: { one: string; all: string; busy: string; doneOne: string; doneAll: string; notFound: string; failed: string } }) {
  const [busy, start] = useTransition();
  const [result, setResult] = useState<{ status: "done"; church: string; all: boolean } | { status: "not_found" | "failed" } | null>(null);
  if (!token || result?.status === "not_found") return <Notice tone="error">{labels.notFound}</Notice>;
  if (result?.status === "done") return <Notice tone="success">{(result.all ? labels.doneAll : labels.doneOne).replace("{church}", result.church)}</Notice>;
  const go = (all: boolean) => start(async () => setResult(await unsubscribe(token, all)));
  return (
    <div className="flex flex-col gap-3">
      {result?.status === "failed" && <Notice tone="error">{labels.failed}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={() => go(false)} disabled={busy}>{busy ? labels.busy : labels.one}</Button>
        <Button type="button" variant="secondary" onClick={() => go(true)} disabled={busy}>{labels.all}</Button>
      </div>
    </div>
  );
}
