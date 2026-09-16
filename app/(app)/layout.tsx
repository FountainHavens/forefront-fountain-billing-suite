import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { BRANDS, COMPANY_LIST, type Company } from "@/lib/billing-format";
import { companyThemeVars } from "@/lib/company-theme";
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

  // Selecting a company in the sidebar switcher recolors the whole app,
  // not just /generate -- these are the same --deep/--accent/etc vars
  // every component already reads, just set once here instead of each
  // page remembering to wrap itself. "All companies" keeps the neutral
  // default from :root.
  const shellThemeVars =
    currentCompany !== "all" && COMPANY_LIST.includes(currentCompany as Company)
      ? companyThemeVars(currentCompany as Company)
      : undefined;

  return (
    <div className="shell" style={shellThemeVars}>
      <div className="company-safeguard-bar" />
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
