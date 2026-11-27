import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminPage } from "@/components/kathayan/admin";
import { PageSkeleton } from "@/components/kathayan/shell";
import { getAdminState } from "@/lib/backend";
import { pageHead } from "@/lib/catalogue";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/admin")({
  loader: () => getAdminState(),
  head: () => pageHead("Studio workspace", "KATHAYAN editorial desk for catalogue, rights, and subscriptions."),
  component: Page,
  pendingComponent: PageSkeleton,
});

function Page() {
  const data = Route.useLoaderData();
  if (data.forbidden) {
    return (
      <section className="max-w-md mx-auto py-16 text-center">
        <h1 className="page-heading">Studio workspace</h1>
        <p className="page-intro">Sign in with a founder, editor, or reviewer account.</p>
        <Button asChild variant="cinema">
          <Link to="/login">Sign in</Link>
        </Button>
      </section>
    );
  }
  return <AdminPage data={data} />;
}
