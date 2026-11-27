import { createFileRoute, notFound } from "@tanstack/react-router";
import { NoteDetailPage } from "@/components/kathayan/detail";
import { PageSkeleton } from "@/components/kathayan/shell";
import { pageHead } from "@/lib/catalogue";
import type { AppState } from "@/lib/app-types";
export const Route = createFileRoute("/notes_/$id")({
  loader: ({ params, context }) => {
    const note = (context as { app: AppState }).app.notes.find((item) => item.id === params.id);
    if (!note) throw notFound();
    return note;
  },
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.title ?? "Note unavailable",
      loaderData?.description ?? "This sample knowledge note was not found.",
    ),
  component: Page,
  pendingComponent: PageSkeleton,
});
function Page() {
  const { id } = Route.useParams();
  return <NoteDetailPage id={id} />;
}
