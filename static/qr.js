'use strict';
/* Tạo mã QR ngay trên máy (kiểu byte, mức sửa lỗi M, phiên bản 1 đến 10), không gửi gì ra ngoài. */
const QR = (() => {
  const ECW = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];           // từ mã sửa lỗi mỗi khối, số khối
  const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  function ecc(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, EXP[i]); }); g = h; }
    const rem = Array(n).fill(0);
    for (const b of data) { const f = b ^ rem.shift(); rem.push(0); for (let i = 0; i < n; i++) rem[i] ^= mul(g[i + 1], f); }
    return rem;
  }
  const bch = (v, poly, len) => { let d = v << len; const top = 31 - Math.clz32(poly); for (let i = 31; i >= top; i--) if (d >>> i & 1) d ^= poly << (i - top); return (v << len) | d; };
  const MASK = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
    (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  function score(m) {
    const n = m.length; let s = 0, dark = 0;
    const line = get => {
      let run = 1, bits = 0;
      for (let i = 0; i < n; i++) {
        if (i && get(i) === get(i - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1;
        bits = (bits << 1 | get(i)) & 0x7ff;
        if (i >= 10 && (bits === 0x5d0 || bits === 0x05d)) s += 40;
      }
    };
    for (let i = 0; i < n; i++) { line(j => m[i][j]); line(j => m[j][i]); }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) s += 3; }
    return s + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }
  function matrix(text) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1; while (v <= 10 && TOTAL[v] - ECW[v] * BLK[v] < bytes.length + (v < 10 ? 2 : 3)) v++;
    if (v > 10) throw new Error('Nội dung quá dài cho mã QR');
    const cap = TOTAL[v] - ECW[v] * BLK[v], bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0xec; data.length < cap; p ^= 0xec ^ 0x11) data.push(p);
    const nb = BLK[v], small = Math.floor(cap / nb), big = cap % nb, blocks = []; let at = 0;
    for (let i = 0; i < nb; i++) { const len = small + (i >= nb - big ? 1 : 0); blocks.push(data.slice(at, at + len)); at += len; }
    const codes = blocks.map(b => ecc(b, ECW[v])), out = [];
    for (let i = 0; i <= small; i++) blocks.forEach(b => { if (i < b.length) out.push(b[i]); });
    for (let i = 0; i < ECW[v]; i++) codes.forEach(b => out.push(b[i]));

    const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(0)), fix = Array.from({ length: n }, () => Array(n).fill(false));
    const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = x ? 1 : 0; fix[r][c] = true; } };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(r + y, c + x, d !== 2 && d !== 4); }
    const al = ALIGN[v];
    al.forEach((r, i) => al.forEach((c, j) => { if ((!i && !j) || (!i && j === al.length - 1) || (i === al.length - 1 && !j)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
    const format = (mat, mask) => {
      const f = bch(mask, 0x537, 10) ^ 0x5412, b = i => f >>> i & 1, w = (r, c, x) => { mat[r][c] = x; fix[r][c] = true; };   // mức M có mã 00
      for (let i = 0; i <= 5; i++) w(i, 8, b(i));
      w(7, 8, b(6)); w(8, 8, b(7)); w(8, 7, b(8));
      for (let i = 9; i < 15; i++) w(8, 14 - i, b(i));
      for (let i = 0; i < 8; i++) w(8, n - 1 - i, b(i));
      for (let i = 8; i < 15; i++) w(n - 15 + i, 8, b(i));
      w(n - 8, 8, 1);
    };
    format(m, 0);
    if (v >= 7) { const f = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, f >>> i & 1); set(b, a, f >>> i & 1); } }
    let k = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let j = 0; j < n; j++) for (let x = 0; x < 2; x++) {
        const c = right - x, up = ((right + 1) & 2) === 0, r = up ? n - 1 - j : j;
        if (!fix[r][c] && k < out.length * 8) { m[r][c] = out[k >>> 3] >>> (7 - (k & 7)) & 1; k++; }
      }
    }
    let best = null, low = Infinity;
    for (let i = 0; i < 8; i++) {
      const t = m.map((row, r) => row.map((x, c) => fix[r][c] ? x : x ^ (MASK[i](r, c) === 0 ? 1 : 0)));
      format(t, i);
      const s = score(t); if (s < low) { low = s; best = t; }
    }
    return best;
  }
  function svg(text, label) {
    const m = matrix(text), n = m.length; let d = '';
    m.forEach((row, r) => row.forEach((x, c) => { if (x) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
    return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }
  return { svg, matrix };
})();
