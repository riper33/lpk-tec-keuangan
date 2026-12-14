// Pure offline QR Code Canvas Renderer (ISO/IEC 18004 Byte Mode, Versions 1..10 ECC L)
// Zero external dependencies — aman untuk token acak QR siswa & string QRIS Dinamis.
(function (global) {
  // GF(256) exp/log tables with primitive poly 0x11d
  const EXP = new Array(512);
  const LOG = new Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const res = new Array(ecLen).fill(0);
    for (const byte of data) {
      const factor = byte ^ res[0];
      res.shift();
      res.push(0);
      for (let j = 0; j < ecLen; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // Version specs for ECC Level L: [totalCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCenters]
  const VERSIONS_L = [
    null,
    [26, 7, 1, 19, 0, 0, []],
    [44, 10, 1, 34, 0, 0, [6, 18]],
    [70, 15, 1, 55, 0, 0, [6, 22]],
    [100, 20, 1, 80, 0, 0, [6, 26]],
    [134, 26, 1, 108, 0, 0, [6, 30]],
    [172, 18, 2, 68, 0, 0, [6, 34]],
    [196, 20, 2, 78, 0, 0, [6, 22, 38]],
    [242, 24, 2, 97, 0, 0, [6, 24, 42]],
    [292, 30, 2, 116, 0, 0, [6, 26, 46]],
    [346, 18, 2, 68, 2, 69, [6, 28, 50]],
  ];

  function getFormatBits(mask) {
    // ECC L = 01
    const data = (1 << 3) | mask;
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function getVersionBits(ver) {
    let rem = ver << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (ver << 12) | rem;
  }

  function encodeBytes(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let ver = 1;
    while (ver <= 10) {
      const s = VERSIONS_L[ver];
      const dataCap = s[2] * s[3] + s[4] * s[5];
      const headerBits = 4 + (ver <= 9 ? 8 : 16);
      if (Math.ceil((headerBits + bytes.length * 8) / 8) <= dataCap) break;
      ver++;
    }
    if (ver > 10) {
      ver = 10;
      bytes.length = 271; // clamp max for v10-L
    }

    const spec = VERSIONS_L[ver];
    const dataCap = spec[2] * spec[3] + spec[4] * spec[5];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    pushBits(0b0100, 4); // byte mode
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);
    const termLen = Math.min(4, dataCap * 8 - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let cw = 0;
      for (let j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j];
      codewords.push(cw);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (codewords.length < dataCap) {
      codewords.push(pads[p++ % 2]);
    }

    // Split into blocks & interleave
    const ecLen = spec[1];
    const dataBlocks = [];
    const ecBlocks = [];
    let idx = 0;
    for (let i = 0; i < spec[2]; i++) {
      const blk = codewords.slice(idx, idx + spec[3]);
      idx += spec[3];
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeEC(blk, ecLen));
    }
    for (let i = 0; i < spec[4]; i++) {
      const blk = codewords.slice(idx, idx + spec[5]);
      idx += spec[5];
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeEC(blk, ecLen));
    }

    const finalBytes = [];
    const maxDataLen = Math.max(spec[3], spec[5]);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
    }
    for (let i = 0; i < ecLen; i++) {
      for (const blk of ecBlocks) finalBytes.push(blk[i]);
    }

    return { ver, size: ver * 4 + 17, spec, finalBytes };
  }

  function buildMatrix(ver, size, spec, finalBytes) {
    const mod = Array.from({ length: size }, () => new Array(size).fill(null));
    const func = Array.from({ length: size }, () => new Array(size).fill(false));

    const set = (r, c, val, isFunc = true) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mod[r][c] = val;
      if (isFunc) func[r][c] = true;
    };

    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const dark = inBox && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          set(r0 + r, c0 + c, dark);
        }
      }
    };

    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const aligns = spec[6];
    for (const r of aligns) {
      for (const c of aligns) {
        if (func[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }
    }

    // Reserve format info + dark module
    for (let i = 0; i < 9; i++) {
      if (!func[8][i]) set(8, i, false);
      if (!func[i][8]) set(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
      set(8, size - 1 - i, false);
      set(size - 1 - i, 8, false);
    }
    set(size - 8, 8, true);

    // Version info for v >= 7
    if (ver >= 7) {
      const vb = getVersionBits(ver);
      for (let i = 0; i < 18; i++) {
        const bit = ((vb >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        set(a, b, bit);
        set(b, a, bit);
      }
    }

    // Data placement (zig-zag)
    const dataBits = [];
    for (const byte of finalBytes) {
      for (let i = 7; i >= 0; i--) dataBits.push(((byte >>> i) & 1) === 1);
    }
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!func[r][c]) {
            const bit = bitIdx < dataBits.length ? dataBits[bitIdx++] : false;
            // Apply mask 0: (r + c) % 2 === 0
            set(r, c, ((r + c) % 2 === 0) ? !bit : bit, false);
          }
        }
      }
      upward = !upward;
    }

    // Write format info (mask 0)
    const fmt = getFormatBits(0);
    for (let i = 0; i <= 5; i++) set(8, i, ((fmt >>> (14 - i)) & 1) === 1);
    set(8, 7, ((fmt >>> 8) & 1) === 1);
    set(8, 8, ((fmt >>> 7) & 1) === 1);
    set(7, 8, ((fmt >>> 6) & 1) === 1);
    for (let i = 0; i <= 5; i++) set(5 - i, 8, ((fmt >>> (5 - i)) & 1) === 1);
    for (let i = 0; i <= 7; i++) set(size - 1 - i, 8, ((fmt >>> (14 - i)) & 1) === 1);
    for (let i = 0; i <= 6; i++) set(8, size - 7 + i, ((fmt >>> (6 - i)) & 1) === 1);

    return mod;
  }

  global.LPK_QR = {
    draw(canvas, text, pxSize = 200) {
      const { ver, size, spec, finalBytes } = encodeBytes(String(text || ''));
      const mod = buildMatrix(ver, size, spec, finalBytes);
      const quiet = 4;
      const total = size + quiet * 2;
      const scale = Math.max(2, Math.floor(pxSize / total));
      const finalPx = total * scale;
      canvas.width = finalPx;
      canvas.height = finalPx;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, finalPx, finalPx);
      ctx.fillStyle = '#0F172A';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (mod[r][c]) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
      return canvas;
    },
    toDataUrl(text, pxSize = 220) {
      const c = document.createElement('canvas');
      this.draw(c, text, pxSize);
      return c.toDataURL('image/png');
    }
  };
})(window);
