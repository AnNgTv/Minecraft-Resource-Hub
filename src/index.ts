import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const USER_AGENT = process.env.USER_AGENT ?? "MinecraftResourceHub/0.1.0";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, mcp-session-id, last-event-id",
  "access-control-expose-headers": "mcp-session-id"
};

type Source = "modrinth" | "curseforge" | "spigot";

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { ...JSON_HEADERS, ...CORS_HEADERS });
  res.end(JSON.stringify(data));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (!chunks.length) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function fetchJson(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json", ...headers },
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Upstream returned ${response.status}: ${detail.slice(0, 300)}`);
  }
  return response.json() as Promise<any>;
}

async function searchModrinth(query: string, limit: number, gameVersion?: string, loader?: string) {
  const facets: string[][] = [["project_type:mod", "project_type:modpack", "project_type:plugin", "project_type:datapack"]];
  if (gameVersion) facets.push([`versions:${gameVersion}`]);
  if (loader) facets.push([`categories:${loader.toLowerCase()}`]);
  const params = new URLSearchParams({ query, limit: String(limit), facets: JSON.stringify(facets) });
  const data = await fetchJson(`https://api.modrinth.com/v2/search?${params}`);
  return (data.hits ?? []).map((item: any) => ({
    source: "modrinth", id: item.project_id, slug: item.slug, title: item.title,
    description: item.description, downloads: item.downloads, follows: item.follows,
    categories: item.categories, versions: item.versions, url: `https://modrinth.com/${item.project_type}/${item.slug}`
  }));
}

async function searchCurseForge(query: string, limit: number, gameVersion?: string) {
  const key = process.env.CURSEFORGE_API_KEY;
  if (!key) throw new Error("CurseForge is not configured. Set CURSEFORGE_API_KEY in the hosting environment.");
  const params = new URLSearchParams({ gameId: "432", searchFilter: query, pageSize: String(limit), sortField: "2", sortOrder: "desc" });
  if (gameVersion) params.set("gameVersion", gameVersion);
  const data = await fetchJson(`https://api.curseforge.com/v1/mods/search?${params}`, { "x-api-key": key });
  return (data.data ?? []).map((item: any) => ({
    source: "curseforge", id: String(item.id), title: item.name, description: item.summary,
    downloads: item.downloadCount, authors: item.authors?.map((a: any) => a.name),
    categories: item.categories?.map((c: any) => c.name),
    url: item.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/${item.classId === 5 ? "modpacks" : "mc-mods"}/${item.slug}`
  }));
}

async function searchSpigot(query: string, limit: number) {
  // Spiget is a community API for SpigotMC resources, not an official SpigotMC API.
  const data = await fetchJson(`https://api.spiget.org/v2/search/resources/${encodeURIComponent(query)}?size=${limit}&sort=-downloads`);
  return (Array.isArray(data) ? data : []).map((item: any) => ({
    source: "spigot", id: String(item.id), title: item.name, tag: item.tag,
    downloads: item.downloads, rating: item.rating?.average,
    url: `https://www.spigotmc.org/resources/${item.id}/`
  }));
}

async function searchResources(query: string, source: Source | "all" = "all", limit = 10, gameVersion?: string, loader?: string) {
  const boundedLimit = Math.max(1, Math.min(limit, 30));
  const sources: Source[] = source === "all" ? ["modrinth", "curseforge", "spigot"] : [source];
  const settled = await Promise.allSettled(sources.map(async (item) => {
    if (item === "modrinth") return searchModrinth(query, boundedLimit, gameVersion, loader);
    if (item === "curseforge") return searchCurseForge(query, boundedLimit, gameVersion);
    return searchSpigot(query, boundedLimit);
  }));
  const results = settled.flatMap((result, index) => result.status === "fulfilled"
    ? result.value
    : [{ source: sources[index], error: result.reason instanceof Error ? result.reason.message : String(result.reason) }]);
  return { query, results, sources_checked: sources };
}

async function getResource(id: string, source: Source = "modrinth") {
  if (source === "modrinth") {
    const [project, versions] = await Promise.all([
      fetchJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(id)}`),
      fetchJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(id)}/version`)
    ]);
    return { source, project, versions };
  }
  if (source === "curseforge") {
    const key = process.env.CURSEFORGE_API_KEY;
    if (!key) throw new Error("CurseForge is not configured. Set CURSEFORGE_API_KEY in the hosting environment.");
    if (!/^\\d+$/.test(id)) throw new Error("CurseForge resource IDs must be numeric.");
    const [project, files] = await Promise.all([
      fetchJson(`https://api.curseforge.com/v1/mods/${id}`, { "x-api-key": key }),
      fetchJson(`https://api.curseforge.com/v1/mods/${id}/files?pageSize=20&index=0`, { "x-api-key": key })
    ]);
    return { source, project: project.data, versions: files.data };
  }
  if (!/^\\d+$/.test(id)) throw new Error("Spigot resource IDs must be numeric.");
  const [project, versions] = await Promise.all([
    fetchJson(`https://api.spiget.org/v2/resources/${id}`),
    fetchJson(`https://api.spiget.org/v2/resources/${id}/versions?size=20&sort=-releaseDate`)
  ]);
  return { source, project, versions };
}

async function searchGitHub(query: string, limit = 10) {
  const headers: Record<string, string> = {};
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const params = new URLSearchParams({ q: `${query} minecraft in:name,description,readme`, per_page: String(Math.max(1, Math.min(limit, 30))) });
  const data = await fetchJson(`https://api.github.com/search/repositories?${params}`, { ...headers, "x-github-api-version": "2022-11-28" });
  return (data.items ?? []).map((repo: any) => ({
    name: repo.full_name, description: repo.description, stars: repo.stargazers_count,
    forks: repo.forks_count, language: repo.language, updated_at: repo.updated_at,
    url: repo.html_url
  }));
}

function createMcpServer() {
  const server = new McpServer({ name: "minecraft-resource-hub", version: "0.1.0" });

  server.registerTool("search_resources", {
    description: "Search Minecraft mods, modpacks, plugins and datapacks across Modrinth, CurseForge and SpigotMC.",
    inputSchema: {
      query: z.string().min(1).describe("Resource name or keywords"),
      source: z.enum(["all", "modrinth", "curseforge", "spigot"]).optional(),
      limit: z.number().int().min(1).max(30).optional(),
      game_version: z.string().optional(),
      loader: z.string().optional()
    }
  }, async ({ query, source, limit, game_version, loader }) => ({
    content: [{ type: "text", text: JSON.stringify(await searchResources(query, source, limit, game_version, loader), null, 2) }]
  }));

  server.registerTool("get_resource", {
    description: "Get resource details and recent versions from Modrinth, CurseForge or SpigotMC (via Spiget).",
    inputSchema: {
      resource_id: z.string().min(1),
      source: z.enum(["modrinth", "curseforge", "spigot"]).optional()
    }
  }, async ({ resource_id, source }) => ({
    content: [{ type: "text", text: JSON.stringify(await getResource(resource_id, source), null, 2) }]
  }));

  server.registerTool("get_versions", {
    description: "List recent releases for a resource from Modrinth, CurseForge or SpigotMC (via Spiget).",
    inputSchema: {
      resource_id: z.string().min(1),
      source: z.enum(["modrinth", "curseforge", "spigot"]).optional(),
      game_version: z.string().optional(),
      loader: z.string().optional()
    }
  }, async ({ resource_id, source = "modrinth", game_version, loader }) => {
    if (source === "curseforge") {
      const key = process.env.CURSEFORGE_API_KEY;
      if (!key) throw new Error("CurseForge is not configured. Set CURSEFORGE_API_KEY in the hosting environment.");
      if (!/^\\d+$/.test(resource_id)) throw new Error("CurseForge resource IDs must be numeric.");
      const params = new URLSearchParams({ pageSize: "50", index: "0" });
      if (game_version) params.set("gameVersion", game_version);
      const data = await fetchJson(`https://api.curseforge.com/v1/mods/${resource_id}/files?${params}`, { "x-api-key": key });
      return { content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }] };
    }
    if (source === "spigot") {
      if (!/^\\d+$/.test(resource_id)) throw new Error("Spigot resource IDs must be numeric.");
      const data = await fetchJson(`https://api.spiget.org/v2/resources/${resource_id}/versions?size=50&sort=-releaseDate`);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
    const params = new URLSearchParams();
    if (game_version) params.set("game_versions", JSON.stringify([game_version]));
    if (loader) params.set("loaders", JSON.stringify([loader.toLowerCase()]));
    const suffix = params.size ? `?${params}` : "";
    const versions = await fetchJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(resource_id)}/version${suffix}`);
    return { content: [{ type: "text", text: JSON.stringify(versions, null, 2) }] };
  });

  server.registerTool("check_compatibility", {
    description: "Check whether a Modrinth project has a release for the requested Minecraft version and loader.",
    inputSchema: {
      project_id_or_slug: z.string().min(1),
      game_version: z.string().min(1),
      loader: z.string().optional()
    }
  }, async ({ project_id_or_slug, game_version, loader }) => {
    const versions = await fetchJson(`https://api.modrinth.com/v2/project/${encodeURIComponent(project_id_or_slug)}/version`);
    const matches = (versions as any[]).filter((v) =>
      v.game_versions?.includes(game_version) && (!loader || v.loaders?.includes(loader.toLowerCase()))
    );
    return { content: [{ type: "text", text: JSON.stringify({
      compatible: matches.length > 0, project: project_id_or_slug, game_version, loader: loader ?? null,
      matching_versions: matches.map((v) => ({ id: v.id, name: v.name, version_number: v.version_number, date_published: v.date_published, loaders: v.loaders }))
    }, null, 2) }] };
  });

  server.registerTool("search_github", {
    description: "Search public GitHub repositories related to Minecraft projects and source code.",
    inputSchema: { query: z.string().min(1), limit: z.number().int().min(1).max(30).optional() }
  }, async ({ query, limit }) => ({
    content: [{ type: "text", text: JSON.stringify(await searchGitHub(query, limit), null, 2) }]
  }));

  return server;
}

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, { status: "ok", service: "minecraft-resource-hub", version: "0.1.0" });
  }

  if (req.method === "GET" && url.pathname === "/") {
    return json(res, 200, {
      name: "Minecraft Resource Hub",
      version: "0.1.0",
      mcp_endpoint: "/mcp",
      health: "/health",
      providers: ["Modrinth", "CurseForge (API key required)", "SpigotMC via community Spiget API", "GitHub"]
    });
  }

  if (req.method === "GET" && url.pathname === "/api/search") {
    const query = url.searchParams.get("q");
    if (!query) return json(res, 400, { error: "Missing required query parameter: q" });
    try {
      const source = (url.searchParams.get("source") ?? "all") as Source | "all";
      const result = await searchResources(query, source, Number(url.searchParams.get("limit") ?? 10), url.searchParams.get("game_version") ?? undefined, url.searchParams.get("loader") ?? undefined);
      return json(res, 200, result);
    } catch (error) {
      return json(res, 502, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  if (url.pathname === "/mcp" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      const mcp = createMcpServer();
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      if (!res.headersSent) json(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }

  if (url.pathname === "/mcp" && req.method === "GET") {
    return json(res, 405, { error: "This stateless MCP endpoint accepts POST requests only." });
  }

  return json(res, 404, { error: "Not found" });
});

httpServer.listen(PORT, HOST, () => {
  console.log(`Minecraft Resource Hub listening on http://${HOST}:${PORT}`);
});