import { describe, expect, it } from "vitest";
import { onlyBlanks, requestDepartments, requestDetails } from "./request-form";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("the member form sent from the website", () => {
  it("keeps the known answers that are filled in, and nothing else", () => {
    const form = { first_name: "Ruth", status: "active", other_names: " Kapya ", gender: "", cf_ville: "Lusaka", cf_inconnu: "x", child_0_first: "Joel", phone_country: "ZM", [`dep_${A}`]: "on", [`dep_duty_${A}`]: "Accueil", [`dep_duty_${B}`]: "Son", departments_shown: "1" };
    expect(requestDetails(form, ["ville"], [A, B])).toEqual({ other_names: "Kapya", cf_ville: "Lusaka", child_0_first: "Joel", [`dep_${A}`]: "on", [`dep_duty_${A}`]: "Accueil" });
  });
  it("does not send a department of another church, nor a text too long", () => {
    expect(requestDetails({ [`dep_${B}`]: "on" }, [], [A])).toEqual({});
    expect(requestDetails({ address: "a".repeat(500) }, [], []).address).toHaveLength(300);
  });
  it("reads the departments with their duty", () => {
    expect(requestDepartments({ [`dep_${A}`]: "on", [`dep_duty_${A}`]: "Son", [`dep_${B}`]: "on" })).toEqual([{ id: A, duty: "Son" }, { id: B, duty: "" }]);
  });
  it("never replaces what the church already has on file", () => {
    expect(onlyBlanks({ gender: "female", address: "Avenue 1", cf_ville: "Lusaka", cf_pays: "ZM", profession: "Médecin", spouse_last: "Zulu" }, { gender: "male", address: null }, { ville: "Kolwezi", pays: "" })).toEqual({ address: "Avenue 1", cf_pays: "ZM", profession: "Médecin", spouse_last: "Zulu" });
  });
});
