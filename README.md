# Minecraft Resource Hub

A unified **MCP + REST gateway** for discovering Minecraft mods, modpacks, plugins, datapacks and related source repositories.

## Providers

| Provider | Support | Notes |
| --- | --- | --- |
| Modrinth | Search, project details, versions, compatibility | Official Modrinth API |
| CurseForge | Search | Requires your own CurseForge API key |
| SpigotMC | Resource search | Uses the community-maintained Spiget API, not an official SpigotMC API |
| GitHub | Repository search | Public repositories; optional token raises rate limits |

## MCP tools

- `search_resources`: search across providers
- `get_resource`: Modrinth project details and versions
- `get_versions`: filter Modrinth versions by game version and loader
- `check_compatibility`: check a Modrinth project's published versions
- `search_github`: find related public GitHub repositories

The MCP endpoint is `/mcp` (Streamable HTTP, stateless POST). A simple REST search endpoint is also available at `/api/search?q=...`.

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
- Spigot resource discovery uses Spiget, a community API. It is not an official SpigotMC integration.
- CurseForge search is unavailable until `CURSEFORGE_API_KEY` is configured.

## Support

Discord: https://discord.gg/5KvDH4UJcZ

## License

MIT