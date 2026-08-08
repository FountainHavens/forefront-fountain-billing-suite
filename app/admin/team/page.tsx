import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Masthead from "@/components/Masthead";
import NavBar from "@/components/NavBar";
import { APP_NAME } from "@/lib/billing-format";
import TeamMembersClient from "./team-members-client";

export default async function TeamPage() {
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: profiles }, { data: authUsers }] = await Promise.all([
    supabase.from("profiles").select("id, role, full_name").order("full_name"),
    admin.auth.admin.listUsers({ perPage: 200 }),
  ]);

  const emailById = new Map((authUsers?.users ?? []).map((u) => [u.id, u.email || ""]));
  const bannedById = new Map(
    (authUsers?.users ?? []).map((u) => [
      u.id,
      Boolean(u.banned_until) && new Date(u.banned_until as string) > new Date(),
    ])
  );

  const staff = (profiles ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    role: p.role as "staff" | "admin",
    email: emailById.get(p.id) || "",
    banned: bannedById.get(p.id) || false,
  }));

  return (
    <div className="theme">
      <Masthead title={APP_NAME} subtitle="Admin · team members" nav={<NavBar role="admin" />} />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <TeamMembersClient staff={staff} />
        </section>
      </div>
    </div>
  );
}
