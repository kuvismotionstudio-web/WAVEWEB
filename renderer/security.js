// ===== WAVEWEB — lookalike (fake) domain detection and dangerous file types =====
// Loaded before browser.js; only defines functions it calls later.
'use strict';

/* ============================================================
   LOOKALIKE DOMAINS
   Catches addresses that pretend to be a well-known site:
   - swapped look-alike characters: g00gle.com, paypa1.com, rnicrosoft.com,
     pаypal.com with a Cyrillic "а" (arrives as xn--… punycode)
   - the brand plus a phishing word: allegro-pl.shop, paypal-login.com,
     mbank-weryfikacja.com
   - the real address used as a subdomain: paypal.com.verify-account.xyz
   Deliberately strict, so real sites are not flagged: the brand's own domain
   on any TLD (google.pl, amazon.de) and all its subdomains are always fine.
   ============================================================ */
const WW_BRANDS = {
  google: ['google.com', 'google.pl', 'googleusercontent.com', 'gstatic.com'],
  youtube: ['youtube.com', 'youtu.be'],
  facebook: ['facebook.com', 'fb.com', 'facebook.net'],
  instagram: ['instagram.com'],
  whatsapp: ['whatsapp.com', 'whatsapp.net'],
  messenger: ['messenger.com'],
  twitter: ['twitter.com', 'x.com'],
  microsoft: ['microsoft.com', 'microsoftonline.com', 'live.com', 'office.com'],
  outlook: ['outlook.com', 'live.com'],
  office: ['office.com', 'microsoft.com'],
  apple: ['apple.com', 'icloud.com'],
  icloud: ['icloud.com', 'apple.com'],
  amazon: ['amazon.com', 'amazon.pl', 'amazon.de', 'amazon.co.uk', 'aws.amazon.com'],
  paypal: ['paypal.com', 'paypal.me'],
  netflix: ['netflix.com'],
  spotify: ['spotify.com'],
  steamcommunity: ['steamcommunity.com'],
  steampowered: ['steampowered.com'],
  discord: ['discord.com', 'discord.gg', 'discordapp.com'],
  linkedin: ['linkedin.com'],
  github: ['github.com', 'github.io'],
  binance: ['binance.com'],
  coinbase: ['coinbase.com'],
  revolut: ['revolut.com'],
  ebay: ['ebay.com', 'ebay.pl', 'ebay.de'],
  roblox: ['roblox.com'],
  epicgames: ['epicgames.com'],
  tiktok: ['tiktok.com'],
  telegram: ['telegram.org', 't.me'],
  yahoo: ['yahoo.com'],
  openai: ['openai.com', 'chatgpt.com'],
  chatgpt: ['chatgpt.com', 'openai.com'],
  vinted: ['vinted.pl', 'vinted.com'],
  allegro: ['allegro.pl', 'allegrolokalnie.pl'],
  inpost: ['inpost.pl', 'inpost.eu'],
  pkobp: ['pkobp.pl', 'ipko.pl'],
  ipko: ['ipko.pl', 'pkobp.pl'],
  mbank: ['mbank.pl'],
  santander: ['santander.pl', 'santander.com'],
  pekao24: ['pekao24.pl', 'pekao.com.pl'],
  bankmillennium: ['bankmillennium.pl'],
  aliorbank: ['aliorbank.pl'],
  pocztapolska: ['poczta-polska.pl', 'pocztapolska.pl'],
};

// Words that, next to a brand name, almost always mean a fake site.
const WW_PHISH_WORDS = new Set([
  'login', 'signin', 'logowanie', 'secure', 'security', 'verify', 'verification', 'weryfikacja',
  'account', 'accounts', 'konto', 'update', 'aktualizacja', 'support', 'pomoc', 'auth',
  'wallet', 'payment', 'payments', 'platnosc', 'platnosci', 'doplata', 'zwrot', 'refund',
  'paczka', 'przesylka', 'dostawa', 'delivery', 'oferta', 'bonus', 'gift', 'prize', 'nagroda',
  'promo', 'unlock', 'recovery', 'pl', 'com', 'official',
]);

// Two-level public suffixes common enough to matter.
const WW_SUFFIX2 = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.pl', 'net.pl', 'org.pl', 'gov.pl', 'edu.pl', 'waw.pl',
  'com.au', 'net.au', 'co.jp', 'co.nz', 'com.br', 'com.tr', 'co.in', 'com.mx', 'com.ua', 'co.za',
]);

// Minimal punycode (RFC 3492) decoder for xn-- labels.
function wwPunyDecode(input) {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  let n = 128, i = 0, bias = 72;
  const output = [];
  let basic = input.lastIndexOf('-');
  if (basic < 0) basic = 0;
  for (let j = 0; j < basic; j++) output.push(input.charCodeAt(j));
  const adapt = (delta, numPoints, first) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / numPoints);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) { delta = Math.floor(delta / (base - tMin)); k += base; }
    return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length;) {
    const oldi = i;
    for (let w = 1, k = base; ; k += base) {
      if (idx >= input.length) throw new Error('bad punycode');
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (digit >= base) throw new Error('bad punycode');
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, output.length + 1, oldi === 0);
    n += Math.floor(i / (output.length + 1));
    i %= output.length + 1;
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
}

function wwHostToUnicode(host) {
  return host.split('.').map(label => {
    if (!label.startsWith('xn--')) return label;
    try { return wwPunyDecode(label.slice(4)); } catch (_) { return label; }
  }).join('.');
}

// Characters that look alike collapse to one "skeleton" letter.
const WW_CONFUSABLE = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'l', 'ј': 'j',
  'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h',
  'ο': 'o', 'α': 'a', 'ν': 'v', 'ρ': 'p', 'ι': 'l', 'κ': 'k', 'τ': 't', 'ε': 'e', 'υ': 'u',
  'ɡ': 'g', 'ı': 'l', 'ℓ': 'l',
  '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', 'i': 'l', '|': 'l',
};
function wwSkeleton(text) {
  let s = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  s = Array.from(s, ch => WW_CONFUSABLE[ch] || ch).join('');
  return s.replace(/-/g, '').replace(/rn/g, 'm').replace(/vv/g, 'w');
}
const WW_BRAND_SKELETONS = Object.keys(WW_BRANDS).map(brand => [brand, wwSkeleton(brand)]);

function wwSplitHost(host) {
  const parts = host.split('.');
  const two = parts.slice(-2).join('.');
  const suffixLen = parts.length > 2 && WW_SUFFIX2.has(two) ? 2 : 1;
  const label = parts[parts.length - suffixLen - 1] || '';
  return {
    label,
    registrable: parts.slice(-(suffixLen + 1)).join('.'),
    subdomains: parts.slice(0, Math.max(0, parts.length - suffixLen - 1)),
  };
}

// Returns { brand, real } when the host imitates a known site, else null.
function wwLookalike(rawHost) {
  if (!rawHost) return null;
  const host = wwHostToUnicode(rawHost.toLowerCase().replace(/^www\./, '').replace(/\.$/, ''));
  if (!host.includes('.') || /^[\d.]+$/.test(host)) return null;
  // The brand's own domains and their subdomains are always fine
  const isOfficial = (brand) => WW_BRANDS[brand].some(d => host === d || host.endsWith('.' + d));
  const { label, subdomains } = wwSplitHost(host);
  if (!label) return null;
  const hit = (brand) => (isOfficial(brand) ? null : { brand, real: WW_BRANDS[brand][0] });

  // 1) the whole name is a look-alike of a brand (but not the brand itself)
  const labelSkel = wwSkeleton(label);
  for (const [brand, skel] of WW_BRAND_SKELETONS) {
    if (label !== brand && labelSkel === skel) return hit(brand);
  }

  // 2) brand (or its look-alike) plus a phishing word: paypal-login, allegro-pl
  const tokens = label.split('-').filter(Boolean);
  if (tokens.length > 1) {
    const words = tokens.map(tok => wwSkeleton(tok));
    for (const [brand, skel] of WW_BRAND_SKELETONS) {
      const at = words.indexOf(skel);
      if (at < 0) continue;
      if (tokens.some((tok, k) => k !== at && WW_PHISH_WORDS.has(tok))) return hit(brand);
    }
  }

  // 3) the real address used as a prefix: paypal.com.verify-account.xyz,
  //    allegro.pl-oferta.com
  if (subdomains.length) {
    for (const [brand, skel] of WW_BRAND_SKELETONS) {
      if (!subdomains.some(sub => wwSkeleton(sub) === skel)) continue;
      const realPrefix = WW_BRANDS[brand].some(d => host.startsWith(d + '.') || host.startsWith(d + '-'));
      if (realPrefix || tokens.some(tok => WW_PHISH_WORDS.has(tok))) return hit(brand);
    }
  }
  return null;
}

/* ============================================================
   DANGEROUS FILE TYPES
   Files that run code when opened. They still download normally;
   the downloads list and toast mark them, and opening one from
   WAVEWEB asks first (main process).
   ============================================================ */
const WW_DANGEROUS_EXT = new Set([
  'exe', 'msi', 'msix', 'msixbundle', 'appx', 'appxbundle', 'bat', 'cmd', 'com', 'scr', 'pif',
  'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'ps1', 'psm1', 'hta', 'cpl', 'msc', 'jar', 'reg',
  'lnk', 'scf', 'inf', 'application', 'gadget', 'msp', 'dll',
]);
function wwIsDangerousFile(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return !!m && WW_DANGEROUS_EXT.has(m[1].toLowerCase());
}

/* ============================================================
   2FA CODES (TOTP, RFC 6238)
   Accepts a base32 key ("JBSW Y3DP …") or an otpauth://totp/… link,
   the same thing an authenticator app gets from the QR code.
   ============================================================ */
function wwTotpParse(input) {
  let text = String(input || '').trim();
  if (!text) return null;
  const cfg = { secret: '', digits: 6, period: 30, algorithm: 'SHA-1' };
  if (/^otpauth:/i.test(text)) {
    let url;
    try { url = new URL(text); } catch (_) { return null; }
    if (url.host.toLowerCase() !== 'totp') return null;
    text = url.searchParams.get('secret') || '';
    const digits = parseInt(url.searchParams.get('digits') || '6', 10);
    const period = parseInt(url.searchParams.get('period') || '30', 10);
    const alg = (url.searchParams.get('algorithm') || 'SHA1').toUpperCase().replace('-', '');
    if ([6, 7, 8].includes(digits)) cfg.digits = digits;
    if (period >= 10 && period <= 300) cfg.period = period;
    cfg.algorithm = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[alg] || 'SHA-1';
  }
  const secret = text.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
  if (secret.length < 16 || !/^[A-Z2-7]+$/.test(secret)) return null;
  cfg.secret = secret;
  return cfg;
}

function wwBase32Bytes(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const out = [];
  let bits = 0, value = 0;
  for (const ch of secret) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

// Returns { code, remaining, period } or null for an invalid key.
async function wwTotp(input, now = Date.now()) {
  const cfg = wwTotpParse(input);
  if (!cfg) return null;
  const step = Math.floor(now / 1000 / cfg.period);
  const counter = new Uint8Array(8);
  let rest = step;
  for (let i = 7; i >= 0; i--) { counter[i] = rest & 255; rest = Math.floor(rest / 256); }
  const key = await crypto.subtle.importKey('raw', wwBase32Bytes(cfg.secret), { name: 'HMAC', hash: cfg.algorithm }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const offset = mac[mac.length - 1] & 15;
  const bin = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  const code = String(bin % 10 ** cfg.digits).padStart(cfg.digits, '0');
  const remaining = cfg.period - (Math.floor(now / 1000) % cfg.period);
  return { code, remaining, period: cfg.period };
}

/* ============================================================
   PASSWORD REPORT helpers: weak and reused passwords
   (leaks are checked in the main process).
   ============================================================ */
const WW_COMMON_PASSWORDS = new Set([
  '123456', '123456789', '12345678', '12345', '1234567', '1234567890', 'qwerty', 'qwerty123',
  'password', 'password1', 'haslo', 'haslo123', 'zaq12wsx', 'qwertyuiop', '111111', '000000',
  'abc123', 'iloveyou', 'admin', 'admin123', 'polska', 'polska1', 'kochanie', 'misiek', 'monika',
  'marcin', 'agnieszka', 'qazwsx', '1q2w3e4r', '1q2w3e', 'asdfgh', 'football', 'dragon', 'letmein',
  'welcome', 'sunshine', 'master', 'superman', 'zaq1@wsx', 'samsung', 'lol123', 'test123',
]);
function wwIsWeakPassword(pwd) {
  if (!pwd) return false;
  if (pwd.length < 8) return true;
  if (WW_COMMON_PASSWORDS.has(pwd.toLowerCase())) return true;
  if (/^(.)\1+$/.test(pwd) || /^\d+$/.test(pwd)) return true;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pwd)).length;
  return pwd.length < 12 && classes < 3;
}
