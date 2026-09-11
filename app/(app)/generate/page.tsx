import { Suspense } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { COMPANY_LIST, type Company } from "@/lib/billing-format";
import GenerateForm from "./generate-form";

export default async function GeneratePage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user!.id)
    .single();

  // Follows the sidebar's workspace company by default -- "All companies"
  // has no single company to default to, so that falls back to the first
  // one, same as always.
  const cookieStore = await cookies();
  const workspaceCompany = cookieStore.get("selected_company")?.value;
  const initialCompany = COMPANY_LIST.includes(workspaceCompany as Company)
    ? (workspaceCompany as Company)
    : COMPANY_LIST[0];

  return (
    <Suspense>
      <GenerateForm role={profile?.role === "admin" ? "admin" : "staff"} initialCompany={initialCompany} />
    </Suspense>
  );
}
