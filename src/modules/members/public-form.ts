import "server-only";
import { createSupabasePublicClient } from "@/services/supabase/public";
import type { FormField } from "./record-fields";

/** The empty member form for a visitor: fields, departments and local churches. No answer already given by somebody else. */
export async function loadPublicForm(slug: string, locale: string): Promise<{ fields: FormField[]; departments: { id: string; name: string }[]; branches: { id: string; name: string }[] } | null> {
  const supabase = createSupabasePublicClient();
  if (!supabase) return null;
  const [form, branches] = await Promise.all([supabase.rpc("public_member_form", { p_organization_slug: slug }), supabase.rpc("public_branches", { org_slug: slug })]);
  if (form.error || branches.error || !form.data) {
    console.error("[member form]", form.error?.code ?? branches.error?.code ?? "empty");
    return null;
  }
  const data = form.data as unknown as { fields: { key: string; type: string; label: Record<string, string>; options: unknown }[]; departments: { id: string; name: string }[] };
  return {
    fields: data.fields.map((row) => ({ key: row.key, type: row.type, label: row.label[locale] ?? row.label.fr ?? row.key, options: Array.isArray(row.options) ? row.options.filter((option): option is string => typeof option === "string") : [], answers: [] })),
    departments: data.departments,
    branches: (branches.data ?? []).map((row) => ({ id: row.id, name: row.name })),
  };
}
