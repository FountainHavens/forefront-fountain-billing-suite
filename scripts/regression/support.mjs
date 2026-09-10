import { createClient } from "@supabase/supabase-js";

export function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name} (see .env.local.example)`);
  return v;
}

/** Signs in a real account and returns a ready-to-use supabase-js client plus its session/user id. */
export async function loginClient(email, password) {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Login failed for ${email}: ${error.message}`);
  return { client, session: data.session, userId: data.user.id };
}

/** The exact cookie @supabase/ssr expects -- lets us hit Next.js route handlers as a given session. */
export function sessionCookieHeader(session) {
  const projectRef = new URL(requireEnv("NEXT_PUBLIC_SUPABASE_URL")).hostname.split(".")[0];
  const value =
    "base64-" +
    Buffer.from(
      JSON.stringify({
        access_token: session.access_token,
        token_type: session.token_type,
        expires_in: session.expires_in,
        expires_at: session.expires_at,
        refresh_token: session.refresh_token,
        user: session.user,
      })
    ).toString("base64");
  return { Cookie: `sb-${projectRef}-auth-token=${value}` };
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export class Reporter {
  constructor() {
    this.results = [];
  }

  async check(name, fn) {
    try {
      await fn();
      this.results.push({ name, ok: true });
      console.log(`  ✓ ${name}`);
    } catch (err) {
      this.results.push({ name, ok: false, detail: err.message });
      console.log(`  ✗ ${name} -- ${err.message}`);
    }
  }

  summary() {
    const failed = this.results.filter((r) => !r.ok);
    console.log(`\n${this.results.length - failed.length}/${this.results.length} checks passed.`);
    return failed.length === 0;
  }
}
