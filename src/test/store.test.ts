// @vitest-environment node
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "kathayan-"));
process.env.KATHAYAN_DB = path.join(dir, "test.db");
process.env.SEED_FOUNDER_EMAIL = "founder@kathayan.in";
process.env.SEED_FOUNDER_PASSWORD = "local-test-pass";
delete process.env.GOOGLE_PLAY_PACKAGE_NAME;
delete process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;

type Store = typeof import("../server/store.server");
let store: Store;

beforeAll(async () => {
  store = await import("../server/store.server");
});

describe("KATHAYAN database", () => {
  it("seeds the five flagship series as published catalogue", () => {
    const app = store.readAppState();
    expect(app.flagships.map((title) => title.title)).toEqual([
      "BHARAT",
      "GYAANBHOOMI",
      "VIRASAT",
      "ANVESHAN",
      "JANPATH",
    ]);
    expect(app.titles.find((title) => title.id === "monsoon-field-notes")).toBeUndefined();
    expect(app.titles.find((title) => title.id === "nalanda")?.episodes).toHaveLength(4);
  });

  it("keeps premium playback locked until a plan is active", () => {
    const registered = store.registerAccount({
      email: "viewer@kathayan.in",
      password: "viewer-pass",
      name: "Ananya",
    });
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;
    const blocked = store.playback(registered.token, "nalanda", 1, 1, registered.profileId);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.reason).toBe("premium");
    const free = store.playback(registered.token, "ancient-bharat", 1, 1, registered.profileId);
    expect(free.allowed).toBe(true);
  });

  it("signs in the founder and lets them publish only with a rights check", () => {
    const founder = store.loginAccount({ email: "founder@kathayan.in", password: "local-test-pass" });
    expect(founder.ok).toBe(true);
    if (!founder.ok) return;
    const desk = store.readAdmin(founder.token);
    expect(desk.forbidden).toBe(false);
    const editor = store.registerAccount({
      email: "editor@kathayan.in",
      password: "editor-pass",
      name: "Editor",
    });
    expect(editor.ok).toBe(true);
    if (!editor.ok) return;
    store.getDb().prepare("UPDATE users SET role = 'editor' WHERE email = ?").run("editor@kathayan.in");
    const blocked = store.saveTitle(editor.token, {
      title: "Unverified Tape",
      description: "No rights file",
      status: "Published",
      rightsStatus: "pending",
    });
    expect(blocked.ok).toBe(false);
    const saved = store.saveTitle(founder.token, {
      title: "Verified Tape",
      description: "Rights on file",
      status: "Published",
      rightsStatus: "verified",
      rightsHolder: "Vermaverse (OPC) Private Limited",
      access: "free",
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(store.readAppState().titles.some((title) => title.id === saved.id)).toBe(true);
  });

  it("stores a Play receipt without granting premium when billing is not configured", () => {
    const viewer = store.loginAccount({ email: "viewer@kathayan.in", password: "viewer-pass" });
    if (!viewer.ok) throw new Error("viewer login");
    const receipt = store.submitGoogleReceipt(viewer.token, "kathayan.premium.monthly", "token-sample");
    expect(receipt.ok).toBe(true);
    if (!receipt.ok) return;
    expect(receipt.status).toBe("not_configured");
    const nalanda = store.playback(viewer.token, "nalanda", 1, 1, viewer.profileId);
    expect(nalanda.allowed).toBe(false);
  });

  it("remembers playback position for the active profile", () => {
    const founder = store.loginAccount({ email: "founder@kathayan.in", password: "local-test-pass" });
    if (!founder.ok) throw new Error("founder login");
    const playing = store.playback(founder.token, "nalanda", 1, 1, founder.profileId);
    expect(playing.allowed).toBe(true);
    if (!playing.allowed) return;
    store.saveProgress(founder.token, founder.profileId, playing.episodeId, 120, playing.durationSec);
    const again = store.playback(founder.token, "nalanda", 1, 1, founder.profileId);
    expect(again.allowed && again.resumeAt).toBe(120);
  });

  it("searches notes separately from films", () => {
    const result = store.searchPublished("Arthashastra");
    expect(result.notes[0]?.id).toBe("arthashastra");
    expect(result.films).toHaveLength(0);
  });
});
