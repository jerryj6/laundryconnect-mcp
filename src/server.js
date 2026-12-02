import express from "express";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { LaundryApi } from "./api.js";
import { createServer } from "./mcp.js";
export function createApp(token, origins = [], api = new LaundryApi()) {
  if (!token || token.length < 32)
    throw new Error("MCP_AUTH_TOKEN must be at least 32 characters.");
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_req, res) => res.json({ status: "ok", name: "laundryconnect-mcp" }));
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (origin && !origins.includes(origin))
      return res.status(403).json({ error: "Origin not allowed" });
    const actual = Buffer.from(req.get("authorization") || "");
    const expected = Buffer.from(`Bearer ${token}`);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      return res.status(401).json({ error: "Bearer token required" });
    next();
  });
  app.use(express.json({ limit: "64kb" }));
  app.post("/mcp", async (req, res, next) => {
    try {
      const server = createServer(api);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on("close", () => {
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      next(e);
    }
  });
  app.use((err, _req, res, _next) => {
    if (!res.headersSent)
      res
        .status(err.status >= 400 && err.status < 500 ? err.status : 500)
        .json({ error: "Invalid request or transport failure" });
  });
  return app;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const origins = (process.env.MCP_ALLOWED_ORIGINS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  for (const origin of origins)
    if (new URL(origin).origin !== origin) throw new Error("Invalid origin");
  createApp(process.env.MCP_AUTH_TOKEN, origins).listen(port, process.env.HOST || "127.0.0.1", () =>
    console.error(`Laundry MCP listening on port ${port}`),
  );
}
