import { describe, expect, it } from "vitest";
import { bandOf } from "./model";
import { csv, nextStep, stageOf, type Followed } from "./timetable";

const person = (over: Partial<Followed> = {}): Followed => ({ id: "r", responded_on: "2027-01-01", requests: ["decision"], follow_up_status: "assigned", consent_follow_up: true, consent_withdrawn_at: null, ...over });
const done = (...steps: string[]) => steps.map((step) => ({ response_id: "r", step, done_on: "2027-01-02" }));

describe("follow-up timetable", () => {
  it("goes from the call to joining, counted from the meeting", () => {
    expect(nextStep(person(), [], "2027-01-03")).toEqual({ step: "call", due: "2027-01-03", late: false });
    expect(nextStep(person(), [], "2027-01-04")?.late).toBe(true);
    expect(nextStep(person(), done("call"), "2027-01-04")).toEqual({ step: "visit", due: "2027-01-08", late: false });
    expect(nextStep(person(), done("class"), "2027-01-04")).toEqual({ step: "baptism", due: "2027-04-01", late: false });
    expect(nextStep(person(), done("baptism"), "2027-01-04")?.due).toBe("2027-05-01");
    expect(nextStep(person(), done("joined"), "2027-01-04")).toBeNull();
    expect(stageOf("r", done("call", "class"))).toBe(2);
  });
  it("asks nothing without consent, once ended, or for someone with a church", () => {
    expect(nextStep(person({ consent_follow_up: false }), [], "2027-01-03")).toBeNull();
    expect(nextStep(person({ follow_up_status: "closed" }), [], "2027-01-03")).toBeNull();
    expect(nextStep(person({ requests: ["churched"] }), [], "2027-01-03")).toBeNull();
  });
  it("keeps the guardian rule from the age group", () => {
    expect([bandOf("child"), bandOf("teen"), bandOf("young"), bandOf("")]).toEqual(["minor", "minor", "adult", "unknown"]);
  });
  it("writes a sheet that never runs a formula", () => {
    expect(csv([["Nom", 3], ["=1+1", null], ['a "b"', "+243"]])).toBe('"Nom";"3"\r\n"\'=1+1";""\r\n"a ""b""";"\'+243"');
  });
});
