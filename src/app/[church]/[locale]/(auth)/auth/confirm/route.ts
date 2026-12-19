import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { MEMBER_HOME, safeNextPath } from "@/modules/portal/model";
import { createSupabaseServerClient } from "@/services/supabase/server";

const TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/**
 * Landing address of the links sent by the authentication service (confirm an
 * address, choose a new password). Two forms are accepted:
 *   ?token_hash=…&type=…  e-mail templates that link straight to this site
 *                         (works when the e-mail is opened on another device);
 *   ?code=…               the service's default link (same browser only).
 * Either one opens a session, then the person continues to `next` if it is a
 * known path of the application. A link that fails goes to one explanation page.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const query = request.nextUrl.searchParams;
  const type = TYPES.find((value) => value === query.get("type")) ?? null;
  const tokenHash = query.get("token_hash");
  const code = query.get("code");

  let opened = false;
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    try {
      if (tokenHash && type) opened = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
      else if (code) opened = !(await supabase.auth.exchangeCodeForSession(code)).error;
    } catch {
      opened = false;
    }
  }

  const next = safeNextPath(query.get("next")) ?? (type === "recovery" ? "/reset-password" : MEMBER_HOME);
  redirect(localizePath(locale, opened ? next : "/auth/link-expired"));
}
