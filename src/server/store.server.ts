import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  allTitles,
  collections,
  episodesFor,
  flagships,
  heroes,
  images,
  notes,
  originals,
  plans,
  type Title,
} from "@/lib/catalogue";

export type EpisodeRow = {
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
  episodes: EpisodeRow[];
};

export type AppUser = { id: string; email: string; name: string; role: Role };
export type Role = "founder" | "editor" | "reviewer" | "member";
type Status = "draft" | "in_review" | "scheduled" | "published" | "archived";
type Rights = "pending" | "verified" | "rejected";

const STATUS_LABEL: Record<Status, string> = {
  draft: "Draft",
  in_review: "In review",
  scheduled: "Scheduled",
  published: "Published",
  archived: "Archived",
};

let database: DatabaseSync | null = null;

function databaseFile() {
  return process.env.KATHAYAN_DB ?? path.join(process.cwd(), "data", "kathayan.db");
}

export function closeDb() {
  database?.close();
  database = null;
}

export function getDb() {
  if (database) return database;
  const file = databaseFile();
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  seed(db);
  database = db;
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      is_child INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plans (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price_label TEXT NOT NULL,
      features_json TEXT NOT NULL,
      max_profiles INTEGER NOT NULL,
      max_screens INTEGER NOT NULL,
      premium INTEGER NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL,
      source TEXT NOT NULL,
      external_ref TEXT,
      starts_at TEXT,
      ends_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS titles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      synopsis TEXT NOT NULL,
      image TEXT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT NOT NULL,
      year INTEGER NOT NULL,
      duration_label TEXT NOT NULL,
      seasons INTEGER NOT NULL,
      access TEXT NOT NULL,
      status TEXT NOT NULL,
      publish_at TEXT,
      rights_holder TEXT NOT NULL DEFAULT '',
      rights_reference TEXT NOT NULL DEFAULT '',
      rights_status TEXT NOT NULL DEFAULT 'pending',
      flagship INTEGER NOT NULL DEFAULT 0,
      flagship_order INTEGER,
      is_original INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS episodes (
      id TEXT PRIMARY KEY,
      title_id TEXT NOT NULL,
      season INTEGER NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      synopsis TEXT NOT NULL,
      duration_sec INTEGER NOT NULL,
      image TEXT NOT NULL,
      stream_url TEXT,
      audio_languages TEXT NOT NULL,
      subtitle_vtt_en TEXT,
      subtitle_vtt_hi TEXT
    );
    CREATE TABLE IF NOT EXISTS heroes (
      id TEXT PRIMARY KEY,
      title_id TEXT NOT NULL,
      kicker TEXT NOT NULL,
      headline TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      meta TEXT NOT NULL,
      image TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      image TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      label TEXT NOT NULL,
      description TEXT NOT NULL,
      body TEXT NOT NULL,
      source TEXT NOT NULL,
      image TEXT NOT NULL,
      related_title_id TEXT,
      status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS watchlist (
      profile_id TEXT NOT NULL,
      title_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, title_id)
    );
    CREATE TABLE IF NOT EXISTS progress (
      profile_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      position_sec INTEGER NOT NULL,
      duration_sec INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, episode_id)
    );
    CREATE TABLE IF NOT EXISTS playback_events (
      id TEXT PRIMARY KEY,
      profile_id TEXT,
      title_id TEXT NOT NULL,
      episode_id TEXT,
      event TEXT NOT NULL,
      position_sec INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS billing_receipts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      product_id TEXT NOT NULL,
      purchase_token TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function now() {
  return new Date().toISOString();
}

function id() {
  return randomBytes(12).toString("hex");
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 32);
  const previous = Buffer.from(hash, "hex");
  if (next.length !== previous.length) return false;
  return timingSafeEqual(next, previous);
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function audit(db: DatabaseSync, actorId: string | null, action: string, entity: string, entityId: string | null, detail: string) {
  db.prepare(
    "INSERT INTO audit_log (id, actor_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(id(), actorId, action, entity, entityId, detail, now());
}

const SYNOPSES: Record<string, string> = {
  nalanda:
    "Journey through the courtyards of Nalanda, where scholars gathered from across Asia. Explore the architecture, ideas, and enduring legacy of one of the ancient world’s great centres of learning.",
  bharat:
    "Trace the making of a civilisation through its landscapes, people, and ideas. From early settlements to kingdoms and crossroads, BHARAT examines the forces that shaped the subcontinent.",
};

function vtt(language: "en" | "hi", title: string) {
  const line =
    language === "hi" ? "ज्ञान की यात्रा जारी है।" : `The journey of knowledge continues. ${title}`;
  return `WEBVTT\n\n00:00:01.000 --> 00:00:06.000\n${line}\n`;
}

function seed(db: DatabaseSync) {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (existing.n > 0) return;
  const email = (process.env.SEED_FOUNDER_EMAIL ?? "founder@kathayan.in").toLowerCase();
  const provided = process.env.SEED_FOUNDER_PASSWORD;
  const password = provided && provided.length >= 8 ? provided : randomBytes(9).toString("base64url");
  const userId = id();
  const created = now();
  db.exec("BEGIN");
  try {
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'founder', ?)",
    ).run(userId, email, "Founder", hashPassword(password), created);
    db.prepare(
      "INSERT INTO profiles (id, user_id, name, is_child, created_at) VALUES (?, ?, 'Founder', 0, ?)",
    ).run(id(), userId, created);
    plans.forEach((plan, index) => {
      const code = plan.name.toLowerCase();
      db.prepare(
        `INSERT INTO plans (code, name, price_label, features_json, max_profiles, max_screens, premium, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        code,
        plan.name,
        plan.price,
        JSON.stringify(plan.features),
        code === "family" ? 3 : code === "institutional" ? 25 : 1,
        code === "family" ? 3 : code === "institutional" ? 10 : 1,
        code === "free" ? 0 : 1,
        index,
      );
    });
    db.prepare(
      `INSERT INTO subscriptions (id, user_id, plan_code, status, source, external_ref, starts_at, ends_at, created_at)
       VALUES (?, ?, 'premium', 'active', 'comp', NULL, ?, NULL, ?)`,
    ).run(id(), userId, created, created);
    const originalIds = new Set(originals.map((item) => item.id));
    const flagshipOrder = new Map(flagships.map((item, index) => [item.id, index]));
    for (const title of allTitles) {
      const seasons = Math.max(title.seasons, 1);
      db.prepare(
        `INSERT INTO titles (
          id, title, description, synopsis, image, kind, category, year, duration_label, seasons, access, status,
          publish_at, rights_holder, rights_reference, rights_status, flagship, flagship_order, is_original, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', NULL, ?, ?, 'verified', ?, ?, ?, ?, ?)`,
      ).run(
        title.id,
        title.title,
        title.description,
        SYNOPSES[title.id] ?? `${title.description} A documentary journey through the places, people, and ideas that give this story its meaning.`,
        title.image,
        title.kind,
        title.category,
        title.year,
        title.duration,
        title.seasons,
        title.kind === "Short" || title.id === "ancient-bharat" ? "free" : "premium",
        "Vermaverse (OPC) Private Limited",
        "Seed catalogue. Replace with the rights file before commercial release.",
        flagshipOrder.has(title.id) ? 1 : 0,
        flagshipOrder.get(title.id) ?? null,
        originalIds.has(title.id) ? 1 : 0,
        created,
        created,
      );
      for (let season = 1; season <= seasons; season += 1) {
        const generated =
          title.seasons > 0
            ? episodesFor(title.id, season)
            : [
                {
                  number: 1,
                  title: title.title,
                  duration: Number.parseInt(title.duration, 10) || 42,
                  image: title.image,
                  synopsis: title.description,
                  season,
                },
              ];
        for (const episode of generated) {
          db.prepare(
            `INSERT INTO episodes (
              id, title_id, season, number, title, synopsis, duration_sec, image, stream_url, audio_languages, subtitle_vtt_en, subtitle_vtt_hi
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
          ).run(
            `${title.id}-s${season}e${episode.number}`,
            title.id,
            season,
            episode.number,
            episode.title,
            episode.synopsis,
            episode.duration * 60,
            episode.image,
            JSON.stringify(["Hindi"]),
            vtt("en", episode.title),
            vtt("hi", episode.title),
          );
        }
      }
    }
    db.prepare(
      `INSERT INTO titles (
        id, title, description, synopsis, image, kind, category, year, duration_label, seasons, access, status,
        publish_at, rights_holder, rights_reference, rights_status, flagship, flagship_order, is_original, created_at, updated_at
      ) VALUES ('monsoon-field-notes', 'Monsoon Field Notes', 'A tape still in review', 'Awaiting rights verification before it can be published.', ?, 'Documentary', 'Nature', 2026, '36 min', 0, 'premium', 'in_review', NULL, '', '', 'pending', 0, NULL, 0, ?, ?)`,
    ).run(images.himalaya, created, created);
    heroes.forEach((hero, index) => {
      db.prepare(
        "INSERT INTO heroes (id, title_id, kicker, headline, subtitle, meta, image, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(id(), hero.id, hero.kicker, hero.title, hero.subtitle, hero.meta, hero.image, index);
    });
    collections.forEach((collection, index) => {
      db.prepare(
        "INSERT INTO collections (id, name, category, image, sort_order) VALUES (?, ?, ?, ?, ?)",
      ).run(id(), collection.name, collection.category, collection.image, index);
    });
    for (const note of notes) {
      db.prepare(
        `INSERT INTO notes (id, title, label, description, body, source, image, related_title_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'nalanda', 'published')`,
      ).run(note.id, note.title, note.label, note.description, note.body, note.source, note.image);
    }
    audit(db, userId, "seed", "catalogue", null, "Initial KATHAYAN catalogue seeded.");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  if (!provided) {
    const accessFile = path.join(path.dirname(databaseFile()), "local-access.txt");
    writeFileSync(accessFile, `email: ${email}\npassword: ${password}\n`, { encoding: "utf8" });
  }
}

type TitleRecord = {
  id: string;
  title: string;
  description: string;
  synopsis: string;
  image: string;
  kind: Title["kind"];
  category: string;
  year: number;
  duration_label: string;
  seasons: number;
  access: "free" | "premium";
  status: Status;
  rights_holder: string;
  rights_reference: string;
  rights_status: Rights;
  flagship: number;
  flagship_order: number | null;
  is_original: number;
};

function publishedTitles(db: DatabaseSync, child: boolean) {
  const rows = db
    .prepare(
      `SELECT * FROM titles WHERE status = 'published' AND (publish_at IS NULL OR publish_at <= ?)
       ${child ? "AND access = 'free'" : ""}
       ORDER BY title`,
    )
    .all(now()) as TitleRecord[];
  return rows.map((row) => toTitle(db, row));
}

function toTitle(db: DatabaseSync, row: TitleRecord): CatalogueTitle {
  const episodes = db
    .prepare(
      "SELECT id, number, season, title, synopsis, duration_sec, image FROM episodes WHERE title_id = ? ORDER BY season, number",
    )
    .all(row.id) as {
    id: string;
    number: number;
    season: number;
    title: string;
    synopsis: string;
    duration_sec: number;
    image: string;
  }[];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    synopsis: row.synopsis,
    image: row.image,
    kind: row.kind,
    category: row.category,
    year: row.year,
    duration: row.duration_label,
    seasons: row.seasons,
    access: row.access,
    episodes: episodes.map((episode) => ({
      id: episode.id,
      number: episode.number,
      season: episode.season,
      title: episode.title,
      synopsis: episode.synopsis,
      duration: Math.round(episode.duration_sec / 60),
      image: episode.image,
    })),
  };
}

function userFromToken(db: DatabaseSync, token: string | undefined) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT users.id, users.email, users.name, users.role FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
    )
    .get(tokenHash(token), now()) as AppUser | undefined;
  return row ?? null;
}

function activePlan(db: DatabaseSync, userId: string) {
  return (
    (db
      .prepare(
        `SELECT plans.code, plans.name, plans.premium, subscriptions.status FROM subscriptions
         JOIN plans ON plans.code = subscriptions.plan_code
         WHERE subscriptions.user_id = ? AND subscriptions.status = 'active'
           AND (subscriptions.ends_at IS NULL OR subscriptions.ends_at > ?)
         ORDER BY subscriptions.created_at DESC LIMIT 1`,
      )
      .get(userId, now()) as { code: string; name: string; premium: number; status: string } | undefined) ??
    null
  );
}

export function readAppState(sessionToken?: string, profileCookie?: string) {
  const db = getDb();
  const user = userFromToken(db, sessionToken);
  const profiles = user
    ? (db.prepare("SELECT id, name, is_child FROM profiles WHERE user_id = ? ORDER BY created_at").all(user.id) as {
        id: string;
        name: string;
        is_child: number;
      }[])
    : [];
  const profile = profiles.find((item) => item.id === profileCookie) ?? profiles[0] ?? null;
  const child = profile?.is_child === 1;
  const titles = publishedTitles(db, child);
  const savedIds = profile
    ? (db.prepare("SELECT title_id FROM watchlist WHERE profile_id = ?").all(profile.id) as { title_id: string }[]).map(
        (row) => row.title_id,
      )
    : [];
  const continueWatching = profile
    ? (db
        .prepare(
          `SELECT progress.position_sec, progress.duration_sec, episodes.number AS episode, episodes.season,
                  episodes.title AS episode_title, titles.id, titles.title, titles.image
           FROM progress
           JOIN episodes ON episodes.id = progress.episode_id
           JOIN titles ON titles.id = episodes.title_id
           WHERE progress.profile_id = ? AND titles.status = 'published'
             AND progress.position_sec > 0 AND progress.position_sec < progress.duration_sec - 5
           ORDER BY progress.updated_at DESC LIMIT 8`,
        )
        .all(profile.id) as {
        position_sec: number;
        duration_sec: number;
        episode: number;
        season: number;
        episode_title: string;
        id: string;
        title: string;
        image: string;
      }[])
    : [];
  const historyCategories = profile
    ? (db
        .prepare(
          `SELECT DISTINCT titles.category FROM progress
           JOIN episodes ON episodes.id = progress.episode_id
           JOIN titles ON titles.id = episodes.title_id
           WHERE progress.profile_id = ?`,
        )
        .all(profile.id) as { category: string }[])
    : [];
  const recommendedPool = historyCategories.length
    ? titles.filter((title) => historyCategories.some((item) => item.category === title.category) && title.kind !== "Short")
    : titles.filter((title) => flagships.some((flagship) => flagship.id === title.id));
  const planRows = db.prepare("SELECT code, name, price_label, features_json FROM plans ORDER BY sort_order").all() as {
    code: string;
    name: string;
    price_label: string;
    features_json: string;
  }[];
  return {
    titles,
    flagships: titles
      .filter((title) => flagships.some((item) => item.id === title.id))
      .sort((a, b) => flagships.findIndex((item) => item.id === a.id) - flagships.findIndex((item) => item.id === b.id)),
    heroes: db.prepare("SELECT title_id AS id, kicker, headline AS title, subtitle, meta, image FROM heroes ORDER BY sort_order").all() as {
      id: string;
      kicker: string;
      title: string;
      subtitle: string;
      meta: string;
      image: string;
    }[],
    originals: titles.filter((title) => originals.some((item) => item.id === title.id)),
    collections: db.prepare("SELECT name, category, image FROM collections ORDER BY sort_order").all(),
    notes: db
      .prepare(
        "SELECT id, title, label, description, body, source, image FROM notes WHERE status = 'published' ORDER BY title",
      )
      .all(),
    plans: planRows.map((plan) => ({
      code: plan.code,
      name: plan.name,
      price: plan.price_label,
      features: JSON.parse(plan.features_json) as string[],
    })),
    continueWatching: continueWatching.map((item) => ({
      id: item.id,
      title: item.title,
      image: item.image,
      episode: item.episode,
      season: item.season,
      episodeTitle: item.episode_title,
      minutesLeft: Math.max(1, Math.round((item.duration_sec - item.position_sec) / 60)),
      progress: Math.round((item.position_sec / item.duration_sec) * 100),
    })),
    recommended: recommendedPool.slice(0, 6),
    savedIds,
    user,
    profile: profile ? { id: profile.id, name: profile.name, isChild: profile.is_child === 1 } : null,
    profiles: profiles.map((item) => ({ id: item.id, name: item.name, isChild: item.is_child === 1 })),
    subscription: user ? activePlan(db, user.id) : null,
    notifications: db
      .prepare("SELECT id, title, body FROM notifications WHERE status = 'queued' ORDER BY created_at DESC LIMIT 5")
      .all() as { id: string; title: string; body: string }[],
  };
}

const loginAttempts = new Map<string, { count: number; reset: number }>();

export function registerAccount(input: { email?: string; password?: string; name?: string }) {
  const email = input.email?.trim().toLowerCase() ?? "";
  const name = input.name?.trim() ?? "";
  const password = input.password ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false as const, error: "Enter a valid email." };
  if (name.length < 2) return { ok: false as const, error: "Enter the profile name." };
  if (password.length < 8) return { ok: false as const, error: "Use at least 8 characters." };
  const db = getDb();
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    return { ok: false as const, error: "An account with this email already exists." };
  }
  const userId = id();
  const profileId = id();
  const created = now();
  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'member', ?)").run(
      userId,
      email,
      name,
      hashPassword(password),
      created,
    );
    db.prepare("INSERT INTO profiles (id, user_id, name, is_child, created_at) VALUES (?, ?, ?, 0, ?)").run(
      profileId,
      userId,
      name,
      created,
    );
    db.prepare(
      "INSERT INTO subscriptions (id, user_id, plan_code, status, source, external_ref, starts_at, ends_at, created_at) VALUES (?, ?, 'free', 'active', 'signup', NULL, ?, NULL, ?)",
    ).run(id(), userId, created, created);
    audit(db, userId, "register", "user", userId, email);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { ok: true as const, ...createSession(userId), profileId };
}

export function loginAccount(input: { email?: string; password?: string }) {
  const email = input.email?.trim().toLowerCase() ?? "";
  const password = input.password ?? "";
  const attempt = loginAttempts.get(email);
  if (attempt && attempt.reset > Date.now() && attempt.count >= 8) {
    return { ok: false as const, error: "Too many attempts. Wait a few minutes." };
  }
  const db = getDb();
  const row = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
    | { id: string; password_hash: string }
    | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    const current = loginAttempts.get(email);
    loginAttempts.set(email, {
      count: current && current.reset > Date.now() ? current.count + 1 : 1,
      reset: current && current.reset > Date.now() ? current.reset : Date.now() + 10 * 60 * 1000,
    });
    audit(db, null, "login_failed", "user", null, email);
    return { ok: false as const, error: "Email or password is incorrect." };
  }
  loginAttempts.delete(email);
  audit(db, row.id, "login", "user", row.id, email);
  const profile = db.prepare("SELECT id FROM profiles WHERE user_id = ? ORDER BY created_at LIMIT 1").get(row.id) as
    | { id: string }
    | undefined;
  return { ok: true as const, ...createSession(row.id), profileId: profile?.id ?? "" };
}

function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  getDb().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash(token), userId, expires);
  return { token };
}

export function logoutAccount(token?: string) {
  if (!token) return { ok: true as const };
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token));
  return { ok: true as const };
}

export function toggleWatchlist(token: string | undefined, profileId: string | undefined, titleId: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || !profileId) return { ok: false as const, error: "auth" as const };
  const owns = db.prepare("SELECT id FROM profiles WHERE id = ? AND user_id = ?").get(profileId, user.id);
  if (!owns) return { ok: false as const, error: "auth" as const };
  const existing = db.prepare("SELECT title_id FROM watchlist WHERE profile_id = ? AND title_id = ?").get(profileId, titleId);
  if (existing) db.prepare("DELETE FROM watchlist WHERE profile_id = ? AND title_id = ?").run(profileId, titleId);
  else db.prepare("INSERT INTO watchlist (profile_id, title_id, created_at) VALUES (?, ?, ?)").run(profileId, titleId, now());
  return { ok: true as const, saved: !existing };
}

export function createProfile(token: string | undefined, name: string, isChild: boolean) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user) return { ok: false as const, error: "Sign in to add a profile." };
  const clean = name.trim();
  if (clean.length < 2) return { ok: false as const, error: "Enter a profile name." };
  const plan = activePlan(db, user.id);
  const max = plan
    ? ((db.prepare("SELECT max_profiles FROM plans WHERE code = ?").get(plan.code) as { max_profiles: number }).max_profiles)
    : 1;
  const count = (db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE user_id = ?").get(user.id) as { n: number }).n;
  if (count >= max) return { ok: false as const, error: "This plan has no free profile slots." };
  const profileId = id();
  db.prepare("INSERT INTO profiles (id, user_id, name, is_child, created_at) VALUES (?, ?, ?, ?, ?)").run(
    profileId,
    user.id,
    clean,
    isChild ? 1 : 0,
    now(),
  );
  return { ok: true as const, profileId };
}

export function requestPlan(token: string | undefined, planCode: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user) return { ok: false as const, error: "Sign in before choosing a plan." };
  const plan = db.prepare("SELECT code, name, premium FROM plans WHERE code = ?").get(planCode) as
    | { code: string; name: string; premium: number }
    | undefined;
  if (!plan) return { ok: false as const, error: "Unknown plan." };
  const created = now();
  if (plan.code === "free") {
    db.prepare("UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'").run(user.id);
    db.prepare(
      "INSERT INTO subscriptions (id, user_id, plan_code, status, source, external_ref, starts_at, ends_at, created_at) VALUES (?, ?, 'free', 'active', 'request', NULL, ?, NULL, ?)",
    ).run(id(), user.id, created, created);
    audit(db, user.id, "plan_free", "subscription", user.id, "Free plan activated.");
    return { ok: true as const, status: "active", message: "Free catalogue is active on this account." };
  }
  db.prepare(
    "INSERT INTO subscriptions (id, user_id, plan_code, status, source, external_ref, starts_at, ends_at, created_at) VALUES (?, ?, ?, 'pending', 'request', NULL, NULL, NULL, ?)",
  ).run(id(), user.id, plan.code, created);
  audit(db, user.id, "plan_requested", "subscription", user.id, plan.name);
  const message =
    plan.code === "institutional"
      ? "Institutional access is pending review by the founder desk. Premium playback stays locked until it is approved."
      : "The request is saved. Premium playback stays locked until the studio verifies payment. Google Play is not connected on this server, so nothing has been charged.";
  return { ok: true as const, status: "pending", message };
}

export function submitGoogleReceipt(token: string | undefined, productId: string, purchaseToken: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user) return { ok: false as const, error: "Sign in before sending a receipt." };
  if (!productId || !purchaseToken) return { ok: false as const, error: "Product and purchase token are required." };
  const configured = Boolean(process.env.GOOGLE_PLAY_PACKAGE_NAME && process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  const status = configured ? "pending" : "not_configured";
  db.prepare(
    "INSERT INTO billing_receipts (id, user_id, platform, product_id, purchase_token, status, created_at) VALUES (?, ?, 'google_play', ?, ?, ?, ?)",
  ).run(id(), user.id, productId, purchaseToken, status, now());
  audit(db, user.id, "billing_receipt", "billing", productId, status);
  return {
    ok: true as const,
    status,
    message: configured
      ? "Receipt stored. Entitlement stays inactive until Play verification succeeds."
      : "Google Play credentials are not configured. The receipt is stored and premium access was not granted.",
  };
}

export function playback(token: string | undefined, titleId: string, season: number, episodeNumber: number, profileId?: string) {
  const db = getDb();
  const title = db.prepare("SELECT * FROM titles WHERE id = ?").get(titleId) as TitleRecord | undefined;
  if (!title || title.status !== "published") return { allowed: false as const, reason: "missing" as const };
  const episode = db
    .prepare("SELECT * FROM episodes WHERE title_id = ? AND season = ? AND number = ?")
    .get(titleId, season, episodeNumber) as
    | {
        id: string;
        title: string;
        synopsis: string;
        duration_sec: number;
        image: string;
        stream_url: string | null;
        audio_languages: string;
        subtitle_vtt_en: string | null;
        subtitle_vtt_hi: string | null;
        number: number;
        season: number;
      }
    | undefined;
  if (!episode) return { allowed: false as const, reason: "missing" as const };
  const user = userFromToken(db, token);
  const premium = user ? activePlan(db, user.id)?.premium === 1 : false;
  if (title.access === "premium" && !premium) {
    return { allowed: false as const, reason: user ? ("premium" as const) : ("auth" as const) };
  }
  const progress = profileId
    ? (db.prepare("SELECT position_sec FROM progress WHERE profile_id = ? AND episode_id = ?").get(profileId, episode.id) as
        | { position_sec: number }
        | undefined)
    : undefined;
  if (profileId) {
    db.prepare(
      "INSERT INTO playback_events (id, profile_id, title_id, episode_id, event, position_sec, created_at) VALUES (?, ?, ?, ?, 'play', ?, ?)",
    ).run(id(), profileId, titleId, episode.id, progress?.position_sec ?? 0, now());
  }
  return {
    allowed: true as const,
    reason: episode.stream_url ? ("ready" as const) : ("no_master" as const),
    episodeId: episode.id,
    title: title.title,
    episodeTitle: episode.title,
    synopsis: episode.synopsis,
    image: episode.image,
    durationSec: episode.duration_sec,
    resumeAt: progress?.position_sec ?? 0,
    streamUrl: episode.stream_url,
    audio: JSON.parse(episode.audio_languages) as string[],
    subtitles: { en: episode.subtitle_vtt_en, hi: episode.subtitle_vtt_hi },
  };
}

export function saveProgress(token: string | undefined, profileId: string | undefined, episodeId: string, positionSec: number, durationSec: number) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || !profileId) return { ok: false as const, error: "auth" as const };
  const owns = db.prepare("SELECT id FROM profiles WHERE id = ? AND user_id = ?").get(profileId, user.id);
  if (!owns) return { ok: false as const, error: "auth" as const };
  db.prepare(
    `INSERT INTO progress (profile_id, episode_id, position_sec, duration_sec, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(profile_id, episode_id) DO UPDATE SET position_sec = excluded.position_sec, duration_sec = excluded.duration_sec, updated_at = excluded.updated_at`,
  ).run(profileId, episodeId, Math.max(0, Math.floor(positionSec)), Math.max(1, Math.floor(durationSec)), now());
  return { ok: true as const };
}

function staff(user: AppUser | null) {
  return user && (user.role === "founder" || user.role === "editor" || user.role === "reviewer");
}

export function readAdmin(token?: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || !staff(user)) return { forbidden: true as const };
  const rows = db.prepare("SELECT * FROM titles WHERE status != 'archived' ORDER BY updated_at DESC").all() as TitleRecord[];
  const users = db.prepare("SELECT id, name, email, role FROM users ORDER BY created_at").all() as AppUser[];
  return {
    forbidden: false as const,
    viewer: user,
    titles: rows.map((row) => ({
      ...toTitle(db, row),
      status: STATUS_LABEL[row.status],
      statusCode: row.status,
      rightsHolder: row.rights_holder,
      rightsReference: row.rights_reference,
      rightsStatus: row.rights_status,
    })),
    notes: db.prepare("SELECT id, title, label, description, body, source FROM notes ORDER BY title").all(),
    users: users.map((account) => ({
      ...account,
      plan: activePlan(db, account.id)?.name ?? "None",
    })),
    receipts: db
      .prepare(
        "SELECT billing_receipts.id, users.email, billing_receipts.product_id, billing_receipts.status, billing_receipts.created_at FROM billing_receipts JOIN users ON users.id = billing_receipts.user_id ORDER BY billing_receipts.created_at DESC LIMIT 20",
      )
      .all(),
    tickets: db.prepare("SELECT id, email, message, status, created_at FROM support_tickets ORDER BY created_at DESC LIMIT 20").all(),
    audit: db
      .prepare("SELECT id, action, entity, detail, created_at FROM audit_log ORDER BY created_at DESC LIMIT 30")
      .all(),
    pendingPlans: db
      .prepare(
        `SELECT subscriptions.id, users.email, plans.name AS plan FROM subscriptions
         JOIN users ON users.id = subscriptions.user_id
         JOIN plans ON plans.code = subscriptions.plan_code
         WHERE subscriptions.status = 'pending' ORDER BY subscriptions.created_at DESC`,
      )
      .all() as { id: string; email: string; plan: string }[],
  };
}

const LABEL_STATUS: Record<string, Status> = {
  Draft: "draft",
  "In review": "in_review",
  Published: "published",
  Scheduled: "scheduled",
  draft: "draft",
  in_review: "in_review",
  published: "published",
  scheduled: "scheduled",
};

export function saveTitle(
  token: string | undefined,
  input: {
    id?: string;
    title?: string;
    description?: string;
    kind?: Title["kind"];
    category?: string;
    status?: string;
    access?: "free" | "premium";
    rightsHolder?: string;
    rightsReference?: string;
    rightsStatus?: Rights;
    streamUrl?: string;
  },
) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!staff(user) || !user) return { ok: false as const, error: "Only the editorial desk can change the catalogue." };
  const title = input.title?.trim() ?? "";
  if (title.length < 2) return { ok: false as const, error: "Enter a title." };
  const status = LABEL_STATUS[input.status ?? "Draft"] ?? "draft";
  const rights = input.rightsStatus ?? "pending";
  if (status === "published" && rights !== "verified" && user.role !== "founder") {
    return { ok: false as const, error: "Publishing needs verified rights, or a founder override." };
  }
  if (status === "published" && user.role === "editor") {
    return { ok: false as const, error: "An editor can submit for review. A reviewer or founder publishes." };
  }
  const created = now();
  const existingId = input.id;
  if (!existingId) {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "title";
    const titleId = db.prepare("SELECT id FROM titles WHERE id = ?").get(slug) ? `${slug}-${id().slice(0, 4)}` : slug;
    db.prepare(
      `INSERT INTO titles (
        id, title, description, synopsis, image, kind, category, year, duration_label, seasons, access, status,
        publish_at, rights_holder, rights_reference, rights_status, flagship, flagship_order, is_original, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 2026, '1 episode', 0, ?, ?, NULL, ?, ?, ?, 0, NULL, 0, ?, ?)`,
    ).run(
      titleId,
      title,
      input.description?.trim() || title,
      input.description?.trim() || title,
      images.nalanda,
      input.kind ?? "Documentary",
      input.category ?? "History",
      input.access ?? "premium",
      status,
      input.rightsHolder?.trim() ?? "",
      input.rightsReference?.trim() ?? "",
      rights,
      created,
      created,
    );
    db.prepare(
      `INSERT INTO episodes (id, title_id, season, number, title, synopsis, duration_sec, image, stream_url, audio_languages, subtitle_vtt_en, subtitle_vtt_hi)
       VALUES (?, ?, 1, 1, ?, ?, 2400, ?, ?, '["Hindi"]', ?, ?)`,
    ).run(
      `${titleId}-s1e1`,
      titleId,
      title,
      input.description?.trim() || title,
      images.nalanda,
      input.streamUrl?.trim() || null,
      vtt("en", title),
      vtt("hi", title),
    );
    audit(db, user.id, "create_title", "title", titleId, status);
    return { ok: true as const, id: titleId };
  }
  const current = db.prepare("SELECT id FROM titles WHERE id = ?").get(existingId);
  if (!current) return { ok: false as const, error: "Title not found." };
  db.prepare(
    `UPDATE titles SET title = ?, description = ?, synopsis = ?, kind = ?, category = ?, access = ?, status = ?,
      rights_holder = ?, rights_reference = ?, rights_status = ?, updated_at = ? WHERE id = ?`,
  ).run(
    title,
    input.description?.trim() || title,
    input.description?.trim() || title,
    input.kind ?? "Documentary",
    input.category ?? "History",
    input.access ?? "premium",
    status,
    input.rightsHolder?.trim() ?? "",
    input.rightsReference?.trim() ?? "",
    rights,
    created,
    existingId,
  );
  if (input.streamUrl !== undefined) {
    db.prepare("UPDATE episodes SET stream_url = ? WHERE title_id = ?").run(input.streamUrl.trim() || null, existingId);
  }
  audit(
    db,
    user.id,
    "update_title",
    "title",
    existingId,
    status === "published" && rights !== "verified" ? "Founder published without verified rights." : status,
  );
  return { ok: true as const, id: existingId };
}

export function archiveTitle(token: string | undefined, titleId: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || (user.role !== "founder" && user.role !== "editor")) {
    return { ok: false as const, error: "You cannot archive this title." };
  }
  db.prepare("UPDATE titles SET status = 'archived', updated_at = ? WHERE id = ?").run(now(), titleId);
  audit(db, user.id, "archive_title", "title", titleId, "Removed from the public catalogue.");
  return { ok: true as const };
}

export function grantPlan(token: string | undefined, subscriptionId: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || user.role !== "founder") return { ok: false as const, error: "Only the founder can grant a plan." };
  const pending = db.prepare("SELECT id, user_id, plan_code FROM subscriptions WHERE id = ? AND status = 'pending'").get(subscriptionId) as
    | { id: string; user_id: string; plan_code: string }
    | undefined;
  if (!pending) return { ok: false as const, error: "No pending request." };
  const created = now();
  db.prepare("UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'").run(pending.user_id);
  db.prepare("UPDATE subscriptions SET status = 'active', source = 'comp', starts_at = ? WHERE id = ?").run(created, pending.id);
  audit(db, user.id, "grant_plan", "subscription", pending.id, pending.plan_code);
  return { ok: true as const };
}

export function queueNotification(token: string | undefined, title: string, body: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  if (!user || user.role !== "founder") return { ok: false as const, error: "Only the founder can queue a notification." };
  if (title.trim().length < 2 || body.trim().length < 2) return { ok: false as const, error: "Title and message are required." };
  if (!process.env.FCM_SERVER_KEY) {
    db.prepare("INSERT INTO notifications (id, title, body, status, created_at) VALUES (?, ?, ?, 'queued', ?)").run(
      id(),
      title.trim(),
      body.trim(),
      now(),
    );
    audit(db, user.id, "queue_notification", "notification", null, "In-app only. FCM is not configured.");
    return { ok: true as const, message: "Shown in the app. Push delivery is off until FCM_SERVER_KEY is set on the server." };
  }
  return { ok: false as const, error: "Push delivery is not implemented in this build." };
}

export function createTicket(token: string | undefined, email: string, message: string) {
  const db = getDb();
  const user = userFromToken(db, token);
  const cleanEmail = (email || user?.email || "").trim();
  const cleanMessage = message.trim();
  if (!cleanEmail || cleanMessage.length < 8) return { ok: false as const, error: "Add an email and a short message." };
  db.prepare("INSERT INTO support_tickets (id, user_id, email, message, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)").run(
    id(),
    user?.id ?? null,
    cleanEmail,
    cleanMessage,
    now(),
  );
  audit(db, user?.id ?? null, "support_ticket", "support", null, cleanEmail);
  return { ok: true as const, message: "The studio desk has the message." };
}

export function searchPublished(query: string) {
  const state = readAppState();
  const q = query.trim().toLowerCase();
  const matches = (value: string) => value.toLowerCase().includes(q);
  return {
    series: state.titles.filter((title) => title.kind === "Series" && matches(`${title.title} ${title.description}`)),
    films: state.titles.filter(
      (title) => title.kind !== "Series" && title.kind !== "Short" && matches(`${title.title} ${title.description}`),
    ),
    notes: (state.notes as { id: string; title: string; description: string }[]).filter((note) =>
      matches(`${note.title} ${note.description}`),
    ),
  };
}
