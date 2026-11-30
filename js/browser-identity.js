const NAME = 'pc35_browser_v1';
const TOKEN = /^[0-9a-f]{64}$/;

/** First-party capability cookie; the server stores only its SHA-256 digest. */
export function browserToken({ doc = globalThis.document, crypto = globalThis.crypto } = {}) {
  const read = () => {
    const values = String(doc?.cookie || '').split(';').map(v => v.trim())
      .filter(v => v.startsWith(NAME + '=')).map(v => v.slice(NAME.length + 1));
    return values.length === 1 && TOKEN.test(values[0]) ? values[0] : null;
  };
  const existing = read();
  if (existing) return existing;
  if (!doc || !crypto?.getRandomValues) throw new Error('COOKIE_UNAVAILABLE');
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  doc.cookie = `${NAME}=${token}; Path=/pc35-chat/; Max-Age=1209600; SameSite=Strict; Secure`;
  if (read() !== token) throw new Error('COOKIE_UNAVAILABLE');
  return token;
}
