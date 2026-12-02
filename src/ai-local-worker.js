// The built-in model runs here, in its own process, so the browser window
// stays responsive while an answer is being computed (which takes a while on
// a processor). Started by main.js with utilityProcess.fork().
const port = process.parentPort;
let lib = null;
let pipe = null;
let loadedRepo = null;

const post = message => port.postMessage(message);

async function load({ repo, dtype, modelsDir }) {
  if (pipe && loadedRepo === repo) return;
  if (pipe) { try { await pipe.dispose(); } catch (_) {} pipe = null; loadedRepo = null; }
  if (!lib) lib = await import('@huggingface/transformers');
  lib.env.cacheDir = modelsDir;
  pipe = await lib.pipeline('text-generation', repo, {
    dtype,
    device: 'cpu',
    progress_callback: data => post({ type: 'progress', data: { status: data.status, file: data.file, loaded: data.loaded, total: data.total } }),
  });
  loadedRepo = repo;
}

async function generate({ id, messages, noThink, maxNewTokens, greedy }) {
  // Text arrives token by token. A reasoning model may open with a
  // <think>…</think> block: nothing is shown until that block has closed.
  let raw = '';
  let shown = 0;
  const visible = () => {
    if (!noThink) return raw;
    const open = raw.indexOf('<think>');
    if (open < 0) return raw.trimStart().startsWith('<') && raw.length < 8 ? '' : raw;
    const close = raw.indexOf('</think>');
    return close < 0 ? '' : (raw.slice(0, open) + raw.slice(close + 8)).replace(/^\s+/, '');
  };
  const streamer = new lib.TextStreamer(pipe.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: text => {
      raw += text;
      const now = visible();
      if (now.length > shown) {
        post({ type: 'delta', id, text: now.slice(shown) });
        shown = now.length;
      }
    },
  });
  // Translation wants the most likely wording, not variety: no sampling
  const sampling = greedy ? { do_sample: false } : { temperature: 0.4, top_p: 0.92, top_k: 40, do_sample: true };
  await pipe(messages, {
    max_new_tokens: maxNewTokens || 400,
    ...sampling,
    repetition_penalty: 1.05,
    streamer,
  });
  return visible().trim();
}

port.on('message', async event => {
  const msg = event.data || {};
  try {
    if (msg.type === 'load') {
      await load(msg);
      post({ type: 'result', call: msg.call, ok: true });
    } else if (msg.type === 'generate') {
      const text = await generate(msg);
      post({ type: 'result', call: msg.call, ok: true, text });
    }
  } catch (err) {
    post({ type: 'result', call: msg.call, ok: false, error: String((err && err.message) || err).slice(0, 400) });
  }
});
