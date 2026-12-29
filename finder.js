// A small trained model that points at the clubhead. It sees one picture at a time: the area round the hands, scaled to the golfer,
// with what is moving. It runs on the phone itself, so no video leaves it. finder.bin holds what it learned.
const Finder = (() => {
  const N = 96, H = 48, SPAN = 2.7; let net = null, busy = null;
  function read(buf) { // header length, header, then one signed byte per weight with a scale for each output channel
    const u = new Uint8Array(buf), n = u[0] | u[1] << 8 | u[2] << 16, head = JSON.parse(new TextDecoder().decode(u.subarray(3, 3 + n))); let at = 3 + n; const dv = new DataView(buf);
    const layers = head.layers.map(l => { const per = l.i * l.k * l.k, w = new Float32Array(l.o * per), b = new Float32Array(l.o); for (let o = 0; o < l.o; o++) { const s = dv.getFloat32(at, true); b[o] = dv.getFloat32(at + 4, true); at += 8; for (let j = 0; j < per; j++) w[o * per + j] = ((u[at++] << 24) >> 24) * s; } return { ...l, w, b }; });
    return Object.fromEntries(layers.map(l => [l.n, l]));
  }
  function conv(x, size, l, relu = true) { // 3 by 3, edges padded with zeros
    const { i: I, o: O, s: S, w, b } = l, M = size / S, P = size + 2, pad = new Float32Array(I * P * P), out = new Float32Array(O * M * M);
    for (let c = 0; c < I; c++) for (let y = 0; y < size; y++) pad.set(x.subarray((c * size + y) * size, (c * size + y + 1) * size), (c * P + y + 1) * P + 1);
    for (let o = 0; o < O; o++) { const base = o * M * M; for (let c = 0; c < I; c++) { const q = (o * I + c) * 9, w0 = w[q], w1 = w[q + 1], w2 = w[q + 2], w3 = w[q + 3], w4 = w[q + 4], w5 = w[q + 5], w6 = w[q + 6], w7 = w[q + 7], w8 = w[q + 8], cb = c * P * P;
      for (let y = 0; y < M; y++) { let a = cb + y * S * P, k = base + y * M; for (let xx = 0; xx < M; xx++, a += S, k++) out[k] += w0 * pad[a] + w1 * pad[a + 1] + w2 * pad[a + 2] + w3 * pad[a + P] + w4 * pad[a + P + 1] + w5 * pad[a + P + 2] + w6 * pad[a + 2 * P] + w7 * pad[a + 2 * P + 1] + w8 * pad[a + 2 * P + 2]; } }
      const e = base + M * M; for (let k = base; k < e; k++) { const v = out[k] + b[o]; out[k] = relu && v < 0 ? 0 : v; } }
    return out;
  }
  const join = (small, n, c1, big, c2) => { const m = n * 2, o = new Float32Array((c1 + c2) * m * m); for (let c = 0; c < c1; c++) for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) o[(c * m + y) * m + x] = small[(c * n + (y >> 1)) * n + (x >> 1)]; o.set(big, c1 * m * m); return o; };
  function run(x) {
    const L = net, a = conv(conv(x, 96, L.a0), 48, L.a1), b = conv(conv(a, 48, L.b0), 24, L.b1), c = conv(conv(b, 24, L.c0), 12, L.c1), d = conv(conv(conv(c, 12, L.d0), 6, L.d1), 6, L.d2);
    let r = conv(join(d, 6, L.d2.o, c, L.c1.o), 12, L.uc); r = conv(join(r, 12, L.uc.o, b, L.b1.o), 24, L.ub); r = conv(join(r, 24, L.ub.o, a, L.a1.o), 48, L.ua);
    const h = new Float32Array(H * H + 1), n = L.ua.o, z = L.z; h.fill(L.o.b[0]); for (let q = 0; q < n; q++) for (let k = 0; k < H * H; k++) h[k] += L.o.w[q] * r[q * H * H + k]; let t = z.b[0]; for (let q = 0; q < z.i; q++) { let m = 0; for (let k = 0; k < 36; k++) m += d[q * 36 + k]; t += z.w[q] * m / 36; } h[H * H] = t;
    let top = -1e9, sum = 0; for (const v of h) if (v > top) top = v; for (let k = 0; k < h.length; k++) sum += h[k] = Math.exp(h[k] - top); for (let k = 0; k < h.length; k++) h[k] /= sum; return h;
  }
  // The picture round the hands as the model was taught to see it: brightness, change from the still background, change from the pictures before and after.
  function crop(gray, still, i, gx, gy, T) {
    const { img, w, h } = gray, sc = SPAN * T * 2 / N, m = Math.max(1, Math.round(sc)), im = img[i], p0 = img[i - 1] || im, p1 = img[i + 1] || im, q = N * N, x = new Float32Array(q * 6); let n = 0, s = 0, s2 = 0;
    for (let y = 0; y < N; y++) for (let u = 0; u < N; u++) { const X0 = Math.round(gx + (u - N / 2) * sc), Y0 = Math.round(gy + (y - N / 2) * sc), k = y * N + u, ex = u / (N - 1) * 2 - 1, ey = y / (N - 1) * 2 - 1; let v = 0, a = 0, b = 0, d = 0, c = 0; for (let Y = Math.max(0, Y0); Y < Math.min(h, Y0 + m); Y++) for (let X = Math.max(0, X0); X < Math.min(w, X0 + m); X++) { const p = Y * w + X, z = im[p]; c++; v += z; a = Math.max(a, Math.abs(z - still.bg[p]) - still.dev[p] * 0.7); b = Math.max(b, Math.abs(z - p0[p])); d = Math.max(d, Math.abs(z - p1[p])); }
      if (c) { v = Math.max(1, Math.floor(v / c)); n++; s += v; s2 += v * v; x[k] = v; x[q + k] = Math.min(2, Math.floor(a) / 40); x[2 * q + k] = Math.min(2, b / 40); x[3 * q + k] = Math.min(2, d / 40); } x[4 * q + k] = Math.hypot(ex, ey); x[5 * q + k] = ey; }
    const mu = s / Math.max(1, n), sd = Math.sqrt(Math.max(0, s2 / Math.max(1, n) - mu * mu)) + 8; for (let k = 0; k < q; k++) if (x[k]) x[k] = (x[k] - mu) / sd; return { x, sc };
  }
  // Likely clubhead places in one picture, in its own pixels, each with a chance from 0 to 1. The picture is also read mirrored and the two answers averaged.
  function look(gray, still, i, gx, gy, T, most = 4) {
    const { x, sc } = crop(gray, still, i, gx, gy, T), f = new Float32Array(x.length); for (let c = 0; c < 6; c++) for (let y = 0; y < N; y++) for (let u = 0; u < N; u++) f[(c * N + y) * N + u] = x[(c * N + y) * N + N - 1 - u];
    const a = run(x), b = run(f), h = new Float32Array(H * H); for (let y = 0; y < H; y++) for (let u = 0; u < H; u++) h[y * H + u] = (a[y * H + u] + b[y * H + H - 1 - u]) / 2;
    const s = new Float32Array(H * H); for (let y = 0; y < H; y++) for (let u = 0; u < H; u++) { let t = 0; for (let r = Math.max(0, y - 1); r <= Math.min(H - 1, y + 1); r++) for (let v = Math.max(0, u - 1); v <= Math.min(H - 1, u + 1); v++) t += h[r * H + v]; s[y * H + u] = t; }
    const out = []; for (let j = 0; j < most; j++) { let k = 0; for (let q = 1; q < s.length; q++) if (s[q] > s[k]) k = q; const p = s[k]; if (p < 0.02) break; const y = k / H | 0, u = k % H; let sx = 0, sy = 0, t = 0; for (let r = Math.max(0, y - 1); r <= Math.min(H - 1, y + 1); r++) for (let v = Math.max(0, u - 1); v <= Math.min(H - 1, u + 1); v++) { const w = h[r * H + v]; sx += w * v; sy += w * r; t += w; } out.push({ x: gx + (sx / t * 2 + 1 - N / 2) * sc, y: gy + (sy / t * 2 + 1 - N / 2) * sc, p });
      for (let r = Math.max(0, y - 3); r <= Math.min(H - 1, y + 3); r++) for (let v = Math.max(0, u - 3); v <= Math.min(H - 1, u + 3); v++) s[r * H + v] = 0; }
    return { spots: out, none: (a[H * H] + b[H * H]) / 2 };
  }
  const load = (url = 'finder.bin') => busy ??= fetch(url).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(b => { net = read(b); return true; }).catch(e => { busy = null; console.error(e); return false; });
  return { load, look, read: b => { net = read(b); }, get ready() { return !!net; } };
})();
if (typeof module !== 'undefined') module.exports = Finder;
