import { describe, expect, it } from "vitest";
import { hourAfter, readAppointment, readPhrase, whoIs } from "./phrase";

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

describe("an appointment spoken by the pastor", () => {
  const plan = (text: string) => readAppointment(text, "2026-12-30", "13:15");
  it.each([
    ["Réunion avec les diacres demain de 14h à 16h à l'église", { title: "Réunion avec les diacres", day: "2026-12-31", from: "14:00", to: "16:00", place: "À l'église", kind: "meeting", isPrivate: false }],
    ["Ajoute une visite chez Maman Marie vendredi à 10 heures", { title: "Visite chez Maman Marie", day: "2027-01-01", from: "10:00", to: "11:00", place: "Chez Maman Marie", kind: "visit" }],
    ["J'ai un rendez-vous avec le gouverneur lundi à 9h30 au bureau du gouvernorat", { title: "Rendez-vous avec le gouverneur", day: "2027-01-04", from: "09:30", to: "10:30", place: "Au bureau du gouvernorat" }],
    ["Voyage à Lubumbashi le 12 janvier toute la journée", { title: "Voyage", day: "2027-01-12", from: "08:00", to: "18:00", place: "À Lubumbashi", kind: "travel" }],
    ["Préparation de la prédication samedi matin pendant deux heures", { title: "Préparation de la prédication", day: "2027-01-02", from: "09:00", to: "11:00", kind: "preaching" }],
    ["note dans mon agenda réunion du comité jeudi de 2h à 4h de l'après-midi", { title: "Réunion du comité", day: "2026-12-31", from: "14:00", to: "16:00" }],
    ["Culte d'actions de grâces dimanche de 9 heures à midi", { title: "Culte d'actions de grâces", day: "2027-01-03", from: "09:00", to: "12:00", kind: "service" }],
    ["Rendez-vous chez le médecin demain à 8h, c'est privé", { day: "2026-12-31", from: "08:00", to: "09:00", isPrivate: true, kind: "personal", place: "Chez le médecin" }],
    ["Réunion des pasteurs demain", { title: "Réunion des pasteurs", day: "2026-12-31", from: "", to: "" }],
    ["Réunion demain à 18h pendant une heure et demie", { title: "Réunion", from: "18:00", to: "19:30" }],
    ["Meeting with the elders tomorrow from 2 pm to 4 pm at the church", { title: "Meeting with the elders", day: "2026-12-31", from: "14:00", to: "16:00", place: "At the church" }],
    ["Rencontre entre 10h30 et 12h15 mardi", { title: "Rencontre", day: "2027-01-05", from: "10:30", to: "12:15" }],
  ])("%s", (text, expected) => expect(plan(text)).toMatchObject(expected));

  it("never ends after midnight", () => expect([hourAfter("23:30"), hourAfter("09:15"), hourAfter("")]).toEqual(["23:59", "10:15", ""]));
});
