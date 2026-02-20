// Robust parsing for a variety of booking payloads (Graph getSchedule, mixed maps, arrays)

function getDateRangeForDay(dateStr) {
  const start = new Date(`${dateStr}T00:00:00`);
  const end = new Date(`${dateStr}T23:59:59.999`);
  return { start, end };
}

function toDate(dlike) {
  if (!dlike) return null;
  if (typeof dlike === "string") return new Date(dlike);
  if (typeof dlike === "object" && dlike.dateTime) return new Date(dlike.dateTime);
  return null;
}

function overlapsDay(item, dayStart, dayEnd) {
  if (!item) return false;
  const s = toDate(item.start);
  const e = toDate(item.end);
  if (!s || !e) return false;
  return !(e <= dayStart || s >= dayEnd);
}

// ---------- array helpers (legacy event arrays) ----------
export function extractBookingsArray(resp) {
  if (!resp) return [];
  if (Array.isArray(resp)) return resp;
  const candidateKeys = [
    "bookings",
    "events",
    "items",
    "value",
    "results",        // support backend { results: [...] }
    "resultsArray",
    "data",
  ];
  for (const k of candidateKeys) {
    if (Array.isArray(resp[k])) return resp[k];
  }
  return [];
}

// ---------- map helpers (array -> email:items[]) ----------
export function mapBookingsByEmail(bookingsArr) {
  const map = {};
  for (const b of bookingsArr) {
    const email =
      (b.email ||
        b.emailAddress ||        // support emailAddress field
        b.resourceEmail ||
        b.mailbox ||
        b.scheduleId ||
        b.attendee) &&
      String(
        b.email || b.emailAddress || b.resourceEmail || b.mailbox || b.scheduleId || b.attendee
      ).toLowerCase();
    if (!email || !email.includes("@")) continue;
    if (!map[email]) map[email] = [];
    map[email].push(b);
  }
  return map;
}

// ---------- email→array helper from response blobs (returns { map, keys }) ----------
export function extractBookingsEmailMap(resp) {
  const out = {};
  const put = (email, arrOrItem) => {
    const key = String(email || "").toLowerCase();
    if (!key.includes("@")) return;
    const arr = Array.isArray(arrOrItem) ? arrOrItem : [arrOrItem];
    if (!out[key]) out[key] = [];
    out[key].push(...arr);
  };

  if (!resp || typeof resp !== "object") {
    return { map: out, keys: [] };
  }

  // 1) { results: [ { email/emailAddress, events?, attendeeNames?, booked? }, ... ] }
  if (Array.isArray(resp.results)) {
    for (const it of resp.results) {
      const email = it?.email || it?.emailAddress || it?.mailbox || it?.id;
      if (!email) continue;
      const arr =
        Array.isArray(it.events) && it.events.length > 0
          ? it.events
          : (it.booked || (Array.isArray(it.attendeeNames) && it.attendeeNames.length > 0))
          ? [{ subject: it.subject || "Booked", showAs: "busy" }]
          : [];
      if (arr.length > 0) put(email, arr);
    }
    return { map: out, keys: Object.keys(out) };
  }

  // 2) { bookings|events|items|value: [ { ... } ] } (legacy)
  const candidateKeys = ["bookings", "events", "items", "value"];
  for (const k of candidateKeys) {
    if (Array.isArray(resp[k])) {
      for (const it of resp[k]) {
        const email = it?.email || it?.emailAddress || it?.mailbox || it?.scheduleId || it?.id;
        if (email) put(email, it);
      }
      return { map: out, keys: Object.keys(out) };
    }
  }

  // 3) Map-like object: { email: { items:[...] } }
  for (const [email, payload] of Object.entries(resp)) {
    if (!email.includes("@")) continue;
    const arr =
      payload?.events ||
      payload?.bookings ||
      payload?.items ||
      payload?.value;
    if (Array.isArray(arr)) put(email, arr);
  }

  return { map: out, keys: Object.keys(out) };
}

// ---------- free/busy style: infer busy if any overlapping items on the day ----------
export function extractFreeBusyEmailMap(resp, dateStr) {
  const out = {};
  const { start: dayStart, end: dayEnd } = getDateRangeForDay(dateStr);
  if (!resp || typeof resp !== "object") return out;

  const consider = (email, payload) => {
    const key = String(email || "").toLowerCase();
    if (!key.includes("@")) return;

    const arrays = [];
    const candidates = ["scheduleItems", "items", "value", "bookings", "events"];
    for (const k of candidates) {
      const arr = Array.isArray(payload?.[k]) ? payload[k] : null;
      if (arr) arrays.push(arr);
    }
    if (Array.isArray(payload)) arrays.push(payload);

    const flat = arrays.flat();
    const busyStatuses = new Set(["busy", "booked", "oof", "outofoffice", "workingelsewhere", "unavailable"]);
    const freeStatuses = new Set(["free", "available", "unknown"]);
    const anyBusy =
      flat.length > 0 &&
      flat.some((it) => {
        const status = String(it?.status || it?.showAs || "").toLowerCase();
        if (!status) return overlapsDay(it, dayStart, dayEnd);
        if (busyStatuses.has(status)) return true;
        if (freeStatuses.has(status)) return false;
        return overlapsDay(it, dayStart, dayEnd);
      });

    if (anyBusy) {
      out[key] = { displayName: "Booked", raw: payload };
    }
  };

  // Special-case { results: [...] }
  if (Array.isArray(resp.results)) {
    for (const it of resp.results) {
      const email = it?.email || it?.emailAddress || it?.mailbox || it?.id;
      if (!email) continue;
      if (Array.isArray(it.events) && it.events.length > 0) {
        consider(email, { events: it.events });
      } else if (it.booked || (Array.isArray(it.attendeeNames) && it.attendeeNames.length > 0)) {
        consider(email, [{ showAs: "busy", start: { dateTime: `${dateStr}T08:00:00` }, end: { dateTime: `${dateStr}T18:00:00` } }]);
      }
    }
    return out;
  }

  // Generic map/array fallbacks
  if (resp.results && typeof resp.results === "object") {
    const r = resp.results;
    if (Array.isArray(r)) {
      for (const entry of r) {
        const email = entry?.scheduleId || entry?.email || entry?.emailAddress || entry?.mailbox || entry?.id;
        consider(email, entry);
      }
    } else if (typeof r === "object") {
      for (const [email, payload] of Object.entries(r)) consider(email, payload);
    }
  } else {
    for (const [k, v] of Object.entries(resp)) consider(k, v);
  }

  return out;
}
