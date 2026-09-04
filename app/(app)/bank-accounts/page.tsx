import { createClient } from "@/lib/supabase/server";
import PageHeader from "@/components/PageHeader";
import BankAccountsClient from "@/components/BankAccountsClient";

export default async function BankAccountsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const isAdmin = profile?.role === "admin";

  const { data: accounts } = await supabase
    .from("bank_accounts")
    .select("id, company, bank_name, account_name, account_number, is_default")
    .order("company")
    .order("is_default", { ascending: false });

  return (
    <>
      <PageHeader
        title="Bank Accounts"
        description={
          isAdmin
            ? "Manage the accounts staff can select when generating invoices."
            : "Accounts available when generating invoices."
        }
      />
      <BankAccountsClient accounts={accounts ?? []} isAdmin={isAdmin} />
    </>
  );
}
