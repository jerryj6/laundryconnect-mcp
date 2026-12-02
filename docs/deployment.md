# Deployment

[Back to README](../README.md)

HTTP mode serves stateless Streamable HTTP at `POST /mcp`. It requires a bearer token and rejects browser Origins unless they are explicitly allowed. There is no account isolation, OAuth, or legacy SSE endpoint; anyone with the token can use the server's tools.

| Variable               | Purpose                                    | Default               |
| ---------------------- | ------------------------------------------ | --------------------- |
| `MCP_AUTH_TOKEN`       | Bearer token, at least 32 characters       | Required in HTTP mode |
| `HOST`                 | Bind address                               | `127.0.0.1`           |
| `PORT`                 | HTTP port                                  | `3000`                |
| `MCP_ALLOWED_ORIGINS`  | Comma-separated exact browser origins      | None                  |
| `LAUNDRY_SCHOOL_CODES` | JSON mapping of school IDs to access codes | None                  |

Requests without an Origin header are accepted after bearer authentication. Use TLS for remote access. `/health` checks process health only.

## School access

If the upstream responds with HTTP 401 or 403, the server retries after unlocking with the configured school code. For example, set the environment variable `LAUNDRY_SCHOOL_CODES` to `{"umass":"YOUR_CODE"}` in your client or server environment. Codes go to LaundryConnect on unlock and are not returned in tool responses. Cookies stay in process memory and are lost on restart. The included legacy list is reference material and is not loaded automatically; it may be stale. Configure only codes you are authorized to use. Do not commit personal credentials or your `.env` file.

## Render

Use the README deploy button, or create a web service with:

```text
Build:  npm ci --ignore-scripts
Start:  npm run serve
Health: /health
```

Set `NODE_VERSION=22`, `HOST=0.0.0.0`, and a random `MCP_AUTH_TOKEN` of at least 32 characters. The blueprint generates the token and disables automatic deploys. An idle free service may take time to wake. Optionally set school codes in the service environment.

## Docker Compose

Set a token in the shell and start:

```sh
export MCP_AUTH_TOKEN="$(openssl rand -hex 32)"
docker compose up --build -d
docker compose ps
curl --fail http://127.0.0.1:3000/health
```

Compose binds to loopback. Put a trusted HTTPS reverse proxy in front of it for remote use. For stdio in Docker, build the image and run `docker run --rm -i laundryconnect-mcp node src/index.js`; pass any needed school-code environment at runtime. The image runs as an unprivileged user.

## Direct HTTP

Set `MCP_AUTH_TOKEN` and run `npm run serve`. For a local client use `http://127.0.0.1:3000/mcp` and `Authorization: Bearer YOUR_TOKEN`. For a hosted client use HTTPS. `MCP_ALLOWED_ORIGINS` accepts exact origins such as `https://client.example`, not URLs with paths.
