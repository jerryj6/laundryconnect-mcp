import test from "node:test";
import assert from "node:assert/strict";
import { LaundryApi } from "../src/api.js";
import { createApp } from "../src/server.js";
const token = "01234567890123456789012345678901";
test("room status preserves missing status and checks school membership", async () => {
  const calls = [];
  const api = new LaundryApi(async (url) => {
    calls.push(url);
    return new Response(
      JSON.stringify(
        url.includes("school-rooms")
          ? { rooms: [{ id: "loc_1", name: "Hall" }] }
          : {
              data: [
                {
                  id: "m1",
                  machineType: { isWasher: true },
                  status: { statusId: "IN_USE", remainingSeconds: 400, receivedAt: "2026-01-01" },
                },
                { id: "m2", machineType: { isDryer: true } },
              ],
            },
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });
  const data = await api.roomStatus("umass", "loc_1");
  assert.equal(data.statistics.total, 2);
  assert.equal(data.statistics.byStatus.UNKNOWN, 1);
  assert.equal(data.machines[0].remainingSeconds, 400);
  assert.equal(data.machines[1].statusId, null);
  await assert.rejects(api.roomStatus("umass", "loc_other"), /not listed/);
  assert.equal(calls.length, 2);
  await assert.rejects(api.listRooms("../bad"), /Invalid/);
});
test("HTTP authenticates, rejects unexpected origins and serves MCP tools", async () => {
  const app = createApp(token);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(url + "/mcp", { method: "POST" })).status, 401);
    assert.equal(
      (
        await fetch(url + "/mcp", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, origin: "https://evil.example" },
        })
      ).status,
      403,
    );
    const r = await fetch(url + "/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.deepEqual(
      body.result.tools.map((x) => x.name),
      [
        "list_schools",
        "list_halls",
        "get_room_status",
        "get_room_details",
        "get_machine_status",
        "compare_rooms",
      ],
    );
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test("search, freshness, comparison and partial errors", async () => {
  const api = new LaundryApi(
    async (url) =>
      new Response(
        JSON.stringify(
          url.includes("school-rooms")
            ? {
                rooms: [
                  { id: "loc_1", name: "Alpha Hall" },
                  { id: "loc_2", name: "Beta Hall" },
                ],
              }
            : {
                data: [
                  {
                    id: "m1",
                    machineType: { isWasher: true },
                    status: { statusId: "COMPLETE", receivedAt: "2026-01-01T00:00:00Z" },
                  },
                  { id: "m2" },
                ],
              },
        ),
        { status: 200 },
      ),
    {},
  );
  assert.deepEqual(
    (await api.listRooms("umass", "alpha")).rooms.map((r) => r.id),
    ["loc_1"],
  );
  const comparison = await api.compareRooms("umass", ["loc_1", "missing"]);
  assert.equal(comparison.rooms[0].statistics.byCategory.cycle_complete, 1);
  assert.equal(comparison.rooms[0].freshness.missingReportedAt, 1);
  assert.match(comparison.rooms[1].error, /not listed/);
  await assert.rejects(api.compareRooms("umass", ["loc_1", "loc_1"]), /distinct/);
});

test("school access is retried with configured code without exposing it", async () => {
  const calls = [];
  const fetcher = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith("/unlock"))
      return new Response(JSON.stringify({ valid: true }), {
        status: 200,
        headers: { "set-cookie": "lc_school_access=secret-session; Path=/; HttpOnly" },
      });
    if (!opts.headers.cookie) return new Response("", { status: 401 });
    return new Response(JSON.stringify({ rooms: [] }), { status: 200 });
  };
  const api = new LaundryApi(fetcher, { umass: "private-code" });
  const result = await api.listRooms("umass");
  assert.equal(result.totalMatches, 0);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].opts.headers.cookie, "lc_school_access=secret-session");
  assert.ok(!JSON.stringify(result).includes("private-code"));
});

test("room details and individual machine preserve room scope", async () => {
  const api = new LaundryApi(
    async (url) =>
      new Response(
        JSON.stringify(
          url.includes("school-rooms")
            ? { rooms: [{ id: "loc_1", name: "Alpha" }] }
            : url.includes("/machines?")
              ? { data: [{ id: "mac_1", status: { statusId: "RUNNING" } }] }
              : { id: "loc_1", name: "Alpha", timezone: "America/New_York", address: "A" },
        ),
        { status: 200 },
      ),
    {},
  );
  assert.equal((await api.roomDetails("umass", "loc_1")).room.timezone, "America/New_York");
  assert.equal((await api.machineStatus("umass", "loc_1", "mac_1")).machine.category, "in_use");
  await assert.rejects(api.machineStatus("umass", "loc_1", "mac_missing"), /not listed/);
  await assert.rejects(api.roomDetails("umass", "loc_other"), /not listed/);
});
