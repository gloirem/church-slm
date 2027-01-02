import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/config";
import { formatClockTime, formatLongDate, formatWeekday } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import {
  actOnProgramme, addProgrammeSong, addRehearsal, addSlot, addTeamMember, addToLearn, cancelRehearsal, deleteProgramme, endSlot, moveProgrammeSong, removeProgrammeSong, removeSong, removeSongFile,
  removeTeamMember, restoreSong, saveApprover, saveProgramme, saveSong, setToLearn, updateProgrammeSong,
} from "./actions";
import { OpenScore, PresenceForm, ProgrammeFields, SongFileForm } from "./client";
import {
  addDays, APPROVERS, FILE_PARTS, isOpenList, matchesSong, MOMENTS, presenceRates, rehearsalRef, rehearsalsBetween, songsToLearn, STATUS_TONE, TEAM_PARTS,
  type FilePart, type Moment, type ProgrammeStatus, type Rehearsal, type TeamPart, type WorshipAccess,
} from "./model";
import type { Programme, Song, WorshipData } from "./queries";

export interface ViewContext { ministryId: string; rights: WorshipAccess; data: WorshipData; today: string; locale: Locale; labels: ActionFormLabels; base: string }

const small = "min-h-11 px-3 py-1 text-body-sm";
const Fold = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5 print:hidden">
    <summary className="flex min-h-8 cursor-pointer items-center font-display text-body font-semibold text-link">{title}</summary>
    {children}
  </details>
);
const longDay = (day: string, locale: Locale) => formatLongDate(`${day}T12:00:00Z`, locale, "UTC");
const hours = (row: { starts_at: string | null; ends_at?: string | null }, locale: Locale) => [row.starts_at, row.ends_at].filter((time): time is string => Boolean(time)).map((time) => formatClockTime(time.slice(0, 5), locale)).join(" – ");
export const rehearsalLine = (row: Rehearsal, locale: Locale) => [hours(row, locale), row.location, row.label].filter(Boolean).join(" · ");

// Rehearsals ---------------------------------------------------------------------

export async function RehearsalsView({ ministryId, rights, data, today, locale, labels }: ViewContext) {
  const t = await getTranslations("worship");
  const next = rehearsalsBetween(data.slots, data.rehearsals, today, addDays(today, 28)).slice(0, 8);
  const past = rehearsalsBetween(data.slots, data.rehearsals, addDays(today, -60), addDays(today, -1)).reverse().slice(0, 16);
  const slots = data.slots.filter((slot) => !slot.until_on || slot.until_on >= today);
  const rates = presenceRates(data.marks);
  const words = { present: t("rehearsals.present"), absent: t("rehearsals.absent"), excused: t("rehearsals.excused"), save: t("rehearsals.savePresence"), all: t("rehearsals.all"), count: t.raw("rehearsals.count") as string };
  const people = data.people.map((row) => ({ id: row.person_id, name: row.name }));
  const one = (row: Rehearsal) => {
    const ref = rehearsalRef(row);
    const marks = data.marks.filter((mark) => mark.rehearsal_id === row.id);
    const count = (state: string) => marks.filter((mark) => mark.state === state).length;
    return (
      <li key={ref} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className={`font-semibold text-neutral-900 first-letter:uppercase ${row.cancelled ? "line-through" : ""}`}>{longDay(row.held_on, locale)}</p>
            <p className="text-body-sm text-neutral-600">{rehearsalLine(row, locale)}</p>
          </div>
          <span className="flex flex-wrap gap-1.5">
            {row.held_on === today && <Badge tone="info">{t("rehearsals.today")}</Badge>}
            {!row.slot_id && <Badge>{t("rehearsals.special")}</Badge>}
            {row.cancelled ? <Badge tone="danger">{t("rehearsals.cancelled")}</Badge> : row.held_on <= today && marks.length === 0 ? <Badge tone="warning">{t("rehearsals.notDone")}</Badge> : null}
          </span>
        </div>
        {marks.length > 0 && <p className="text-body-sm text-neutral-700">{t("rehearsals.saved", { present: count("present"), absent: count("absent"), excused: count("excused") })}</p>}
        {rights.staff && !row.cancelled && row.held_on <= today && (people.length === 0 ? <p className="text-body-sm text-neutral-600">{t("rehearsals.noPeople")}</p> : (
          <details open={row.held_on === today && marks.length === 0}>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-body-sm font-semibold text-link">{t("rehearsals.open")}</summary>
            <PresenceForm ministryId={ministryId} rehearsal={ref} people={people} marks={Object.fromEntries(marks.map((mark) => [mark.person_id, mark.state]))} labels={labels} text={words} />
          </details>
        ))}
        {rights.staff && (row.cancelled || row.held_on >= today) && (
          <ActionForm action={cancelRehearsal.bind(null, ref, !row.cancelled)} labels={labels} submitLabel={t(row.cancelled ? "rehearsals.restore" : "rehearsals.cancel")} confirm={row.cancelled ? undefined : t("rehearsals.cancelConfirm")} variant="ghost" connected quiet />
        )}
      </li>
    );
  };
  const place = (prefix: string) => (
    <>
      <Input id={`${prefix}_start`} name="starts_at" type="time" label={t("rehearsals.fields.from")} required />
      <Input id={`${prefix}_end`} name="ends_at" type="time" label={t("rehearsals.fields.to")} />
      <Input id={`${prefix}_place`} name="location" label={t("rehearsals.fields.place")} maxLength={160} />
      <Input id={`${prefix}_label`} name="label" label={t("rehearsals.fields.label")} helper={t("rehearsals.fields.labelHelp")} maxLength={120} />
    </>
  );
  return (
    <>
      <div className="grid items-start gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("rehearsals.next")}>
          {next.length ? <ul className="flex flex-col divide-y divide-neutral-200">{next.map(one)}</ul> : <p className="text-body-sm text-neutral-600">{t("rehearsals.nextNone")}</p>}
        </Panel>
        <div className="flex flex-col gap-6">
          <Panel title={t("rehearsals.weekly")} description={t("rehearsals.weeklyBody")}>
            {slots.length ? (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {slots.map((slot) => (
                  <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0">
                      <span className="block font-medium text-neutral-900">{t("rehearsals.every", { day: formatWeekday(slot.weekday, locale), time: hours(slot, locale) })}</span>
                      <span className="text-caption text-neutral-600">{[slot.location, slot.label].filter(Boolean).join(" · ")}</span>
                    </span>
                    {rights.staff && <ActionForm action={endSlot.bind(null, slot.id, today)} labels={labels} submitLabel={t("rehearsals.stop")} confirm={t("rehearsals.stopConfirm")} variant="ghost" connected quiet />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("rehearsals.weeklyNone")}</p>
            )}
          </Panel>
          {rights.staff && (
            <Fold title={t("rehearsals.addWeekly")} open={slots.length === 0}>
              <ActionForm action={addSlot.bind(null, ministryId)} labels={labels} submitLabel={t("rehearsals.addWeekly")} connected resetOnSuccess>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select id="ws_day" name="weekday" label={t("rehearsals.fields.weekday")} defaultValue="6">
                    {[1, 2, 3, 4, 5, 6, 0].map((day) => <option key={day} value={day}>{formatWeekday(day, locale)}</option>)}
                  </Select>
                  <Input id="ws_from" name="from_on" type="date" label={t("rehearsals.fields.since")} defaultValue={today} required />
                  {place("ws")}
                </div>
              </ActionForm>
            </Fold>
          )}
          {rights.staff && (
            <Fold title={t("rehearsals.addSpecial")}>
              <ActionForm action={addRehearsal.bind(null, ministryId)} labels={labels} submitLabel={t("rehearsals.addSpecial")} connected resetOnSuccess>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input id="wr_day" name="held_on" type="date" label={t("rehearsals.fields.date")} defaultValue={today} required />
                  {place("wr")}
                </div>
              </ActionForm>
            </Fold>
          )}
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("rehearsals.past")}>
          {past.length ? <ul className="flex flex-col divide-y divide-neutral-200">{past.map(one)}</ul> : <p className="text-body-sm text-neutral-600">{t("rehearsals.pastNone")}</p>}
        </Panel>
        {rights.staff && rates.size > 0 && (
          <Panel title={t("rehearsals.rates")} description={t("rehearsals.ratesBody")}>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {data.people.filter((row) => rates.has(row.person_id)).map((row) => {
                const rate = rates.get(row.person_id)!;
                return (
                  <li key={row.person_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0">
                      <span className="block font-medium text-neutral-900">{row.name}</span>
                      <span className="text-caption text-neutral-600">{t("rehearsals.rateLine", { present: rate.present, absent: rate.absent, excused: rate.excused })}</span>
                    </span>
                    <strong className="tabular-nums text-neutral-900">{rate.present + rate.absent > 0 ? <>{rate.percent}&nbsp;%</> : "—"}</strong>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}

// Songs to rehearse ----------------------------------------------------------------

export async function LearnView({ ministryId, rights, data, today, locale, labels, base }: ViewContext) {
  const t = await getTranslations("worship");
  const songs = new Map(data.songs.map((song) => [song.id, song]));
  const list = songsToLearn(data.programmes, data.practice, today).filter((row) => songs.has(row.song_id));
  const others = data.songs.filter((song) => !song.archived_at && !data.practice.some((row) => row.song_id === song.id));
  return (
    <Panel title={t("learn.title")} description={t("learn.body")}>
      {list.length ? (
        <ol className="flex flex-col divide-y divide-neutral-200">
          {list.map((row) => {
            const song = songs.get(row.song_id)!;
            return (
              <li key={row.song_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0 flex-1 basis-60">
                  <Link href={`${base}&tab=songs&song=${song.id}`} className="font-semibold text-neutral-900 underline-offset-2 hover:underline">{song.title}</Link>
                  <span className="block text-body-sm text-neutral-600">{[...row.lists.map((item) => t("learn.for", { title: item.title, date: longDay(item.held_on, locale) })), row.byHand ? t("learn.byHand") : null].filter(Boolean).join(" · ")}</span>
                  {!row.byHand && row.lists.every((item) => item.status !== "approved") && <span className="block text-caption text-neutral-600">{t("learn.hidden")}</span>}
                </span>
                {row.byHand && rights.staff && <ActionForm action={setToLearn.bind(null, ministryId, song.id, false)} labels={labels} submitLabel={t("songs.unlearn")} variant="ghost" connected quiet />}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-body-sm text-neutral-600">{t("learn.none")}</p>
      )}
      {rights.staff && others.length > 0 && (
        <ActionForm action={addToLearn.bind(null, ministryId)} labels={labels} submitLabel={t("learn.add")} variant="secondary" connected resetOnSuccess>
          <Select id="wl_song" name="song_id" label={t("learn.choose")} defaultValue="">
            <option value="">—</option>
            {others.map((song) => <option key={song.id} value={song.id}>{song.title}</option>)}
          </Select>
        </ActionForm>
      )}
    </Panel>
  );
}

// Songs ----------------------------------------------------------------------------

async function SongForm({ ministryId, song, labels, redirectTo }: { ministryId: string; song: Song | null; labels: ActionFormLabels; redirectTo?: string }) {
  const t = await getTranslations("worship.songs");
  return (
    <ActionForm action={saveSong.bind(null, ministryId, song?.id ?? null)} labels={labels} submitLabel={song ? t("edit") : t("add")} redirectTo={redirectTo} connected warnOnLeave>
      <div className="grid gap-4 md:grid-cols-3">
        <Input id="wsg_title" name="title" label={t("fields.title")} maxLength={160} defaultValue={song?.title} required />
        <Input id="wsg_author" name="author" label={t("fields.author")} maxLength={160} defaultValue={song?.author ?? ""} />
        <Input id="wsg_lang" name="language" label={t("fields.language")} maxLength={40} defaultValue={song?.language ?? ""} />
        <Input id="wsg_key" name="song_key" label={t("fields.key")} helper={t("fields.keyHelp")} maxLength={12} defaultValue={song?.song_key ?? ""} />
        <Input id="wsg_tempo" name="tempo" label={t("fields.tempo")} helper={t("fields.tempoHelp")} inputMode="numeric" maxLength={3} defaultValue={song?.tempo ?? ""} />
        <Input id="wsg_link" name="link" type="url" label={t("fields.link")} helper={t("fields.linkHelp")} maxLength={500} defaultValue={song?.link ?? ""} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Textarea id="wsg_lyrics" name="lyrics" label={t("fields.lyrics")} rows={12} maxLength={20000} defaultValue={song?.lyrics ?? ""} />
        <Textarea id="wsg_chords" name="chords" label={t("fields.chords")} helper={t("fields.chordsHelp")} rows={12} maxLength={20000} defaultValue={song?.chords ?? ""} style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)" }} />
      </div>
      <Textarea id="wsg_note" name="note" label={t("fields.note")} rows={2} maxLength={1000} defaultValue={song?.note ?? ""} />
    </ActionForm>
  );
}

/** One song as it is read: what to know, scores, words, notes. Shared with the choir's page. */
export async function SongSheet({ song, files, songKey, labels }: { song: Song; files: WorshipData["files"]; songKey?: string | null; labels?: ActionFormLabels }) {
  const t = await getTranslations("worship");
  const key = songKey || song.song_key;
  const facts = [song.author, song.language, key && t("songs.key", { key }), song.tempo && t("songs.tempo", { tempo: song.tempo })].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-6">
      {(facts || song.note) && <p className="text-body text-neutral-700">{facts}{song.note && <span className="block whitespace-pre-line text-body-sm">{song.note}</span>}</p>}
      {song.link && <a href={song.link} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "self-start print:hidden")}>{t("songs.listen")}</a>}
      <section className="flex flex-col gap-2 print:hidden">
        <h3 className="font-display text-body font-semibold text-neutral-900">{t("songs.files")}</h3>
        {files.length ? (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {files.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-body-sm font-medium text-neutral-700">{t(`parts.${file.part as FilePart}`)}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <OpenScore id={file.id} label={t("songs.openFile", { title: file.title })} failed={t("songs.failedFile")} />
                  {labels && <ActionForm action={removeSongFile.bind(null, file.id)} labels={labels} submitLabel={t("remove")} confirm={t("songs.removeFileConfirm")} variant="ghost" connected quiet />}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("songs.noFiles")}</p>
        )}
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <section className="flex flex-col gap-2">
          <h3 className="font-display text-body font-semibold text-neutral-900">{t("songs.lyrics")}</h3>
          {song.lyrics ? <p className="text-body-lg leading-relaxed whitespace-pre-line text-neutral-900">{song.lyrics}</p> : <p className="text-body-sm text-neutral-600">{t("songs.noLyrics")}</p>}
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="font-display text-body font-semibold text-neutral-900">{t("songs.chords")}</h3>
          {song.chords ? <pre tabIndex={0} className="overflow-x-auto rounded-md border border-neutral-200 p-3 font-mono text-body-sm leading-relaxed text-neutral-900">{song.chords}</pre> : <p className="text-body-sm text-neutral-600">{t("songs.noChords")}</p>}
        </section>
      </div>
    </div>
  );
}

export async function SongView({ ministryId, rights, data, locale, labels, base, songId }: ViewContext & { songId: string }) {
  const t = await getTranslations("worship");
  const song = data.songs.find((row) => row.id === songId);
  if (!song) return <Notice tone="info">{t("songs.notFound")}</Notice>;
  const files = data.files.filter((file) => file.song_id === song.id);
  const used = data.programmes.filter((row) => row.songs.some((pick) => pick.song_id === song.id)).slice(0, 8);
  const learning = data.practice.some((row) => row.song_id === song.id);
  return (
    <>
      <Link href={`${base}&tab=songs`} className="text-body-sm text-link underline-offset-2 hover:underline">← {t("songs.back")}</Link>
      <Panel title={song.title}>
        {song.archived_at && <Badge tone="warning">{t("songs.isArchived")}</Badge>}
        <SongSheet song={song} files={files} labels={rights.staff ? labels : undefined} />
        <p className="text-body-sm text-neutral-600">{used.length ? `${t("songs.used")}\u00a0: ${used.map((row) => `${row.title}, ${longDay(row.held_on, locale)}`).join(" · ")}` : t("songs.usedNone")}</p>
        {rights.staff && (
          <div className="flex flex-wrap gap-2 border-t border-neutral-200 pt-4">
            {song.archived_at ? (
              <ActionForm action={restoreSong.bind(null, song.id)} labels={labels} submitLabel={t("songs.restore")} variant="secondary" connected quiet />
            ) : (
              <>
                <ActionForm action={setToLearn.bind(null, ministryId, song.id, !learning)} labels={labels} submitLabel={t(learning ? "songs.unlearn" : "songs.learn")} variant="secondary" connected quiet />
                <ActionForm action={removeSong.bind(null, song.id)} labels={labels} submitLabel={t("songs.remove")} confirm={t("songs.removeConfirm")} redirectTo={`${base}&tab=songs`} variant="ghost" connected quiet />
              </>
            )}
          </div>
        )}
      </Panel>
      {rights.staff && !song.archived_at && (
        <>
          <Fold title={t("songs.addFile")} open={files.length === 0}>
            <p className="text-body-sm text-neutral-700">{t("songs.rights")}</p>
            <SongFileForm
              songId={song.id}
              parts={FILE_PARTS.map((part) => ({ value: part, label: t(`parts.${part}`) }))}
              labels={labels}
              text={{ file: t("songs.fields.file"), fileHelp: t("songs.fields.fileHelp"), part: t("songs.fields.part"), title: t("songs.fields.fileTitle"), titleHelp: t("songs.fields.fileTitleHelp"), add: t("songs.addFile"), tooLarge: t("songs.tooLarge"), wrongType: t("songs.wrongType") }}
            />
          </Fold>
          <Fold title={t("songs.edit")}><SongForm ministryId={ministryId} song={song} labels={labels} /></Fold>
        </>
      )}
    </>
  );
}

export async function SongsView({ ministryId, rights, data, labels, base, query }: ViewContext & { query: string }) {
  const t = await getTranslations("worship");
  const live = data.songs.filter((song) => !song.archived_at);
  const shown = live.filter((song) => matchesSong(song, query));
  const away = data.songs.filter((song) => song.archived_at);
  const line = (song: Song) => {
    const files = data.files.filter((file) => file.song_id === song.id).length;
    return (
      <li key={song.id}>
        <Link href={`${base}&tab=songs&song=${song.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2.5 underline-offset-2 hover:underline">
          <span className="min-w-0">
            <span className="block font-semibold text-neutral-900">{song.title}</span>
            <span className="text-body-sm text-neutral-600">{[song.author, song.song_key && t("songs.key", { key: song.song_key }), song.lyrics && t("songs.hasLyrics"), song.chords && t("songs.hasChords"), files > 0 && t("songs.hasFiles", { count: files })].filter(Boolean).join(" · ")}</span>
          </span>
          <span aria-hidden className="text-neutral-500">›</span>
        </Link>
      </li>
    );
  };
  return (
    <>
      <Panel title={t("songs.count", { count: live.length })}>
        {live.length > 5 && (
          <form role="search" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="m" value={ministryId} />
            <input type="hidden" name="tab" value="songs" />
            <div className="min-w-0 flex-1 basis-64"><Input id="wq" name="q" type="search" label={t("songs.search")} defaultValue={query} maxLength={80} /></div>
            <button type="submit" className={buttonClasses("secondary")}>{t("songs.searchButton")}</button>
          </form>
        )}
        {shown.length ? <ul className="flex flex-col divide-y divide-neutral-200">{shown.map(line)}</ul> : <p className="text-body-sm text-neutral-600">{t(live.length ? "songs.notFound" : "songs.none")}</p>}
      </Panel>
      {rights.staff && (
        <Fold title={t("songs.add")} open={live.length === 0}>
          <p className="text-body-sm text-neutral-700">{t("songs.rights")}</p>
          <SongForm ministryId={ministryId} song={null} labels={labels} redirectTo={`${base}&tab=songs&song={id}`} />
        </Fold>
      )}
      {away.length > 0 && <Fold title={`${t("songs.archived")} (${away.length})`}><ul className="flex flex-col divide-y divide-neutral-200">{away.map(line)}</ul></Fold>}
    </>
  );
}

// Lists for the services -------------------------------------------------------------

const serviceChoices = (data: WorshipData, locale: Locale) =>
  data.services.map((row) => {
    const label = (row.label ?? {}) as { fr?: string; en?: string };
    const title = (locale === "en" ? label.en || label.fr : label.fr || label.en) || formatWeekday(row.weekday, locale);
    return { value: row.id, title, time: row.start_time.slice(0, 5), label: `${title} (${formatWeekday(row.weekday, locale)}, ${formatClockTime(row.start_time.slice(0, 5), locale)})` };
  });
const nextSunday = (today: string) => addDays(today, (7 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7);

export async function ProgrammesView({ ministryId, rights, data, today, locale, labels, base }: ViewContext) {
  const t = await getTranslations("worship");
  const coming = data.programmes.filter((row) => row.held_on >= today).reverse();
  const past = data.programmes.filter((row) => row.held_on < today).slice(0, 20);
  const line = (row: Programme) => (
    <li key={row.id}>
      <Link href={`${base}&tab=programmes&programme=${row.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2.5 underline-offset-2 hover:underline">
        <span className="min-w-0">
          <span className="block font-semibold text-neutral-900">{row.title}</span>
          <span className="text-body-sm text-neutral-600">{[longDay(row.held_on, locale), hours(row, locale), t("programmes.count", { count: row.songs.length })].filter(Boolean).join(" · ")}</span>
        </span>
        <Badge tone={STATUS_TONE[row.status as ProgrammeStatus]}>{t(`status.${row.status as ProgrammeStatus}`)}</Badge>
      </Link>
    </li>
  );
  const fields = t.raw("programmes.fields") as Record<string, string>;
  return (
    <>
      {!rights.has_leader && rights.who !== "pastor" && (rights.manages || rights.staff) && (
        <Notice tone="info">
          <p>{t("approver.noLeader")}</p>
          <Link href={`/app/ministries/${ministryId}?tab=members`} className="font-semibold text-link underline">{t("approver.appoint")}</Link>
        </Notice>
      )}
      <Panel title={t("programmes.next")}>
        {coming.length ? <ul className="flex flex-col divide-y divide-neutral-200">{coming.map(line)}</ul> : <p className="text-body-sm text-neutral-600">{t("programmes.none")}</p>}
      </Panel>
      {rights.staff && (
        <Fold title={t("programmes.add")} open={coming.length === 0}>
          <ActionForm action={saveProgramme.bind(null, ministryId, null)} labels={labels} submitLabel={t("programmes.create")} redirectTo={`${base}&tab=programmes&programme={id}`} connected>
            <ProgrammeFields services={serviceChoices(data, locale)} initial={{ kind: "service", title: "", held_on: nextSunday(today), starts_at: "" }} text={{ service: fields.service!, special: t("programmes.special"), title: fields.title!, date: fields.date!, time: fields.time! }} />
            <Textarea id="wp_note" name="note" label={fields.note!} rows={2} maxLength={1000} />
          </ActionForm>
        </Fold>
      )}
      {past.length > 0 && <Panel title={t("programmes.past")}><ul className="flex flex-col divide-y divide-neutral-200">{past.map(line)}</ul></Panel>}
      {rights.manages && (
        <Fold title={t("approver.title")}>
          <ActionForm action={saveApprover.bind(null, ministryId)} labels={labels} submitLabel={t("save")} connected>
            <Select id="wa_who" name="approver" label={t("approver.title")} defaultValue={rights.who}>
              {APPROVERS.map((who) => <option key={who} value={who}>{t(`approver.${who}`)}</option>)}
            </Select>
          </ActionForm>
        </Fold>
      )}
    </>
  );
}

export async function ProgrammeView({ ministryId, rights, data, locale, labels, base, programmeId }: ViewContext & { programmeId: string }) {
  const t = await getTranslations("worship");
  const row = data.programmes.find((item) => item.id === programmeId);
  if (!row) return <Notice tone="info">{t("programmes.none")}</Notice>;
  const open = rights.staff && isOpenList(row.status);
  const songs = new Map(data.songs.map((song) => [song.id, song]));
  const nameOf = (id: string) => data.names.get(id) ?? t("nobody");
  const fields = t.raw("programmes.fields") as Record<string, string>;
  const people = data.people.map((person) => <option key={person.person_id} value={person.person_id}>{person.name}</option>);
  const moment = (prefix: string, value = "worship") => (
    <Select id={`${prefix}_moment`} name="moment" label={fields.moment!} defaultValue={value}>{MOMENTS.map((item) => <option key={item} value={item}>{t(`moments.${item}`)}</option>)}</Select>
  );
  const details = (prefix: string, pick: Programme["songs"][number]) => (
    <>
      {moment(prefix, pick.moment)}
      <Input id={`${prefix}_key`} name="song_key" label={fields.key!} helper={fields.keyHelp} maxLength={12} defaultValue={pick.song_key ?? ""} />
      <Select id={`${prefix}_lead`} name="lead_person_id" label={fields.lead!} defaultValue={pick.lead_person_id ?? ""}><option value="">—</option>{people}</Select>
      <Input id={`${prefix}_note`} name="note" label={fields.songNote!} maxLength={300} defaultValue={pick.note ?? ""} />
    </>
  );
  const state = { name: row.decided_by_name ?? t("nobody"), note: row.decision_note ?? "" };
  const when = [longDay(row.held_on, locale), hours(row, locale)].filter(Boolean).join(" · ");
  return (
    <>
      <Link href={`${base}&tab=programmes`} className="text-body-sm text-link underline-offset-2 hover:underline print:hidden">← {t("programmes.back")}</Link>
      <Panel title={row.title} description={when}>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Badge tone={STATUS_TONE[row.status as ProgrammeStatus]}>{t(`status.${row.status as ProgrammeStatus}`)}</Badge>
          {row.kind === "special" && <Badge>{t("programmes.special")}</Badge>}
        </div>
        <p className={`text-body-sm print:hidden ${row.status === "returned" ? "font-semibold text-danger-ink" : "text-neutral-700"}`}>{t(`programmes.state.${row.status as ProgrammeStatus}`, state)}</p>
        {row.note && <p className="text-body whitespace-pre-line text-neutral-800">{row.note}</p>}
        <div className="flex flex-wrap items-start gap-2 print:hidden">
          {rights.approver && row.status !== "approved" && row.songs.length > 0 && <ActionForm action={actOnProgramme.bind(null, row.id, "approve")} labels={labels} submitLabel={t("programmes.approve")} connected quiet />}
          {open && !rights.approver && row.songs.length > 0 && <ActionForm action={actOnProgramme.bind(null, row.id, "submit")} labels={labels} submitLabel={t("programmes.submit")} connected quiet />}
          {rights.staff && !open && <ActionForm action={actOnProgramme.bind(null, row.id, "reopen")} labels={labels} submitLabel={t("programmes.reopen")} confirm={row.status === "approved" ? t("programmes.reopenConfirm") : undefined} variant="secondary" connected quiet />}
          {row.songs.length > 0 && <PrintButton label={t("programmes.print")} />}
        </div>
        {rights.approver && row.status === "submitted" && (
          <details className="print:hidden">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-body-sm font-semibold text-link">{t("programmes.return")}</summary>
            <ActionForm action={actOnProgramme.bind(null, row.id, "return")} labels={labels} submitLabel={t("programmes.returnSubmit")} variant="secondary" connected>
              <Textarea id="wp_why" name="note" label={t("programmes.returnNote")} rows={2} maxLength={600} required />
            </ActionForm>
          </details>
        )}
      </Panel>

      <Panel title={t("programmes.list")}>
        {row.songs.length ? (
          <ol className="flex flex-col divide-y divide-neutral-200">
            {row.songs.map((pick, index) => {
              const song = songs.get(pick.song_id);
              const title = song?.title ?? t("nobody");
              const key = pick.song_key || song?.song_key;
              return (
                <li key={pick.id} className="flex flex-col gap-2 py-3">
                  <div className="flex items-start gap-3">
                    <span className="w-6 shrink-0 font-semibold tabular-nums text-neutral-600">{index + 1}.</span>
                    <span className="min-w-0 flex-1">
                      <Link href={`${base}&tab=songs&song=${pick.song_id}`} className="font-semibold text-neutral-900 underline-offset-2 hover:underline">{title}</Link>
                      <span className="block text-body-sm text-neutral-600">{[t(`moments.${pick.moment as Moment}`), key && t("songs.key", { key }), pick.lead_person_id && t("programmes.leads", { name: nameOf(pick.lead_person_id) }), pick.note].filter(Boolean).join(" · ")}</span>
                    </span>
                    {open && (
                      <span className="flex shrink-0 gap-1 print:hidden">
                        <span className="-rotate-90"><ActionForm action={moveProgrammeSong.bind(null, row.id, pick.id, -1)} labels={labels} submitLabel={t("programmes.up", { title })} icon="chevron" iconOnly variant="ghost" allowed={index > 0} connected /></span>
                        <span className="rotate-90"><ActionForm action={moveProgrammeSong.bind(null, row.id, pick.id, 1)} labels={labels} submitLabel={t("programmes.down", { title })} icon="chevron" iconOnly variant="ghost" allowed={index < row.songs.length - 1} connected /></span>
                      </span>
                    )}
                  </div>
                  {open && (
                    <details className="pl-9 print:hidden">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-body-sm font-medium text-link">{t("programmes.detail")}</summary>
                      <div className="flex flex-col gap-3">
                        <ActionForm action={updateProgrammeSong.bind(null, pick.id)} labels={labels} submitLabel={t("save")} variant="secondary" connected><div className="grid gap-4 md:grid-cols-2">{details(`ps_${pick.id}`, pick)}</div></ActionForm>
                        <ActionForm action={removeProgrammeSong.bind(null, pick.id)} labels={labels} submitLabel={t("programmes.removeSong")} variant="ghost" connected quiet />
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("programmes.listNone")}</p>
        )}
        {open && (data.songs.some((song) => !song.archived_at) ? (
          <ActionForm key={row.songs.length} action={addProgrammeSong.bind(null, ministryId, row.id)} labels={labels} submitLabel={t("programmes.addSong")} variant="secondary" connected resetOnSuccess className="print:hidden">
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="wp_song" name="song_id" label={fields.song!} defaultValue="">
                <option value="">—</option>
                {data.songs.filter((song) => !song.archived_at).map((song) => <option key={song.id} value={song.id}>{song.title}</option>)}
              </Select>
              {moment("wp_new")}
            </div>
          </ActionForm>
        ) : (
          <p className="text-body-sm text-neutral-700 print:hidden">{t("programmes.noSongs")} <Link href={`${base}&tab=songs`} className="font-semibold text-link underline">{t("songs.add")}</Link></p>
        ))}
      </Panel>

      <Panel title={t("programmes.team")}>
        {row.team.length ? (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {[...row.team].sort((a, b) => TEAM_PARTS.indexOf(a.part as TeamPart) - TEAM_PARTS.indexOf(b.part as TeamPart)).map((member) => (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span><span className="font-medium text-neutral-900">{nameOf(member.person_id)}</span><span className="block text-body-sm text-neutral-600">{t(`parts.${member.part as TeamPart}`)}</span></span>
                {rights.staff && <span className="print:hidden"><ActionForm action={removeTeamMember.bind(null, member.id)} labels={labels} submitLabel={t("remove")} variant="ghost" connected quiet /></span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-neutral-600">{t("programmes.teamNone")}</p>
        )}
        {rights.staff && people.length > 0 && (
          <ActionForm action={addTeamMember.bind(null, ministryId, row.id)} labels={labels} submitLabel={t("programmes.addTeam")} variant="secondary" connected resetOnSuccess className="print:hidden">
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="wt_person" name="person_id" label={fields.person!} defaultValue=""><option value="">—</option>{people}</Select>
              <Select id="wt_part" name="part" label={fields.part!} defaultValue="leader">{TEAM_PARTS.map((part) => <option key={part} value={part}>{t(`parts.${part}`)}</option>)}</Select>
            </div>
          </ActionForm>
        )}
      </Panel>

      {open && (
        <Fold title={t("programmes.edit")}>
          <ActionForm action={saveProgramme.bind(null, ministryId, row.id)} labels={labels} submitLabel={t("save")} connected>
            <ProgrammeFields services={serviceChoices(data, locale)} initial={{ kind: row.kind, title: row.title, held_on: row.held_on, starts_at: row.starts_at?.slice(0, 5) ?? "" }} text={{ service: fields.service!, special: t("programmes.special"), title: fields.title!, date: fields.date!, time: fields.time! }} />
            <Textarea id="wp_note" name="note" label={fields.note!} rows={2} maxLength={1000} defaultValue={row.note ?? ""} />
          </ActionForm>
          <ActionForm action={deleteProgramme.bind(null, row.id)} labels={labels} submitLabel={t("programmes.delete")} confirm={t("programmes.deleteConfirm")} redirectTo={`${base}&tab=programmes`} variant="ghost" connected quiet />
        </Fold>
      )}

      {/* The printed sheet: the words of every song, in order. */}
      <div className="hidden print:block">
        {row.songs.map((pick, index) => {
          const song = songs.get(pick.song_id);
          return song ? (
            <section key={pick.id} className="mt-6 break-inside-avoid-page">
              <h2 className="text-h3 font-semibold">{index + 1}. {song.title}{(pick.song_key || song.song_key) && ` (${pick.song_key || song.song_key})`}</h2>
              {(song.lyrics || song.chords) && <p className="mt-2 whitespace-pre-line">{song.lyrics ?? song.chords}</p>}
            </section>
          ) : null;
        })}
      </div>
    </>
  );
}

export const tabButton = (on: boolean) => buttonClasses(on ? "primary" : "secondary", small);
