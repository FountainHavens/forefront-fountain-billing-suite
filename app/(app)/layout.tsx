import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { BRANDS, COMPANY_LIST } from "@/lib/billing-format";
import { setSelectedCompany } from "@/lib/actions/set-company";
import Sidebar from "@/components/Sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user!.id)
    .single();

  const role = profile?.role === "admin" ? "admin" : "staff";

  const cookieStore = await cookies();
  const currentCompany = cookieStore.get("selected_company")?.value || "all";

  const companies = COMPANY_LIST.map((id) => {
    const b = BRANDS[id];
    return { id, name: b.name, initials: b.initials, deep: b.deep, accent: b.accent };
  });

  return (
    <div className="shell">
      <Sidebar
        role={role}
        fullName={profile?.full_name || ""}
        companies={companies}
        currentCompany={currentCompany}
        onSelectCompany={setSelectedCompany}
      />
      <main className="shell-main">{children}</main>
    </div>
  );
}
