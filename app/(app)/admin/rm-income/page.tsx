import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import RelationshipManagerIncome from "@/components/RelationshipManagerIncome";

export default async function RmIncomePage() {
  const supabase = await createClient();

  const [{ data: managers }, { data: receipts }] = await Promise.all([
    supabase.from("relationship_managers").select("id, name").order("name"),
    // Income is receipts only -- relationship_manager_id is only ever
    // stamped on a receipt (the moment money is collected), never on an
    // invoice, so doc_type is pinned to "receipt" here on purpose.
    supabase
      .from("documents")
      .select("id, number, customer, company, amount, currency, created_at, relationship_manager_id")
      .eq("doc_type", "receipt"),
  ]);

  return (
    <div className="theme">
      <PageHeader
        title="RM Income"
        description="Total amount collected on receipts, attributed to each relationship manager."
      />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <RelationshipManagerIncome managers={managers ?? []} receipts={receipts ?? []} />
        </section>
      </div>
    </div>
  );
}
