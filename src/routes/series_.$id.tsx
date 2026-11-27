import { createFileRoute, notFound } from "@tanstack/react-router";
import { DetailPage } from "@/components/kathayan/detail";
import { PageSkeleton } from "@/components/kathayan/shell";
import { pageHead } from "@/lib/catalogue";
import { titleById } from "@/lib/use-app";
import type { AppState } from "@/lib/app-types";
export const Route = createFileRoute("/series_/$id")({
  loader: ({ params, context }) => {
    const title = titleById((context as { app: AppState }).app, params.id);
    if (!title) throw notFound();
    return title;
  },
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.title ?? "Story unavailable",
      loaderData?.description ?? "This sample story was not found.",
    ),
  component: Page,
  pendingComponent: PageSkeleton,
});
function Page() {
  const { id } = Route.useParams();
  return <DetailPage key={id} id={id} series={true} />;
}
