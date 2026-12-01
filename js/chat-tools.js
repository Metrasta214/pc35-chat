import { isUuid, sortMessages } from './format.js';

const fold = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
export function filterConversations(items, query, topicNames = new Map()) {
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter(item => {
    const haystack = fold(item.titulo + ' ' + (topicNames.get(item.tema_id) || item.tema || ''));
    return words.every(word => haystack.includes(word));
  });
}
function heading(value) {
  return String(value).replace(/[\r\n\u0000-\u001f]+/g, ' ').replace(/([\\`*_{}\[\]<>#!|])/g, '\\$1');
}
export function exportConversation(conversation, messages, topicName) {
  if (!conversation || !isUuid(conversation.id) || typeof conversation.titulo !== 'string' || !Array.isArray(messages) || !messages.length) {
    throw new TypeError('Selecciona una conversación con mensajes guardados.');
  }
  const rows = sortMessages(messages);
  const lines = ['# ' + heading(conversation.titulo), '', 'Tema: ' + heading(topicName || conversation.tema || ''),
    'Conversación: ' + conversation.id, '', 'Fechas de los mensajes en UTC. Historial guardado; no incluye el borrador.', ''];
  for (const item of rows) {
    if (!['user', 'assistant'].includes(item.rol) || typeof item.contenido !== 'string' ||
        ['conversation_id', 'conversacion_id'].some(key => item[key] !== undefined && item[key] !== conversation.id)) throw new TypeError('El historial no corresponde a la conversación.');
    lines.push('## ' + (item.rol === 'assistant' ? 'Asistente' : 'Tú') + ' · ' + item.creado_en, '', item.contenido, '');
  }
  const slug = fold(conversation.titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72).replace(/-$/, '') || 'conversacion';
  return { filename: slug + '.md', content: lines.join('\n') + '\n' };
}
