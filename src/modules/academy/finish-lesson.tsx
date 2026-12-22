"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { markLesson } from "./actions";

/** "I have finished": saves the lesson, then opens the next one. Stays here with the reason when it is not saved. */
export function FinishLesson({ enrolmentId, lessonId, next, label, failed }: { enrolmentId: string; lessonId: string; next: string; label: string; failed: string }) {
  const router = useRouter();
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{failed}</Notice>}
      <Button
        type="button"
        loading={busy}
        className="w-full"
        onClick={() =>
          startTransition(async () => {
            setError(false);
            try {
              const outcome = await markLesson(enrolmentId, lessonId, true);
              if (outcome.ok) router.push(localizePath(locale, next));
              else setError(true);
            } catch {
              setError(true);
            }
          })
        }
      >
        {label}
      </Button>
    </div>
  );
}
