import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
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

  return (
    <Suspense>
      <GenerateForm role={profile?.role === "admin" ? "admin" : "staff"} />
    </Suspense>
  );
}
