import { useRouteContext } from "@tanstack/react-router";
import { emptyApp, type AppState, type CatalogueTitle, type Episode } from "@/lib/app-types";

export function useApp(): AppState {
  const context = useRouteContext({ from: "__root__" }) as { app?: AppState };
  return context.app ?? emptyApp;
}

export function useCatalogue() {
  const app = useApp();
  const findTitle = (id: string) => app.titles.find((title) => title.id === id);
  const episodesFor = (id: string, season = 1): Episode[] => {
    const title = findTitle(id);
    const seasonEpisodes = title?.episodes.filter((episode) => episode.season === season) ?? [];
    if (seasonEpisodes.length) return seasonEpisodes;
    return title?.episodes ?? [];
  };
  return { ...app, findTitle, episodesFor };
}

export function titleById(app: AppState, id: string): CatalogueTitle | undefined {
  return app.titles.find((title) => title.id === id);
}
