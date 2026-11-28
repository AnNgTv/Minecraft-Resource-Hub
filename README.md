# Minecraft Resource Hub

A unified **MCP + REST gateway** for discovering Minecraft mods, modpacks, plugins, datapacks and source repositories.

## Live service

- Base URL: https://minecraft-resource-hub.onrender.com
- Health: https://minecraft-resource-hub.onrender.com/health
- MCP endpoint: https://minecraft-resource-hub.onrender.com/mcp
- REST search: `/api/search?q=sodium&source=modrinth`

The service runs on Render's free web-service plan. Free instances may sleep after inactivity and take a short time to wake.

## Scheduled GitHub Actions checks

GitHub Actions runs a runtime check every 5 minutes and can also be started manually from the Actions tab. Each run installs dependencies, builds the project, starts the HTTP service briefly, and checks `/` and `/health`.

**Important:** GitHub-hosted runners are temporary. The scheduled workflow does not keep the REST API or MCP endpoint online between runs and does not provide a permanent public URL. Use the Render demo above or another always-on host when clients need to connect to the API.

## Providers

| Provider | Support | Notes |
| --- | --- | --- |
| Modrinth | Search, project details, versions, compatibility | Official Modrinth API |
| CurseForge | Search, project details, versions | Requires your own CurseForge API key |
| SpigotMC | Resource search, details, versions | Uses the community-maintained Spiget API, not an official SpigotMC API |
| GitHub | Repository search | Public repositories; optional token raises rate limits |

## MCP tools

- `search_resources`: search across providers
- `get_resource`: resource details and recent versions
- `get_versions`: list versions, with optional game-version and loader filters where supported
- `check_compatibility`: check Modrinth releases against a Minecraft version and loader
- `search_github`: find related public GitHub repositories

Connect an MCP-compatible client using the Streamable HTTP URL:

```text
https://minecraft-resource-hub.onrender.com/mcp
```

Example VS Code `mcp.json` entry:

```json
{
  "servers": {
    "minecraft-resource-hub": {
      "type": "http",
      "url": "https://minecraft-resource-hub.onrender.com/mcp"
    }
  }
}
```

## REST API

Search all providers:

```http
GET /api/search?q=sodium
```

Choose a provider and filter:

```http
GET /api/search?q=worldedit&source=spigot&limit=10
GET /api/search?q=fabric-api&source=modrinth&game_version=1.20.1&loader=fabric
```

Supported query parameters: `q` (required), `source` (`all`, `modrinth`, `curseforge`, `spigot`), `limit` (1-30), `game_version`, and `loader`.

## Install as an npm package

The project is published through **GitHub Packages** under the `@anngtv` scope. After a GitHub Release is published and the package workflow succeeds, configure npm to use GitHub Packages:

```bash
npm config set @anngtv:registry https://npm.pkg.github.com
```

Install it with:

```bash
npm install @anngtv/minecraft-resource-hub
```

GitHub Packages may require authentication to install, depending on package visibility and account access. Create a GitHub personal access token with read access to packages and sign in to the registry; never share the token.

To publish a new version, update the `version` in `package.json`, push the change, then create and publish a GitHub Release using a matching tag (for example, `v0.1.1`). The `Publish GitHub Package` workflow builds and publishes the package automatically.

## Run locally

Requires Node.js 22 or newer.

```bash
cp .env.example .env
npm install
npm run dev
```

Production:

```bash
npm run build
npm start
```

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP port, defaults to 3000 |
| `HOST` | No | Bind address, defaults to 0.0.0.0 |
| `CURSEFORGE_API_KEY` | For CurseForge | Your own CurseForge API key |
| `GITHUB_TOKEN` | No | Optional token for higher GitHub API limits |
| `USER_AGENT` | No | Identifies this application to upstream APIs |

Never commit API keys or tokens. Set secrets in your hosting provider's environment settings.

## Deploy

The included Dockerfile can be used by Render, Railway or another Docker-capable host. Set the health check path to `/health`, expose the service port, and add API keys as environment secrets.

## Limitations

- Search results and compatibility data depend on upstream provider availability and rate limits.
- Compatibility checking currently uses Modrinth version metadata. It does not guarantee that a mod works with another mod or a particular server setup.
- Spiget is a community API, not an official SpigotMC integration.
- CurseForge search/details/versions are unavailable until `CURSEFORGE_API_KEY` is configured.
- The public demo currently has no user authentication. Do not submit private information or secrets.

## Support

Discord: https://discord.gg/5KvDH4UJcZ

## License

MIT
