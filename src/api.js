import schools from './schools.json' with { type: 'json' };
const BASE = 'https://laundryconnectlive.com';
const idPattern = /^[a-z0-9_-]{1,80}$/i;
export function validateId(id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw new Error('Invalid identifier.');
  return id;
}
export class LaundryApi {
  constructor(fetcher = fetch) { this.fetcher = fetcher; this.cache = new Map(); }
  listSchools(query = '') {
    const q = query.toLowerCase().trim();
    return {source:'bundled directory; may be incomplete or out of date',schools:schools.filter(s => `${s.id} ${s.name} ${s.shortName}`.toLowerCase().includes(q))};
  }
  async get(path) {
    const cached = this.cache.get(path);
    if (cached && Date.now() - cached.at < 30000) return cached.value;
    const response = await this.fetcher(BASE + path,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{Accept:'application/json'}});
    if (!response.ok) throw new Error(`LaundryConnect returned HTTP ${response.status}; the school may require access or the upstream may be unavailable.`);
    const value = await response.json(); this.cache.set(path,{at:Date.now(),value});
    if (this.cache.size > 256) this.cache.delete(this.cache.keys().next().value);
    return value;
  }
  async listRooms(schoolId) {
    validateId(schoolId);
    if (!schools.some(s => s.id === schoolId)) throw new Error('Unknown school ID; use list_schools.');
    const data = await this.get(`/api/school-rooms/${encodeURIComponent(schoolId)}`);
    if (!Array.isArray(data.rooms)) throw new Error('Unexpected upstream rooms response.');
    return {schoolId,rooms:data.rooms.map(r=>({id:r.id,name:r.name}))};
  }
  async roomStatus(schoolId,roomId) {
    validateId(roomId); const directory = await this.listRooms(schoolId);
    const room = directory.rooms.find(r=>r.id===roomId);
    if (!room) throw new Error('Room is not listed for this school.');
    const path = `/api/alliance/locations/${encodeURIComponent(roomId)}/machines?bust_cache=1`;
    const data = await this.get(path);
    if (!Array.isArray(data.data)) throw new Error('Unexpected upstream machines response.');
    const machines = data.data.map(m=>({id:m.id,name:m.name,machineNumber:m.machineNumber,type:m.machineType?.name ?? null,isWasher:!!m.machineType?.isWasher,isDryer:!!m.machineType?.isDryer,isCombo:!!m.machineType?.isCombo,statusId:m.status?.statusId ?? null,displayStatus:m.status?.displayStatus ?? null,remainingSeconds:m.status?.remainingSeconds ?? null,isDoorOpen:m.status?.isDoorOpen ?? null,receivedAt:m.status?.receivedAt ?? null,selectedCycle:m.status?.selectedCycle?.name ?? null}));
    const counts = {}; for (const m of machines) { const k = m.statusId || 'UNKNOWN'; counts[k] = (counts[k] || 0) + 1; }
    return {schoolId,room,fetchedAt:new Date(this.cache.get(path).at).toISOString(),note:'Upstream status timestamps may be older than fetch time. COMPLETE does not necessarily mean physically available.',statistics:{total:machines.length,washers:machines.filter(m=>m.isWasher).length,dryers:machines.filter(m=>m.isDryer).length,byStatus:counts},machines};
  }
}
