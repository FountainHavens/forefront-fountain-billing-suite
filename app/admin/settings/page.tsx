import { createClient } from "@/lib/supabase/server";
import Masthead from "@/components/Masthead";
import NavBar from "@/components/NavBar";
import { APP_NAME } from "@/lib/billing-format";
import BankAccountsClient from "./bank-accounts-client";
import RelationshipManagersClient from "./relationship-managers-client";

export default async function SettingsPage() {
  const supabase = await createClient();

  const [{ data: accounts }, { data: managers }] = await Promise.all([
    supabase
      .from("bank_accounts")
      .select("id, company, bank_name, account_name, account_number, is_default")
      .order("company")
      .order("is_default", { ascending: false }),
    supabase.from("relationship_managers").select("id, name").order("name"),
  ]);

  return (
    <div className="theme">
      <Masthead title={APP_NAME} subtitle="Admin · settings" nav={<NavBar role="admin" />} />
      <div className="wrap" style={{ gridTemplateColumns: "1fr" }}>
        <section>
          <BankAccountsClient accounts={accounts ?? []} />
          <RelationshipManagersClient managers={managers ?? []} />
        </section>
      </div>
    </div>
  );
}
