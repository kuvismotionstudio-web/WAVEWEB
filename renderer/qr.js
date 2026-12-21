// QR Code generator — a port of Project Nayuki's qrcodegen.js. Byte mode, ECC Low.
// Copyright (c) Project Nayuki. (MIT License)
// https://www.nayuki.io/page/qr-code-generator-library
// The licence text is in assets/third-party-licenses.txt.
// Generates a matrix of booleans (true = dark). Scannable.
(function (global) {
  'use strict';

  /*---- Tables ----*/

  // For all versions: total codewords and ECC codewords per block, at ECC=Low.
  // First index = version 1..9. [ [numBlocks,eccPerBlock,totalCodewords], ... ]
  const BAN = [
    undefined,
    [1, 7, 26], [1, 10, 44], [1, 15, 70], [1, 20, 100], [1, 26, 134],
    [2, 18, 172], [2, 20, 196], [2, 24, 242], [2, 30, 292]
  ];

  // Data codewords count per block, for error-corrected splitting.
  const NUM_DATA_CODEWORDS = {
    1: 19, 2: 34, 3: 55, 4: 80, 5: 108,
    6: 68, 7: 78, 8: 97, 9: 116
  };

  // Number of data codewords per version (data codewords across all blocks).
  const DATA_CODEWORDS_TOTAL = {
    1: 19, 2: 34, 3: 55, 4: 80, 5: 108,
    6: 136, 7: 156, 8: 194, 9: 232
  };

  const COUNT_BITS = { byte: 8, alphanumeric: 9, numeric: 10 };
  // version <= 9 uses these count bits.

  const ALIGNMENT_POSITIONS = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46]
  };

  /*---- Galois field GF(2^8) with primitive polynomial 0x11D ----*/
  const EXP = new Array(512);
  const LOG = new Array(256);
  (function () {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();
  const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];

  /*---- Reed-Solomon ----*/
  function rsComputeDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 2);
    }
    return result;
  }

  function rsComputeRemainder(data, divisor) {
    const result = new Array(divisor.length).fill(0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      for (let j = 0; j < result.length; j++)
        result[j] ^= (factor === 0) ? 0 : gfMul(divisor[j], factor);
    }
    return result;
  }

  /*---- Draw function patterns ----*/
  function drawFunctionPatterns(version, dataSize) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => Array(size).fill(false));
    const setFunction = (x, y, dark) => { modules[y][x] = dark; isFunction[y][x] = true; };
    const isValid = (x, y) => x >= 0 && y >= 0 && x < size && y < size;

    // Draw 3 finder patterns with separators
    for (let i = -1; i <= 7; i++) {
      for (let j = -1; j <= 7; j++) {
        const outer = i === 0 || i === 6 || j === 0 || j === 6;
        const inner = i >= 2 && i <= 4 && j >= 2 && j <= 4;
        if (isValid(i, j)) setFunction(i, j, outer || inner);
        if (isValid(i + size - 7, j)) setFunction(i + size - 7, j, outer || inner);
        if (isValid(i + size - 7, j + size - 7)) setFunction(i + size - 7, j + size - 7, outer || inner);
        if (isValid(i, j + size - 7)) setFunction(i, j + size - 7, outer || inner);
      }
    }

    // Alignment patterns
    const positions = ALIGNMENT_POSITIONS[version];
    if (positions.length) {
      const last = positions[positions.length - 1];
      for (const x of positions) {
        for (const y of positions) {
          if (isFunction[y][x]) continue; // skip those overlapping finders/timing
          // Standard: skip three corners occupied by finders
          if ((x === 0 && y === 0) || (x === 0 && y === last) || (x === last && y === 0)) continue;
          for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++)
              if (isValid(x + dx, y + dy))
                setFunction(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const dark = i % 2 === 0;
      if (!isFunction[6][i]) setFunction(i, 6, dark);
      if (!isFunction[i][6]) setFunction(6, i, dark);
    }

    // Dark module
    setFunction(8, size - 8, true);

    // Reserve format bits area (they are set later)
    for (let i = 0; i < 9; i++) {
      if (!isFunction[8][i]) setFunction(i, 8, false);
      if (!isFunction[i][8]) setFunction(8, i, false);
    }
    if (!isFunction[8][8]) setFunction(8, 8, false);

    return { modules, isFunction, setFunction, size };
  }

  /*---- Data placement ----*/
  function drawCodewords(modules, isFunction, size, data) {
    let bitIndex = 0;
    let upward = true;
    let x = size - 1;
    while (x >= 1) {
      if (x === 6) x--;
      for (let i = 0; i < size; i++) {
        const y = upward ? size - 1 - i : i;
        for (let j = 0; j < 2; j++) {
          const xx = x - j;
          if (!isFunction[y][xx]) {
            if (bitIndex < data.length * 8) {
              modules[y][xx] = ((data[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0;
              bitIndex++;
            }
          }
        }
      }
      upward = !upward;
      x -= 2;
    }
  }

  /*---- Mask evaluation ----*/
  function getMaskBit(mask, modules, size, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
    return false;
  }

  function applyMask(mask, modules, isFunction, size) {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (!isFunction[y][x] && getMaskBit(mask, modules, size, x, y))
          modules[y][x] = !modules[y][x];
  }

  /*---- Format bits ----*/
  function drawFormatBits(mask, modules, size) {
    // ECC level Low => ECL constant 0b01 -> data bits 01, encoded as 0b01 with 2 bits: format = (eclBits<<3)|(mask)
    const eclBits = 0b01; // Low
    const data = (eclBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const getBit = (k) => ((bits >>> k) & 1) !== 0;

    // Horizontal (top-left, row 8) and vertical
    for (let i = 0; i <= 5; i++) modules[i][8] = getBit(i);
    modules[7][8] = getBit(6);
    modules[8][8] = getBit(7);
    modules[8][7] = getBit(8);
    for (let i = 9; i < 15; i++) modules[14 - i][8] = getBit(i);

    // Vertical (column 8) in lower-left
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = getBit(i);
    for (let i = 8; i < 15; i++) modules[8][size - 15 + i] = getBit(i);
    modules[8][size - 8] = true; // dark module (already set, but ensure)
  }

  function penaltyScore(modules, size) {
    let score = 0;
    // Adjacent same-color in rows/cols
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size - 1; c++) {
        if (modules[r][c] === modules[r][c + 1]) score++;
      }
    }
    for (let c = 0; c < size; c++) {
      for (let r = 0; r < size - 1; r++) {
        if (modules[r][c] === modules[r + 1][c]) score++;
      }
    }
    // Finder-like 1:1:3:1:1 pattern penalty (simplified)
    return score;
  }

  /*---- Main encode ----*/
  global.WWQR = {
    encode(text) {
      const bytes = [];
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        bytes.push(c >= 0x80 ? 0x3F : c);
      }

      const fits = (v) => 4 + COUNT_BITS.byte + bytes.length * 8 <= DATA_CODEWORDS_TOTAL[v] * 8;
      let version = 1;
      while (version < 9 && !fits(version)) version++;
      if (!fits(version)) throw new Error(typeof t === 'function' && t('ui.qrTooLong') !== 'ui.qrTooLong' ? t('ui.qrTooLong') : 'QR: tekst za długi');

      // Build bitstream
      const bits = [];
      const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      push(0x4, 4);                    // byte mode indicator
      push(bytes.length, COUNT_BITS.byte);
      bytes.forEach(b => push(b, 8));

      const dataCapacityBits = DATA_CODEWORDS_TOTAL[version] * 8;
      // terminator
      const termLen = Math.min(4, dataCapacityBits - bits.length);
      push(0, termLen);
      // pad to byte boundary
      while (bits.length % 8 !== 0) bits.push(0);
      // pad codewords
      const pad = [0xEC, 0x11];
      let p = 0;
      while (bits.length < dataCapacityBits) {
        for (let b = 7; b >= 0; b--) bits.push((pad[p] >>> b) & 1);
        p ^= 1;
      }

      // to bytes
      const dataBytes = [];
      for (let i = 0; i < bits.length; i += 8) {
        let v = 0;
        for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        dataBytes.push(v);
      }

      // Split into blocks, add ECC, interleave
      const [numBlocks, eccPer, ] = BAN[version];
      const dataPerBlock = NUM_DATA_CODEWORDS[version];
      const divisor = rsComputeDivisor(eccPer);
      const shortLen = Math.floor(dataPerBlock / numBlocks);
      const shortBlocks = numBlocks - (dataPerBlock % numBlocks);
      const blocks = [];
      let idx = 0;
      for (let i = 0; i < numBlocks; i++) {
        const bl = shortLen + (i >= shortBlocks ? 1 : 0);
        const block = dataBytes.slice(idx, idx + bl);
        idx += bl;
        const ecc = rsComputeRemainder(block, divisor).slice(0);
        blocks.push({ data: block, ecc });
      }
      const interleaved = [];
      const maxData = Math.max.apply(null, blocks.map(b => b.data.length));
      for (let i = 0; i < maxData; i++)
        for (const b of blocks) if (i < b.data.length) interleaved.push(b.data[i]);
      const maxEcc = Math.max.apply(null, blocks.map(b => b.ecc.length));
      for (let i = 0; i < maxEcc; i++)
        for (const b of blocks) if (i < b.ecc.length) interleaved.push(b.ecc[i]);

      // Draw base modules
      const { modules, isFunction, size } = drawFunctionPatterns(version, interleaved.length * 8);

      // Try all 8 masks, pick lowest penalty
      let bestMask = 0, bestScore = Infinity, bestModules = null;
      for (let mask = 0; mask < 8; mask++) {
        const m = modules.map(row => row.slice());
        drawCodewords(m, isFunction, size, interleaved);
        applyMask(mask, m, isFunction, size);
        drawFormatBits(mask, m, size);
        const score = penaltyScore(m, size);
        if (score < bestScore) { bestScore = score; bestMask = mask; bestModules = m; }
      }

      return { version, size, modules: bestModules };
    }
  };
})(window);