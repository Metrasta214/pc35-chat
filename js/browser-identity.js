const NAME = 'pc35_browser_v1';
const SHARED_NAME = 'pc35_browser_shared_v1';
const TOKEN = /^[0-9a-f]{64}$/;

export function readSharedBrowserToken(doc = globalThis.document) {
  const values = String(doc?.cookie || '').split(';').map(v => v.trim())
    .filter(v => v.startsWith(SHARED_NAME + '=')).map(v => v.slice(SHARED_NAME.length + 1));
  return values.length === 1 && TOKEN.test(values[0]) ? values[0] : null;
}

/** First-party capability cookie; the server stores only its SHA-256 digest. */
export function browserToken({ doc = globalThis.document, crypto = globalThis.crypto } = {}) {
  const read = () => {
    const values = String(doc?.cookie || '').split(';').map(v => v.trim())
      .filter(v => v.startsWith(NAME + '=')).map(v => v.slice(NAME.length + 1));
    return values.length === 1 && TOKEN.test(values[0]) ? values[0] : null;
  };
  if (!doc || !crypto?.getRandomValues) throw new Error('COOKIE_UNAVAILABLE');
  // The legacy Chat capability wins during migration: never replace its owner.
  const token = read() || readSharedBrowserToken(doc) || Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  if (read() !== token) doc.cookie = `${NAME}=${token}; Path=/pc35-chat/; Max-Age=1209600; SameSite=Strict; Secure`;
  if (readSharedBrowserToken(doc) !== token) doc.cookie = `${SHARED_NAME}=${token}; Path=/; Max-Age=1209600; SameSite=Strict; Secure`;
  if (read() !== token || readSharedBrowserToken(doc) !== token) throw new Error('COOKIE_UNAVAILABLE');
  return token;
}
