/**
 * "Je me connecte en tant que…", as on SLM App 7.5's sign-in: the tile only
 * chooses the page that opens after sign-in. What the person may see and do
 * comes from the roles the database holds for them, never from the tile.
 */
export const SIGN_IN_PROFILES = [
  { key: "senior_pastor", home: "/app" },
  { key: "associate_pastor", home: "/app" },
  { key: "branch_pastor", home: "/app" },
  { key: "department_leader", home: "/app/ministries" },
  { key: "finance", home: "/app/finance" },
  { key: "secretary", home: "/app/members" },
  { key: "admin", home: "/app/admin" },
  { key: "team_member", home: "/app" },
  { key: "student", home: "/me/academy" },
  { key: "member", home: "/me" },
] as const;

export type SignInProfile = (typeof SIGN_IN_PROFILES)[number]["key"];

export function isSignInProfile(value: unknown): value is SignInProfile {
  return typeof value === "string" && SIGN_IN_PROFILES.some((profile) => profile.key === value);
}

/**
 * The page a profile opens, or null to keep the usual landing. A person
 * without any role in the workspace always goes to their own space.
 */
export function profileHome(profile: unknown, permissionCount: number): string | null {
  if (!isSignInProfile(profile)) return null;
  const home = SIGN_IN_PROFILES.find((entry) => entry.key === profile)!.home;
  if (home.startsWith("/app") && permissionCount === 0) return "/me";
  return home;
}
