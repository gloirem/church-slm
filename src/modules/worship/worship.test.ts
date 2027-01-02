import { describe, expect, it } from "vitest";
import { isWorshipDepartment, matchesSong, moved, presenceRates, readRef, rehearsalRef, rehearsalsBetween, songsToLearn, type RehearsalRow, type Slot } from "./model";

const S = "11111111-1111-4111-8111-111111111111";
const slot: Slot = { id: S, weekday: 6, starts_at: "15:00", ends_at: null, location: "Temple", label: null, from_on: "2027-01-05", until_on: null };
const row = (held_on: string, over: Partial<RehearsalRow> = {}): RehearsalRow => ({ id: "22222222-2222-4222-8222-222222222222", slot_id: S, held_on, starts_at: "15:00", ends_at: null, location: null, label: null, note: null, cancelled: false, ...over });

describe("worship department", () => {
  it("knows the departments that sing", () => {
    expect(["louange_adoration", "chorale_b1", "worship"].every(isWorshipDepartment)).toBe(true);
    expect(isWorshipDepartment("finances")).toBe(false);
  });
  it("works out the weekly dates, without doubling a recorded one, from the first day on", () => {
    expect(rehearsalsBetween([slot], [row("2027-01-16", { cancelled: true })], "2027-01-01", "2027-01-31").map((r) => [r.held_on, r.id !== null])).toEqual([["2027-01-09", false], ["2027-01-16", true], ["2027-01-23", false], ["2027-01-30", false]]);
  });
  it("stops at the last day of a weekly time", () => expect(rehearsalsBetween([{ ...slot, until_on: "2027-01-10" }], [], "2027-01-01", "2027-01-31")).toHaveLength(1));
  it("includes the first and last day asked for", () => expect(rehearsalsBetween([slot], [], "2027-01-09", "2027-01-16")).toHaveLength(2));
  it("names a date and reads it back", () => {
    expect(readRef(rehearsalRef({ id: null, slot_id: S, held_on: "2027-01-09" }))).toEqual({ slot: S, on: "2027-01-09" });
    expect(readRef(S)).toEqual({ id: S });
    expect(readRef("x:2027-01-09")).toBeNull();
  });
  it("does not count an excused absence", () => {
    const rate = presenceRates(["present", "present", "absent", "excused"].map((state) => ({ person_id: "a", state }))).get("a");
    expect(rate).toMatchObject({ present: 2, absent: 1, excused: 1, percent: 67 });
  });
  it("lists what to learn once, soonest service first, then what was added by hand", () => {
    const lists = [
      { id: "l2", held_on: "2027-01-17", title: "B", status: "draft", songs: [{ song_id: "s1" }, { song_id: "s2" }] },
      { id: "l1", held_on: "2027-01-10", title: "A", status: "approved", songs: [{ song_id: "s1" }] },
      { id: "l0", held_on: "2027-01-03", title: "Old", status: "approved", songs: [{ song_id: "s9" }] },
    ];
    const found = songsToLearn(lists, [{ song_id: "s2" }, { song_id: "s3" }], "2027-01-05");
    expect(found.map((r) => [r.song_id, r.lists.length, r.byHand])).toEqual([["s1", 2, false], ["s2", 1, true], ["s3", 0, true]]);
  });
  it("moves a song and keeps the ends", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moved(rows, "c", -1).map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(moved(rows, "a", -1).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("finds a song by its words, without accents", () => expect(matchesSong({ title: "Chant", author: null, lyrics: "Éternel" }, "eternel")).toBe(true));
});
