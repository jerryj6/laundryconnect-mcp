import schools from "./schools.json" with { type: "json" };
const BASE = "https://laundryconnectlive.com";
const idPattern = /^[a-z0-9_-]{1,80}$/i;
const READY = new Set(["AVAILABLE", "READY"]);
const BUSY = new Set(["IN_USE", "RUNNING"]);
const COMPLETE = new Set(["COMPLETE", "DONE", "CYCLE_ENDED", "END_OF_CYCLE"]);
const UNAVAILABLE = new Set(["OUT_OF_SERVICE", "OFFLINE", "ERROR", "UNAVAILABLE"]);
export function validateId(id) {
  if (typeof id !== "string" || !idPattern.test(id)) throw new Error("Invalid identifier.");
  return id;
}
function category(status) {
  const s = String(status || "").toUpperCase();
  if (READY.has(s)) return "reported_available";
  if (s === "SUSPECT_AVAILABLE") return "possibly_available";
  if (BUSY.has(s)) return "in_use";
  if (COMPLETE.has(s)) return "cycle_complete";
  if (UNAVAILABLE.has(s)) return "unavailable";
  return "unknown";
}
function schoolCodes(raw) {
  if (!raw) return {};
  let codes;
  try {
    codes = JSON.parse(raw);
  } catch {
    throw new Error(
      "LAUNDRY_SCHOOL_CODES must be a JSON object mapping school IDs to access codes.",
    );
  }
  if (
    !codes ||
    Array.isArray(codes) ||
    typeof codes !== "object" ||
    Object.entries(codes).some(([k, v]) => !idPattern.test(k) || typeof v !== "string" || !v)
  )
    throw new Error("LAUNDRY_SCHOOL_CODES must map school IDs to non-empty strings.");
  return codes;
}
export class LaundryApi {
  constructor(fetcher = fetch, codes = schoolCodes(process.env.LAUNDRY_SCHOOL_CODES)) {
    this.fetcher = fetcher;
    this.codes = codes;
    this.cache = new Map();
    this.inflight = new Map();
    this.cookies = new Map();
  }
  listSchools(query = "") {
    const q = query.toLowerCase().trim();
    return {
      source: "bundled directory; may be incomplete or out of date",
      schools: schools.filter((s) => `${s.id} ${s.name} ${s.shortName}`.toLowerCase().includes(q)),
    };
  }
  async unlock(schoolId) {
    const code = this.codes[schoolId];
    if (!code)
      throw new Error(
        `Upstream requires school access for ${schoolId}; configure LAUNDRY_SCHOOL_CODES for this school.`,
      );
    const response = await this.fetcher(BASE + "/api/school-access/unlock", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ schoolId, code }),
    });
    if (!response.ok)
      throw new Error(
        `School access failed with HTTP ${response.status}. Check the configured access code.`,
      );
    const body = await response.json();
    const cookies = response.headers.getSetCookie?.() || [];
    const cookie = cookies
      .map((x) => x.split(";")[0])
      .find((x) => x.startsWith("lc_school_access="));
    if (!body.valid || !cookie)
      throw new Error("School access failed. Check the configured access code.");
    this.cookies.set(schoolId, cookie);
  }
  async get(path, schoolId) {
    const key = `${schoolId}:${path}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < 30000) return cached;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const work = (async () => {
      const request = () =>
        this.fetcher(BASE + path, {
          signal: AbortSignal.timeout(15000),
          redirect: "error",
          headers: {
            accept: "application/json",
            ...(this.cookies.has(schoolId) ? { cookie: this.cookies.get(schoolId) } : {}),
          },
        });
      let response = await request();
      if ([401, 403].includes(response.status)) {
        await this.unlock(schoolId);
        response = await request();
      }
      if (!response.ok)
        throw new Error(
          `LaundryConnect returned HTTP ${response.status}; the service or school may be unavailable.`,
        );
      let value;
      try {
        value = await response.json();
      } catch {
        throw new Error("LaundryConnect returned invalid JSON.");
      }
      const result = { at: Date.now(), value };
      this.cache.set(key, result);
      if (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
      return result;
    })();
    this.inflight.set(key, work);
    try {
      return await work;
    } finally {
      this.inflight.delete(key);
    }
  }
  async listRooms(schoolId, query = "") {
    validateId(schoolId);
    if (!schools.some((s) => s.id === schoolId))
      throw new Error("Unknown school ID; use list_schools.");
    const { value: data, at } = await this.get(
      `/api/school-rooms/${encodeURIComponent(schoolId)}`,
      schoolId,
    );
    if (!Array.isArray(data.rooms)) throw new Error("Unexpected upstream rooms response.");
    const q = query.trim().toLowerCase();
    const rooms = data.rooms
      .filter((r) => `${r.name || ""} ${r.id || ""}`.toLowerCase().includes(q))
      .map((r) => ({ id: r.id, name: r.name }));
    return { schoolId, fetchedAt: new Date(at).toISOString(), totalMatches: rooms.length, rooms };
  }
  async roomDetails(schoolId, roomId) {
    validateId(roomId);
    const directory = await this.listRooms(schoolId);
    if (!directory.rooms.some((r) => r.id === roomId))
      throw new Error("Room is not listed for this school. Use list_halls to find matching rooms.");
    const { value: data, at } = await this.get(
      `/api/alliance/locations/${encodeURIComponent(roomId)}`,
      schoolId,
    );
    if (!data || typeof data !== "object" || data.id !== roomId)
      throw new Error("Unexpected upstream room details response.");
    return {
      schoolId,
      room: {
        id: data.id,
        name: data.name ?? null,
        timezone: data.timezone ?? null,
        address: data.address ?? null,
      },
      fetchedAt: new Date(at).toISOString(),
    };
  }
  async machineStatus(schoolId, roomId, machineId) {
    validateId(machineId);
    const data = await this.roomStatus(schoolId, roomId);
    const machine = data.machines.find((m) => m.id === machineId);
    if (!machine)
      throw new Error("Machine is not listed in this room. Use get_room_status to find its ID.");
    return { schoolId, room: data.room, fetchedAt: data.fetchedAt, note: data.note, machine };
  }
  async roomStatus(schoolId, roomId) {
    validateId(roomId);
    const directory = await this.listRooms(schoolId);
    const room = directory.rooms.find((r) => r.id === roomId);
    if (!room)
      throw new Error("Room is not listed for this school. Use list_halls to find matching rooms.");
    const path = `/api/alliance/locations/${encodeURIComponent(roomId)}/machines?bust_cache=1`;
    const { value: data, at } = await this.get(path, schoolId);
    if (!Array.isArray(data.data)) throw new Error("Unexpected upstream machines response.");
    const machines = data.data.map((m) => ({
      id: m.id,
      name: m.name,
      machineNumber: m.machineNumber,
      type: m.machineType?.name ?? null,
      isWasher: !!m.machineType?.isWasher,
      isDryer: !!m.machineType?.isDryer,
      isCombo: !!m.machineType?.isCombo,
      statusId: m.status?.statusId ?? null,
      category: category(m.status?.statusId),
      displayStatus: m.status?.displayStatus ?? null,
      remainingSeconds: m.status?.remainingSeconds ?? null,
      isDoorOpen: m.status?.isDoorOpen ?? null,
      receivedAt: m.status?.receivedAt ?? null,
      selectedCycle: m.status?.selectedCycle?.name ?? null,
    }));
    const byStatus = {};
    const byCategory = {};
    const byType = { washer: {}, dryer: {}, combo: {}, other: {} };
    for (const m of machines) {
      const k = m.statusId || "UNKNOWN";
      byStatus[k] = (byStatus[k] || 0) + 1;
      byCategory[m.category] = (byCategory[m.category] || 0) + 1;
      const type = m.isCombo ? "combo" : m.isWasher ? "washer" : m.isDryer ? "dryer" : "other";
      byType[type][m.category] = (byType[type][m.category] || 0) + 1;
    }
    const dated = machines.map((m) => Date.parse(m.receivedAt)).filter(Number.isFinite);
    return {
      schoolId,
      room,
      fetchedAt: new Date(at).toISOString(),
      freshness: {
        oldestReportedAt: dated.length ? new Date(Math.min(...dated)).toISOString() : null,
        newestReportedAt: dated.length ? new Date(Math.max(...dated)).toISOString() : null,
        missingReportedAt: machines.length - dated.length,
      },
      note: "States are upstream reports, not ground truth. Remaining seconds are as reported at fetch time and do not count down here. COMPLETE may still contain laundry; receivedAt can be old.",
      statistics: {
        total: machines.length,
        washers: machines.filter((m) => m.isWasher).length,
        dryers: machines.filter((m) => m.isDryer).length,
        byStatus,
        byCategory,
        byType,
      },
      machines,
    };
  }
  async compareRooms(schoolId, roomIds) {
    if (new Set(roomIds).size !== roomIds.length) throw new Error("Room IDs must be distinct.");
    const rooms = [];
    for (const id of roomIds) {
      try {
        const data = await this.roomStatus(schoolId, id);
        rooms.push({
          room: data.room,
          fetchedAt: data.fetchedAt,
          freshness: data.freshness,
          statistics: data.statistics,
        });
      } catch (e) {
        rooms.push({ roomId: id, error: e instanceof Error ? e.message : "Request failed." });
      }
    }
    return {
      schoolId,
      rooms,
      note: "Compare reported states only. Missing, stale, completed, and offline machines are not confirmed available.",
    };
  }
}
