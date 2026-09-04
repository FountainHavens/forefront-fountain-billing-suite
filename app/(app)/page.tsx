import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import StaffDashboard from "@/components/StaffDashboard";
import AdminDashboard from "@/components/AdminDashboard";

export default async function Home() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user!.id)
    .single();

  const isAdmin = profile?.role === "admin";

  const cookieStore = await cookies();
  const selected = cookieStore.get("selected_company")?.value || "all";
  const company = selected === "all" ? undefined : selected;

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Welcome back${profile?.full_name ? ", " + profile.full_name : ""}`}
      />
      {isAdmin ? (
        <AdminDashboard supabase={supabase} company={company} />
      ) : (
        <StaffDashboard supabase={supabase} company={company} />
      )}
    </>
  );
}
