import { browserToken } from "./browser-identity.js";
const ALLOWED_ORIGIN = "https://alvaromm.app.n8n.cloud";
const WEBHOOK_PATH = "/webhook/pc35-chat-demo";
const DEFAULT_TIMEOUT_MS = 100_000;

const MESSAGES = Object.freeze({
  COOKIE_UNAVAILABLE: "Activa las cookies de este sitio para guardar tus conversaciones en este navegador.",
  SERVICE_DISABLED: "El servicio todavía no está habilitado.",
  ENDPOINT_NOT_CONFIGURED: "El servicio todavía no tiene una dirección configurada.",
  ENDPOINT_NOT_ALLOWED: "La dirección configurada para el servicio no es válida.",
  INVALID_CONFIGURATION: "La configuración del servicio no es válida.",
  INVALID_INPUT: "Revisa los datos de la solicitud.",
  INVALID_RESPONSE: "El servicio devolvió una respuesta que no se pudo interpretar.",
  NETWORK_ERROR: "No se pudo confirmar la respuesta del servicio. Revisa el estado antes de repetir la operación.",
  TIMEOUT: "La solicitud tardó demasiado. Consulta su estado antes de repetirla.",
  HTTP_ERROR: "El servicio no pudo completar la solicitud.",
  NOT_FOUND: "No se encontró la conversación o la solicitud.",
  ORIGIN_NOT_ALLOWED: "Este sitio no tiene permiso para usar el servicio.",
  INTEGRATION_UNAVAILABLE: "La integración del servicio no está disponible.",
  BACKEND_UNAVAILABLE: "El servicio de datos no está disponible.",
  GENERATION_NOT_READY: "La generación de respuestas todavía no está habilitada.",
  CONFLICT: "La solicitud entra en conflicto con el estado guardado.",
  REQUEST_ID_CONFLICT: "La solicitud ya está vinculada a otra pregunta.",
  CONVERSATION_BUSY: "La conversación tiene una pregunta pendiente.",
  CONVERSATION_NOT_ACTIVE: "La conversación no está activa.",
  INCONSISTENT_STATE: "No se pudo verificar el estado de la solicitud.",
  REQUEST_FAILED: "La solicitud anterior terminó con error.",
  REQUEST_STATE_UNKNOWN: "No se confirmó la operación. Consulta su estado antes de repetirla.",
  INVALID_BACKEND_RESPONSE: "No se pudo verificar la respuesta del servicio.",
  RATE_LIMITED: "Se alcanzó el límite de solicitudes. Intenta más tarde.",
  OPENAI_UNAVAILABLE: "No se obtuvo una respuesta. Consulta el estado antes de repetir la pregunta.",
  OPENAI_RESPONSE_INVALID: "No se recibió una respuesta completa. Consulta el estado antes de repetir la pregunta.",
});

const ACTIONS = Object.freeze({
  eliminar_conversacion: { required: ["conversation_id"], optional: [] },
  crear_conversacion: { required: ["tema_id", "titulo"], optional: [] },
  listar_conversaciones: { required: [], optional: [] },
  obtener_mensajes: { required: ["conversation_id"], optional: ["limit", "cursor"] },
  consultar_estado: { required: ["conversation_id", "request_id"], optional: [] },
  enviar_mensaje: {
    required: ["conversation_id", "request_id", "pregunta", "integracion"],
    optional: [],
  },
});

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Public errors contain controlled Spanish text, never a raw server message. */
export class ApiError extends Error {
  constructor(code, { status = 0 } = {}) {
    const safeCode = hasOwn(MESSAGES, code) ? code : "HTTP_ERROR";
    super(MESSAGES[safeCode]);
    this.name = "ApiError";
    this.code = safeCode;
    this.status = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0;
  }
}

export { ApiError as SafeApiError };

function configuredEndpoint(endpoint) {
  if (typeof endpoint !== "string" || !endpoint.trim()) {
    throw new ApiError("ENDPOINT_NOT_CONFIGURED");
  }

  const value = endpoint.trim();
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError("ENDPOINT_NOT_ALLOWED");
  }

  if (
    url.origin !== ALLOWED_ORIGIN ||
    url.pathname !== WEBHOOK_PATH ||
    url.username ||
    url.password ||
    value.includes("?") ||
    value.includes("#")
  ) {
    throw new ApiError("ENDPOINT_NOT_ALLOWED");
  }
  return url.href;
}

function requestBody(payload) {
  if (!isObject(payload)) throw new ApiError("INVALID_INPUT");
  const prototype = Object.getPrototypeOf(payload);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ApiError("INVALID_INPUT");
  }

  const action = payload.accion;
  if (typeof action !== "string" || !hasOwn(ACTIONS, action)) {
    throw new ApiError("INVALID_INPUT");
  }
  const rule = ACTIONS[action];
  const fields = ["accion", ...rule.required, ...rule.optional];
  if (
    Object.keys(payload).some((key) => !fields.includes(key)) ||
    rule.required.some((key) => !hasOwn(payload, key))
  ) {
    throw new ApiError("INVALID_INPUT");
  }

  // Only contract primitives are copied. Value/range validation remains on the server.
  const body = { accion: action };
  for (const key of [...rule.required, ...rule.optional]) {
    if (!hasOwn(payload, key)) continue;
    const value = payload[key];
    const valid = key === "tema_id" || key === "limit"
      ? Number.isInteger(value)
      : typeof value === "string" && value.trim().length > 0;
    if (!valid) throw new ApiError("INVALID_INPUT");
    body[key] = value;
  }
  return JSON.stringify(body);
}

function responseError(status, body) {
  const receivedCode = isObject(body) && isObject(body.error) ? body.error.code : null;
  const fallbacks = {
    400: "INVALID_INPUT",
    401: "INTEGRATION_UNAVAILABLE",
    403: "ORIGIN_NOT_ALLOWED",
    404: "NOT_FOUND",
    409: "CONFLICT",
    429: "RATE_LIMITED",
    500: "BACKEND_UNAVAILABLE",
    502: "BACKEND_UNAVAILABLE",
    503: "BACKEND_UNAVAILABLE",
    504: "TIMEOUT",
  };
  const code = typeof receivedCode === "string" && hasOwn(MESSAGES, receivedCode)
    ? receivedCode
    : (fallbacks[status] || "HTTP_ERROR");
  return new ApiError(code, { status });
}

/** Construction never calls the network; request() performs one POST at most. */
export function createChatApi({ enabled = false, endpoint = "", timeoutMs = DEFAULT_TIMEOUT_MS, getBrowserToken = browserToken } = {}) {
  async function request(payload) {
    // Check this first so an unconfigured, disabled app can be instantiated safely.
    if (enabled !== true) throw new ApiError("SERVICE_DISABLED");

    const url = configuredEndpoint(endpoint);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
      throw new ApiError("INVALID_CONFIGURATION");
    }
    const validated = JSON.parse(requestBody(payload));
    let token;
    try { token = getBrowserToken(); } catch { throw new ApiError("COOKIE_UNAVAILABLE"); }
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) throw new ApiError("COOKIE_UNAVAILABLE");
    const body = JSON.stringify({ ...validated, browser_token: token });
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        mode: "cors",
        redirect: "error",
      });
      const text = await response.text();
      let result = null;
      try {
        result = JSON.parse(text);
      } catch {
        // A proxy may return HTML. Its contents never become the public error message.
      }

      if (!response.ok) throw responseError(response.status, result);
      const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json" || !isObject(result)) {
        throw new ApiError("INVALID_RESPONSE", { status: response.status });
      }
      if (result.ok === false) throw responseError(response.status, result);
      return result;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (timedOut || error?.name === "AbortError") throw new ApiError("TIMEOUT");
      throw new ApiError("NETWORK_ERROR");
    } finally {
      clearTimeout(timer);
    }
  }

  return Object.freeze({ request });
}
