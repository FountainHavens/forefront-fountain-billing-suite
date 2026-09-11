import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";

export default function SettingsPage() {
  return (
    <div className="theme">
      <PageHeader
        title="Settings"
        description="Relationship managers moved to RM Account. Bank accounts have their own page."
      />
      <EmptyState title="Nothing here yet" description="This page is a placeholder for future settings." />
    </div>
  );
}
