import { CHAT_CONFIG } from './config.js?v=29-2';
import { createChatApi } from './api.js?v=44';
import { createChatController } from './chat-controller.js?v=44';
import { createChatUI } from './chat-ui.js?v=47';
import { countCharacters } from './format.js';

// Construction is inert. A disabled page never calls request() or creates a RID.
export const chatApi = createChatApi(CHAT_CONFIG);
const mounts = new WeakMap();
const TOPIC_STARTERS = Object.freeze({
  1: { heading: 'Descubre cómo aprende la IA.', question: '¿Cómo aprende una inteligencia artificial a partir de ejemplos?' },
  2: { heading: 'Conecta tus ideas sobre redes.', question: '¿Cómo viaja un mensaje de un dispositivo a otro en una red?' },
  3: { heading: 'Construye una idea con código.', question: '¿Cómo puedo usar una condición y un ciclo en un programa sencillo?' },
  4: { heading: 'Dale estructura a tus datos.', question: '¿Cómo organizaría los libros y sus autores en una base de datos?' },
  5: { heading: 'Imagina un objeto conectado.', question: '¿Cómo podría un sensor enviar sus mediciones a una aplicación?' },
});

/** Explicit dependencies let local checks mount the real app with a synthetic API. */
export function mountChatApp({ root = globalThis.document, enabled = CHAT_CONFIG.enabled,
  api = chatApi, storage, uuid } = {}) {
  if (!root || typeof root.querySelector !== 'function') throw new TypeError('Se requiere el documento del Chat.');
  if (mounts.has(root)) return mounts.get(root);
  const view = (root.ownerDocument ?? root).defaultView;
  const find = (selector) => root.querySelector(selector);
  const question = find('#question');
  const integration = find('#integration');
  const modelToggle = find('#model-toggle');
  const modelMenu = find('#model-menu');
  const modelOptions = Array.from(root.querySelectorAll('[data-model]'));
  function closeModelMenu({ focus = true } = {}) {
    modelMenu.hidden = true;
    modelToggle.setAttribute('aria-expanded', 'false');
    if (focus) modelToggle.focus();
  }
  function updateModelPicker() {
    const selected = integration.options[integration.selectedIndex]?.textContent || 'OpenAI nativo';
    modelToggle.title = `Modelo: ${selected}`;
    for (const option of modelOptions) option.setAttribute('aria-checked', String(option.dataset.model === integration.value));
  }
  modelToggle.addEventListener('click', () => {
    if (integration.disabled) return;
    if (!modelMenu.hidden) { closeModelMenu(); return; }
    updateModelPicker();
    modelMenu.hidden = false;
    modelToggle.setAttribute('aria-expanded', 'true');
    modelOptions.find(option => option.dataset.model === integration.value)?.focus();
  });
  for (const option of modelOptions) option.addEventListener('click', () => {
    if (integration.disabled) return;
    integration.value = option.dataset.model;
    integration.dispatchEvent(new view.Event('change', { bubbles: true }));
    updateModelPicker();
    closeModelMenu();
  });
  modelMenu.addEventListener('keydown', event => {
    const index = modelOptions.indexOf(root.activeElement);
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); closeModelMenu({ focus: event.key === 'Escape' }); if (event.key === 'Tab') (event.shiftKey ? modelToggle : find('#send-question')).focus(); return; }
    const next = event.key === 'ArrowDown' ? (index + 1) % modelOptions.length : event.key === 'ArrowUp' ? (index - 1 + modelOptions.length) % modelOptions.length : event.key === 'Home' ? 0 : event.key === 'End' ? modelOptions.length - 1 : null;
    if (next !== null) { event.preventDefault(); modelOptions[next].focus(); }
  });
  root.addEventListener('click', event => { if (!modelMenu.hidden && !find('.model-picker').contains(event.target)) closeModelMenu({ focus: false }); });
  const fields = find('#composer-fields');
  const sendButton = find('#send-question');
  const newButton = find('#new-conversation');
  const newDialog = find('#new-dialog');
  const newForm = find('#new-form');
  const newTopic = find('#new-topic');
  const newName = find('#new-name');
  const newError = find('#new-error');
  const newSubmit = newForm.querySelector('[type="submit"]');
  const questionError = find('#question-error');
  const sidebar = find('#chat-sidebar');
  const historyToggle = find('#history-toggle');
  const historyClose = find('#history-close');
  const historyBackdrop = find('#history-backdrop');
  const drawerMain = find('#contenido');
  const institutionBar = find('.institution-bar');
  const pendingNotice = find('#pending-notice');
  const recoverButton = find('#recover-request');
  const topics = new Map(Array.from(newTopic.options).filter((item) => item.value)
    .map((item) => [Number(item.value), item.textContent]));
  const mobile = view.matchMedia('(max-width: 767.98px)');
  const drafts = new Map();
  const submitted = new Map();
  const knownPending = new Map();
  let localDraft = null;
  let lastState = null;
  let lastError;
  let renderedActive = null;
  let renderedConversations;
  let renderedMessages;
  let opener = newButton;
  let prepared = false;
  let controller;

  function setSidebar(open) {
    const isMobile = mobile.matches;
    const wasOpen = sidebar.classList.contains('is-open');
    const showDrawer = isMobile && open;
    sidebar.hidden = false;
    drawerMain.inert = showDrawer;
    institutionBar.inert = showDrawer;
    sidebar.classList.toggle('is-open', showDrawer);
    historyBackdrop.hidden = !showDrawer;
    historyToggle.setAttribute('aria-expanded', String(showDrawer));
    if (showDrawer) {
      closeModelMenu({ focus: false });
      sidebar.inert = false;
      sidebar.removeAttribute('aria-hidden');
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-modal', 'true');
      historyClose.focus({ preventScroll: true });
    } else {
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      if (isMobile) {
        if (wasOpen || sidebar.contains(root.activeElement)) historyToggle.focus({ preventScroll: true });
        sidebar.inert = true;
        sidebar.setAttribute('aria-hidden', 'true');
      } else {
        sidebar.inert = false;
        sidebar.removeAttribute('aria-hidden');
        if (root.activeElement === historyClose) newButton.focus({ preventScroll: true });
      }
    }
  }
  function returnFocus(element) {
    (element.getClientRects().length && !element.disabled ? element : historyToggle).focus();
  }
  function saveDraft(id = renderedActive) {
    if (id) drafts.set(id, { text: question.value, integration: integration.value });
  }
  function updateCount() { find('#question-count').textContent = String(countCharacters(question.value)); }
  function questionIsValid() {
    const value = question.value.trim();
    return value.length > 0 && countCharacters(value) <= 2000;
  }
  function validateQuestion({ announce = true, requireText = false } = {}) {
    const value = question.value.trim();
    const error = requireText && !value ? 'Escribe una pregunta antes de enviarla.'
      : countCharacters(value) > 2000 ? 'La pregunta debe tener hasta 2000 caracteres.' : '';
    if (announce || !questionError.hidden) {
      questionError.textContent = error;
      questionError.hidden = !error;
      question.setAttribute('aria-invalid', String(Boolean(error)));
    }
    return !error;
  }
  function setControls(state) {
    const busy = Boolean(state?.busy);
    const active = state?.conversations.find((item) => item.id === state.activeId);
    fields.disabled = busy || (enabled ? !active : !localDraft);
    integration.disabled = busy;
    modelToggle.disabled = busy || fields.disabled;
    updateModelPicker();
    if (busy) closeModelMenu({ focus: false });
    sendButton.disabled = !enabled || fields.disabled || !questionIsValid() ||
      Boolean(state?.pending) || active?.estado === 'archivada';
    newButton.disabled = busy;
    for (const button of root.querySelectorAll('[data-topic], .conversation-button, .delete-conversation')) button.disabled = busy;
    for (const element of [newSubmit, newTopic, newName, find('#new-close')]) element.disabled = busy;
    recoverButton.disabled = busy || !state?.pending;
    pendingNotice.hidden = !state?.pending;
    find('#question-form').setAttribute('aria-busy', String(busy));
    newForm.setAttribute('aria-busy', String(busy));
  }
  function clearConfirmedDraft(id, expected) {
    const sent = submitted.get(id);
    if (!sent || !expected || sent.requestId !== expected.request_id) return;
    const saved = drafts.get(id);
    if (saved?.text === sent.text) drafts.set(id, { ...saved, text: '' });
    if (renderedActive === id && question.value === sent.text) {
      question.value = '';
      questionError.hidden = true;
      questionError.textContent = '';
      question.removeAttribute('aria-invalid');
      updateCount();
    }
    submitted.delete(id);
    setControls(lastState);
  }
  function announceFailure() {
    if (controller.state.error && !newDialog.open) ui.setError(controller.state.error, { focus: true });
  }

  const ui = createChatUI(root, { onSelect: async (id) => {
    if (!enabled || controller.state.busy) return;
    saveDraft();
    const expected = knownPending.get(id);
    const success = await controller.select(id);
    if (success) clearConfirmedDraft(id, expected);
    if (controller.state.activeId === id && mobile.matches) {
      setSidebar(false);
      if (!fields.disabled) question.focus();
    } else {
      Array.from(root.querySelectorAll('.conversation-button'))
        .find((button) => button.dataset.conversationId === id)?.focus();
      if (!success) announceFailure();
    }
  }, onDelete: (id) => openDelete(id) });

  function render(state) {
    lastState = state;
    if (renderedActive !== state.activeId) {
      saveDraft();
      renderedActive = state.activeId;
      const saved = drafts.get(renderedActive);
      question.value = saved?.text || '';
      integration.value = saved?.integration || 'nativo';
      questionError.hidden = true;
      question.removeAttribute('aria-invalid');
      updateCount();
    }
    if (state.activeId) {
      if (state.pending) {
        knownPending.set(state.activeId, state.pending);
        const sent = submitted.get(state.activeId);
        if (sent && sent.requestId === null) sent.requestId = state.pending.request_id;
      } else knownPending.delete(state.activeId);
    }
    if (renderedConversations !== state.conversations) {
      const focusedId = root.activeElement?.dataset?.conversationId;
      ui.renderConversations(state.conversations, state.activeId);
      renderedConversations = state.conversations;
      if (focusedId) {
        Array.from(root.querySelectorAll('.conversation-button'))
          .find((button) => button.dataset.conversationId === focusedId)?.focus();
      }
    } else {
      for (const button of root.querySelectorAll('.conversation-button')) {
        const selected = button.dataset.conversationId === state.activeId;
        button.classList.toggle('is-active', selected);
        if (selected) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      }
    }
    if (renderedMessages !== state.messages) {
      const space = find('#conversation-space');
      const nearEnd = space.scrollHeight - space.scrollTop - space.clientHeight < 100;
      ui.renderMessages(state.messages);
      renderedMessages = state.messages;
      if (state.messages.length === 0) space.scrollTop = 0;
      else if (nearEnd) space.scrollTop = space.scrollHeight;
    }
    const active = state.conversations.find((item) => item.id === state.activeId);
    const starter = active ? TOPIC_STARTERS[active.tema_id] : null;
    find('.topic-preview').hidden = Boolean(active);
    find('#connection-hint').hidden = Boolean(active);
    find('#topic-recommendation').hidden = !starter;
    find('#empty-state').classList.toggle('has-topic', Boolean(active));
    if (active) {
      ui.setConversation(active.titulo, `${topics.get(active.tema_id)} · Conversación de este navegador`);
      find('#empty-heading').textContent = starter.heading;
      find('#empty-description').textContent = 'Puedes empezar por algo sencillo. Pregunta, explora y avanza a tu ritmo.';
      find('#suggested-question').textContent = starter.question;
    } else {
      ui.setConversation('Chat con contexto', 'Crea una conversación por tema para empezar.');
      find('#empty-heading').textContent = '¿Qué quieres aprender hoy?';
      find('#empty-description').textContent = 'Elige un tema para preparar una conversación y conectar tus ideas.';
      find('#suggested-question').textContent = '';
    }
    find('#history-empty').textContent = 'Todavía no hay conversaciones. Crea la primera con datos ficticios.';
    find('#draft-status').textContent = state.pending ? 'Pregunta pendiente de confirmar'
      : active?.estado === 'archivada' ? 'Conversación archivada'
        : active ? 'Borrador solo en esta vista' : 'Crea una conversación para empezar.';
    ui.setLoading(state.busy, state.loadingLabel || 'Cargando conversación…');
    ui.setConnectionStatus(state.busy ? 'Consultando…' : state.connected ? 'Servicio conectado' : 'Sin conectar');
    if (lastError !== state.error) {
      ui.setError(state.error || '');
      lastError = state.error;
    }
    setControls(state);
  }

  controller = createChatController({ api, storage, uuid, onState: render });
  setSidebar(!mobile.matches);
  historyToggle.addEventListener('click', () => setSidebar(!sidebar.classList.contains('is-open')));
  historyClose.addEventListener('click', () => setSidebar(false));
  historyBackdrop.addEventListener('click', () => setSidebar(false));
  root.addEventListener('keydown', event => {
    if (!mobile.matches || !sidebar.classList.contains('is-open') || root.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); setSidebar(false); return; }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(sidebar.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')).filter(el => el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && (root.activeElement === first || !sidebar.contains(root.activeElement))) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && (root.activeElement === last || !sidebar.contains(root.activeElement))) { event.preventDefault(); first?.focus(); }
  });
  mobile.addEventListener('change', () => setSidebar(!mobile.matches));

  const about = find('#about-dialog');
  const aboutOpen = find('#about-open');
  aboutOpen.addEventListener('click', () => about.showModal());
  for (const id of ['#about-close', '#about-understood']) find(id).addEventListener('click', () => about.close());
  about.addEventListener('close', () => returnFocus(aboutOpen));

  function openDraft(button, topic = '') {
    if (controller.state.busy) return;
    saveDraft();
    opener = button;
    newError.hidden = true;
    newError.textContent = '';
    newTopic.removeAttribute('aria-invalid');
    newName.removeAttribute('aria-invalid');
    newTopic.value = String(topic);
    newName.value = '';
    newDialog.showModal();
    newTopic.focus();
  }
  newButton.addEventListener('click', (event) => openDraft(event.currentTarget));
  for (const button of root.querySelectorAll('[data-topic]')) {
    button.addEventListener('click', () => openDraft(button, button.dataset.topic));
  }
  find('#new-close').addEventListener('click', () => newDialog.close());
  newDialog.addEventListener('cancel', (event) => { if (controller.state.busy) event.preventDefault(); });
  newDialog.addEventListener('close', () => { if (!prepared) returnFocus(opener); prepared = false; });
  newForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (controller.state.busy) return;
    const topicId = Number(newTopic.value);
    const title = newName.value.trim();
    if (!topics.has(topicId) || countCharacters(title) > 180) {
      const invalidTopic = !topics.has(topicId);
      newError.textContent = invalidTopic ? 'Selecciona un tema para la conversación.' : 'El título debe tener hasta 180 caracteres.';
      newError.hidden = false;
      (invalidTopic ? newTopic : newName).setAttribute('aria-invalid', 'true');
      (invalidTopic ? newTopic : newName).focus();
      return;
    }
    const data = { tema_id: topicId, titulo: title || `Conversación sobre ${topics.get(topicId)}` };
    if (enabled) {
      const success = await controller.create(data);
      if (!success) {
        newError.textContent = controller.state.error || 'No se pudo confirmar la creación. Revisa las conversaciones antes de repetirla.';
        newError.hidden = false;
        newError.focus();
        return;
      }
    } else {
      localDraft = data;
      ui.setConversation(data.titulo, `${topics.get(topicId)} · Borrador local sin guardar`);
      find('#draft-status').textContent = 'Borrador local sin guardar';
      find('.topic-preview').hidden = true;
      find('#connection-hint').hidden = true;
      find('#empty-state').classList.add('has-topic');
      find('#topic-recommendation').hidden = false;
      find('#suggested-question').textContent = TOPIC_STARTERS[topicId].question;
      find('#empty-heading').textContent = TOPIC_STARTERS[topicId].heading;
      find('#empty-description').textContent = `Escribe una pregunta sobre ${topics.get(topicId)}. Se conservará en esta vista mientras la mantengas abierta.`;
      setControls(null);
    }
    prepared = true;
    newDialog.close();
    if (mobile.matches) setSidebar(false);
    question.focus();
    find('#conversation-space').scrollTop = 0;
  });

  let deletingId = null;
  const deleteDialog = find('#delete-dialog');
  function openDelete(id) {
    if (controller.state.busy) return;
    const row = controller.state.conversations.find(item => item.id === id);
    if (!row) return;
    deletingId = id;
    find('#delete-name').textContent = row.titulo;
    deleteDialog.showModal();
  }
  find('#delete-cancel').addEventListener('click', () => deleteDialog.close());
  deleteDialog.addEventListener('cancel', event => { if (controller.state.busy) event.preventDefault(); });
  find('#delete-confirm').addEventListener('click', async () => {
    if (controller.state.busy || !deletingId) return;
    const id = deletingId;
    find('#delete-confirm').disabled = true;
    find('#delete-cancel').disabled = true;
    const success = await controller.archive(id);
    find('#delete-confirm').disabled = false;
    find('#delete-cancel').disabled = false;
    if (success) {
      drafts.delete(id); submitted.delete(id); knownPending.delete(id);
      deleteDialog.close();
      newButton.focus();
    } else {
      deleteDialog.close();
      announceFailure();
    }
  });

  question.addEventListener('input', () => { updateCount(); saveDraft(); validateQuestion({ announce: false }); setControls(lastState); });
  question.addEventListener('blur', () => validateQuestion());
  question.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (event.repeat || sendButton.disabled) return;
    find('#question-form').requestSubmit(sendButton);
  });
  integration.addEventListener('change', () => { saveDraft(); updateModelPicker(); });
  find('#error-dismiss').addEventListener('click', () => {
    ui.setError('');
    if (!fields.disabled) question.focus();
    else find('#contenido').focus();
  });
  find('#question-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!enabled) {
      ui.setError('El envío aún no está conectado. Tu borrador se conserva en esta vista.', { focus: true });
      return;
    }
    if (controller.state.busy || controller.state.pending) return;
    if (!validateQuestion({ requireText: true })) { question.focus(); return; }
    const id = controller.state.activeId;
    const raw = question.value;
    saveDraft();
    submitted.set(id, { text: raw, requestId: null });
    const success = await controller.send({ pregunta: raw, integracion: integration.value });
    const sent = submitted.get(id);
    const expected = sent?.requestId ? { conversation_id: id, request_id: sent.requestId } : null;
    if (success) { clearConfirmedDraft(id, expected); question.focus(); }
    else {
      if (!controller.state.pending) submitted.delete(id);
      announceFailure();
    }
  });
  recoverButton.addEventListener('click', async () => {
    if (controller.state.busy || !controller.state.pending) return;
    saveDraft();
    const expected = controller.state.pending;
    const success = await controller.recover();
    if (success) { clearConfirmedDraft(expected.conversation_id, expected); question.focus(); }
    else announceFailure();
  });

  if (enabled) {
    newSubmit.textContent = 'Crear conversación';
    find('#new-description').textContent = 'Crea una conversación para este navegador con datos ficticios. Cada conversación conserva su propio borrador en esta vista.';
    find('#connection-hint').textContent = 'El historial se vincula a una cookie de este navegador durante 14 días. Si la borras, perderás el acceso.';
    find('#about-dialog .dialog-note').textContent = 'Las preguntas se envían al servicio de la práctica. Si no se confirma una respuesta, consulta su estado antes de repetirla.';
  } else {
    ui.setConnectionStatus('Sin conectar');
    setControls(null);
  }
  const ready = enabled ? controller.init() : Promise.resolve(true);
  const app = Object.freeze({ controller, ready });
  mounts.set(root, app);
  return app;
}

if (globalThis.document?.querySelector('#question-form')) mountChatApp();
