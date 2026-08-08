import { createClient } from "@/lib/supabase/server";
import Masthead from "@/components/Masthead";
import NavBar from "@/components/NavBar";
import { APP_NAME } from "@/lib/billing-format";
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

  return (
    <>
      <Masthead
        title={APP_NAME}
        subtitle={`Welcome back${profile?.full_name ? ", " + profile.full_name : ""}`}
        nav={<NavBar role={isAdmin ? "admin" : "staff"} />}
      />
      {isAdmin ? <AdminDashboard supabase={supabase} /> : <StaffDashboard supabase={supabase} />}
    </>
  );
}
