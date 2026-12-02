import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
export function createServer(api) {
  const server = new McpServer(
    { name: "laundryconnect-mcp", version: "1.2.0" },
    {
      instructions:
        "Start with list_schools, then list_halls. Use get_room_status for machine details or compare_rooms for a small set of rooms. Treat upstream status and timestamps as reports, never guaranteed physical availability. Historical best times are not available.",
    },
  );
  const result = async (fn) => {
    try {
      const value = await fn();
      return {
        content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
        structuredContent: value,
      };
    } catch (e) {
      return {
        isError: true,
        content: [{ type: "text", text: e instanceof Error ? e.message : "Request failed." }],
      };
    }
  };
  const id = z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/i);
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  };
  server.registerTool(
    "list_schools",
    {
      description:
        "Search known schools by name, abbreviation, or ID. Directory is a snapshot, not necessarily exhaustive.",
      annotations,
      inputSchema: { query: z.string().max(100).optional() },
    },
    ({ query }) => result(() => api.listSchools(query)),
  );
  server.registerTool(
    "list_halls",
    {
      description:
        "Find laundry rooms for a school by optional partial name or ID. Multiple rooms can exist in a hall.",
      annotations,
      inputSchema: { school_id: id, query: z.string().max(100).optional() },
    },
    ({ school_id, query }) => result(() => api.listRooms(school_id, query)),
  );
  server.registerTool(
    "get_room_status",
    {
      description:
        "Get each machine, status, remaining time, timestamps, and current counts. Reported availability may be stale; complete does not guarantee an empty machine.",
      annotations,
      inputSchema: { school_id: id, room_id: id },
    },
    ({ school_id, room_id }) => result(() => api.roomStatus(school_id, room_id)),
  );
  server.registerTool(
    "get_room_details",
    {
      description:
        "Get a room’s upstream name, address and timezone. Use list_halls to find its ID.",
      annotations,
      inputSchema: { school_id: id, room_id: id },
    },
    ({ school_id, room_id }) => result(() => api.roomDetails(school_id, room_id)),
  );
  server.registerTool(
    "get_machine_status",
    {
      description:
        "Get a single machine’s current reported status. Find its machine ID with get_room_status.",
      annotations,
      inputSchema: { school_id: id, room_id: id, machine_id: id },
    },
    ({ school_id, room_id, machine_id }) =>
      result(() => api.machineStatus(school_id, room_id, machine_id)),
  );
  server.registerTool(
    "compare_rooms",
    {
      description:
        "Compare current reported machine counts and freshness in 2 to 5 rooms at one school. Individual room errors are returned alongside successful results.",
      annotations,
      inputSchema: { school_id: id, room_ids: z.array(id).min(2).max(5) },
    },
    ({ school_id, room_ids }) => result(() => api.compareRooms(school_id, room_ids)),
  );
  return server;
}
