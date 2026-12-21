// ===== WAVEWEB — "Listening to …" in the user's Discord status =====
// Talks to the Discord desktop app running on the same computer, over its local
// pipe (Discord's "Rich Presence"). Nothing goes over the network from here:
// Discord itself shows the status to the user's friends. Off unless the user
// turns it on. The status appears under the name and icon of a Discord
// application, given by its id: WAVEWEB's own (renderer/presence.js) or one the
// user entered in the settings.
//
// Protocol: frames of [opcode: int32 LE][length: int32 LE][JSON]. Opcode 0 is the
// handshake, 1 a command or event, 2 close, 3 ping, 4 pong.
'use strict';

const net = require('net');
const path = require('path');
const crypto = require('crypto');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const RETRY_AFTER = 15000;      // after a failed connection, wait before trying again
const CLIENT_ID = /^\d{17,20}$/;

let sock = null;
let ready = false;
let clientId = '';
let wanted = null;              // the activity to show, null for none
let sent = '';                  // what Discord was last told
let lastTry = 0;
let buffer = Buffer.alloc(0);

// WW_DISCORD_PIPE replaces the pipe's name without its number (tests use a stand-in).
function pipes() {
  if (process.env.WW_DISCORD_PIPE) return Array.from({ length: 10 }, (_, n) => process.env.WW_DISCORD_PIPE + n);
  if (process.platform === 'win32') return Array.from({ length: 10 }, (_, n) => `\\\\?\\pipe\\discord-ipc-${n}`);
  const dir = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return Array.from({ length: 10 }, (_, n) => path.join(dir, `discord-ipc-${n}`));
}

function frame(op, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

function drop() {
  const s = sock;
  sock = null;
  ready = false;
  sent = '';
  buffer = Buffer.alloc(0);
  if (s) { try { s.destroy(); } catch (_) {} }
}

function push() {
  if (!sock || !ready) return;
  const key = JSON.stringify(wanted);
  if (key === sent) return;
  sent = key;
  const args = { pid: process.pid };
  if (wanted) args.activity = wanted;      // without an activity the status is cleared
  try { sock.write(frame(OP.FRAME, { cmd: 'SET_ACTIVITY', args, nonce: crypto.randomUUID() })); } catch (_) { drop(); }
}

function onData(chunk) {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 8) {
    const op = buffer.readInt32LE(0), length = buffer.readInt32LE(4);
    if (length < 0 || length > 1 << 20) return drop();
    if (buffer.length < 8 + length) return;
    const body = buffer.subarray(8, 8 + length);
    buffer = buffer.subarray(8 + length);
    let msg = null;
    try { msg = JSON.parse(body.toString('utf8')); } catch (_) {}
    if (op === OP.PING) { try { sock.write(frame(OP.PONG, msg || {})); } catch (_) { return drop(); } }
    else if (op === OP.CLOSE) return drop();             // e.g. an application id Discord does not know
    else if (op === OP.FRAME && msg && msg.evt === 'READY') { ready = true; push(); }
  }
}

// Tries the ten pipes in turn; the first Discord that answers is used.
function connect(index = 0) {
  const list = pipes();
  if (index >= list.length) return;
  const s = net.createConnection(list[index]);
  let open = false;
  s.once('connect', () => {
    open = true;
    sock = s;
    try { s.write(frame(OP.HANDSHAKE, { v: 1, client_id: clientId })); } catch (_) { drop(); }
  });
  s.on('data', chunk => { if (s === sock) onData(chunk); });
  s.on('error', () => {});
  s.on('close', () => {
    if (s === sock) drop();
    else if (!open && !sock) connect(index + 1);
  });
}

// Text for Discord: 2 to 128 characters, or left out.
const text = v => {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 128);
  return s.length >= 2 ? s : undefined;
};

// song: { title, artist, album, art, start, end, music } or null to clear the status.
function set(id, song) {
  id = String(id || '');
  if (!CLIENT_ID.test(id)) { wanted = null; if (sock) { push(); drop(); } return; }
  if (id !== clientId) { drop(); clientId = id; lastTry = 0; }

  if (song && text(song.title)) {
    const activity = { type: song.music ? 2 : 3, details: text(song.title), instance: false };
    const artist = text(song.artist);
    if (artist) { activity.state = artist; activity.status_display_type = 1; }   // "Listening to <artist>"
    else activity.status_display_type = 2;                                       // "Listening to <title>"
    const start = Math.round(Number(song.start)), end = Math.round(Number(song.end));
    if (start > 0) activity.timestamps = end > start ? { start, end } : { start };
    const art = String(song.art || '');
    if (/^https:\/\/[^\s]{1,240}$/.test(art)) activity.assets = { large_image: art, large_text: text(song.album) || text(song.title) };
    wanted = activity;
  } else {
    wanted = null;
  }

  if (sock) return push();
  if (!wanted) return;                        // nothing to show: no reason to wake Discord
  if (Date.now() - lastTry < RETRY_AFTER) return;
  lastTry = Date.now();
  connect();
}

// Closing the connection takes the status down.
function stop() {
  wanted = null;
  drop();
}

module.exports = { set, stop };
