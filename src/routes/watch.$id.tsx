import { createFileRoute, notFound } from "@tanstack/react-router";
import { PlayerPage } from "@/components/kathayan/player";
import { PageSkeleton } from "@/components/kathayan/shell";
import { pageHead } from "@/lib/catalogue";
import { titleById } from "@/lib/use-app";
import type { AppState } from "@/lib/app-types";
export const Route = createFileRoute("/watch/$id")({
  validateSearch: (search: Record<string, unknown>) => ({
    episode: Math.max(1, Math.min(50, Number(search["episode"]) || 1)),
    season: Math.max(1, Math.min(20, Number(search["season"]) || 1)),
    trailer: search["trailer"] === true || search["trailer"] === "true",
  }),
  loader: ({ params, context }) => {
    const title = titleById((context as { app: AppState }).app, params.id);
    if (!title) throw notFound();
    return title;
  },
  head: ({ loaderData }) =>
    pageHead(
      `Watch ${loaderData?.title ?? "story"}`,
      "The KATHAYAN sample cinema player. No video stream is connected.",
    ),
  component: Page,
  pendingComponent: PageSkeleton,
});
function Page() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  return <PlayerPage id={id} {...search} />;
}
