import { createFileRoute } from "@tanstack/react-router";

function cookie(request: Request, name: string) {
  const raw = request.headers.get("cookie") ?? "";
  const part = raw
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : undefined;
}

async function jsonBody(request: Request) {
  if (request.method === "GET") return {};
  try {
    return (await request.json()) as Record<string, string>;
  } catch {
    return {};
  }
}

async function handle(request: Request, splat: string) {
  const db = await import("@/server/store.server");
  const token = cookie(request, "kathayan_session");
  const profileId = cookie(request, "kathayan_profile");
  const body = await jsonBody(request);
  const path = splat.replace(/^\/+|\/+$/g, "");
  if (request.method === "GET" && path === "catalogue") return Response.json(db.readAppState(token, profileId));
  if (request.method === "GET" && path === "search") {
    return Response.json(db.searchPublished(new URL(request.url).searchParams.get("q") ?? ""));
  }
  if (request.method === "GET" && path === "playback") {
    const url = new URL(request.url);
    return Response.json(
      db.playback(
        token,
        url.searchParams.get("titleId") ?? "",
        Number(url.searchParams.get("season") ?? 1),
        Number(url.searchParams.get("episode") ?? 1),
        profileId,
      ),
    );
  }
  if (request.method === "POST" && path === "subscriptions") return Response.json(db.requestPlan(token, body.planCode ?? ""));
  if (request.method === "POST" && path === "billing/google") {
    return Response.json(db.submitGoogleReceipt(token, body.productId ?? "", body.purchaseToken ?? ""));
  }
  if (request.method === "POST" && path === "support") return Response.json(db.createTicket(token, body.email ?? "", body.message ?? ""));
  return Response.json({ error: "Not found" }, { status: 404 });
}

export const Route = createFileRoute("/api/v1/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => handle(request, params._splat ?? ""),
      POST: ({ request, params }) => handle(request, params._splat ?? ""),
    },
  },
});
