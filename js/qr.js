/* ==========================================================================
   POENTE — Pure-JS ISO/IEC 18004 QR Code Encoder (Byte Mode, ECC Level M)
   Versions 1..10 (up to 213 UTF-8 bytes). Zero external deps, zero innerHTML.
   ========================================================================== */

(function (global) {
  'use strict';

  // GF(256) log/exp tables with primitive polynomial 0x11D
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var res = new Array(ecLen).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < ecLen; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Version 1..10 specs for ECC Level M: [totalCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  var SPECS_M = [
    null,
    [26,  10, 1, 16, 0, 0],
    [44,  16, 1, 28, 0, 0],
    [70,  26, 1, 44, 0, 0],
    [100, 18, 2, 32, 0, 0],
    [134, 24, 2, 43, 0, 0],
    [172, 16, 4, 27, 0, 0],
    [196, 18, 4, 31, 0, 0],
    [242, 22, 2, 38, 2, 39],
    [292, 22, 3, 36, 2, 37],
    [346, 26, 4, 43, 1, 44]
  ];

  var ALIGN_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  function toUtf8Bytes(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else {
        bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return bytes;
  }

  function pickVersion(byteLen) {
    for (var v = 1; v <= 10; v++) {
      var sp = SPECS_M[v];
      var dataCodewords = sp[2] * sp[3] + sp[4] * sp[5];
      var countBits = v <= 9 ? 8 : 16;
      var neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= dataCodewords * 8) return v;
    }
    throw new Error('QR payload too long (max ~213 bytes)');
  }

  function buildCodewords(bytes, version) {
    var sp = SPECS_M[version];
    var ecPerBlock = sp[1];
    var g1Blocks = sp[2], g1Data = sp[3];
    var g2Blocks = sp[4], g2Data = sp[5];
    var totalDataCw = g1Blocks * g1Data + g2Blocks * g2Data;

    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }

    // Byte mode indicator (0100) + character count + data bytes
    pushBits(4, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    // Terminator (up to 4 zero bits)
    var capBits = totalDataCw * 8;
    var term = Math.min(4, capBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
      data.push(val);
    }
    var padToggle = true;
    while (data.length < totalDataCw) {
      data.push(padToggle ? 0xEC : 0x11);
      padToggle = !padToggle;
    }

    // Split into blocks & compute Reed-Solomon EC codewords
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (var b1 = 0; b1 < g1Blocks; b1++) {
      var slice1 = data.slice(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(slice1);
      ecBlocks.push(rsCompute(slice1, ecPerBlock));
    }
    for (var b2 = 0; b2 < g2Blocks; b2++) {
      var slice2 = data.slice(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(slice2);
      ecBlocks.push(rsCompute(slice2, ecPerBlock));
    }

    // Interleave data codewords, then EC codewords
    var out = [];
    var maxDataLen = Math.max(g1Data, g2Data);
    for (var di = 0; di < maxDataLen; di++) {
      for (var bi = 0; bi < dataBlocks.length; bi++) {
        if (di < dataBlocks[bi].length) out.push(dataBlocks[bi][di]);
      }
    }
    for (var ei = 0; ei < ecPerBlock; ei++) {
      for (var bj = 0; bj < ecBlocks.length; bj++) {
        out.push(ecBlocks[bj][ei]);
      }
    }
    return out;
  }

  function formatBitsM(mask) {
    // ECC Level M = 00 (0)
    var data = (0 << 3) | mask;
    var rem = data << 10;
    for (var i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) rem ^= (0x537 << (i - 10));
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(version) {
    var rem = version << 12;
    for (var i = 17; i >= 12; i--) {
      if ((rem >> i) & 1) rem ^= (0x1F25 << (i - 12));
    }
    return (version << 12) | rem;
  }

  function maskFn(mask, r, c) {
    switch (mask) {
      case 0: return ((r + c) % 2) === 0;
      case 1: return (r % 2) === 0;
      case 2: return (c % 3) === 0;
      case 3: return ((r + c) % 3) === 0;
      case 4: return ((Math.floor(r / 2) + Math.floor(c / 3)) % 2) === 0;
      case 5: return (((r * c) % 2) + ((r * c) % 3)) === 0;
      case 6: return ((((r * c) % 2) + ((r * c) % 3)) % 2) === 0;
      case 7: return ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0;
      default: return false;
    }
  }

  function encodeMatrix(text) {
    var bytes = toUtf8Bytes(String(text || ''));
    var version = pickVersion(bytes.length);
    var size = version * 4 + 17;
    var codewords = buildCodewords(bytes, version);

    var isFunc = [];
    var base = [];
    for (var r = 0; r < size; r++) {
      isFunc.push(new Uint8Array(size));
      base.push(new Uint8Array(size));
    }

    function setFunc(row, col, val) {
      if (row < 0 || row >= size || col < 0 || col >= size) return;
      base[row][col] = val ? 1 : 0;
      isFunc[row][col] = 1;
    }

    function drawFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var r = top + dr, c = left + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          var inBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
          var dark = !inBorder && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setFunc(r, c, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      setFunc(6, t, t % 2 === 0);
      setFunc(t, 6, t % 2 === 0);
    }

    // Alignment patterns
    var centers = ALIGN_POS[version];
    for (var ai = 0; ai < centers.length; ai++) {
      for (var aj = 0; aj < centers.length; aj++) {
        var cr = centers[ai], cc = centers[aj];
        if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) continue;
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            var d = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, d !== 1);
          }
        }
      }
    }

    // Reserve format info areas + dark module
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        setFunc(8, f, false);
        setFunc(f, 8, false);
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      setFunc(8, size - 1 - f2, false);
      setFunc(size - 1 - f2, 8, false);
    }
    setFunc(size - 8, 8, true); // dark module

    // Reserve & draw version info for V >= 7
    if (version >= 7) {
      var vbits = versionBits(version);
      for (var vi = 0; vi < 18; vi++) {
        var bit = ((vbits >> vi) & 1) === 1;
        var vr = Math.floor(vi / 3);
        var vc = size - 11 + (vi % 3);
        setFunc(vr, vc, bit);
        setFunc(vc, vr, bit);
      }
    }

    // Place data bits
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var upward = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (var step = 0; step < size; step++) {
        var row = upward ? (size - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc2 = col - dx;
          if (!isFunc[row][cc2]) {
            var bVal = 0;
            if (bitIdx < totalBits) {
              bVal = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            base[row][cc2] = bVal;
          }
        }
      }
      upward = !upward;
    }

    function applyFormat(mat, mask) {
      var fb = formatBitsM(mask);
      for (var i = 0; i <= 5; i++) mat[8][i] = (fb >> (14 - i)) & 1;
      mat[8][7] = (fb >> 8) & 1;
      mat[8][8] = (fb >> 7) & 1;
      mat[7][8] = (fb >> 6) & 1;
      for (var j = 9; j < 15; j++) mat[14 - j][8] = (fb >> (14 - j)) & 1;

      for (var k = 0; k < 8; k++) mat[8][size - 1 - k] = (fb >> k) & 1;
      for (var m = 0; m < 7; m++) mat[size - 7 + m][8] = (fb >> (14 - m)) & 1;
      mat[size - 8][8] = 1;
    }

    function scorePenalty(mat) {
      var pen = 0;
      var dark = 0;
      for (var r = 0; r < size; r++) {
        var runVal = mat[r][0], runLen = 1;
        for (var c = 0; c < size; c++) {
          if (mat[r][c]) dark++;
          if (c > 0) {
            if (mat[r][c] === runVal) runLen++;
            else { if (runLen >= 5) pen += 3 + (runLen - 5); runVal = mat[r][c]; runLen = 1; }
          }
          if (r < size - 1 && c < size - 1) {
            var v = mat[r][c];
            if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) pen += 3;
          }
        }
        if (runLen >= 5) pen += 3 + (runLen - 5);
      }
      for (var c2 = 0; c2 < size; c2++) {
        var rv = mat[0][c2], rl = 1;
        for (var r2 = 1; r2 < size; r2++) {
          if (mat[r2][c2] === rv) rl++;
          else { if (rl >= 5) pen += 3 + (rl - 5); rv = mat[r2][c2]; rl = 1; }
        }
        if (rl >= 5) pen += 3 + (rl - 5);
      }
      var pct = Math.abs((dark * 100) / (size * size) - 50);
      pen += Math.floor(pct / 5) * 10;
      return pen;
    }

    var bestMat = null;
    var bestPen = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var cand = [];
      for (var rr = 0; rr < size; rr++) {
        var rowArr = new Uint8Array(size);
        for (var cc3 = 0; cc3 < size; cc3++) {
          rowArr[cc3] = isFunc[rr][cc3] ? base[rr][cc3] : (base[rr][cc3] ^ (maskFn(mask, rr, cc3) ? 1 : 0));
        }
        cand.push(rowArr);
      }
      applyFormat(cand, mask);
      var p = scorePenalty(cand);
      if (p < bestPen) {
        bestPen = p;
        bestMat = cand;
      }
    }

    return { version: version, size: size, modules: bestMat };
  }

  function createSvgElement(text, options) {
    var opts = options || {};
    var fg = opts.fg || '#163A4A';
    var bg = opts.bg || '#FFFFFF';
    var quiet = opts.quiet !== undefined ? opts.quiet : 4;
    var pxSize = opts.size || 220;

    var qr = encodeMatrix(text);
    var dim = qr.size + quiet * 2;
    var ns = 'http://www.w3.org/2000/svg';

    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + dim + ' ' + dim);
    svg.setAttribute('width', String(pxSize));
    svg.setAttribute('height', String(pxSize));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR Code do Guia da Casa');
    svg.setAttribute('shape-rendering', 'crispEdges');

    var rectBg = document.createElementNS(ns, 'rect');
    rectBg.setAttribute('width', String(dim));
    rectBg.setAttribute('height', String(dim));
    rectBg.setAttribute('fill', bg);
    svg.appendChild(rectBg);

    var dParts = [];
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          dParts.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', dParts.join(''));
    path.setAttribute('fill', fg);
    svg.appendChild(path);

    return svg;
  }

  global.POENTE_QR = {
    encodeMatrix: encodeMatrix,
    createSvgElement: createSvgElement
  };
})(typeof window !== 'undefined' ? window : global);
