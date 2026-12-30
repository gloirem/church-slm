import { describe, expect, it } from "vitest";
import { readPhrase, whoIs } from "./phrase";

const reasons = { prayer: "Prière", advice: "Conseil", visit: "Visite", news: "Prendre des nouvelles" };
// A Wednesday, a quarter past one.
const read = (text: string) => readPhrase(text, "2026-12-30", "13:15", reasons);

describe("a sentence spoken by the pastor", () => {
  it.each([
    ["Rappeler Maman Marie demain à 15h pour la prière", { name: "Maman Marie", day: "2026-12-31", time: "15:00", reason: "Prière" }],
    ["rappelle-moi d'appeler Papa Joseph Mutombo vendredi à 9 heures 30", { name: "Papa Joseph Mutombo", day: "2027-01-01", time: "09:30", reason: "" }],
    ["Je dois appeler sœur Élodie ce soir pour un conseil", { name: "Sœur Élodie", day: "2026-12-30", time: "18:00", reason: "Conseil" }],
    ["Appeler Jean Kabeya au 0990 111 222 après-demain", { name: "Jean Kabeya", phone: "0990 111 222", day: "2027-01-01", time: "" }],
    ["Maman Béatrice", { name: "Maman Béatrice", day: "2026-12-30", time: "", reason: "" }],
    ["rappeler Maman Béatrice à 8h", { name: "Maman Béatrice", day: "2026-12-31", time: "08:00" }],
    ["Rappeler Paul dans 20 minutes", { name: "Paul", day: "2026-12-30", time: "13:35" }],
    ["Rappeler Paul dans deux jours pour le mariage de sa fille", { name: "Paul", day: "2027-01-01", reason: "Mariage de sa fille" }],
    ["Rappeler Paul le 5 janvier à 3 heures de l'après-midi", { name: "Paul", day: "2027-01-05", time: "15:00" }],
    ["Rappeler demain matin maman Lydie", { name: "Maman Lydie", day: "2026-12-31", time: "09:00" }],
    ["rappeler Maman Marie demain à 15 heures et demie pour prier", { name: "Maman Marie", day: "2026-12-31", time: "15:30", reason: "Prière" }],
    ["Rappelle-moi de rappeler Serge lundi prochain pour prendre des nouvelles", { name: "Serge", day: "2027-01-04", reason: "Prendre des nouvelles" }],
    ["Call back Mary tomorrow at 3 pm for prayer", { name: "Mary", day: "2026-12-31", time: "15:00", reason: "Prière" }],
  ])("%s", (text, expected) => expect(read(text)).toMatchObject(expected));

  it("recognises one person of the church, never one among several", () => {
    const people = [{ name: "KABEYA Jean" }, { name: "KABEYA Jean Paul" }, { name: "MUTOMBO Joseph" }];
    expect(whoIs("Papa Joseph Mutombo", people)).toBe(people[2]);
    expect(whoIs("Jean Kabeya", people)).toBeNull();
    expect(whoIs("Joseph", people)).toBeNull();
  });
});
