import { isUuid, sortMessages } from './format.js';
import { splitCodeBlocks, splitInline } from './message-format.js';
import { FONT_COVERAGE } from './pdf-font-coverage.js';

const BLUE = [35, 88, 166], INK = [21, 36, 56], MUTED = [83, 102, 128];
const MARGIN = 44, WIDTH = 595.28, BOTTOM = 785;
let resources;

export function pdfFilename(title) {
  return String(title).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72).replace(/-$/, '') + '.pdf';
}
function snapshot(conversation, messages, topic) {
  if (!conversation || !isUuid(conversation.id) || typeof conversation.titulo !== 'string' || !Array.isArray(messages) || !messages.length) {
    throw new TypeError('Selecciona una conversación con mensajes guardados.');
  }
  const rows = sortMessages(messages).map(item => {
    if (!['user', 'assistant'].includes(item.rol) || typeof item.contenido !== 'string' ||
        ['conversation_id', 'conversacion_id'].some(key => item[key] !== undefined && item[key] !== conversation.id)) {
      throw new TypeError('El historial no corresponde a la conversación.');
    }
    return { id: item.id, rol: item.rol, contenido: item.contenido, creado_en: item.creado_en, estado: item.estado };
  });
  return { title: conversation.titulo, id: conversation.id, topic: topic || conversation.tema || '', rows };
}
async function loadResources() {
  if (!resources) resources = (async () => {
    await import('../assets/vendor/pdf/jspdf.umd.min.js');
    const fonts = await Promise.all(Object.keys(FONT_COVERAGE).map(async name => {
      const response = await fetch(new URL('../assets/vendor/pdf/' + name + '.ttf', import.meta.url), {
        credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error('No se pudo cargar la tipografía del PDF.');
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
      return [name, btoa(binary)];
    }));
    return { jsPDF: globalThis.jspdf.jsPDF, fonts: Object.fromEntries(fonts) };
  })().catch(error => { resources = null; throw error; });
  return resources;
}

/** Creates a real text PDF from the complete canonical history; never renders HTML. */
export function renderConversationPdf(conversation, messages, topic, { jsPDF, fonts }) {
  const data = snapshot(conversation, messages, topic);
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true });
  for (const [name, content] of Object.entries(fonts)) {
    pdf.addFileToVFS(name + '.ttf', content);
    pdf.addFont(name + '.ttf', name, 'normal');
  }
  let y = 0, currentFont = 'NotoSans-Regular', currentSize = 10.5;
  const unsupported = new Set();
  function safe(value, font = currentFont) {
    const ranges = FONT_COVERAGE[font];
    return Array.from(String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')).map(char => {
      const code = char.codePointAt(0);
      if (char === '\n' || char === '\r' || char === '\t' || ranges.some(([a, b]) => code >= a && code <= b)) return char;
      const label = '[U+' + code.toString(16).toUpperCase().padStart(4, '0') + ']';
      unsupported.add(label); return label;
    }).join('');
  }
  function style(font = 'NotoSans-Regular', size = 10.5, color = INK) {
    currentFont = font; currentSize = size; pdf.setFont(font, 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color);
  }
  function newPage() {
    if (pdf.internal.getNumberOfPages() > 1 || y > 0) pdf.addPage();
    style('NotoSans-Regular', 8, MUTED);
    pdf.text('CHAT CONTEXTUAL  /  TecNM campus Pachuca', MARGIN, 30);
    pdf.setDrawColor(214, 224, 237); pdf.line(MARGIN, 40, WIDTH - MARGIN, 40); y = 60;
  }
  function ensure(height) { if (y + height > BOTTOM) newPage(); }
  function text(value, { font = 'NotoSans-Regular', size = 10.5, color = INK, gap = 6 } = {}) {
    style(font, size, color);
    const lines = pdf.splitTextToSize(safe(value).replace(/\r\n?/g, '\n').replace(/\t/g, '    '), WIDTH - MARGIN * 2);
    for (const line of lines) {
      ensure(size * 1.5); style(font, size, color); pdf.text(line, MARGIN, y); y += size * 1.5;
    }
    y += gap;
  }
  function code(block) {
    const lineHeight = 13, padding = 10, size = 8.5;
    function label(continuation = false) {
      ensure(45); style('NotoSans-Bold', 8, BLUE);
      pdf.text(safe(block.language + (continuation ? ' (continúa)' : '')), MARGIN + padding, y); y += 10;
    }
    ensure(52); label();
    for (const original of block.text.replace(/\r\n?/g, '\n').split('\n')) {
      style('NotoSansMono-Regular', size);
      const value = safe(original.replace(/\t/g, '    '));
      // Character wrapping keeps indentation and every character of long source lines.
      const lines = []; let line = '';
      for (const char of value) {
        if (line && pdf.getTextWidth(line + char) > WIDTH - MARGIN * 2 - padding * 2) { lines.push(line); line = ''; }
        line += char;
      }
      lines.push(line);
      for (const row of lines) {
        if (y + lineHeight + padding > BOTTOM) { newPage(); label(true); }
        pdf.setFillColor(237, 243, 251); pdf.rect(MARGIN, y - 9, WIDTH - MARGIN * 2, lineHeight, 'F');
        style('NotoSansMono-Regular', size); pdf.text(row, MARGIN + padding, y); y += lineHeight;
      }
    }
    y += 14;
  }
  newPage();
  text(data.title || 'Conversación', { font: 'NotoSans-Bold', size: 20, color: BLUE, gap: 7 });
  text('Tema: ' + data.topic, { size: 10, color: MUTED, gap: 2 });
  text('Conversación: ' + data.id, { size: 8, color: MUTED, gap: 2 });
  text(data.rows.length + ' mensajes guardados · Fechas en UTC · Sin borradores', { size: 8, color: MUTED, gap: 16 });
  for (const item of data.rows) {
    ensure(65);
    text(item.rol === 'assistant' ? 'Asistente' : 'Tú', { font: 'NotoSans-Bold', color: BLUE, size: 11, gap: 0 });
    text(item.creado_en.replace('T', ' ').replace(/Z$/, ' UTC') + ' · ' + (item.estado || ''), { size: 8, color: MUTED, gap: 7 });
    for (const block of splitCodeBlocks(item.contenido)) {
      if (block.type === 'code') code(block);
      else text(item.rol === 'assistant' ? splitInline(block.text).map(part => part.text).join('') : block.text);
    }
    y += 10;
  }
  if (unsupported.size) text('Los símbolos sin glifo en las fuentes se conservan con su código Unicode: ' + [...unsupported].join(', '), { size: 8, color: MUTED });
  const pages = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); style('NotoSans-Regular', 8, MUTED);
    pdf.setDrawColor(214, 224, 237); pdf.line(MARGIN, 802, WIDTH - MARGIN, 802);
    pdf.text('Asistente académico TIC · Historial de conversación', MARGIN, 819);
    pdf.text(page + ' / ' + pages, WIDTH - MARGIN, 819, { align: 'right' });
  }
  pdf.setProperties({ title: safe(data.title), subject: 'Conversación de ' + safe(data.topic), author: 'Asistente académico TIC' });
  return { filename: pdfFilename(data.title).replace(/^\.pdf$/, 'conversacion.pdf'), content: pdf.output('arraybuffer'), pages };
}

export async function exportConversationPdf(conversation, messages, topic) {
  const data = snapshot(conversation, messages, topic);
  const assets = await loadResources();
  return renderConversationPdf({ id: data.id, titulo: data.title }, data.rows, data.topic, assets);
}
