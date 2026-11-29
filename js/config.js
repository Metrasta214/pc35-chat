// Public DEMO configuration. Server secrets stay in n8n and Lambda.
export const CHAT_CONFIG = Object.freeze({
  enabled: true,
  endpoint: 'https://alvaromm.app.n8n.cloud/webhook/pc35-chat-demo',
  timeoutMs: 100000,
});
