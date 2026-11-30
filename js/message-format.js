const LANGUAGES = Object.freeze({
  js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript',
  py: 'Python', python: 'Python', java: 'Java', c: 'C', cpp: 'C++', 'c++': 'C++',
  cs: 'C#', csharp: 'C#', 'c#': 'C#', html: 'HTML', css: 'CSS', sql: 'SQL',
  json: 'JSON', bash: 'Bash', sh: 'Shell', shell: 'Shell', powershell: 'PowerShell',
  php: 'PHP', ruby: 'Ruby', go: 'Go', rust: 'Rust', kotlin: 'Kotlin', swift: 'Swift',
  text: 'Texto', plaintext: 'Texto', txt: 'Texto', pseudocode: 'Pseudocódigo',
});

export function splitCodeBlocks(source) {
  const blocks = [], prose = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const flush = () => { if (prose.length) { blocks.push({ type: 'text', text: prose.join('\n') }); prose.length = 0; } };
  for (let i = 0; i < lines.length; i++) {
    const opening = /^ {0,3}(`{3,}|~{3,})\s*([^\s`~]*)[^`~]*$/.exec(lines[i]);
    if (!opening) { prose.push(lines[i]); continue; }
    flush();
    const fence = opening[1], code = [];
    const close = new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}\\s*$');
    for (i++; i < lines.length && !close.test(lines[i]); i++) code.push(lines[i]);
    blocks.push({ type: 'code', language: LANGUAGES[opening[2].toLowerCase()] || 'Código', text: code.join('\n') });
  }
  flush();
  return blocks;
}

export function splitInline(source) {
  const result = [], pattern = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g;
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > last) result.push({ type: 'text', text: source.slice(last, match.index) });
    result.push({ type: match[1] === undefined ? 'strong' : 'code', text: match[1] ?? match[2] });
    last = match.index + match[0].length;
  }
  if (last < source.length) result.push({ type: 'text', text: source.slice(last) });
  return result;
}

/** All model content becomes text nodes. HTML and URLs are never interpreted. */
export function renderAssistantContent(doc, source) {
  const element = (tag, cls, text) => {
    const node = doc.createElement(tag); node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const container = element('div', 'message-content message-content--formatted');
  for (const block of splitCodeBlocks(source)) {
    if (block.type === 'text') {
      for (const paragraph of block.text.split(/\n{2,}/).filter(text => text.trim())) {
        const prose = element('p', 'message-prose');
        for (const part of splitInline(paragraph)) {
          prose.append(part.type === 'text' ? doc.createTextNode(part.text)
            : element(part.type === 'strong' ? 'strong' : 'code', part.type === 'code' ? 'inline-code' : '', part.text));
        }
        container.append(prose);
      }
      continue;
    }
    const card = element('section', 'code-block');
    card.setAttribute('aria-label', 'Código: ' + block.language);
    const header = element('div', 'code-header');
    const copy = element('button', 'btn copy-code', 'Copiar');
    copy.type = 'button'; copy.disabled = !block.text;
    copy.setAttribute('aria-label', 'Copiar código: ' + block.language);
    const status = element('span', 'visually-hidden'); status.setAttribute('role', 'status');
    const pre = element('pre', 'code-pre'); pre.tabIndex = 0;
    pre.setAttribute('aria-label', 'Código ' + block.language);
    pre.append(element('code', '', block.text));
    copy.addEventListener('click', async () => {
      try {
        await doc.defaultView.navigator.clipboard.writeText(block.text);
        copy.textContent = 'Copiado'; status.textContent = 'Código copiado al portapapeles.';
        doc.defaultView.setTimeout(() => { copy.textContent = 'Copiar'; status.textContent = ''; }, 2000);
      } catch {
        status.textContent = 'No se pudo copiar. Selecciona el código y cópialo manualmente.';
        copy.textContent = 'Selecciona el código'; pre.focus();
      }
    });
    header.append(element('span', 'code-language', block.language), copy);
    card.append(header, pre, status); container.append(card);
  }
  return container;
}
