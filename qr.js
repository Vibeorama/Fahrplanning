// Small offline QR encoder: UTF-8 bytes, error correction M, versions 1-9 (up to 180 bytes).
const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22];          // error correction bytes per block
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5];
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292]; // all bytes
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const mul = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a << 1 ^ (a & 128 ? 0x11d : 0); } return r; };
function correction(data, n) {
  let gen = [1];
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) {
    const next = [...gen, 0];
    gen.forEach((g, j) => { next[j + 1] ^= mul(g, root); });
    gen = next;
  }
  const rem = [...data, ...Array(n).fill(0)];
  data.forEach((_, i) => { const f = rem[i]; gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); }); });
  return rem.slice(data.length);
}

function codewords(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = TOTAL.findIndex((t, i) => bytes.length + 2 <= t - EC[i] * BLOCKS[i]);
  if (v < 0) throw new Error('Too long for a QR code');
  const size = TOTAL[v] - EC[v] * BLOCKS[v];
  const bits = '0100' + [bytes.length, ...bytes].map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let pad = 0xec; data.length < size; pad ^= 0xec ^ 0x11) data.push(pad);
  const n = BLOCKS[v], short = Math.floor(size / n), blocks = [];
  for (let i = 0, at = 0; i < n; i++) {
    const len = short + (i >= n - size % n ? 1 : 0);
    blocks.push(data.slice(at, at += len));
  }
  const fix = blocks.map(b => correction(b, EC[v])), out = [];
  for (let i = 0; i <= short; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < EC[v]; i++) for (const f of fix) out.push(f[i]);
  return { version: v + 1, bytes: out };
}

const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3,
  (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2,
];

function draw({ version, bytes }, mask) {
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => Array(n).fill(null)); // [y][x], null = free for data
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) m[y][x] = !!on; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.max(Math.abs(x), Math.abs(y));
      set(cx + x, cy + y, d !== 2 && d !== 4);
    }
  }
  for (const cy of ALIGN[version - 1]) for (const cx of ALIGN[version - 1]) {
    if (m[cy][cx] !== null) continue; // under a finder
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  // Format: level M is 00, so the data bits are just the mask number.
  let f = mask << 10;
  for (let i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << i - 10;
  f = (mask << 10 | f) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const on = f >> i & 1;
    if (i < 6) set(8, i, on); else if (i < 8) set(8, i + 1, on); else if (i === 8) set(7, 8, on); else set(14 - i, 8, on);
    if (i < 8) set(n - 1 - i, 8, on); else set(8, n - 15 + i, on);
  }
  set(8, n - 8, true);
  if (version >= 7) {
    let r = version << 12;
    for (let i = 17; i >= 12; i--) if (r >> i & 1) r ^= 0x1f25 << i - 12;
    r |= version << 12;
    for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, r >> i & 1); set(b, a, r >> i & 1); }
  }
  let bit = 0;
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const x of [right, right - 1]) {
      const y = up ? n - 1 - i : i;
      if (m[y][x] !== null) continue;
      const on = bytes[bit >> 3] >> 7 - (bit & 7) & 1; bit++;
      m[y][x] = !!on !== (MASKS[mask](x, y) === 0);
    }
  }
  return m;
}

// The standard's score for patterns that are hard to scan; lowest wins.
function penalty(m) {
  const n = m.length;
  let score = 0, dark = 0;
  for (const g of [m, m[0].map((_, x) => m.map(r => r[x]))]) for (const row of g) {
    const s = row.map(Number).join('');
    for (const run of s.match(/0{5,}|1{5,}/g) || []) score += run.length - 2;
    score += 40 * (s.match(/(?=00001011101|10111010000)/g) || []).length;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    dark += m[y][x];
    if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) score += 3;
  }
  return score + 10 * Math.floor(Math.abs(dark / n / n - 0.5) * 20);
}

export function qr(text, mask) {
  const code = codewords(text);
  if (mask !== undefined) return draw(code, mask);
  return MASKS.map((_, i) => draw(code, i)).reduce((a, b) => penalty(b) < penalty(a) ? b : a);
}

// Always black on white with a quiet zone: many scanners fail on inverted codes.
export function qrSvg(text) {
  const m = qr(text), n = m.length + 8;
  const d = m.flatMap((r, y) => r.map((on, x) => on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('');
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  for (const [tag, a] of [['rect', { width: n, height: n, fill: '#fff' }], ['path', { d, fill: '#000' }]]) {
    const e = svg.appendChild(document.createElementNS(ns, tag));
    for (const k in a) e.setAttribute(k, a[k]);
  }
  return svg;
}
