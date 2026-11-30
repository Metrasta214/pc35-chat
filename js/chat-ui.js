import { renderAssistantContent } from "./message-format.js";
import { formatLocalDate, isUuid, sortConversations, sortMessages } from "./format.js";

const TOPICS = Object.freeze({
  1: "Inteligencia artificial",
  2: "Redes",
  3: "Programación",
  4: "Bases de datos",
  5: "IoT",
});
const ROLES = Object.freeze({ user: "Tú", assistant: "Asistente" });
const STATES = Object.freeze({ recibido: "Recibido", completado: "Completado", error: "Error" });
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function text(value, label, { empty = false } = {}) {
  if (typeof value !== "string" || (!empty && !value.trim())) {
    throw new TypeError(`${label} no es válido.`);
  }
  return value;
}

function topic(item) {
  if (item.tema !== undefined) return text(item.tema, "El tema");
  if (Number.isInteger(item.tema_id) && hasOwn(TOPICS, item.tema_id)) return TOPICS[item.tema_id];
  throw new TypeError("El tema de una conversación no es válido.");
}

export function createChatUI(root = document, { onSelect = () => {}, onDelete = () => {} } = {}) {
  if (!root || typeof root.querySelector !== "function" || typeof onSelect !== "function") {
    throw new TypeError("La configuración de la interfaz no es válida.");
  }
  const doc = root.ownerDocument ?? root;
  if (typeof doc.createElement !== "function" || typeof doc.createDocumentFragment !== "function") {
    throw new TypeError("El documento de la interfaz no es válido.");
  }
  function required(selector) {
    const element = root.querySelector(selector);
    if (!element) throw new TypeError(`Falta un elemento de la interfaz: ${selector}.`);
    return element;
  }

  const conversations = required("#conversation-list");
  const historyEmpty = required("#history-empty");
  const messages = required("#message-list");
  const empty = required("#empty-state");
  const loading = required("#loading-status");
  const loadingLabel = required("#loading-label");
  const error = required("#error-banner");
  const errorMessage = required("#error-message");
  const title = required("#conversation-title");
  const subtitle = required("#conversation-subtitle");
  const connection = required("#connection-status");

  if (conversations.tagName.toLowerCase() !== "ul") {
    throw new TypeError("La lista de conversaciones debe ser una lista HTML.");
  }
  messages.setAttribute("role", "log");
  messages.setAttribute("aria-live", "polite");
  messages.setAttribute("aria-relevant", "additions");
  messages.setAttribute("aria-atomic", "false");
  messages.setAttribute("aria-busy", "false");

  function element(tag, className, content) {
    const node = doc.createElement(tag);
    node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function renderConversations(items, activeId = null) {
    if (activeId !== null && !isUuid(activeId)) {
      throw new TypeError("La conversación activa no es válida.");
    }
    // Validate the whole snapshot before replacing any existing UI.
    const rows = sortConversations(items).map((item) => ({
      item, title: text(item.titulo, "El título de una conversación"), topic: topic(item),
    }));
    const fragment = doc.createDocumentFragment();
    for (const row of rows) {
      const item = element("li", "conversation-item");
      const button = element("button", "conversation-button");
      const selectedId = row.item.id;
      button.type = "button";
      button.dataset.conversationId = selectedId;
      if (activeId !== null && activeId.toLowerCase() === selectedId.toLowerCase()) {
        button.classList.add("is-active");
        button.setAttribute("aria-current", "true");
      }
      button.append(element("span", "conversation-title", row.title));
      const meta = element("span", "conversation-meta");
      const date = row.item.actualizada_en ?? row.item.creada_en;
      const time = element("time", "conversation-time", formatLocalDate(date));
      time.dateTime = date;
      meta.append(element("span", "conversation-topic", row.topic), time);
      button.append(meta);
      button.addEventListener("click", () => onSelect(selectedId));
      item.append(button);
      const remove = element("button", "btn delete-conversation", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", "Borrar conversación: " + row.title);
      remove.title = "Borrar conversación";
      remove.addEventListener("click", () => onDelete(selectedId));
      item.append(remove);
      fragment.append(item);
    }
    conversations.replaceChildren(fragment);
    conversations.hidden = rows.length === 0;
    historyEmpty.hidden = rows.length > 0;
  }

  function renderMessages(items) {
    const ordered = sortMessages(items);
    for (const item of ordered) {
      if (
        typeof item.rol !== "string" || !hasOwn(ROLES, item.rol) ||
        typeof item.estado !== "string" || !hasOwn(STATES, item.estado)
      ) {
        throw new TypeError("El rol o estado de un mensaje no es válido.");
      }
      text(item.contenido, "El contenido de un mensaje");
    }

    const fragment = doc.createDocumentFragment();
    for (const item of ordered) {
      const article = element("article", `message message--${item.rol}`);
      article.dataset.messageId = String(item.id);
      article.setAttribute("aria-label", item.rol === "user" ? "Tu mensaje" : "Mensaje del asistente");
      const meta = element("div", "message-meta");
      const time = element("time", "message-time", formatLocalDate(item.creado_en));
      time.dateTime = item.creado_en;
      meta.append(
        element("span", "message-author", ROLES[item.rol]),
        time,
        element("span", "message-state", STATES[item.estado]),
      );
      article.append(meta, item.rol === "assistant" ? renderAssistantContent(doc, item.contenido) : element("pre", "message-content", item.contenido));
      fragment.append(article);
    }
    messages.replaceChildren(fragment);
    messages.hidden = ordered.length === 0;
    empty.hidden = ordered.length > 0;
  }

  function setLoading(isLoading, label = "Cargando conversación…") {
    if (typeof isLoading !== "boolean") throw new TypeError("El estado de carga no es válido.");
    text(label, "El texto de carga");
    loadingLabel.textContent = label;
    loading.hidden = !isLoading;
    messages.setAttribute("aria-busy", String(isLoading));
    empty.hidden = isLoading || messages.childElementCount > 0;
  }

  function setError(message = "", { focus = false } = {}) {
    text(message, "El mensaje de error", { empty: true });
    if (typeof focus !== "boolean") throw new TypeError("La opción de foco no es válida.");
    const visible = message.trim().length > 0;
    errorMessage.textContent = visible ? message : "";
    error.hidden = !visible;
    if (visible && focus) {
      if (!error.hasAttribute("tabindex")) error.tabIndex = -1;
      error.focus();
    }
  }

  function setConversation(conversationTitle, conversationSubtitle = "") {
    text(conversationTitle, "El título", { empty: true });
    text(conversationSubtitle, "El subtítulo", { empty: true });
    title.textContent = conversationTitle;
    subtitle.textContent = conversationSubtitle;
  }

  function setConnectionStatus(value) {
    connection.textContent = text(value, "El estado de conexión", { empty: true });
  }

  return Object.freeze({
    renderConversations, renderMessages, setLoading, setError, setConversation, setConnectionStatus,
  });
}
