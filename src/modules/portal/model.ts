/** Member portal and invitations: rules shared by the server, the proxy and the tests. No I/O here. */

/** An invitation token is 32 random bytes in base64url (43 characters). The database keeps only its SHA-256. */
const INVITATION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const isInvitationToken = (value: unknown): value is string =>
  typeof value === "string" && INVITATION_TOKEN.test(value);

/** Same default as the database (`invitations.expires_at`). */
export const INVITATION_DAYS = 7;

export const MEMBER_HOME = "/me";
export const STAFF_HOME = "/app";
export const STUDENT_HOME = "/me/academy";

/** The member app's own bottom bar. Everything else opens from one of these five. */
export const MEMBER_TABS = [
  { key: "home", href: MEMBER_HOME, icon: "home" },
  { key: "bible", href: `${MEMBER_HOME}/reading`, icon: "book" },
  { key: "events", href: `${MEMBER_HOME}/events`, icon: "calendar" },
  { key: "inbox", href: `${MEMBER_HOME}/inbox`, icon: "chat" },
  { key: "profile", href: `${MEMBER_HOME}/profile`, icon: "user" },
] as const;
export type MemberTab = (typeof MEMBER_TABS)[number]["key"];

/** Pages reached from "Moi"; the others are reached from the home screen. */
const UNDER_PROFILE = ["edit", "data", "hr", "meetings"];

/** The tab a page belongs to, and whether it is that tab's first screen (no back arrow there). */
export function memberTabOf(path: string): { tab: MemberTab; root: boolean } {
  const own = MEMBER_TABS.find((tab) => tab.href === path);
  if (own) return { tab: own.key, root: true };
  const [, , page] = path.split("/");
  if (page === "formation" || page === "reading") return { tab: "bible", root: false };
  return { tab: UNDER_PROFILE.includes(page) ? "profile" : "home", root: false };
}

/** A lesson is read full screen: the bar steps aside. */
export const isLessonPath = (path: string) => /^\/me\/academy\/(?!certificate\/|receipt\/)[^/]+\/[^/]+$/.test(path);

/** True for the member's own space (`/me` and everything below it). */
export function isMemberPath(path: string): boolean {
  return path === MEMBER_HOME || path.startsWith(`${MEMBER_HOME}/`);
}

/** Where a login lands: staff (at least one permission) in the workspace, everybody else in their own space. */
export function landingPath(permissionCount: number): string {
  return permissionCount > 0 ? STAFF_HOME : MEMBER_HOME;
}

const NEXT_PATHS: readonly string[] = [MEMBER_HOME, `${MEMBER_HOME}/edit`, `${MEMBER_HOME}/profile`, `${MEMBER_HOME}/service`, `${MEMBER_HOME}/events`, `${MEMBER_HOME}/inbox`, `${MEMBER_HOME}/reading`, `${MEMBER_HOME}/formation`, `${MEMBER_HOME}/care`, `${MEMBER_HOME}/giving`, STUDENT_HOME, `${MEMBER_HOME}/teach`, STAFF_HOME, "/reset-password"];

/** Code of an attendance session, as shown in its QR code. */
export const isCheckInCode = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

/**
 * A link in an e-mail may ask to continue somewhere after sign-in. Only these
 * paths of the application are accepted; anything else (another site, a
 * protocol-relative address, an unknown path) is ignored.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (NEXT_PATHS.includes(value)) return value;
  const [, root, token, ...deeper] = value.split("/");
  return value.startsWith("/") && root === "invitation" && deeper.length === 0 && isInvitationToken(token) ? value : null;
}

export interface HouseholdPerson {
  personId: string;
  firstName: string;
  lastName: string;
  role: string | null;
  isMe: boolean;
}

export interface FamilyLink {
  id: string;
  kind: string;
  /** False when the link was recorded on the other person's record: the kind is then read the other way round. */
  recordedOnMe: boolean;
  name: string | null;
  phone: string | null;
  emergency: boolean;
  guardian: boolean;
}
