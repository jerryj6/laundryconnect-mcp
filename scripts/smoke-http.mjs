import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const base = process.env.MCP_BASE_URL || "http://127.0.0.1:3000";
const token = process.env.MCP_AUTH_TOKEN;
if (!token) throw new Error("Set MCP_AUTH_TOKEN.");
const health = await fetch(`${base}/health`, { signal: AbortSignal.timeout(10000) });
if (!health.ok) throw new Error(`Health check failed: ${health.status}`);
const denied = await fetch(`${base}/mcp`, { method: "POST", signal: AbortSignal.timeout(10000) });
if (denied.status !== 401) throw new Error("Unauthenticated requests were not rejected.");
const client = new Client({ name: "laundry-smoke", version: "1.0.0" });
try {
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const result = await client.listTools();
  for (const name of [
    "list_schools",
    "list_halls",
    "get_room_details",
    "get_room_status",
    "get_machine_status",
    "compare_rooms",
  ]) {
    if (!result.tools.some((tool) => tool.name === name)) throw new Error(`Missing tool ${name}`);
  }
  console.log("Health, bearer authentication and MCP tool discovery passed.");
} finally {
  await client.close();
}
