import { describe, expect, it } from "vitest";
import { groupPeople, labelIndex, normaliseLabel, personKey } from "./people";

const interview = (id: string, person: string | null, name: string | null, on: string) => ({ id, person_id: person, external_name: name, interview_on: on, interview_time: null, created_at: `${on}T09:00:00Z` });
const comment = (id: string, person: string | null, name: string | null, on: string, label: string) => ({ id, person_id: person, external_name: name, comment_on: on, label, body: "…", created_at: `${on}T10:00:00Z` });

describe("people of the interview page", () => {
  const interviews = [interview("i1", "p1", null, "2026-11-02"), interview("i2", "p1", null, "2026-12-01"), interview("i3", null, "Jean Kabeya", "2026-12-03")];
  const comments = [comment("c1", "p1", null, "2026-12-10", "Emploi"), comment("c2", null, "jean  kabeya", "2026-12-04", "emploi"), comment("c3", "p1", null, "2026-12-11", "Mariage")];
  const people = groupPeople(interviews, comments);

  it("groups interviews and comments by person, names matched without accents or case", () => {
    expect(people.map((person) => [person.key, person.interviews.length, person.comments.length])).toEqual([
      ["m:p1", 2, 2],
      ["x:jean kabeya", 1, 1],
    ]);
    expect(personKey({ person_id: null, external_name: "Jéan  KABEYA" })).toBe("x:jean kabeya");
  });

  it("keeps the latest activity and the needs of each person", () => {
    expect(people[0]).toMatchObject({ last: "2026-12-11", labels: ["mariage", "emploi"] });
    expect(people[0].interviews[0].id).toBe("i2");
  });

  it("counts people per need and writes each need the way it is written most", () => {
    const index = labelIndex([...comments, comment("c4", "p2", null, "2026-12-12", "Emploi")], people);
    expect(index.list).toEqual([
      { key: "emploi", text: "Emploi", count: 2 },
      { key: "mariage", text: "Mariage", count: 1 },
    ]);
    expect(normaliseLabel("  EMPLOI ", index.list)).toBe("Emploi");
    expect(normaliseLabel("santé", index.list)).toBe("Santé");
  });
});
