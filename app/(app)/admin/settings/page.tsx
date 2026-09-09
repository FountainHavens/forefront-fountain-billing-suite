import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import RelationshipManagersClient from "./relationship-managers-client";

export default async function SettingsPage() {
  const supabase = await createClient();

  const { data: managers } = await supabase.from("relationship_managers").select("id, name").order("name");

  return (
    <div className="theme">
      <PageHeader
        title="Settings"
        description="Relationship managers used across every receipt. Bank accounts moved to their own page."
      />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <RelationshipManagersClient managers={managers ?? []} />
        </section>
      </div>
    </div>
  );
}
