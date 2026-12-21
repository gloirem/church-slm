"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { inviteToAcademy, openAcademyFile, prepareUpload, startAssessment, submitAssessment } from "./actions";
import type { TakeQuestion } from "./model";

/**
 * Sends a file straight to private storage through a one-time link, then fills
 * hidden fields (path, type, size) of the surrounding form. Nothing is stored
 * in a table until that form is sent.
 */
export function FileUpload({
  target,
  accept,
  label,
  labels,
  required = false,
}: {
  target: { course?: string; assessment?: string; student?: string; signature?: true };
  accept: string;
  label: string;
  labels: { uploading: string; done: string; failed: string; tooLarge: string; type: string };
  required?: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [file, setFile] = useState<{ path: string; mime: string; size: number } | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-body-sm font-medium text-neutral-800">
        {label}
        <input
          type="file"
          accept={accept}
          required={required && !file}
          className="text-body-sm"
          onChange={async (event) => {
            const chosen = event.currentTarget.files?.[0];
            setFile(null);
            setMessage(null);
            if (!chosen) return setState("idle");
            setState("busy");
            const ticket = await prepareUpload(target, chosen.name, chosen.type, chosen.size);
            if (!ticket.ok) {
              setState("failed");
              setMessage(ticket.fields?.file === "fileTooLarge" ? labels.tooLarge : ticket.fields?.file === "fileType" ? labels.type : labels.failed);
              return;
            }
            try {
              const response = await fetch(ticket.url, { method: "PUT", body: chosen, headers: { "content-type": chosen.type, "x-upsert": "false" } });
              if (!response.ok) throw new Error(String(response.status));
              setFile({ path: ticket.path, mime: chosen.type, size: chosen.size });
              setState("done");
            } catch {
              setState("failed");
              setMessage(labels.failed);
            }
          }}
        />
      </label>
      {state === "busy" && <span className="text-caption text-neutral-600">{labels.uploading}</span>}
      {state === "done" && <span className="text-caption text-success-ink">{labels.done}</span>}
      {state === "failed" && <span className="text-caption text-danger-ink">{message}</span>}
      <input type="hidden" name="path" value={file?.path ?? ""} />
      <input type="hidden" name="file_path" value={file?.path ?? ""} />
      <input type="hidden" name="signature_path" value={file?.path ?? ""} />
      <input type="hidden" name="mime_type" value={file?.mime ?? ""} />
      <input type="hidden" name="size_bytes" value={file?.size ?? ""} />
    </div>
  );
}

/** Opens a private Academy file through a two-minute link. */
export function OpenAcademyFile({ kind, id, label, failedLabel }: { kind: "resource" | "submission" | "signature"; id: string; label: string; failedLabel: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const result = await openAcademyFile(kind, id);
          if (result.ok) {
            window.open(result.url, "_blank", "noopener,noreferrer");
            setState("idle");
          } else setState("failed");
        }}
        className="text-body-sm font-medium text-primary-700 underline-offset-2 hover:underline disabled:opacity-60"
      >
        {label}
      </button>
      {state === "failed" && <span className="text-caption text-danger-ink">{failedLabel}</span>}
    </span>
  );
}

/** Creates the secret Academy link and shows it once; nothing is sent by the system. */
export function AcademyInvite({
  kind,
  id,
  defaultEmail,
  pendingEmail,
  labels,
}: {
  kind: "student" | "instructor";
  id: string;
  defaultEmail: string;
  pendingEmail: string | null;
  labels: { email: string; send: string; renew: string; pending: string; linkTitle: string; linkBody: string; copy: string; copied: string; byEmail?: string; emailed?: string; emailFailed?: string; errors: Record<string, string> };
}) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [created, setCreated] = useState<{ link: string; email: string; emailed: boolean | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setCopied(false);
    startTransition(async () => {
      try {
        const outcome = await inviteToAcademy(kind, id, locale, formData);
        if (outcome.ok) setCreated({ link: outcome.link, email: outcome.email, emailed: outcome.emailed });
        else setError(outcome.fields?.email ?? outcome.error);
      } catch {
        setError("failed");
      }
    });
  }
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      {created && (
        <div className="flex flex-col gap-2">
          <Notice tone="success" title={labels.linkTitle}>
            {labels.linkBody.replace("{email}", created.email)}
          </Notice>
          {created.emailed === true && labels.emailed && <Notice tone="info">{labels.emailed.replace("{email}", created.email)}</Notice>}
          {created.emailed === false && labels.emailFailed && <Notice tone="pending">{labels.emailFailed}</Notice>}
          <Input id={`academy_link_${id}`} label={labels.linkTitle} value={created.link} readOnly onFocus={(event) => event.currentTarget.select()} />
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(created.link);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {labels.copy}
            </Button>
            {copied && <span className="text-body-sm">{labels.copied}</span>}
          </div>
        </div>
      )}
      {pendingEmail && !created && <p className="text-body-sm text-neutral-700">{labels.pending.replace("{email}", pendingEmail)}</p>}
      <form noValidate onSubmit={invite} className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <Input id={`academy_invite_${id}`} name="email" type="email" inputMode="email" autoCapitalize="none" label={labels.email} defaultValue={pendingEmail ?? defaultEmail} maxLength={200} required />
        </div>
        <Button type="submit" variant="secondary" loading={busy}>
          {pendingEmail || created ? labels.renew : labels.send}
        </Button>
        {labels.byEmail && (
          <label className="flex basis-full items-center gap-2 text-body-sm">
            <input type="checkbox" name="by_email" defaultChecked className="size-4" /> {labels.byEmail}
          </label>
        )}
      </form>
    </div>
  );
}

export interface TakeLabels {
  start: string;
  resume: string;
  submit: string;
  submitting: string;
  confirm: string;
  timeLeft: string;
  timeOver: string;
  points: string;
  yourText: string;
  file: string;
  submitted: string;
  graded: string;
  failed: string;
  upload: { uploading: string; done: string; failed: string; tooLarge: string; type: string };
  errors: Record<string, string>;
}

/** Takes a quiz, exam or assignment: questions come without their answers; grading happens on the server. */
export function TakeAssessment({
  assessmentId,
  enrolmentId,
  studentId,
  kind,
  fileAllowed,
  inProgress,
  labels,
}: {
  assessmentId: string;
  enrolmentId: string;
  studentId: string;
  kind: string;
  fileAllowed: boolean;
  inProgress: boolean;
  labels: TakeLabels;
}) {
  const [take, setTake] = useState<{ submissionId: string; deadline: string | null; questions: TakeQuestion[] } | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!take?.deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [take?.deadline]);
  const left = take?.deadline ? Math.max(0, Math.floor((new Date(take.deadline).getTime() - now) / 1000)) : null;

  if (outcome) return <Notice tone="success">{outcome === "graded" ? labels.graded : labels.submitted}</Notice>;
  if (!take) {
    return (
      <div className="flex flex-col gap-2">
        {error && <Notice tone="error">{labels.errors[error] ?? labels.failed}</Notice>}
        <Button
          type="button"
          variant="secondary"
          loading={busy}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await startAssessment(assessmentId, enrolmentId);
              if (result.ok) setTake({ submissionId: result.submissionId, deadline: result.deadline, questions: result.questions });
              else setError(result.error);
            })
          }
        >
          {inProgress ? labels.resume : labels.start}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!window.confirm(labels.confirm)) return;
        const formData = new FormData(event.currentTarget);
        startTransition(async () => {
          setError(null);
          const result = await submitAssessment(take.submissionId, formData);
          if (result.ok) setOutcome(result.id ?? "submitted");
          else setError(result.error);
        });
      }}
    >
      {left !== null && (
        <p className={`text-body-sm font-semibold ${left < 60 ? "text-danger-ink" : "text-neutral-800"}`} aria-live="polite">
          {left > 0 ? labels.timeLeft.replace("{time}", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`) : labels.timeOver}
        </p>
      )}
      {take.questions.map((question, index) => (
        <fieldset key={question.id} className="flex flex-col gap-2 rounded-md border border-neutral-200 p-3">
          <legend className="px-1 text-body-sm font-semibold text-neutral-900">
            {index + 1}. {question.prompt} <span className="font-normal text-neutral-600">({labels.points.replace("{count}", String(question.points))})</span>
          </legend>
          {question.kind === "single" &&
            question.options?.map((choice) => (
              <label key={choice.id} className="flex items-center gap-2 text-body-sm">
                <input type="radio" name={`q_${question.id}`} value={choice.id} className="size-4" /> {choice.text}
              </label>
            ))}
          {question.kind === "multiple" && (
            <>
              <input type="hidden" name={`multi_${question.id}`} value="1" />
              {question.options?.map((choice) => (
                <label key={choice.id} className="flex items-center gap-2 text-body-sm">
                  <input type="checkbox" name={`q_${question.id}`} value={choice.id} className="size-4" /> {choice.text}
                </label>
              ))}
            </>
          )}
          {question.kind === "short" && <input name={`q_${question.id}`} maxLength={300} className="rounded-md border border-neutral-300 px-3 py-2 text-body" aria-label={question.prompt} />}
          {question.kind === "long" && <textarea name={`q_${question.id}`} maxLength={2000} rows={5} className="rounded-md border border-neutral-300 px-3 py-2 text-body" aria-label={question.prompt} />}
        </fieldset>
      ))}
      {(kind === "assignment" || kind === "essay" || take.questions.length === 0) && <Textarea id={`text_${take.submissionId}`} name="text_answer" label={labels.yourText} rows={8} maxLength={30000} />}
      {fileAllowed && <FileUpload target={{ assessment: assessmentId, student: studentId }} accept="application/pdf,image/jpeg,image/png,image/webp,.docx" label={labels.file} labels={labels.upload} />}
      {error && <Notice tone="error">{labels.errors[error] ?? labels.failed}</Notice>}
      <Button type="submit" loading={busy}>
        {busy ? labels.submitting : labels.submit}
      </Button>
    </form>
  );
}
