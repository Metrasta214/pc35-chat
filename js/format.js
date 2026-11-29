const UNAVAILABLE_DATE = "Fecha no disponible";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UTC_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?Z$/;

export function isUuid(value) {
  return typeof value === "string" && UUID.test(value);
}

// Matches the code-point limit used by the backend, including supplementary characters.
export function countCharacters(text) {
  return typeof text === "string" ? Array.from(text).length : 0;
}

function utcKey(value) {
  if (typeof value !== "string") return null;
  const match = UTC_ISO.exec(value);
  if (!match) return null;

  const [, year, month, day, hour, minute, second, fraction = ""] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    y < 1000 || m < 1 || m > 12 || d < 1 || d > days[m - 1] ||
    Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59
  ) return null;

  // Equal-length UTC strings retain all six microsecond digits when sorted.
  return `${year}-${month}-${day}T${hour}:${minute}:${second}.${fraction.padEnd(6, "0")}Z`;
}

export function formatLocalDate(iso, { locale = "es-MX", timeZone } = {}) {
  const key = utcKey(iso);
  if (!key) return UNAVAILABLE_DATE;
  try {
    const options = {
      year: "numeric", month: "short", day: "2-digit",
      hour: "2-digit", minute: "2-digit",
    };
    if (timeZone !== undefined) options.timeZone = timeZone;
    // Date is used only for presentation; it never determines message order.
    return new Intl.DateTimeFormat(locale, options).format(new Date(key));
  } catch {
    return UNAVAILABLE_DATE;
  }
}

function messageId(value) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return BigInt(value);
  }
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) return BigInt(value);
  throw new TypeError("El identificador de un mensaje no es válido.");
}

function list(items, label) {
  if (!Array.isArray(items)) throw new TypeError(`La lista de ${label} no es válida.`);
  if (items.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
    throw new TypeError(`Los datos de ${label} no son válidos.`);
  }
}

export function sortMessages(items) {
  list(items, "mensajes");
  const seen = new Set();
  const ordered = items.map((item) => {
    const key = utcKey(item.creado_en);
    if (!key) throw new TypeError("La fecha de un mensaje no es válida.");
    const id = messageId(item.id);
    if (seen.has(id)) throw new TypeError("La lista contiene mensajes repetidos.");
    seen.add(id);
    return { item, key, id };
  });
  ordered.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return ordered.map(({ item }) => item);
}

export function sortConversations(items) {
  list(items, "conversaciones");
  const seen = new Set();
  const ordered = items.map((item) => {
    if (!isUuid(item.id)) throw new TypeError("El identificador de una conversación no es válido.");
    const id = item.id.toLowerCase();
    if (seen.has(id)) throw new TypeError("La lista contiene conversaciones repetidas.");
    seen.add(id);
    const key = utcKey(item.actualizada_en ?? item.creada_en);
    if (!key) throw new TypeError("La fecha de una conversación no es válida.");
    return { item, key, id };
  });
  ordered.sort((a, b) => a.key > b.key ? -1 : a.key < b.key ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return ordered.map(({ item }) => item);
}
