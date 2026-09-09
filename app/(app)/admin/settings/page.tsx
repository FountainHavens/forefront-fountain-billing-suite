import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import RelationshipManagersClient from "./relationship-managers-client";
import RelationshipManagerIncome from "@/components/RelationshipManagerIncome";

export default async function SettingsPage() {
  const supabase = await createClient();

  const [{ data: managers }, { data: receipts }] = await Promise.all([
    supabase.from("relationship_managers").select("id, name").order("name"),
    supabase
      .from("documents")
      .select("id, number, customer, company, amount, currency, created_at, relationship_manager_id")
      .eq("doc_type", "receipt"),
  ]);

  return (
    <div className="theme">
      <PageHeader
        title="Settings"
        description="Relationship managers used across every receipt. Bank accounts moved to their own page."
      />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <RelationshipManagersClient managers={managers ?? []} />
          <div style={{ height: 17 }} />
          <RelationshipManagerIncome managers={managers ?? []} receipts={receipts ?? []} />
        </section>
      </div>
    </div>
  );
}
