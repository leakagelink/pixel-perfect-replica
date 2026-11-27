import { createServerFn } from "@tanstack/react-start";

type CookieModule = {
  getCookie?: (name: string) => string | undefined;
  setCookie?: (name: string, value: string, options: Record<string, unknown>) => void;
  deleteCookie?: (name: string, options?: Record<string, unknown>) => void;
  getRequestHeaders?: () => Headers;
  setResponseHeader?: (name: string, value: string) => void;
};

const SESSION = "kathayan_session";
const PROFILE = "kathayan_profile";

async function http() {
  return (await import("@tanstack/react-start/server")) as CookieModule;
}

function readCookie(mod: CookieModule, name: string) {
  if (mod.getCookie) return mod.getCookie(name);
  const raw = mod.getRequestHeaders?.().get("cookie") ?? "";
  const part = raw
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : undefined;
}

function writeCookie(mod: CookieModule, name: string, value: string, maxAge: number) {
  if (mod.setCookie) {
    mod.setCookie(name, value, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge });
    return;
  }
  mod.setResponseHeader?.(
    "set-cookie",
    `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`,
  );
}

function clearCookie(mod: CookieModule, name: string) {
  if (mod.deleteCookie) {
    mod.deleteCookie(name, { path: "/" });
    return;
  }
  writeCookie(mod, name, "", 0);
}

async function store() {
  return import("../server/store.server");
}

export const getAppState = createServerFn({ method: "GET" }).handler(async () => {
  const mod = await http();
  const db = await store();
  return db.readAppState(readCookie(mod, SESSION), readCookie(mod, PROFILE));
});

export const register = createServerFn({ method: "POST" })
  .validator((data: { email: string; password: string; name: string }) => data)
  .handler(async ({ data }) => {
    const db = await store();
    const result = db.registerAccount(data);
    if (result.ok) {
      const mod = await http();
      writeCookie(mod, SESSION, result.token, 60 * 60 * 24 * 30);
      if (result.profileId) writeCookie(mod, PROFILE, result.profileId, 60 * 60 * 24 * 30);
    }
    return { ok: result.ok, error: result.ok ? undefined : result.error };
  });

export const login = createServerFn({ method: "POST" })
  .validator((data: { email: string; password: string }) => data)
  .handler(async ({ data }) => {
    const db = await store();
    const result = db.loginAccount(data);
    if (result.ok) {
      const mod = await http();
      writeCookie(mod, SESSION, result.token, 60 * 60 * 24 * 30);
      if (result.profileId) writeCookie(mod, PROFILE, result.profileId, 60 * 60 * 24 * 30);
    }
    return { ok: result.ok, error: result.ok ? undefined : result.error };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const mod = await http();
  const db = await store();
  db.logoutAccount(readCookie(mod, SESSION));
  clearCookie(mod, SESSION);
  clearCookie(mod, PROFILE);
  return { ok: true as const };
});

export const toggleSavedTitle = createServerFn({ method: "POST" })
  .validator((data: { titleId: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.toggleWatchlist(readCookie(mod, SESSION), readCookie(mod, PROFILE), data.titleId);
  });

export const switchProfile = createServerFn({ method: "POST" })
  .validator((data: { profileId: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    writeCookie(mod, PROFILE, data.profileId, 60 * 60 * 24 * 30);
    return { ok: true as const };
  });

export const addProfile = createServerFn({ method: "POST" })
  .validator((data: { name: string; isChild: boolean }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    const result = db.createProfile(readCookie(mod, SESSION), data.name, data.isChild);
    if (result.ok) writeCookie(mod, PROFILE, result.profileId, 60 * 60 * 24 * 30);
    return result;
  });

export const choosePlan = createServerFn({ method: "POST" })
  .validator((data: { planCode: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.requestPlan(readCookie(mod, SESSION), data.planCode);
  });

export const getPlayback = createServerFn({ method: "GET" })
  .validator((data: { titleId: string; season: number; episode: number }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.playback(readCookie(mod, SESSION), data.titleId, data.season, data.episode, readCookie(mod, PROFILE));
  });

export const rememberProgress = createServerFn({ method: "POST" })
  .validator((data: { episodeId: string; positionSec: number; durationSec: number }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.saveProgress(readCookie(mod, SESSION), readCookie(mod, PROFILE), data.episodeId, data.positionSec, data.durationSec);
  });

export const getAdminState = createServerFn({ method: "GET" }).handler(async () => {
  const mod = await http();
  const db = await store();
  return db.readAdmin(readCookie(mod, SESSION));
});

export const saveCatalogueTitle = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id?: string;
      title: string;
      description: string;
      kind: "Series" | "Film" | "Documentary" | "Short";
      category: string;
      status: string;
      access: "free" | "premium";
      rightsHolder: string;
      rightsReference: string;
      rightsStatus: "pending" | "verified" | "rejected";
      streamUrl: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.saveTitle(readCookie(mod, SESSION), data);
  });

export const removeCatalogueTitle = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.archiveTitle(readCookie(mod, SESSION), data.id);
  });

export const approvePlan = createServerFn({ method: "POST" })
  .validator((data: { subscriptionId: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.grantPlan(readCookie(mod, SESSION), data.subscriptionId);
  });

export const sendStudioNote = createServerFn({ method: "POST" })
  .validator((data: { title: string; body: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.queueNotification(readCookie(mod, SESSION), data.title, data.body);
  });

export const sendSupport = createServerFn({ method: "POST" })
  .validator((data: { email: string; message: string }) => data)
  .handler(async ({ data }) => {
    const mod = await http();
    const db = await store();
    return db.createTicket(readCookie(mod, SESSION), data.email, data.message);
  });
