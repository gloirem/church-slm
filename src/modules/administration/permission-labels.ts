/**
 * What each permission allows, in the words of the church (French first, as in
 * SLM App v7.5), grouped by area of the menu. The database keeps the codes and
 * decides access; these words only explain them on the Rôles screen.
 */
export interface PermissionArea {
  key: string;
  fr: string;
  en: string;
  codes: Record<string, [fr: string, en: string]>;
}

export const PERMISSION_AREAS: readonly PermissionArea[] = [
  {
    key: "people", fr: "Membres et visiteurs", en: "Members and visitors",
    codes: {
      "persons.view": ["Voir les fiches des membres et visiteurs", "See member and visitor records"],
      "persons.create": ["Ajouter des membres et visiteurs", "Add members and visitors"],
      "persons.edit": ["Modifier les fiches, l’église locale et le compte lié", "Edit records, local church and linked account"],
      "persons.archive": ["Archiver et restaurer des fiches", "Archive and restore records"],
      "persons.export": ["Exporter la liste des membres", "Export the member list"],
      "consent.view": ["Voir les consentements", "See consents"],
      "consent.record": ["Enregistrer un consentement donné ou retiré", "Record a consent given or withdrawn"],
    },
  },
  {
    key: "pastoral", fr: "Suivi pastoral et entretiens", en: "Pastoral care and interviews",
    codes: {
      "care.appointments.manage": ["Mener des entretiens pastoraux et tenir son propre agenda d’entretiens", "Hold pastoral interviews and keep one’s own diary"],
      "care.reception": ["Accueillir les personnes reçues par les pasteurs : liste du jour et arrivées, sans le motif ni la fiche", "Welcome people coming to see a pastor: the day’s list and arrivals, never the reason nor the sheet"],
      "care.interviews.all": ["Lire et tenir tous les entretiens des églises couvertes (pasteur principal)", "Read and keep every interview of the churches covered (senior pastor)"],
      "care.cases.open": ["Ouvrir des dossiers pastoraux confidentiels", "Open confidential pastoral cases"],
      "care.cases.reassign": ["Confier un dossier à un autre pasteur, sans le lire", "Hand a case to another pastor without reading it"],
      "care.dashboard": ["Voir les totaux du suivi pastoral (chiffres seulement)", "See pastoral care totals (numbers only)"],
      "care.prayer.manage": ["Recevoir et suivre les demandes de prière non privées", "Receive and follow non-private prayer requests"],
      "care.rules.manage": ["Activer ou couper les rappels de suivi", "Switch follow-up reminders on and off"],
      "discipleship.manage": ["Créer des parcours de formation et nommer des mentors", "Create discipleship pathways and name mentors"],
      "groups.manage": ["Créer les cellules et nommer leurs responsables", "Create small groups and name their leaders"],
    },
  },
  {
    key: "attendance", fr: "Cultes, présences et logistique", en: "Services, attendance and facilities",
    codes: {
      "attendance.view": ["Voir les cultes et les présences", "See services and attendance"],
      "attendance.record": ["Ouvrir un culte, pointer les présences, le clôturer", "Open a service, mark attendance, close it"],
      "attendance.manage": ["Rouvrir et corriger un culte clôturé", "Reopen and correct a closed service"],
      "services.plan": ["Préparer les cultes : programme, équipes, modèles", "Plan services: programme, teams, templates"],
      "children.checkin": ["Enregistrer l’arrivée et le départ des enfants", "Check children in and out"],
      "children.care": ["Lire et noter les allergies et incidents des enfants", "Read and write children’s care notes and incidents"],
      "facilities.view": ["Voir salles, matériel et réservations", "See rooms, equipment and bookings"],
      "facilities.book": ["Demander une salle ou du matériel", "Request a room or equipment"],
      "facilities.manage": ["Gérer salles et matériel, approuver les réservations", "Manage rooms and equipment, approve bookings"],
      "tasks.manage": ["Confier et suivre des tâches", "Assign and follow tasks"],
    },
  },
  {
    key: "reading", fr: "Lecture biblique", en: "Bible reading",
    codes: {
      "reading.view": ["Voir les progrès de lecture partagés", "See shared reading progress"],
      "reading.manage": ["Créer et publier des plans de lecture", "Create and publish reading plans"],
      "reading.encourage": ["Envoyer un mot d’encouragement à un lecteur", "Send a word of encouragement"],
    },
  },
  {
    key: "planning", fr: "Agenda pastoral et prédications", en: "Pastoral planning and preaching",
    codes: {
      "planning.view": ["Voir le programme de l’année et des prédications", "See the year plan and preaching schedule"],
      "planning.manage": ["Écrire le programme de l’année, des prédications et des invités", "Write the year plan, preaching schedule and guests"],
      "planning.calendar": ["Tenir son agenda pastoral et nommer des délégués", "Keep one’s own pastoral calendar and delegates"],
      "sermons.draft": ["Rédiger ses propres prédications", "Write one’s own sermon drafts"],
    },
  },
  {
    key: "ministries", fr: "Départements, social et évangélisation", en: "Departments, social and evangelism",
    codes: {
      "ministries.view": ["Superviser tous les départements", "Oversee every department"],
      "ministries.manage": ["Créer des départements et nommer leurs responsables", "Create departments and appoint leaders"],
      "social.view": ["Lire les dossiers de l’action sociale", "Read social department cases"],
      "social.manage": ["Diriger l’action sociale : décider les aides jusqu’au seuil, contresigner, tenir le budget et les registres", "Lead the social department: decide aid up to the threshold, countersign, keep its budget and registers"],
      "social.treasury": ["Tenir le fonds social : payer les aides accordées", "Keep the social fund: pay the aid that was granted"],
      "social.approve": ["Approuver les aides au-delà du seuil", "Approve aid above the threshold"],
      "evangelism.view": ["Voir les campagnes d’évangélisation (chiffres)", "See evangelism campaigns (counts)"],
      "evangelism.manage": ["Organiser les campagnes et le suivi des réponses", "Plan campaigns and follow responses"],
      "evangelism.approve": ["Approuver les plans d’évangélisation", "Approve evangelism plans"],
    },
  },
  {
    key: "finance", fr: "Finances", en: "Finance",
    codes: {
      "finance.view": ["Voir les tableaux de bord et le journal", "See dashboards and the journal"],
      "finance.enter": ["Saisir recettes et dépenses", "Record income and expenses"],
      "finance.validate": ["Valider les saisies d’un autre", "Validate someone else’s entries"],
      "finance.giving": ["Voir et saisir les dons nominatifs, émettre les reçus", "See and record named giving, issue receipts"],
      "finance.request": ["Demander un décaissement", "Submit a disbursement request"],
      "finance.approve": ["Donner l’accord pastoral sur un décaissement", "Give the pastoral approval on a disbursement"],
      "finance.authorize": ["Autoriser ou contresigner un décaissement", "Authorize or counter-sign a disbursement"],
      "logistics.manage": ["Suivre les paiements aux fournisseurs et les envoyer aux Finances", "Follow supplier payments and send them to Finance"],
      "finance.manage": ["Gérer comptes, taux, budget, projets et imports", "Manage accounts, rates, budget, projects and imports"],
    },
  },
  {
    key: "hr", fr: "Ressources humaines", en: "Human resources",
    codes: {
      "hr.view": ["Voir les dossiers du personnel (sans salaires)", "See staff files (no pay)"],
      "hr.manage": ["Gérer dossiers, contrats, congés et formations", "Manage files, contracts, leave and training"],
      "hr.payroll": ["Voir et préparer les salaires", "See and prepare salaries"],
      "hr.approve": ["Approuver nominations et paies", "Approve appointments and payroll"],
    },
  },
  {
    key: "academy", fr: "Académie", en: "Academy",
    codes: {
      "academy.view": ["Voir étudiants, classes et résultats", "See students, classes and results"],
      "academy.manage": ["Gérer cours, étudiants, classes et inscriptions", "Manage courses, students, classes and enrolments"],
      "academy.finance": ["Gérer frais, bourses et paiements de l’Académie", "Manage Academy fees and payments"],
      "academy.certify": ["Délivrer et retirer les certificats", "Issue and revoke certificates"],
    },
  },
  {
    key: "communication", fr: "Communication et événements", en: "Communication and events",
    codes: {
      "comms.view": ["Voir les messages et leurs résultats", "See messages and delivery results"],
      "comms.send": ["Écrire des messages (avec approbation)", "Write messages (approval required)"],
      "comms.approve": ["Approuver les messages à toute l’église", "Approve church-wide messages"],
      "comms.manage": ["Gérer les modèles et réglages de communication", "Manage templates and settings"],
      "events.view": ["Voir les événements et inscriptions", "See events and registrations"],
      "events.manage": ["Organiser les événements, inscriptions et budgets", "Plan events, registrations and budgets"],
      "events.approve": ["Approuver les événements", "Approve events"],
      "events.checkin": ["Pointer les arrivées à un événement", "Check people in at an event"],
    },
  },
  {
    key: "website", fr: "Site web", en: "Website",
    codes: {
      "cms.view": ["Voir tout le contenu du site", "See all website content"],
      "cms.create": ["Rédiger des brouillons et ajouter des médias", "Write drafts and add media"],
      "cms.edit": ["Modifier tout brouillon", "Edit any draft"],
      "cms.approve": ["Approuver le contenu en relecture", "Approve content in review"],
      "cms.publish": ["Publier, menus, horaires et profil public", "Publish, menus, service times and public profile"],
      "cms.archive": ["Archiver et restaurer du contenu", "Archive and restore content"],
      "inquiries.view": ["Lire les messages reçus par le site", "Read website messages"],
      "inquiries.manage": ["Répondre aux messages reçus par le site", "Follow up website messages"],
    },
  },
  {
    key: "administration", fr: "Administration et gouvernance", en: "Administration and governance",
    codes: {
      "access.view": ["Voir qui a quel rôle (Comptes)", "See who holds which role (Accounts)"],
      "access.manage": ["Donner et retirer des rôles, inviter", "Give and withdraw roles, invite"],
      "roles.manage": ["Créer et modifier les rôles de l’église", "Create and edit the church’s roles"],
      "structure.manage": ["Ajouter et modifier les églises locales", "Add and edit local churches"],
      "organization.edit": ["Modifier le nom, la langue et le fuseau de l’église", "Edit the church name, language and time zone"],
      "settings.view": ["Lire les paramètres", "Read settings"],
      "settings.manage": ["Modifier les paramètres (liste des pasteurs…)", "Change settings (pastors list…)"],
      "data.import": ["Importer les données de SLM App 7.5", "Import data from SLM App 7.5"],
      "audit.view": ["Lire le journal des modifications", "Read the audit trail"],
      "privacy.manage": ["Traiter les demandes sur les données personnelles", "Handle personal data requests"],
      "governance.view": ["Lire les documents et réunions de direction", "Read governance documents and meetings"],
      "governance.manage": ["Tenir les documents et procès-verbaux", "Keep documents and minutes"],
      "governance.approve": ["Approuver documents et procès-verbaux", "Approve documents and minutes"],
      "direction.write": ["Écrire les notes de direction aux équipes", "Write the leadership’s notes to the teams"],
    },
  },
];

const BY_CODE = new Map(PERMISSION_AREAS.flatMap((area) => Object.entries(area.codes).map(([code, words]) => [code, { area: area.key, words }] as const)));

/** The words for one permission; the code itself when it is new and not yet described. */
export function permissionLabel(code: string, locale: string): string {
  const entry = BY_CODE.get(code);
  if (!entry) return code;
  return locale === "en" ? entry.words[1] : entry.words[0];
}

export function areaLabel(area: PermissionArea, locale: string): string {
  return locale === "en" ? area.en : area.fr;
}

/** Codes grouped by area, in menu order; codes the screen does not describe go last. */
export function groupPermissions(codes: readonly string[]): { area: PermissionArea | null; codes: string[] }[] {
  const wanted = new Set(codes);
  const groups: { area: PermissionArea | null; codes: string[] }[] = PERMISSION_AREAS.map((area) => ({ area, codes: Object.keys(area.codes).filter((code) => wanted.has(code)) }));
  const other = codes.filter((code) => !BY_CODE.has(code));
  if (other.length) groups.push({ area: null, codes: [...other].sort() });
  return groups.filter((group) => group.codes.length > 0);
}

/** A short code for a new role from its name: "Secrétariat d'accueil" → "secretariat_d_accueil". */
export function roleCode(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return base ? `c_${base}` : "c_role";
}
