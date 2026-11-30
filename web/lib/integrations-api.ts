import { AgentLeaderboards } from "./agent-leaderboards";
import { agentIndex } from "./agents-index";
import { readAgentUsage } from "./agents";
import { isAPIError } from "better-auth/api";
import { getAuth, allowedEmail, participantID, type BreadcrumbAuth } from "./auth";
import { dataAccess, serverURL, type DataPrincipal } from "./data-access";
import { APIProblem, apiJSON, problem, sameOrigin, smallJSON } from "./api-http";
import { readActivity } from "./activity-api";
import { getLeaderboards, LeaderboardError } from "./leaderboards";
import { platformDB, requestQuota } from "./platform-db";
import { analyticsIndex, type AnalyticsIndex } from "./analytics";
import { connectionDetails } from "./devices";
import { R2Store, type Store } from "./store";
import { Screenshots } from "./screenshots";

export async function browserOwner(request: Request, auth: BreadcrumbAuth = getAuth()) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user.emailVerified || !allowedEmail(session.user.email, process.env))
    throw new APIProblem(
      401,
      "sign_in_required",
      "Sign in to manage your account.",
      "Open / and sign in with your email address.",
    );
  return { owner: session.user.id, participant: participantID(session.user.email) };
}
export async function quota(principal: Pick<DataPrincipal, "owner" | "client">) {
  const limit = await requestQuota(principal.owner + ":" + principal.client);
  const headers = {
    "RateLimit-Policy": '"api";q=120;w=60',
    RateLimit: `"api";r=${limit.remaining};t=${limit.retry}`,
    "X-RateLimit-Limit": "120",
    "X-RateLimit-Remaining": String(limit.remaining),
  };
  if (!limit.allowed)
    throw new APIProblem(
      429,
      "rate_limit_exceeded",
      "Too many requests.",
      "Wait for Retry-After before retrying.",
      { ...headers, "Retry-After": String(limit.retry) },
    );
  return headers;
}
let analytics: { index?: AnalyticsIndex } | undefined;
export async function integrationsAPI(request: Request, store?: Store) {
  let responseHeaders: Record<string, string> = {};
  const json = (value: unknown, headers: Record<string, string> = {}) =>
    apiJSON(value, { ...responseHeaders, ...headers });
  try {
    const url = new URL(request.url),
      path = url.pathname.replace(/^\/api\/v1\/?/, ""),
      method = request.method;
    const known = [
      "activity",
      "agents/usage",
      "connections",
      "leaderboard",
      "leaderboard/preferences",
      "leaderboard/refresh",
      "screenshots",
      "screenshots/index",
      "screenshots/delete",
      "shares",
    ];
    const image = /^screenshots\/([a-f0-9-]+)\/image$/.exec(path);
    if (!known.includes(path) && !image)
      throw new APIProblem(
        404,
        "api_route_not_found",
        "Unknown API route.",
        "Use /openapi.json to find supported operations.",
      );
    const allowed =
      path === "agents/usage" ||
      path === "activity" ||
      path === "leaderboard" ||
      path === "screenshots" ||
      image
        ? ["GET"]
        : path === "connections"
          ? ["GET", "DELETE"]
          : path === "leaderboard/preferences"
            ? ["GET", "PATCH"]
            : path === "leaderboard/refresh" ||
                path === "screenshots/index" ||
                path === "screenshots/delete"
              ? ["POST"]
              : ["GET", "POST", "DELETE"];
    if (!allowed.includes(method))
      throw new APIProblem(
        405,
        "method_not_allowed",
        "This method is not supported.",
        `Use ${allowed.join(" or ")}.`,
        { Allow: allowed.join(", ") },
      );
    if (path === "leaderboard") {
      if (
        [...url.searchParams.keys()].some(
          (key) => !["kind", "range", "limit", "cursor"].includes(key),
        )
      )
        throw new APIProblem(
          400,
          "invalid_query",
          "Unknown leaderboard parameter.",
          "Use kind=time or agents, range, limit and cursor.",
        );
      const kind = url.searchParams.get("kind") ?? "time";
      if (!["time", "agents"].includes(kind))
        throw new APIProblem(
          400,
          "invalid_query",
          "Unknown leaderboard tab.",
          "Use kind=time or agents.",
        );
      const repo = kind === "agents" ? new AgentLeaderboards(platformDB()) : getLeaderboards();
      return json(
        await repo.leaderboard({
          range: (url.searchParams.get("range") ?? "7") as "7" | "30" | "all",
          limit: Number(url.searchParams.get("limit") ?? 20),
          cursor: url.searchParams.get("cursor") ?? "",
        }),
      );
    }
    store ??= new R2Store();
    if (path === "agents/usage") {
      const principal = await dataAccess(request, "/api/v1", ["agents:read"], true);
      const headers = await quota(principal);
      return json(
        await readAgentUsage(
          agentIndex(store),
          principal.participant,
          Object.fromEntries(url.searchParams),
        ),
        headers,
      );
    }
    if (path === "activity") {
      const principal = await dataAccess(request, "/api/v1");
      const headers = await quota(principal);
      return json(
        await readActivity(store, principal, Object.fromEntries(url.searchParams)),
        headers,
      );
    }
    const screenshots = new Screenshots(store, platformDB());
    if (path === "screenshots" || image) {
      const principal = await dataAccess(request, "/api/v1", ["screenshots:read"], true);
      // A page of thumbnails is many image requests, so images have their own budget.
      const headers = await quota(
        image ? { ...principal, client: principal.client + ":images" } : principal,
      );
      if (image) {
        const response = await screenshots.image(principal.participant, image[1]);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        return response;
      }
      return json(
        await screenshots.list(
          principal.participant,
          url.searchParams.get("cursor") ?? "",
          Number(url.searchParams.get("limit") ?? 20) || 20,
        ),
        headers,
      );
    }
    const owner = await browserOwner(request);
    responseHeaders = await quota({ ...owner, client: "browser" });
    if (method !== "GET") sameOrigin(request, serverURL());
    if (path === "connections") {
      const auth = getAuth();
      if (method === "DELETE") {
        const body = (await smallJSON(request)) as { id?: unknown };
        if (typeof body?.id !== "string" || body.id.length > 256)
          throw new APIProblem(
            400,
            "invalid_request",
            "Choose a connection.",
            "Send the id returned by GET /api/v1/connections.",
          );
        await auth.api.deleteOAuthConsent({ headers: request.headers, body: { id: body.id } });
        return json({ disconnected: true });
      }
      const consents = await auth.api.getOAuthConsents({ headers: request.headers });
      const entries = [];
      for (let offset = 0; offset < consents.length; offset += 5) {
        entries.push(
          ...(await Promise.all(
            consents.slice(offset, offset + 5).map(async (consent) => {
              let name = "Connected application";
              try {
                const client = await auth.api.getOAuthClientPublic({
                  headers: request.headers,
                  query: { client_id: consent.clientId },
                });
                name = client.client_name || name;
              } catch {}
              return {
                id: consent.id,
                name,
                clientId: consent.clientId,
                scopes: consent.scopes,
                resources: consent.resources ?? [],
                createdAt: consent.createdAt,
              };
            }),
          )),
        );
      }
      // Device names and activity are extras; the list still loads without them.
      const details = await connectionDetails(
        platformDB(),
        owner.owner,
        entries.map((entry) => entry.clientId),
      ).catch(() => new Map());
      return json({
        entries: entries.map((entry) => ({
          ...entry,
          device: details.get(entry.clientId)?.device ?? null,
          lastUsed: details.get(entry.clientId)?.lastUsed ?? null,
        })),
      });
    }
    if (path === "screenshots/index") return json(await screenshots.reindex(owner.participant));
    if (path === "screenshots/delete") {
      const body = (await smallJSON(request)) as { ids?: unknown; all?: unknown };
      if (body?.all === true)
        return json(await screenshots.removeAll(owner.owner, owner.participant));
      if (
        !Array.isArray(body?.ids) ||
        !body.ids.length ||
        body.ids.length > 50 ||
        body.ids.some((id) => typeof id !== "string")
      )
        throw new APIProblem(
          400,
          "invalid_request",
          "Choose between 1 and 50 screenshots.",
          "Send ids from GET /api/v1/screenshots, or all: true.",
        );
      return json(await screenshots.remove(owner.owner, owner.participant, body.ids as string[]));
    }
    if (path === "leaderboard/preferences")
      return json(
        method === "GET"
          ? await getLeaderboards().preferences(owner.owner)
          : await getLeaderboards().savePreferences(
              owner.owner,
              owner.participant,
              await smallJSON(request),
            ),
      );
    if (path === "leaderboard/refresh") {
      const body = (await smallJSON(request)) as { cursor?: unknown; kind?: unknown };
      if (
        body?.cursor !== undefined &&
        (typeof body.cursor !== "string" || body.cursor.length > 4096)
      )
        throw new APIProblem(
          400,
          "invalid_cursor",
          "Invalid refresh cursor.",
          "Use nextCursor from the previous response.",
        );
      if (body?.kind !== undefined && !["time", "agents"].includes(body.kind as string))
        throw new APIProblem(
          400,
          "invalid_query",
          "Unknown leaderboard tab.",
          "Use kind=time or agents.",
        );
      if (body?.kind === "agents")
        return json(
          await new AgentLeaderboards(platformDB()).refresh(
            owner.participant,
            agentIndex(store),
            (body.cursor as string) ?? "",
          ),
        );
      return json(
        await getLeaderboards().refresh(
          owner.participant,
          store,
          (body?.cursor as string) ?? "",
          // Synced time lives in the analytics database when one is configured.
          (analytics ??= { index: analyticsIndex() }).index,
        ),
      );
    }
    if (method === "GET") return json(await screenshots.shares(owner.owner));
    if (method === "POST") {
      const shared = await screenshots.share(
        owner.owner,
        owner.participant,
        await smallJSON(request),
      );
      return json({
        id: shared.id,
        url: serverURL() + "/s/" + shared.token,
        expiresAt: shared.expiresAt,
      });
    }
    const body = (await smallJSON(request)) as { id?: unknown };
    if (typeof body?.id !== "string" || !/^[a-f0-9]{32}$/.test(body.id))
      throw new APIProblem(
        400,
        "invalid_request",
        "Choose a share link.",
        "Send the id returned when creating the link.",
      );
    await screenshots.revoke(owner.owner, body.id);
    return json({ revoked: true });
  } catch (caught) {
    let error = caught;
    if (isAPIError(error) && [400, 401, 403, 404].includes(error.statusCode))
      error = new APIProblem(
        error.statusCode,
        "connection_unavailable",
        "This connection is not available.",
        "Reload Connections and choose one of your own apps.",
      );
    if (error instanceof LeaderboardError)
      error = new APIProblem(
        error.status,
        "leaderboard_unavailable",
        error.message,
        "Check your profile visibility and query parameters.",
      );
    return problem(error, request);
  }
}
