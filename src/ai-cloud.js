// Wave AI in the cloud: Claude through the user's own Anthropic API key.
// The key never reaches the renderer: it is entered once, encrypted with the
// operating system's keychain (safeStorage) and only ever read here.
const { ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const Anthropic = require('@anthropic-ai/sdk');

const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
// Declined requests are re-run on a fallback model by the API itself. Haiku
// has no server-side fallback.
const WITH_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const MAX_MESSAGES = 60;

module.exports = function initAiCloud({ userDataPath, getMainWindow }) {
  const keyFile = path.join(userDataPath, 'ai-key.bin');
  const running = new Map(); // request id -> stream

  function readKey() {
    try {
      if (!fs.existsSync(keyFile) || !safeStorage.isEncryptionAvailable()) return null;
      return safeStorage.decryptString(fs.readFileSync(keyFile)) || null;
    } catch (_) { return null; }
  }

  ipcMain.handle('ai-cloud-key-status', () => {
    const key = readKey();
    return { set: !!key, hint: key ? '…' + key.slice(-4) : '', canStore: safeStorage.isEncryptionAvailable() };
  });

  ipcMain.handle('ai-cloud-key-set', (_e, value) => {
    const key = String(value || '').trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(key)) return { ok: false, reason: 'format' };
    // Without OS encryption the key would sit on disk in plain text
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'nocrypt' };
    try {
      fs.writeFileSync(keyFile, safeStorage.encryptString(key));
      return { ok: true };
    } catch (_) { return { ok: false, reason: 'write' }; }
  });

  ipcMain.handle('ai-cloud-key-clear', () => {
    try { fs.rmSync(keyFile, { force: true }); } catch (_) {}
    return true;
  });

  ipcMain.on('ai-cloud-abort', (_e, id) => {
    const stream = running.get(id);
    if (stream) { try { stream.abort(); } catch (_) {} }
  });

  ipcMain.handle('ai-cloud-chat', async (_e, request) => {
    const req = request || {};
    const key = readKey();
    if (!key) return { ok: false, error: 'nokey' };
    const model = MODELS.includes(req.model) ? req.model : MODELS[0];
    const messages = (Array.isArray(req.messages) ? req.messages : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map(m => ({ role: m.role, content: m.content }));
    if (!messages.length || messages[0].role !== 'user') return { ok: false, error: 'bad' };

    const client = new Anthropic({ apiKey: key });
    const params = {
      model,
      max_tokens: 64000,
      output_config: { effort: 'medium' },
      // The system prompt and the earlier turns repeat on every request
      cache_control: { type: 'ephemeral' },
      system: String(req.system || ''),
      messages,
    };
    const send = (channel, payload) => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
    };

    try {
      const stream = WITH_FALLBACK.has(model)
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : client.messages.stream(params);
      running.set(req.id, stream);
      stream.on('text', delta => send('ai-cloud-delta', { id: req.id, text: delta }));
      const message = await stream.finalMessage();
      const text = message.content.filter(block => block.type === 'text').map(block => block.text).join('');
      if (message.stop_reason === 'refusal') return { ok: false, error: 'refusal', text };
      return { ok: true, text, model: message.model, truncated: message.stop_reason === 'max_tokens' };
    } catch (err) {
      if (err instanceof Anthropic.APIUserAbortError) return { ok: false, error: 'aborted' };
      if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: 'auth' };
      if (err instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'permission', message: err.message };
      if (err instanceof Anthropic.RateLimitError) return { ok: false, error: 'rate' };
      if (err instanceof Anthropic.BadRequestError) return { ok: false, error: 'request', message: err.message };
      if (err instanceof Anthropic.APIConnectionError) return { ok: false, error: 'network' };
      if (err instanceof Anthropic.APIError) return { ok: false, error: 'api', message: `${err.status || ''} ${err.message}`.trim() };
      return { ok: false, error: 'api', message: String((err && err.message) || err) };
    } finally {
      running.delete(req.id);
    }
  });
};
