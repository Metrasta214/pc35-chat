import { ApiError } from "./api.js?v=44";
import { countCharacters, isUuid, sortConversations, sortMessages } from "./format.js";

const PENDING_KEY = "pc35.pending.v1";
const ACTIVE_KEY = "pc35.active.v1";
const EMPTY = Object.freeze([]);
const MAX_PAGES = 100;
const MESSAGES = Object.freeze({
  INVALID_RESPONSE: "No se pudo verificar la respuesta del servicio.",
  INVALID_SELECTION: "Selecciona una conversación válida.",
  INVALID_TITLE: "El título debe tener entre 1 y 180 caracteres.",
  INVALID_TOPIC: "Selecciona un tema del 1 al 5.",
  INVALID_QUESTION: "La pregunta debe tener entre 1 y 2000 caracteres.",
  INVALID_INTEGRATION: "Selecciona la integración nativo o http.",
  INVALID_UUID: "No se pudo crear un identificador válido para la pregunta.",
  STORAGE: "No se pudo guardar el identificador de la pregunta en este navegador. Revisa el almacenamiento antes de enviarla.",
  PENDING: "La pregunta sigue pendiente. Consulta su estado antes de enviar otra en esta conversación.",
  UNKNOWN: "No se pudo confirmar la operación. Consulta el estado de la pregunta antes de repetirla.",
  CREATE_UNKNOWN: "No se confirmó la creación. Revisa la lista de conversaciones antes de volver a crearla.",
  FAILED: "La solicitud anterior terminó con error. Revisa su registro antes de enviar otra pregunta.",
  ARCHIVED: "La conversación no está activa.",
});

class ControllerError extends Error {
  constructor(code) { super(MESSAGES[code] || MESSAGES.UNKNOWN); }
}

function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function text(value, maximum) {
  if (typeof value !== "string" || !value.trim() || countCharacters(value) > maximum) return false;
  // A lone surrogate is not UTF-8 text accepted by the Python backend.
  return !Array.from(value).some((character) => {
    const point = character.codePointAt(0);
    return point >= 0xD800 && point <= 0xDFFF;
  });
}

function invalid() { throw new ControllerError("INVALID_RESPONSE"); }
function safeMessage(error) {
  return error instanceof ApiError || error instanceof ControllerError ? error.message : MESSAGES.UNKNOWN;
}

function conversation(value) {
  if (!object(value) || !isUuid(value.id) || !Number.isInteger(value.tema_id) ||
      value.tema_id < 1 || value.tema_id > 5 || !text(value.titulo, 180) ||
      !["activa", "archivada"].includes(value.estado)) invalid();
  const row = {
    id: value.id.toLowerCase(), tema_id: value.tema_id, titulo: value.titulo,
    estado: value.estado, creada_en: value.creada_en,
    ...(value.actualizada_en !== undefined ? { actualizada_en: value.actualizada_en } : {}),
  };
  // Validate both UTC dates, even when the sorting key is actualizada_en.
  sortConversations([{ ...row, actualizada_en: row.creada_en }]);
  if (row.actualizada_en !== undefined) sortConversations([{ id: row.id, creada_en: row.actualizada_en }]);
  sortConversations([row]);
  return Object.freeze(row);
}

function message(value, conversationId) {
  if (!object(value) || !["user", "assistant"].includes(value.rol) ||
      !["recibido", "completado", "error"].includes(value.estado) ||
      !text(value.contenido, value.rol === "user" ? 4000 : 16000) ||
      (value.rol === "assistant" && value.estado !== "completado")) invalid();
  for (const key of ["conversation_id", "conversacion_id"]) {
    if (value[key] !== undefined && value[key] !== conversationId) invalid();
  }
  const row = Object.freeze({
    id: value.id, rol: value.rol, contenido: value.contenido,
    estado: value.estado, creado_en: value.creado_en,
  });
  sortMessages([row]);
  return row;
}

function sameRows(left, right) {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index];
    const keys = Object.keys(item);
    return keys.length === Object.keys(other).length && keys.every((key) => item[key] === other[key]);
  });
}

function prewriteRejection(error) {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "GENERATION_NOT_READY" || error.code === "ORIGIN_NOT_ALLOWED") return true;
  if (error.status === 429 && error.code === "RATE_LIMITED") return true;
  return [400, 409].includes(error.status) && [
    "INVALID_INPUT", "REQUEST_ID_CONFLICT", "CONVERSATION_BUSY", "CONVERSATION_NOT_ACTIVE",
  ].includes(error.code);
}

/** DOM-free coordinator. Only confirmed backend rows enter messages. */
export function createChatController({ api, onState = () => {}, storage, uuid } = {}) {
  if (!api || typeof api.request !== "function") throw new TypeError("Se requiere una API de Chat.");
  if (typeof onState !== "function") throw new TypeError("Se requiere una función para recibir el estado.");
  let localStorage = storage;
  if (localStorage === undefined) {
    try { localStorage = globalThis.localStorage; } catch { localStorage = null; }
  }
  const newUuid = uuid || (() => globalThis.crypto.randomUUID());
  const pendingByChat = new Map();
  const usedRequestIds = new Set();
  let restored = false;
  let savedActive = null;
  let state = Object.freeze({
    conversations: EMPTY, messages: EMPTY, activeId: null, busy: false,
    loadingLabel: "", error: null, pending: null, connected: false,
  });

  function publish(changes = {}) {
    const next = { ...state, ...changes };
    next.pending = pendingByChat.get(next.activeId) || null;
    for (const field of ["conversations", "messages"]) {
      if (next[field] !== state[field]) {
        next[field] = sameRows(state[field], next[field]) ? state[field] : Object.freeze(next[field]);
      }
    }
    state = Object.freeze(next);
    // A rendering failure cannot skip lock release or change a turn's outcome.
    try { onState(state); } catch { /* State remains inspectable through snapshot(). */ }
  }

  function restore() {
    if (restored) return;
    try {
      if (!localStorage || typeof localStorage.getItem !== "function" || typeof localStorage.setItem !== "function") {
        throw new Error();
      }
      const raw = localStorage.getItem(PENDING_KEY);
      const entries = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(entries) || entries.length > 100) throw new Error();
      const loaded = new Map();
      const requestIds = new Set();
      for (const pair of entries) {
        if (!object(pair) || Object.keys(pair).length !== 2 ||
            !isUuid(pair.conversation_id) || !isUuid(pair.request_id)) throw new Error();
        const cid = pair.conversation_id.toLowerCase();
        const rid = pair.request_id.toLowerCase();
        if (loaded.has(cid) || requestIds.has(rid)) throw new Error();
        loaded.set(cid, Object.freeze({ conversation_id: cid, request_id: rid }));
        requestIds.add(rid);
      }
      for (const [cid, pair] of loaded) pendingByChat.set(cid, pair);
      for (const rid of requestIds) usedRequestIds.add(rid);
      // Remembering the selection is optional; the durable pending map is mandatory.
      try {
        const active = localStorage.getItem(ACTIVE_KEY);
        savedActive = isUuid(active) ? active.toLowerCase() : null;
      } catch { savedActive = null; }
      restored = true;
    } catch { throw new ControllerError("STORAGE"); }
  }

  function persistPending(next) {
    try {
      const encoded = JSON.stringify([...next.values()]);
      localStorage.setItem(PENDING_KEY, encoded);
      if (localStorage.getItem(PENDING_KEY) !== encoded) throw new Error();
    } catch { throw new ControllerError("STORAGE"); }
  }

  function rememberActive(id) {
    savedActive = id;
    try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* Optional preference. */ }
  }

  async function run(label, work) {
    if (state.busy) return false;
    publish({ busy: true, loadingLabel: label, error: null });
    try {
      restore();
      return await work();
    } catch (error) {
      publish({ error: safeMessage(error), connected: false });
      return false;
    } finally {
      publish({ busy: false, loadingLabel: "" });
    }
  }

  async function loadConversations() {
    const body = await api.request({ accion: "listar_conversaciones" });
    if (!object(body) || !Array.isArray(body.items) || body.next_cursor !== null) invalid();
    const rows = sortConversations(body.items.map(conversation));
    publish({ conversations: rows, connected: true });
    return rows;
  }

  async function loadMessages(id) {
    const rows = [];
    const cursors = new Set();
    let cursor;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const body = await api.request({
        accion: "obtener_mensajes", conversation_id: id, limit: 100,
        ...(cursor !== undefined ? { cursor } : {}),
      });
      if (!object(body) || !Array.isArray(body.items) || body.items.length > 100 ||
          (body.conversation_id !== undefined && body.conversation_id !== id)) invalid();
      rows.push(...body.items.map((item) => message(item, id)));
      const next = body.next_cursor;
      if (next === null) return sortMessages(rows);
      if (typeof next !== "string" || !/^[A-Za-z0-9_-]{1,512}$/.test(next) ||
          cursors.has(next) || body.items.length === 0) invalid();
      cursors.add(next);
      cursor = next;
    }
    invalid();
  }

  async function activate(id) {
    const rows = await loadMessages(id);
    rememberActive(id);
    publish({ activeId: id, messages: rows, connected: true });
  }

  function removePending(pair) {
    const next = new Map(pendingByChat);
    next.delete(pair.conversation_id);
    persistPending(next);
    pendingByChat.delete(pair.conversation_id);
    publish();
  }

  async function consumeTurn(body, pair) {
    if (!object(body) || body.conversation_id !== pair.conversation_id ||
        body.request_id !== pair.request_id) invalid();
    if (body.estado === "error" && body.ok === false && object(body.error) && body.error.code === "REQUEST_FAILED") {
      removePending(pair);
      publish({ error: MESSAGES.FAILED, connected: true });
      return false;
    }
    if (body.ok !== true || !["recibido", "procesando", "completado"].includes(body.estado)) invalid();
    if (body.estado !== "completado") {
      const rows = await loadMessages(pair.conversation_id);
      if (state.activeId === pair.conversation_id) publish({ messages: rows });
      publish({ error: MESSAGES.PENDING, connected: true });
      return false;
    }
    if (!text(body.respuesta, 16000)) invalid();
    // format.js validates the numeric ID and UTC timestamp with microsecond precision.
    sortMessages([{ id: body.message_assistant_id, creado_en: body.creada_en }]);
    publish({ loadingLabel: "Verificando historial guardado…" });
    const rows = await loadMessages(pair.conversation_id);
    const assistant = rows.find((row) => String(row.id) === String(body.message_assistant_id));
    if (!assistant || assistant.rol !== "assistant" || assistant.estado !== "completado" ||
        assistant.contenido !== body.respuesta || assistant.creado_en !== body.creada_en) invalid();
    if (state.activeId === pair.conversation_id) publish({ messages: rows, connected: true });
    removePending(pair);
    publish({ error: null, connected: true });
    // Refresh ordering after the persisted turn. A read failure cannot revoke the
    // already verified completion or cause the question to be sent again.
    try { await loadConversations(); } catch { /* Historial confirmado disponible. */ }
    return true;
  }

  async function recoverPair(pair, { clearIfMissing = false, originalError } = {}) {
    publish({ loadingLabel: "Consultando estado guardado…" });
    try {
      const body = await api.request({ accion: "consultar_estado", ...pair });
      return await consumeTurn(body, pair);
    } catch (error) {
      if (clearIfMissing && error instanceof ApiError && error.status === 404 && error.code === "NOT_FOUND") {
        removePending(pair);
        publish({ error: safeMessage(originalError), connected: true });
        return false;
      }
      publish({ error: error instanceof ControllerError ? error.message : MESSAGES.UNKNOWN, connected: false });
      return false;
    }
  }

  async function init() {
    return run("Cargando conversaciones…", async () => {
      const rows = await loadConversations();
      const id = rows.find((row) => row.id === savedActive)?.id ||
        rows.find((row) => pendingByChat.has(row.id))?.id || rows[0]?.id;
      if (!id) { publish({ activeId: null, messages: EMPTY }); return true; }
      await activate(id);
      const pair = pendingByChat.get(id);
      return pair ? recoverPair(pair) : true;
    });
  }

  async function select(id) {
    return run("Cargando mensajes…", async () => {
      if (!isUuid(id) || !state.conversations.some((row) => row.id === id.toLowerCase())) {
        throw new ControllerError("INVALID_SELECTION");
      }
      const canonical = id.toLowerCase();
      await activate(canonical);
      const pair = pendingByChat.get(canonical);
      return pair ? recoverPair(pair) : true;
    });
  }

  async function create({ tema_id, titulo } = {}) {
    return run("Creando conversación…", async () => {
      if (!Number.isInteger(tema_id) || tema_id < 1 || tema_id > 5) throw new ControllerError("INVALID_TOPIC");
      if (typeof titulo !== "string" || !text(titulo.trim(), 180)) throw new ControllerError("INVALID_TITLE");
      let created;
      try {
        created = conversation(await api.request({ accion: "crear_conversacion", tema_id, titulo: titulo.trim() }));
        if (created.tema_id !== tema_id || created.titulo !== titulo.trim() ||
            state.conversations.some((row) => row.id === created.id)) invalid();
      } catch (error) {
        // A lost 201 can still represent a committed create. Read before the
        // user decides whether another create is needed; never replay its POST.
        try { await loadConversations(); } catch { /* Original result remains uncertain. */ }
        publish({ error: error instanceof ApiError && [400, 409].includes(error.status)
          ? safeMessage(error) : MESSAGES.CREATE_UNKNOWN });
        return false;
      }
      const rows = sortConversations([...state.conversations, created]);
      rememberActive(created.id);
      publish({ conversations: rows, activeId: created.id, messages: EMPTY, connected: true });
      return true;
    });
  }

  async function archive(id) {
    return run("Borrando conversación…", async () => {
      if (!isUuid(id) || !state.conversations.some(row => row.id === id)) throw new ControllerError("INVALID_SELECTION");
      if (pendingByChat.has(id)) throw new ControllerError("PENDING");
      const body = await api.request({ accion: "eliminar_conversacion", conversation_id: id });
      if (body?.ok !== true || body.conversation_id !== id || body.estado !== "archivada") invalid();
      const rows = state.conversations.filter(row => row.id !== id);
      const wasActive = state.activeId === id;
      publish({ conversations: rows, ...(wasActive ? { activeId: null, messages: EMPTY } : {}), connected: true });
      if (wasActive && rows[0]) await activate(rows[0].id);
      return true;
    });
  }

  async function send({ pregunta, integracion } = {}) {
    return run("Enviando pregunta…", async () => {
      const current = state.conversations.find((row) => row.id === state.activeId);
      if (!current) throw new ControllerError("INVALID_SELECTION");
      if (current.estado !== "activa") throw new ControllerError("ARCHIVED");
      if (pendingByChat.has(current.id)) throw new ControllerError("PENDING");
      if (typeof pregunta !== "string" || !text(pregunta.trim(), 2000)) throw new ControllerError("INVALID_QUESTION");
      if (!["nativo", "http"].includes(integracion)) throw new ControllerError("INVALID_INTEGRATION");
      let requestId;
      try { requestId = newUuid(); } catch { throw new ControllerError("INVALID_UUID"); }
      if (!isUuid(requestId) || usedRequestIds.has(requestId.toLowerCase())) throw new ControllerError("INVALID_UUID");
      const pair = Object.freeze({ conversation_id: current.id, request_id: requestId.toLowerCase() });
      const next = new Map(pendingByChat);
      next.set(current.id, pair);
      if (next.size > 100) throw new ControllerError("STORAGE");
      // This write must succeed before the only POST which can invoke the model.
      persistPending(next);
      pendingByChat.set(current.id, pair);
      usedRequestIds.add(pair.request_id);
      publish();
      try {
        const body = await api.request({ accion: "enviar_mensaje", ...pair, pregunta: pregunta.trim(), integracion });
        return await consumeTurn(body, pair);
      } catch (error) {
        return recoverPair(pair, { clearIfMissing: prewriteRejection(error), originalError: error });
      }
    });
  }

  async function recover() {
    return run("Consultando estado guardado…", async () => {
      const pair = pendingByChat.get(state.activeId);
      if (!pair) return true;
      return recoverPair(pair);
    });
  }

  return Object.freeze({
    init, select, create, archive, send, recover,
    snapshot: () => state,
    get state() { return state; },
  });
}
