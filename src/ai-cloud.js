// Wave AI in the cloud: the user's own API key for the provider they choose.
// Keys never reach the renderer: each is entered once, encrypted with the
// operating system's keychain (safeStorage) and only ever read here.
const { ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
// Loaded on first use: most people never pick Claude, and the SDK costs memory at start-up
let anthropicSdk = null;
const loadAnthropic = () => anthropicSdk || (anthropicSdk = require('@anthropic-ai/sdk'));

// Claude goes through Anthropic's SDK. Every other provider speaks the
// OpenAI-style chat completions protocol at its own address.
const PROVIDERS = {
  anthropic: { name: 'Claude (Anthropic)' },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1' },
  google: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  mistral: { name: 'Mistral', base: 'https://api.mistral.ai/v1' },
  xai: { name: 'xAI Grok', base: 'https://api.x.ai/v1' },
  deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com' },
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1' },
  // A server the user runs or rents themselves (Ollama, LM Studio, ...): the key is optional
  custom: { name: 'Custom', keyOptional: true },
};
const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
// Declined requests are re-run on a fallback model by the API itself. Haiku
// has no server-side fallback.
const CLAUDE_WITH_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const MAX_MESSAGES = 60;

module.exports = function initAiCloud({ userDataPath, getMainWindow }) {
  const keysFile = path.join(userDataPath, 'ai-keys.bin');
  const legacyKeyFile = path.join(userDataPath, 'ai-key.bin'); // v1.6.0: one Anthropic key
  const running = new Map(); // request id -> () => abort

  function readKeys() {
    if (!safeStorage.isEncryptionAvailable()) return {};
    let keys = {};
    try {
      if (fs.existsSync(keysFile)) keys = JSON.parse(safeStorage.decryptString(fs.readFileSync(keysFile))) || {};
    } catch (_) { keys = {}; }
    try {
      if (fs.existsSync(legacyKeyFile)) {
        if (!keys.anthropic) keys.anthropic = safeStorage.decryptString(fs.readFileSync(legacyKeyFile));
        writeKeys(keys);
        fs.rmSync(legacyKeyFile, { force: true });
      }
    } catch (_) {}
    return keys;
  }
  function writeKeys(keys) {
    fs.writeFileSync(keysFile, safeStorage.encryptString(JSON.stringify(keys)));
  }

  // The address a provider is reached at; for "custom" it comes from the user.
  function baseFor(provider, customBase) {
    if (provider !== 'custom') return PROVIDERS[provider].base;
    try {
      const url = new URL(String(customBase || '').trim());
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.href.replace(/\/+$/, '');
    } catch (_) { return null; }
  }

  ipcMain.handle('ai-keys-status', () => {
    const keys = readKeys();
    const out = { canStore: safeStorage.isEncryptionAvailable(), providers: {} };
    for (const id of Object.keys(PROVIDERS)) out.providers[id] = { set: !!keys[id], hint: keys[id] ? '…' + keys[id].slice(-4) : '' };
    return out;
  });

  ipcMain.handle('ai-key-set', (_e, provider, value) => {
    if (!PROVIDERS[provider]) return { ok: false, reason: 'format' };
    const key = String(value || '').trim();
    const valid = provider === 'anthropic' ? /^sk-ant-[\w-]{20,}$/.test(key) : /^\S{8,400}$/.test(key);
    if (!valid) return { ok: false, reason: 'format' };
    // Without OS encryption the key would sit on disk in plain text
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'nocrypt' };
    try {
      const keys = readKeys();
      keys[provider] = key;
      writeKeys(keys);
      return { ok: true };
    } catch (_) { return { ok: false, reason: 'write' }; }
  });

  ipcMain.handle('ai-key-clear', (_e, provider) => {
    try {
      const keys = readKeys();
      delete keys[provider];
      writeKeys(keys);
    } catch (_) {}
    return true;
  });

  // The models a key can use, asked from the provider itself, so the list
  // never goes stale.
  ipcMain.handle('ai-models', async (_e, provider, customBase) => {
    if (!PROVIDERS[provider]) return { ok: false, error: 'bad' };
    if (provider === 'anthropic') return { ok: true, models: CLAUDE_MODELS };
    const key = readKeys()[provider];
    if (!key && !PROVIDERS[provider].keyOptional) return { ok: false, error: 'nokey' };
    const base = baseFor(provider, customBase);
    if (!base) return { ok: false, error: 'base' };
    try {
      const res = await fetch(base + '/models', { headers: key ? { Authorization: 'Bearer ' + key } : {}, signal: AbortSignal.timeout(15000) });
      if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth' };
      if (!res.ok) return { ok: false, error: 'api', message: 'HTTP ' + res.status };
      const body = await res.json();
      const list = Array.isArray(body) ? body : body.data || body.models || [];
      const models = list.map(item => String((item && (item.id || item.name)) || '').replace(/^models\//, '')).filter(Boolean);
      return { ok: true, models: [...new Set(models)].sort((a, b) => a.localeCompare(b)).slice(0, 3000) };
    } catch (_) {
      return { ok: false, error: 'network' };
    }
  });

  ipcMain.on('ai-cloud-abort', (_e, id) => {
    const abort = running.get(id);
    if (abort) { try { abort(); } catch (_) {} }
  });

  function cleanMessages(list) {
    return (Array.isArray(list) ? list : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map(m => ({ role: m.role, content: m.content }));
  }

  async function chatClaude(req, key, messages, send) {
    const model = CLAUDE_MODELS.includes(req.model) ? req.model : CLAUDE_MODELS[0];
    const Anthropic = loadAnthropic();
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
    try {
      const stream = CLAUDE_WITH_FALLBACK.has(model)
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : client.messages.stream(params);
      running.set(req.id, () => stream.abort());
      stream.on('text', delta => send(delta));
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
    }
  }

  // OpenAI-style chat completions, streamed as server-sent events.
  async function chatCompatible(req, key, messages, send) {
    const base = baseFor(req.provider, req.customBase);
    if (!base) return { ok: false, error: 'base' };
    const model = String(req.model || '').trim();
    if (!model) return { ok: false, error: 'nomodel' };
    const controller = new AbortController();
    running.set(req.id, () => controller.abort());
    let res;
    try {
      res = await fetch(base + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: String(req.system || '') }, ...messages] }),
        signal: controller.signal,
      });
    } catch (err) {
      return { ok: false, error: controller.signal.aborted ? 'aborted' : 'network' };
    }
    if (!res.ok) {
      let detail = '';
      try {
        const body = await res.json();
        detail = String((body.error && (body.error.message || body.error)) || body.detail || body.message || '').slice(0, 240);
      } catch (_) {}
      if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth' };
      if (res.status === 429) return { ok: false, error: 'rate' };
      if (res.status === 404) return { ok: false, error: 'model', message: detail };
      return { ok: false, error: res.status === 400 ? 'request' : 'api', message: detail || 'HTTP ' + res.status };
    }
    let text = '';
    let finish = '';
    let buffer = '';
    const decoder = new TextDecoder();
    try {
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        let cut;
        while ((cut = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, cut).trim();
          buffer = buffer.slice(cut + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          let event;
          try { event = JSON.parse(data); } catch (_) { continue; }
          const choice = event.choices && event.choices[0];
          if (!choice) continue;
          const delta = choice.delta && typeof choice.delta.content === 'string' ? choice.delta.content : '';
          if (delta) { text += delta; send(delta); }
          if (choice.finish_reason) finish = choice.finish_reason;
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return { ok: false, error: 'aborted' };
      if (!text) return { ok: false, error: 'network' };
    }
    if (finish === 'content_filter' && !text) return { ok: false, error: 'refusal' };
    return { ok: true, text, model, truncated: finish === 'length' };
  }

  ipcMain.handle('ai-cloud-chat', async (_e, request) => {
    const req = request || {};
    const provider = PROVIDERS[req.provider] ? req.provider : 'anthropic';
    req.provider = provider;
    const key = readKeys()[provider] || '';
    if (!key && !PROVIDERS[provider].keyOptional) return { ok: false, error: 'nokey' };
    const messages = cleanMessages(req.messages);
    if (!messages.length || messages[0].role !== 'user') return { ok: false, error: 'request' };
    const send = text => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) win.webContents.send('ai-cloud-delta', { id: req.id, text });
    };
    try {
      return provider === 'anthropic' ? await chatClaude(req, key, messages, send) : await chatCompatible(req, key, messages, send);
    } finally {
      running.delete(req.id);
    }
  });
};
