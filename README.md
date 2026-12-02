# LaundryConnect MCP

An unofficial, read-only [Model Context Protocol](https://modelcontextprotocol.io/) server for LaundryConnect Live. It connects directly to the real upstream service; no telemetry database or account of the author is bundled.

| Tool | Purpose |
| --- | --- |
| `list_schools` | Search a bundled directory of 54 known schools. |
| `list_halls` | Search a school's current upstream room list by name or ID. |
| `get_room_status` | Get machine states, remaining seconds, reported timestamps, and current counts by status. |
| `compare_rooms` | Compare up to five rooms, with per-room errors and freshness details. |

The directory is a snapshot and may miss new or renamed schools. Upstream may change or require school authentication; provide your own access code as described below when required; the repository includes no passcodes. Errors are reported rather than treated as empty rooms. Machine timestamps can be stale even when the request succeeds. A completed cycle does not prove a machine is physically available. Counts are current state summaries, not historical trends or predictions.

## Run locally

Requires Node.js 22 or newer.

```sh
git clone https://github.com/jerryj6/laundryconnect-mcp.git
cd laundryconnect-mcp
npm ci --ignore-scripts
```

Example MCP client configuration:

```json
{"mcpServers":{"laundry":{"command":"node","args":["/absolute/path/to/laundryconnect-mcp/src/index.js"]}}}
```

## School access

Many endpoints work without a code. If the upstream responds with HTTP 401 or 403, the server can use a school code you are authorized to use. Set `LAUNDRY_SCHOOL_CODES` to a JSON object, for example `{"umass":"YOUR_CODE"}` in the server environment (or in your MCP client’s `env` object). Codes and session cookies stay on the server and are never returned by tools. Do not commit codes to your repository or share an instance with an untrusted party. Codes are sent only to LaundryConnect when authentication is required. Upstream authentication or endpoints may change.

Results include structured JSON and text for MCP clients, read-only annotations, explicit errors, and upstream timestamps. Status categories are interpretations of upstream labels, not promises of physical availability; unknown states remain unknown. `remainingSeconds` is the upstream value at fetch time and is not a live countdown. Room comparisons fetch at most five rooms and preserve errors instead of hiding them.

## Deploy your own

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fjerryj6%2Flaundryconnect-mcp)

The Render blueprint generates an `MCP_AUTH_TOKEN`. Connect a Streamable HTTP client to `https://YOUR-SERVICE.onrender.com/mcp` with header `Authorization: Bearer YOUR_MCP_AUTH_TOKEN`. Treat the token as a password. Set `MCP_ALLOWED_ORIGINS` to a comma-separated list of exact trusted browser origins if needed; browser origins are otherwise denied. Non-browser clients need no Origin header. `/health` reports process health, not upstream health.

For Docker Compose, set a long random token and run:

```sh
export MCP_AUTH_TOKEN="$(openssl rand -hex 32)"
docker compose up --build -d
```

Compose binds to loopback. Use TLS and a trusted reverse proxy before exposing HTTP externally. For a direct process use `npm run serve` with `MCP_AUTH_TOKEN`, optionally `HOST` and `PORT`; it defaults to loopback. HTTP requests are cached for 30 seconds to reduce load. This server performs no background collection.

## History and limitations

The original private collector's historical database is separate and is not required or exposed. This server does not provide historical statistics or recommend best times: those need room-level coverage checks, handling of adaptive polling and missing data, and validation against future observations. No school codes, user data, cookies, or database records are in this repository. Unofficial integration, not affiliated with LaundryConnect or the schools.

## Development

`npm test` runs local mocked API, school authentication, and authenticated MCP HTTP tests. It does not verify live upstream availability.

MIT license; see [LICENSE](LICENSE).
