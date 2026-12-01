import { browserToken } from './browser-identity.js?v=52';
// Runs under /pc35-chat/ so the original path-scoped cookie remains readable.
// The message reports readiness only; the capability never leaves the cookie.
if (window.parent !== window) {
  let ready = false;
  try { browserToken(); ready = true; } catch { /* Parent reports the session error. */ }
  window.parent.postMessage({ type: 'pc35-monitor-session', version: 1, ready }, location.origin);
}
