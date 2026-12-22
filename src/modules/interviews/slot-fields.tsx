"use client";

import { useState } from "react";
import { Select } from "@/components/ui/field";

/** Pastor, day and time on the church's receiving days; the times already taken cannot be chosen. */
export function SlotFields({ pastors, days, times, taken, now, labels }: {
  pastors: string[];
  days: { value: string; label: string }[];
  times: string[];
  taken: { on: string; time: string; with: string | null }[];
  now: { day: string; time: string };
  labels: { who: string; day: string; time: string; taken: string; full: string };
}) {
  const [who, setWho] = useState(pastors[0] ?? "");
  const [day, setDay] = useState(days[0]?.value ?? "");
  const isTaken = (time: string) => taken.some((slot) => slot.on === day && slot.time === time && (slot.with ?? "").toLowerCase() === who.toLowerCase());
  const open = times.filter((time) => !(day === now.day && time <= now.time));
  const free = open.filter((time) => !isTaken(time));
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Select id="with" name="with" label={labels.who} value={who} onChange={(event) => setWho(event.target.value)}>
        {pastors.map((name) => <option key={name} value={name}>{name}</option>)}
      </Select>
      <Select id="on" name="on" label={labels.day} value={day} onChange={(event) => setDay(event.target.value)}>
        {days.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
      </Select>
      <Select id="time" name="time" key={`${who}|${day}`} label={labels.time} defaultValue={free[0] ?? ""} helper={free.length ? undefined : labels.full}>
        {free.length === 0 && <option value="">—</option>}
        {open.map((time) => (
          <option key={time} value={time} disabled={isTaken(time)}>{isTaken(time) ? `${time} (${labels.taken})` : time}</option>
        ))}
      </Select>
    </div>
  );
}
