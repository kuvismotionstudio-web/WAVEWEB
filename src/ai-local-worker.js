// The built-in model runs here, in its own process, so the browser window
// stays responsive while an answer is being computed (which takes a while on
// a processor). Started by main.js with utilityProcess.fork().
const fs = require('fs');
const path = require('path');
const port = process.parentPort;
let lib = null;
let pipe = null;
let loadedRepo = null;

const post = message => port.postMessage(message);

// `device` is 'cpu' (the processor) or 'webgpu' (the graphics card). A model
// made for the graphics card is not retried on the processor: it would answer
// at a word every second or two, which is worse than a clear message.
async function load({ repo, dtype, device, modelsDir }) {
  if (pipe && loadedRepo === repo) return;
  if (pipe) { try { await pipe.dispose(); } catch (_) {} pipe = null; loadedRepo = null; }
  if (!lib) lib = await import('@huggingface/transformers');
  lib.env.cacheDir = modelsDir;
  pipe = await lib.pipeline('text-generation', repo, {
    dtype,
    device: device === 'webgpu' ? 'webgpu' : 'cpu',
    progress_callback: data => post({ type: 'progress', data: { status: data.status, file: data.file, loaded: data.loaded, total: data.total } }),
  });
  // Some models keep the chat template in a file of its own
  if (!pipe.tokenizer.chat_template) {
    try { pipe.tokenizer.chat_template = fs.readFileSync(path.join(modelsDir, ...repo.split('/'), 'chat_template.jinja'), 'utf8'); } catch (_) {}
  }
  loadedRepo = repo;
}

// A model has a limit on how much text it can hold at once; past it the
// answer turns into nonsense. `room` is how many tokens the question may take.
// When it takes more, the longest message is shortened from the middle: its
// start and its last lines (where the question usually is) stay.
function promptTokens(messages) {
  return pipe.tokenizer.apply_chat_template(messages, { tokenize: true, add_generation_prompt: true, return_dict: true }).input_ids.dims[1];
}
function fitMessages(messages, room) {
  let list = messages.map(m => ({ ...m }));
  let count = promptTokens(list);
  for (let round = 0; round < 6 && count > room; round++) {
    let at = 0;
    list.forEach((m, i) => { if (m.content.length > list[at].content.length) at = i; });
    const text = list[at].content;
    const chars = list.reduce((n, m) => n + m.content.length, 0);
    const cut = Math.ceil((count - room) * (chars / count) * 1.25) + 80;
    const tail = text.slice(-400);
    const head = text.length - 400 - cut;
    list[at].content = head > 200 ? text.slice(0, head) + '\n[…]\n' + tail : text.slice(0, Math.max(200, text.length - cut));
    count = promptTokens(list);
  }
  return { list, count };
}

async function generate({ id, messages, noThink, maxNewTokens, greedy, contextTokens }) {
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
  let budget = maxNewTokens || 400;
  if (contextTokens) {
    const fitted = fitMessages(messages, contextTokens - Math.min(budget, Math.floor(contextTokens / 3)) - 16);
    messages = fitted.list;
    budget = Math.max(32, Math.min(budget, contextTokens - fitted.count - 16));
  }
  await pipe(messages, {
    max_new_tokens: budget,
    ...sampling,
    repetition_penalty: 1.05,
    streamer,
  });
  // A reasoning block that was opened and never closed would leave nothing
  // to show: then the text after the opening mark is the answer
  return visible().trim() || raw.replace(/<\/?think>/g, '').trim();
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
