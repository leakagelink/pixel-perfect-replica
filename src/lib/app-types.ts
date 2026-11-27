import type { Title } from "@/lib/catalogue";

export type Episode = {
  id: string;
  number: number;
  season: number;
  title: string;
  synopsis: string;
  duration: number;
  image: string;
};

export type CatalogueTitle = Title & {
  synopsis: string;
  access: "free" | "premium";
  episodes: Episode[];
};

export type Note = {
  id: string;
  title: string;
  label: string;
  description: string;
  body: string;
  source: string;
  image: string;
};

export type AppState = {
  titles: CatalogueTitle[];
  flagships: CatalogueTitle[];
  heroes: { id: string; kicker: string; title: string; subtitle: string; meta: string; image: string }[];
  originals: CatalogueTitle[];
  collections: { name: string; category: string; image: string }[];
  notes: Note[];
  plans: { code: string; name: string; price: string; features: string[] }[];
  continueWatching: {
    id: string;
    title: string;
    image: string;
    episode: number;
    season: number;
    episodeTitle: string;
    minutesLeft: number;
    progress: number;
  }[];
  recommended: CatalogueTitle[];
  savedIds: string[];
  user: { id: string; email: string; name: string; role: string } | null;
  profile: { id: string; name: string; isChild: boolean } | null;
  profiles: { id: string; name: string; isChild: boolean }[];
  subscription: { code: string; name: string; premium: number; status: string } | null;
  notifications: { id: string; title: string; body: string }[];
};

export const emptyApp: AppState = {
  titles: [],
  flagships: [],
  heroes: [],
  originals: [],
  collections: [],
  notes: [],
  plans: [],
  continueWatching: [],
  recommended: [],
  savedIds: [],
  user: null,
  profile: null,
  profiles: [],
  subscription: null,
  notifications: [],
};
