import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Church } from "@/lib/tenant/types";
import { fdate } from "@/modules/interviews/model";
import { PrintButton } from "@/modules/finance/print-button";
import { LINKS, MANUAL } from "./schedule";
import type { loadCase } from "./queries";

type CaseData = NonNullable<Awaited<ReturnType<typeof loadCase>>>;

export const FORM_NAMES: Record<number, string> = {
  1: "Demande d’assistance sociale",
  2: "Fiche de visite et d’enquête sociale",
  3: "Grille d’évaluation sociale",
  4: "Décision d’attribution de l’aide",
  5: "Déclaration de décès et plan d’assistance",
  6: "Demande d’assistance médicale",
  7: "Fiche d’inscription veuve ou orphelin",
  8: "Rapport de visite aux prisonniers",
  11: "Accusé de réception de l’aide",
};
export const formsFor = (type: string) => [1, 2, 3, 4, ...(type === "bereavement" ? [5] : type === "medical" ? [6] : type === "widow" || type === "orphan" ? [7] : type === "prisoner" ? [8] : []), 11];

const cell = "border border-neutral-400 px-2.5 py-1.5 text-left align-top";
const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <table className="w-full border-collapse text-body-sm">
    <tbody>
      {rows.map(([label, value]) => (
        <tr key={label}>
          <th scope="row" className={`${cell} w-[38%] font-semibold`}>{label}</th>
          <td className={cell}>{value || "\u00a0"}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
const Sign = ({ rows }: { rows: [string, string?][] }) => (
  <table className="mt-3 w-full border-collapse text-body-sm">
    <thead><tr>{["Fonction", "Nom", "Signature", "Date"].map((head) => <th key={head} className={cell}>{head}</th>)}</tr></thead>
    <tbody>{rows.map(([role, name]) => <tr key={role} className="h-11"><td className={cell}>{role}</td><td className={cell}>{name}</td><td className={cell} /><td className={cell} /></tr>)}</tbody>
  </table>
);
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-1.5"><h2 className="text-body font-bold">{title}</h2>{children}</section>
);

/** The department's paper forms, filled with what the case holds, on the church's letterhead. */
export function CaseForm({ data, church, form, labels, today, back }: {
  data: CaseData;
  church: Church;
  form: number;
  labels: { type: string; priority: string; status: string; category: string; level: string; heading: (value: string) => string; mode: (value: string) => string; place: (value: string) => string; criterion: (index: number) => string };
  today: string;
  back: string;
}) {
  const { row, beneficiary: person } = data;
  const details = (row.details ?? {}) as Record<string, string>;
  const grid = data.assessments[0];
  const visit = data.visits[0];
  const seenOn = visit?.visited_on ?? grid?.visited_on;
  const seenBy = visit?.visitors ?? grid?.visitors;
  const aid = data.aids.find((entry) => !["refused", "cancelled"].includes(entry.status));
  const amount = aid ? (aid.kind === "cash" ? `${Number(aid.amount).toLocaleString("fr-FR")} ${aid.currency}` : "En nature") : "";
  const age = person?.birth_year ? `${Number(today.slice(0, 4)) - person.birth_year} ans environ` : "";
  const sex = person?.sex === "F" ? "Femme" : person?.sex === "M" ? "Homme" : "";
  const visitors = (seenBy ?? "").split(",").map((name) => name.trim());
  const text = (value: string | null | undefined) => <p className="min-h-10 text-body-sm whitespace-pre-line">{value}</p>;
  const body: Record<number, ReactNode> = {
    1: (
      <>
        <Facts rows={[["Nom et prénom", person?.full_name], ["Sexe et âge", [sex, age].filter(Boolean).join(", ")], ["Adresse", person?.place], ["Téléphone", person?.phone], ["Situation familiale", person?.family], ["Taille du foyer", person?.household_size], ["Catégorie", labels.category]]} />
        <Part title="Nature de la demande">{text(`${labels.type} · ${labels.priority}`)}</Part>
        <Part title="Description de la situation et du besoin">{text(row.summary)}</Part>
        <Facts rows={[["Signalé par", row.reported_by]]} />
        <Part title="Consentement">
          <p className="text-body-sm">J’atteste que les informations fournies sont exactes. J’autorise le Département Social à les vérifier et à les partager avec les seules personnes chargées de traiter ma demande. Je sais que la confidentialité peut être levée en cas de danger pour une personne ou d’obligation légale, et qu’aucune aide n’est acquise avant la décision du département.</p>
        </Part>
        <Sign rows={[["Demandeur", person?.full_name], ["Reçu par (secrétaire)", row.recorded_by_name ?? ""]]} />
      </>
    ),
    2: (
      <>
        <Facts rows={[["Date de la visite", seenOn ? fdate(seenOn) : ""], ["Lieu", visit ? labels.place(visit.place) : person?.place], ["Visiteurs (binôme)", seenBy]]} />
        <Part title="Conditions de vie, besoins exprimés et constatés">{text([visit?.observations ?? grid?.notes, visit?.needs].filter(Boolean).join("\n"))}</Part>
        <Part title="Avis des visiteurs">{text(`Priorité recommandée : ${visit?.recommended_priority ?? labels.priority}. Situation de danger : ${visit ? (visit.danger ? "☒ Oui ☐ Non" : "☐ Oui ☒ Non") : "☐ Oui ☐ Non"}`)}</Part>
        <Sign rows={[["Visiteur 1", visitors[0]], ["Visiteur 2", visitors[1]]]} />
      </>
    ),
    3: (
      <>
        <table className="w-full border-collapse text-body-sm">
          <thead><tr>{["Critère", "0", "1", "2", "3"].map((head) => <th key={head} className={cell}>{head}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: 9 }, (_, index) => (
              <tr key={index}><td className={cell}>{index + 1}. {labels.criterion(index + 1)}</td>{[0, 1, 2, 3].map((score) => <td key={score} className={`${cell} text-center`}>{grid?.scores[index] === score ? "☒" : "☐"}</td>)}</tr>
            ))}
            <tr><th scope="row" className={cell}>Score total sur 27</th><td colSpan={4} className={`${cell} text-center font-bold`}>{grid ? `${grid.total} · ${labels.level}` : ""}</td></tr>
          </tbody>
        </table>
        <Part title="Synthèse et recommandation">{text(grid?.notes)}</Part>
        <Sign rows={[["Évaluateur 1", grid?.assessed_by_name ?? ""], ["Évaluateur 2"], ["Visa du responsable"]]} />
      </>
    ),
    4: (
      <>
        <Facts rows={[["Type d’aide demandée", labels.type], ["Priorité et score", [labels.priority, grid ? `${grid.total} sur 27` : ""].filter(Boolean).join(" · ")], ["Catégorie du bénéficiaire", labels.category], ["État du dossier", labels.status]]} />
        <Part title="Décision">
          <Facts rows={[["Date de la décision", aid ? fdate(aid.created_at.slice(0, 10)) : ""], ["Aide et motivation", aid?.description], ["Montant", aid?.decision === "partial" && aid.requested_amount ? `${amount} (accordée en partie, ${Number(aid.requested_amount).toLocaleString("fr-FR")} ${aid.currency} demandés)` : amount], ["Commentaire", aid?.comment], ["Poste du fonds", aid ? labels.heading(aid.heading) : ""], ["Niveau de décision", aid ? (aid.needs_pastor ? "Responsable, puis pasteur principal" : "Responsable") : ""], ["Décidé par", aid?.decided_by_name], ["Approuvé par le pasteur", aid?.pastor_by_name], ["Visite de suivi", row.follow_up_on ? fdate(row.follow_up_on) : ""]]} />
        </Part>
        <Sign rows={[["Responsable du département", aid?.decided_by_name ?? ""], ["Pasteur principal (au-delà du seuil)", aid?.pastor_by_name ?? ""], ["Trésorier social (exécution)", aid?.paid_by_name ?? ""]]} />
      </>
    ),
    5: (
      <>
        <Facts rows={[["Nom du défunt", details.deceased], ["Date du décès", details.died_on ? fdate(details.died_on) : ""], ["Lien avec l’Église", LINKS[details.link] ?? ""], ["Contact de la famille", [person?.full_name, person?.phone].filter(Boolean).join(" · ")], ["Programme des funérailles", details.programme]]} />
        <Part title="Plan d’assistance de l’Église">
          <table className="w-full border-collapse text-body-sm">
            <thead><tr>{["Appui", "Prévu", "Responsable", "Fait"].map((head) => <th key={head} className={cell}>{head}</th>)}</tr></thead>
            <tbody>{["Visite de condoléances", "Contribution forfaitaire", "Collecte de solidarité", "Chaises, sonorisation, transport", "Culte d’action de grâces", "Visites de deuil J+7, J+30, J+90"].map((line) => <tr key={line}><td className={cell}>{line}</td><td className={cell}>☐</td><td className={cell} /><td className={cell}>☐</td></tr>)}</tbody>
          </table>
        </Part>
        <Sign rows={[["Responsable du département"], ["Famille", person?.full_name]]} />
      </>
    ),
    6: (
      <>
        <Facts rows={[["Malade", person?.full_name], ["Prestataire", details.provider], ["Soins demandés", details.care], ["Montant du devis ou de la facture", details.quote ? `${details.quote} ${details.quote_currency ?? ""}` : ""], ["Participation de la famille", ""], ["Avis de la cellule santé", ""]]} />
        <Sign rows={[["Demandeur", person?.full_name], ["Cellule santé"]]} />
      </>
    ),
    7: (
      <>
        <Part title="Partie A · Veuve"><Facts rows={[["Nom et prénom", row.type === "widow" ? person?.full_name : ""], ["Âge", row.type === "widow" ? age : ""], ["Adresse et téléphone", row.type === "widow" ? [person?.place, person?.phone].filter(Boolean).join(" · ") : ""], ["Situation familiale", row.type === "widow" ? person?.family : ""], ["Taille du foyer", row.type === "widow" ? person?.household_size : ""]]} /></Part>
        <Part title="Partie B · Orphelin"><Facts rows={[["Nom de l’enfant", row.type === "orphan" ? person?.full_name : ""], ["Âge", row.type === "orphan" ? age : ""], ["Tuteur", person?.guardian], ["École et classe", person?.school], ["Parrain ou marraine", person?.sponsor]]} /></Part>
        <Sign rows={[["Secrétaire"], ["Tuteur ou bénéficiaire"]]} />
      </>
    ),
    8: (
      <>
        <Facts rows={[["Détenu", person?.full_name], ["Établissement", details.facility ?? person?.facility], ["Date de la visite", seenOn ? fdate(seenOn) : ""], ["Visiteurs (binôme)", seenBy]]} />
        <Part title="Déroulement, besoins, état moral et spirituel">{text(visit?.observations ?? grid?.notes)}</Part>
        <Part title="Besoins de la famille">{text("")}</Part>
        <Sign rows={[["Visiteur 1", visitors[0]], ["Visiteur 2", visitors[1]]]} />
      </>
    ),
    11: (
      <>
        <p className="text-body-sm">Je soussigné(e), <b>{person?.full_name}</b>, reconnais avoir reçu du Département Social de l’Église {church.name} l’aide suivante :</p>
        <Facts rows={[["Nature de l’aide", aid?.description], ["Montant ou quantité", amount], ["Mode de remise", aid?.mode ? labels.mode(aid.mode) : ""], ["Date", aid?.paid_on ? fdate(aid.paid_on) : ""], ["Pièce ou reçu", aid?.receipt]]} />
        <p className="text-body-sm">Signature ou empreinte du bénéficiaire :</p>
        <Sign rows={[["Bénéficiaire", person?.full_name], ["Remis par", aid?.paid_by_name ?? ""], ["Témoin"]]} />
      </>
    ),
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={back} className={buttonClasses("secondary")}>← Retour au dossier</Link>
        <PrintButton label="Imprimer" />
      </div>
      <article className="paper mx-auto flex w-full max-w-3xl flex-col gap-4 rounded-lg border border-neutral-200 bg-white p-6 text-neutral-900 sm:p-9 print:max-w-none print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-neutral-800 pb-3">
          {church.staff?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={church.staff.logo} alt="" className="size-14 object-contain" />
          )}
          <div>
            <h1 className="text-h3 font-bold">Formulaire {form} · {FORM_NAMES[form]}</h1>
            <p className="text-body-sm">{church.name}, Département Social. Dossier n° {row.number}</p>
          </div>
        </header>
        {body[form]}
        <footer className="text-caption text-neutral-600">Document confidentiel. Imprimé le {fdate(today)}.</footer>
      </article>
    </>
  );
}

/** The written procedure for this kind of request. */
export const procedureOf = (type: string) => (MANUAL.procedures as Record<string, { title: string; aim: string; care: string; steps: { label: string; who: string; days: number | string | null }[] }>)[type];
