/* Simulation only: no connector, guest data, or network I/O. All ranges are [check-in, checkout). */
((root) => {
  "use strict";
  const DAYS = 7;
  const OTA = ["booking", "agoda"];
  const ROOMS = ["garden", "terrace", "family"];
  const sample = () => [
    {id: "sample-booking", room: "garden", start: 0, end: 2, kind: "booking", version: 1},
    {id: "sample-agoda", room: "terrace", start: 3, end: 5, kind: "agoda", version: 1},
    {id: "sample-direct", room: "family", start: 1, end: 3, kind: "direct", version: 1}
  ];
  function create() {
    return {rows: sample(), versions: {"sample-booking":1,"sample-agoda":1,"sample-direct":1}, events: []};
  }
  const availability = (rows, room) => Array.from({length: DAYS}, (_, d) => Number(!rows.some(b => b.room === room && b.start <= d && b.end > d)));
  function apply(state, event) {
    if (!event || typeof event.id !== "string" || !/^[a-z][a-z0-9-]{0,80}$/.test(event.id) || !Number.isSafeInteger(event.version) || event.version < 1 || !["upsert","cancel"].includes(event.op)) return {state, code:"invalid"};
    if ((state.versions[event.id] || 0) >= event.version) return {state, code:"duplicate"};
    const existing = state.rows.find(x => x.id === event.id);
    if (event.op === "cancel" && !existing) return {state, code:"missing"};
    const item = event.op === "cancel" ? existing : event;
    if (!ROOMS.includes(item.room) || ![...OTA, "direct","block"].includes(item.kind) || !Number.isInteger(item.start) || !Number.isInteger(item.end) || item.start < 0 || item.end > DAYS || item.start >= item.end || (existing && (existing.kind !== item.kind || existing.room !== item.room))) return {state, code:"invalid"};
    const {room, start, end, kind} = item;
    const other = state.rows.filter(x => x.id !== event.id);
    if (event.op === "upsert" && other.some(x => x.room === room && x.start < end && x.end > start)) return {state, code:"overlap"};
    const rows = event.op === "cancel" ? other : [...other, {id:event.id, room, start, end, kind, version:event.version}];
    const from = availability(state.rows, room), to = availability(rows, room);
    const changed = to.flatMap((v,d) => v === from[d] ? [] : [{day:d, available:v}]);
    const record = {id:event.id, room, start, end, kind, action:event.op === "cancel" ? "cancel" : existing ? "change" : "add", changed};
    return {state:{rows, versions:{...state.versions, [event.id]:event.version}, events:[record, ...state.events].slice(0,12)}, code:"ok"};
  }
  const api = {DAYS, OTA, ROOMS, create, availability, apply};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HotelInventory = api;
})(globalThis);
