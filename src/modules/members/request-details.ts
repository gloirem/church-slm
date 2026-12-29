import "server-only";
import type { Json } from "@/services/supabase/types";
import type { staffContext } from "./context";
import { loadDefinitions, saveRecordDetails } from "./record-details";
import { onlyBlanks, requestDepartments } from "./request-form";
import { withWork, type WorkValues } from "./model";

type Client = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
const PERSON = ["other_names", "gender", "date_of_birth", "address", "preferred_locale", "married_on"] as const;

/**
 * Writes the form sent from the website on the record of the person accepted,
 * the same way the app's own form is saved. Somebody the church already knew
 * keeps what is on file. False when a part was refused.
 */
export async function writeRequestDetails(context: Client, requestId: string, personId: string, isNew: boolean): Promise<boolean> {
  const { supabase, organizationId } = context;
  const refused = (step: string, error: { code?: string; message?: string } | null) => {
    if (error) console.error("[membership request]", step, error.code, error.message);
    return Boolean(error);
  };
  const [request, person, member] = await Promise.all([
    supabase.from("membership_requests").select("details").eq("id", requestId).maybeSingle(),
    supabase.from("persons").select("other_names, gender, date_of_birth, address, preferred_locale, married_on, custom_fields").eq("id", personId).maybeSingle(),
    supabase.from("members").select("id, first_visit_on").eq("person_id", personId).is("archived_at", null).maybeSingle(),
  ]);
  if (request.error || person.error || !person.data) return !refused("read", request.error ?? person.error ?? { code: "42501" });
  const all = (request.data?.details ?? {}) as Record<string, string>;
  if (Object.keys(all).length === 0) return true;
  const { custom_fields, ...onFile } = person.data;
  const custom = custom_fields && typeof custom_fields === "object" && !Array.isArray(custom_fields) ? (custom_fields as Record<string, unknown>) : {};
  const details = isNew ? all : onlyBlanks(all, onFile, custom);
  let complete = true;

  // The work answers go together: an activity belongs to its situation.
  const answer = (key: "situation_pro" | "profession" | "activite") => (custom[key] as string | undefined) ?? details[key] ?? null;
  const work = { situation_pro: answer("situation_pro"), profession: answer("profession"), activite: answer("activite") } as WorkValues;
  const values = Object.fromEntries(PERSON.filter((key) => details[key]).map((key) => [key, details[key]]));
  const saved = await supabase
    .from("persons")
    .update({ ...values, custom_fields: withWork(custom, work) as Json })
    .eq("id", personId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (refused("person", saved.error ?? (saved.data ? null : { code: "42501" }))) complete = false;

  if (member.data && isNew && (details.joined_on || details.first_visit_on)) {
    const dates = await supabase.from("members").update({ ...(details.joined_on ? { joined_on: details.joined_on } : {}), ...(details.first_visit_on ? { first_visit_on: details.first_visit_on } : {}) }).eq("id", member.data.id);
    if (refused("dates", dates.error)) complete = false;
  }

  if (!isNew && details.baptized_on) {
    const { data: held } = await supabase.from("baptisms").select("id").eq("person_id", personId).is("archived_at", null).maybeSingle();
    if (held) delete details.baptized_on;
  }
  const definitions = await loadDefinitions(supabase, organizationId);
  if (refused("details", await saveRecordDetails(context, personId, details, definitions.map((row) => row.key)))) complete = false;

  const { data: places } = await supabase.from("ministry_members").select("ministry_id").eq("person_id", personId).is("left_on", null);
  for (const { id, duty } of requestDepartments(details)) {
    if ((places ?? []).some((row) => row.ministry_id === id)) continue;
    const added = await supabase.rpc("ministry_set_member", { p_ministry: id, p_person: personId, p_role: "member" });
    if (refused("department", added.error)) complete = false;
    else if (duty && refused("duty", (await supabase.rpc("ministry_member_details", { p_ministry: id, p_person: personId, p_skills: duty, p_availability: "" })).error)) complete = false;
  }
  return complete;
}
