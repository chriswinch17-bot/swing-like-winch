// Follows the clubhead. In each frame it scores places the clubhead could be: at the end of a thin line that leaves
// the hands, on a small moving blob. Then it picks the one path through all frames that moves the way a club does.
// Input images are small grey copies. Positions in frames are in full video pixels, k converts to image pixels.
const Club = (() => {
  const curve = (typeof Golf !== 'undefined' ? Golf : require('./golf.js')).curveAt;
  const A = 180, STEP = 2 * Math.PI / A, KEEP = 44, USE = 26, SURE = 0.92, MAYBE = 0.72;
  const K = { past: 0.9, armW: 0.45, edgeR: 0.22, edgeHead: 0.35, far: 1.5, rot: 1, slow: 0.5, near: 0.3, armA: 0.35, down: 0.4, hang: 0.7, pull: 1.2, trust: 0.15, tip: 1, ghost: 0.3, front: 0.6, blur: 0.95, loose: 0.85, we: 0.15, wr: 0.08, wb: 0.6, fa: 0.3, fg: 0.7, fb: 0.7, sp: 0.5, sv: 0.75, tb: 0.03, td: 0.045, cut: 0.2 }; // weights, set by scoring against marked frames
  const gap = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI), clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  function background(gray) { steady(gray); const { img } = gray;
    const n = img[0].length, bg = new Uint8Array(n), dev = new Uint8Array(n), idx = [], m = Math.min(21, img.length); for (let i = 0; i < m; i++) idx.push(Math.floor(i * (img.length - 1) / Math.max(1, m - 1)));
    const v = new Uint8Array(m); for (let p = 0; p < n; p++) { for (let i = 0; i < m; i++) v[i] = img[idx[i]][p]; v.sort(); const q = bg[p] = v[m >> 1]; dev[p] = Math.min(60, Math.max(q - v[Math.round(m * 0.2)], v[Math.round(m * 0.8)] - q) * 1.5); } return { bg, dev }; // dev: how much a spot flickers by itself
  }
  // A phone held by hand drifts. Each picture is lined up with the middle one so that only the golfer and club move.
  function steady(gray) {
    if (gray.s) return; const { img, w, h } = gray, ref = img[img.length >> 1]; gray.s = img.map(() => [0, 0]);
    const off = (im, dx, dy, st) => { let s = 0, n = 0; for (let y = 24; y < h - 24; y += st) for (let x = 24 + (y % 3); x < w - 24; x += st) { const d = Math.abs(im[(y + dy) * w + x + dx] - ref[y * w + x]); s += d > 24 ? 24 : d; n++; } return s / (n || 1); };
    img.forEach((im, i) => { if (im === ref) return; const zero = off(im, 0, 0, 7); if (zero < 1.2) return; let best = zero, bx = 0, by = 0;
      for (const [r, st] of [[18, 3], [2, 1]]) { const cx = bx, cy = by; for (let y = -r; y <= r; y += st) for (let x = -r; x <= r; x += st) { const X = cx + x, Y = cy + y; if (Math.abs(X) > 20 || Math.abs(Y) > 20) continue; const v = off(im, X, Y, 7); if (v < best) { best = v; bx = X; by = Y; } } }
      if ((!bx && !by) || best > zero * 0.85) return; const o = new Uint8Array(im.length); for (let y = 0; y < h; y++) { const Y = Math.min(h - 1, Math.max(0, y + by)); for (let x = 0; x < w; x++) o[y * w + x] = im[Y * w + Math.min(w - 1, Math.max(0, x + bx))]; } img[i] = o; gray.s[i] = [bx, by]; });
  }
  // How much each picture differs from the still background, as running sums so any box can be averaged at once.
  function moving(im, { bg, dev }, w, h) { const s = new Float32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { const p = y * w + x; row += Math.min(1, Math.max(0, Math.abs(im[p] - bg[p]) - 6 - dev[p]) / 24); s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } } return s; }
  function box(s, w, h, x, y, r) { const x0 = Math.max(0, Math.round(x - r)), y0 = Math.max(0, Math.round(y - r)), x1 = Math.min(w, Math.round(x + r) + 1), y1 = Math.min(h, Math.round(y + r) + 1); if (x1 <= x0 || y1 <= y0) return [0, 1]; const W = w + 1; return [s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0], (x1 - x0) * (y1 - y0)]; }

  // Legs, trunk, head and arms: their edges move and look like lines, so they count for less.
  function bodyMask(lm, k, T, w, h) {
    const m = new Uint8Array(w * h), cap = (a, b, r) => { const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + r)), y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)), y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + r)), dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = clamp(((x - a.x) * dx + (y - a.y) * dy) / L); if ((x - a.x - u * dx) ** 2 + (y - a.y - u * dy) ** 2 < r * r) m[y * w + x] = 1; } }, P = lm.map(p => ({ x: p.x * k, y: p.y * k })), mid = (a, b) => ({ x: (P[a].x + P[b].x) / 2, y: (P[a].y + P[b].y) / 2 });
    for (const [a, b, r] of [[23, 25, .24], [24, 26, .24], [25, 27, .17], [26, 28, .17], [27, 31, .16], [28, 32, .16], [11, 13, .13], [12, 14, .13]]) cap(P[a], P[b], r * T); cap(mid(11, 12), mid(23, 24), .3 * T); const hd = mid(7, 8); cap(hd, P[0], .2 * T); return m;
  }
  function places(im, still, w, h, g, T, arms, joints, mask) {
    const { bg, dev } = still, S = moving(im, still, w, h), r0 = T * 0.16, dr = Math.max(1, T / 36), N = Math.floor(T * 2.75 / dr), off = Math.max(2, T / 38), hr = Math.max(1.5, T * 0.055), all = [];
    const px = (a, b) => a < 1 || b < 1 || a >= w - 2 || b >= h - 2 ? -1 : (b | 0) * w + (a | 0);
    for (let a = 0; a < A; a++) {
      const c = Math.cos(a * STEP), s = Math.sin(a * STEP), line = new Float32Array(N);
      for (let i = 0; i < N; i++) { const r = r0 + i * dr; let best = 0; for (let o = -r * 0.03 - 1; o <= r * 0.03 + 1; o += 1.3) { const x = g.x + c * r - s * o, y = g.y + s * r + c * o, p = px(x, y), l = px(x - s * off, y + c * off), q = px(x + s * off, y - c * off); if (p < 0 || l < 0 || q < 0) continue; const d1 = im[p] - im[l], d2 = im[p] - im[q], e = d1 * d2 > 0 ? Math.min(Math.abs(d1), Math.abs(d2)) : 0, m = Math.max(0, Math.abs(im[p] - bg[p]) - dev[p] * 0.7); best = Math.max(best, Math.min(1, e / 20) * (0.06 + 0.94 * Math.min(1, m / 16)) * (mask[p] ? 0.45 : 1)); } if (K.blur) { // a fast club is a wide smear, not a thin line: count moving patches across the ray as well
          const x = g.x + c * r, y = g.y + s * r, p = px(x, y); if (p >= 0) { const [m, k] = box(S, w, h, x, y, 1.5 + r * 0.018); best = Math.max(best, K.blur * m / k * (mask[p] ? 0.25 : 1)); } }
        line[i] = best; }
      let sum = 0; const run = line.map((v, i) => (sum += Math.min(1, v * 1.4)) / (i + 1));
      for (let i = 1; i < N; i++) {
        const r = r0 + i * dr, x = g.x + c * r, y = g.y + s * r; if (px(x, y) < 0) continue;
        let head = 0, inn = 0; for (const z of [hr, hr * 2]) { const [i1, n1] = box(S, w, h, x, y, z), [i2, n2] = box(S, w, h, x, y, z * 2.6), a1 = i1 / n1, q = clamp(a1 - (i2 - i1) / Math.max(1, n2 - n1) * 1.1); if (q > head) { head = q; inn = a1; } } if (mask[(y | 0) * w + (x | 0)]) { head *= 0.5; inn *= 0.4; }
        let past = 0, m = 0; for (let j = i + Math.ceil(hr * 1.6 / dr); j < Math.min(N, i + Math.ceil(T * 0.3 / dr)); j++) { past += line[j]; m++; } past = m ? past / m : 0;
        let part = 0; if (K.loose) { const q = Math.ceil(T * 0.45 / dr); let u = 0; for (let j = Math.max(0, i - q); j <= i; j++) u += Math.min(1, line[j] * 1.4); part = u / Math.min(q + 1, i + 1); }
        let v = Math.max(run[i], K.loose * part) * 0.75 + head * 0.7 + inn * 0.12 - past * K.past + 0.6 * Math.min(1, run[i] * (i + 1) * dr / T / 1.3) - 0.45 * clamp((0.42 * T - r) / (0.2 * T)) - K.near * clamp(1 - r / (0.9 * T)); for (const e of arms) if (r < e.r * 1.1 && gap(a * STEP, e.a) < (e.w || 0.3)) v *= e.f ?? 0.45;
        if (mask[(y | 0) * w + (x | 0)]) v *= 0.82;
        for (const e of joints) if ((x - e.x) ** 2 + (y - e.y) ** 2 < T * T * 0.05) v -= 0.45;
        all.push({ x, y, v, on: !!mask[(y | 0) * w + (x | 0)], edge: Math.min(x, y, w - x, h - y) < T * 0.1 || (head < K.edgeHead && line[i] > 0.12 && px(x + c * T * K.edgeR, y + s * T * K.edgeR) < 0) });
      }
    }
    all.sort((p, q) => q.v - p.v); const out = [], near = (T * 0.12) ** 2; for (const p of all) { if (out.length >= KEEP) break; if (!out.some(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < near)) out.push(p); }
    // The line ends where the shaft meets the head. Slide to the middle of the moving patch around and beyond that point.
    if (K.tip) for (const p of out) { const ux = p.x - g.x, uy = p.y - g.y, L = Math.hypot(ux, uy) || 1, c = ux / L, s = uy / L, R = T * 0.17, cx = p.x + c * T * 0.07, cy = p.y + s * T * 0.07; let m = 0, mx = 0, my = 0; for (let y = Math.max(0, Math.ceil(cy - R)); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, Math.ceil(cx - R)); x <= Math.min(w - 1, cx + R); x++) { const q = y * w + x; if (mask[q] || (x - cx) ** 2 + (y - cy) ** 2 > R * R || (x - p.x) * c + (y - p.y) * s < -T * 0.03) continue; const v = clamp((Math.abs(im[q] - bg[q]) - 6 - dev[q]) / 24); m += v; mx += v * x; my += v * y; }
      if (m > (T * 0.055) ** 2) { p.hx = mx / m; p.hy = my / m; } }
    return out;
  }

  // The slow part, done once for each video.
  async function look({ frames, gray, phases, grip, torso, finder = null }, tick) {
    const from = Math.max(0, frames.findIndex(f => f.t >= phases.start - 0.001) - 4), dt = frames.length > 1 ? frames[1].t - frames[0].t : 0.033, last = frames.findIndex(f => f.t >= phases.hit - 0.001), to = Math.min(frames.length - 1, (last < 0 ? frames.length - 1 : last) + Math.max(9, Math.round(0.16 / dt))); if (to <= from) return [];
    const still = background(gray), k = gray.k, sizes = frames.slice(from, to + 1).map(f => torso(f.lm)).sort((a, b) => a - b), T = sizes[sizes.length >> 1] || 1, out = [], skip = to - from > 110 ? 2 : 1; // in slow motion every second picture is plenty for the slower, trained part
    for (let i = from; i <= to; i++) { if (tick && (finder || (i - from) % 4 === 0)) await tick((i - from) / (to - from)); const own = frames[i].lm, ox = (gray.x || 0) + gray.s[i][0] / k, oy = (gray.y || 0) + gray.s[i][1] / k, lm = own.map(p => ({ x: p.x - ox, y: p.y - oy, v: p.v })), g = grip(lm), arms = [[13], [14], [11, 1], [12, 1]].map(([e, shoulder]) => { const a = Math.atan2(lm[e].y - g.y, lm[e].x - g.x), r = Math.hypot(lm[e].x - g.x, lm[e].y - g.y) * k; return shoulder ? { a, r: r * 0.8, w: K.armA, f: K.armW } : { a, r }; });
      const high = g.y < (lm[11].y + lm[12].y) / 2; // with the hands above the shoulders the club cannot hang straight down
      const spots = finder && (i - from) % skip === 0 ? finder.look(gray, still, i, g.x * k, g.y * k, T * k).spots.map(p => ({ x: p.x / k + ox, y: p.y / k + oy, p: p.p })) : null;
      out.push({ t: frames[i].t, i, g: grip(own), T, high, spots, c: places(gray.img[i], still, gray.w, gray.h, { x: g.x * k, y: g.y * k }, T * k, arms, [11, 12, 13, 14].map(e => ({ x: lm[e].x * k, y: lm[e].y * k })), bodyMask(lm, k, T * k, gray.w, gray.h)).map(p => ({ x: p.x / k + ox, y: p.y / k + oy, v: p.v, on: p.on, edge: p.edge, ...(p.hx != null && { hx: p.hx / k + ox, hy: p.hy / k + oy }) })) }); }
    out.still = still; out.gray = gray;
    return out;
  }

  // What the trained finder says joins what the picture rules say: a place both like gains,
  // and a place only the finder saw is added.
  function blend(o, T) {
    if (!o.spots) return o.c;
    const c = o.c.map(p => { let b = 0; for (const s of o.spots) b = Math.max(b, s.p * Math.exp(-((Math.hypot((p.hx ?? p.x) - s.x, (p.hy ?? p.y) - s.y) / T / 0.16) ** 2))); return { ...p, v: p.v + K.fb * b, sp: b }; });
    return c.concat(o.spots.map(s => ({ x: s.x, y: s.y, v: K.fa + K.fg * s.p, sp: s.p, found: true })));
  }
  // The quick part, repeated whenever a tap or the ball adds something known.
  function solve(seen, { taps = [], ball = null, phases } = {}) {
    const n = seen.length; if (n < 4) return []; const T = seen[0].T, step = seen[1].t - seen[0].t, reach = ball ? Math.hypot(ball.x - seen[0].g.x, ball.y - seen[0].g.y) || 1 : 1;
    const C = seen.map(o => { const tap = taps.find(p => Math.abs(p.t - o.t) < step / 2); if (tap) return [{ x: tap.x, y: tap.y, v: 3, tap: true }]; let c = blend(o, T); c = o.high ? c.map(p => { const dn = (p.y - o.g.y) / (Math.hypot(p.x - o.g.x, p.y - o.g.y) || 1); return dn > 0.45 ? { ...p, v: p.v - K.hang * clamp((dn - 0.45) * 4) } : p; }) : c;
      if (phases && phases.hit > phases.half) { const late = (o.t - phases.half) / (phases.hit - phases.half); if (late > 0.45 && late < 1.4) c = c.map(p => { const up = (o.g.y - p.y) / (Math.hypot(p.x - o.g.x, p.y - o.g.y) || 1); return up > -0.1 ? { ...p, v: p.v - K.down * Math.min(1, (up + 0.1) * 2) * clamp((late - 0.45) * 4) } : p; }); } // by then the club points down
      // Filmed from behind, the club goes back and comes down behind the golfer. Anything out in front above the hands is the head or an arm.
      if (K.front && ball && phases && Math.abs(ball.x - seen[0].g.x) > T * 0.35) { const s = Math.sign(ball.x - seen[0].g.x), u = (o.t - phases.top) / (phases.hit - phases.top), b = (o.t - phases.start) / (phases.top - phases.start), on = clamp((u - 0.25) * 5) * (u < 1 ? 1 : 0) + (b > 0.1 && b < 0.6 ? 1 : 0); if (on) c = c.map(p => { const f = (p.x - o.g.x) * s / T, up = (o.g.y - p.y) / T; return f > 0 && up > -0.3 ? { ...p, v: p.v - K.front * on * clamp(f * 4) * clamp((up + 0.3) * 4) } : p; }); }
      if (ball && phases) { const edge = o.t <= phases.start - step * 1.5 ? 1 : o.t > phases.half + step ? 0.6 : 0; c = c.map(p => ({ ...p, v: p.v + (edge ? 0.6 * edge * Math.exp(-((Math.hypot(p.x - ball.x, p.y - ball.y) / T / 0.35) ** 2)) : 0) - 0.8 * clamp((Math.hypot(p.x - o.g.x, p.y - o.g.y) / reach - K.far) * 5) })); } c = [...c].sort((a, b) => b.v - a.v).slice(0, USE); return c.length ? c : [{ x: o.g.x, y: o.g.y, v: 0 }]; });
    if (ball && phases) { // somewhere after halfway down the clubhead has to pass the ball: hold the clearest such frame
      let hold = null; C.forEach((c, i) => { if (seen[i].t > phases.half + step * 0.5) for (const p of c) if (Math.hypot(p.x - ball.x, p.y - ball.y) < T * 0.45 && (!hold || p.v > hold.p.v)) hold = { p, i }; }); if (hold && hold.p.v > 0.8) C[hold.i] = [{ ...hold.p, held: true }]; }
    // A blurred or hidden club leaves no reading. Let the path cross such a picture through an unseen spot, at a cost, rather than
    // drop the clear readings on either side of it.
    if (K.ghost && phases) { const len = ball ? reach : T * 1.7; C.forEach((c, i) => { if (c[0].tap || c[0].held || (seen[i].spots?.[0]?.p || 0) > 0.6 || seen[i].t < phases.start || seen[i].t > phases.hit) return; for (let a = 0; a < 16; a++) for (const u of [0.55, 0.95]) c.push({ x: seen[i].g.x + len * u * Math.cos(a * Math.PI / 8), y: seen[i].g.y + len * u * Math.sin(a * Math.PI / 8), v: K.ghost, ghost: true }); }); }
    const firm = Math.max(1, Math.min(2.2, 0.0333 / step)), quick = phases ? Math.max(0.3, Math.min(1, seen.filter(o => o.t >= phases.top && o.t <= phases.hit).length / 14)) : 1;
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / T, bend = (a, b, c) => Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y) / T;
    // The club turns about the hands, so a steady turn counts as smooth motion just as a straight line does.
    const polar = C.map((c, i) => c.map(p => ({ a: Math.atan2(p.y - seen[i].g.y, p.x - seen[i].g.x), r: Math.hypot(p.x - seen[i].g.x, p.y - seen[i].g.y) / T }))), wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
    const turn = (i, a, b, c) => { const A = polar[i - 2][a], B = polar[i - 1][b], D = polar[i][c]; if (Math.min(A.r, B.r, D.r) < 0.45) return 9; const w1 = wrap(B.a - A.a), w2 = wrap(D.a - B.a); return Math.hypot((w2 - w1) * (B.r + D.r) / 2, D.r - 2 * B.r + A.r) + 0.08 * K.rot; };
    const jerk = (i, a, b, c) => { const v = bend(C[i - 2][a], C[i - 1][b], C[i][c]); return K.rot ? Math.min(v, turn(i, a, b, c)) : v; };
    let cost = C[1].map(b => C[0].map(a => a.v + b.v - d(a, b) * 0.15)); const back = [];
    for (let i = 2; i < n; i++) { const nx = [], bk = []; for (let c = 0; c < C[i].length; c++) { nx.push([]); bk.push([]); for (let b = 0; b < C[i - 1].length; b++) { let best = -1e9, at = 0; for (let a = 0; a < C[i - 2].length; a++) { if (cost[b][a] <= best) continue; const v = cost[b][a] - Math.min(1.6, jerk(i, a, b, c) * firm * (phases && seen[i].t > phases.top ? K.slow * quick : K.slow)); if (v > best) { best = v; at = a; } } nx[c][b] = best + C[i][c].v - d(C[i - 1][b], C[i][c]) * 0.15; bk[c][b] = at; } } cost = nx; back.push(bk); }
    let c = 0, b = 0, best = -1e9; cost.forEach((r, i) => r.forEach((v, j) => { if (v > best) { best = v; c = i; b = j; } })); const path = [c, b]; for (let i = n - 1; i >= 2; i--) { const a = back[i - 2][c][b]; path.push(a); c = b; b = a; } path.reverse();
    const p = path.map((q, i) => ({ t: seen[i].t, i: seen[i].i, g: seen[i].g, T, ...C[i][q] }));
    p.forEach((q, i) => { const a = p[i - 1], z = p[i + 1], j = a && z ? (i > 1 || i < n - 1 ? jerk(i + 1, path[i - 1], path[i], path[i + 1]) : bend(a, q, z)) : 0; const fast = phases && q.t > phases.top, lim = (fast ? 1.1 / quick * 1.3 : 1.1) * (q.sp > K.sp ? 4 : 1); q.ok = !!q.tap || !!q.held || (q.v >= (q.sp > K.sp ? K.sv : q.on ? 1.35 : SURE) && !q.edge && j < lim); q.out = !!q.edge && !q.ok; q.est = !q.ok && q.v >= MAYBE && j < lim; });
    p.forEach((q, i) => { if (q.ok && !q.tap && !p[i - 1]?.ok && !p[i + 1]?.ok) q.lone = true; }); p.forEach(q => { if (q.lone) { q.ok = false; q.est = true; } });
    p.forEach(q => { if (q.hx != null && !q.tap && (q.ok || q.est)) { q.x = q.hx; q.y = q.hy; } });
    const byHands = q => !q.tap && !q.held && Math.hypot(q.x - q.g.x, q.y - q.g.y) < T * 0.3; p.forEach(q => { if (byHands(q)) q.ok = q.est = false; }); // too close to tell club from hands: say nothing
    const end = p.findIndex(q => q.held); return rough(finish(fill(end > 0 ? p.slice(0, end + 1) : p, Math.max(7, Math.round(0.12 / step))), seen), seen, C, phases, ball);
  }
  // Whatever is still blank on the way down gets a closest guess: turn the club evenly between the nearest places it was
  // seen (the ball counts, since the clubhead reaches it at impact), then move to a likely spot in the picture close by.
  function rough(p, seen, C, phases, ball) {
    if (!phases || !p.length) return p; const T = p[0].T, wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), know = p.map((q, i) => ({ q, i })).filter(e => e.q.ok || e.q.tap || (e.q.est && !e.q.bridge && e.q.v > 0.9)), from = phases.top - (phases.hit - phases.top) * 0.25, back = know.filter(e => e.q.t > phases.start && e.q.t < phases.top).map(e => e.q);
    // From above the hands to below them the club always travels behind the golfer, never over the front.
    const side = ball ? Math.sign(ball.x - p[0].g.x) || 1 : 0, arc = (a, z) => { const d = wrap(z - a); if (!side || Math.sin(z) < 0.3 || Math.sin(a) > 0.2) return d; const b = side > 0 ? Math.PI : 0, on = e => { const u = wrap(b - a), k = u * e > 0 ? Math.abs(u) : 2 * Math.PI - Math.abs(u); return k <= Math.abs(e); }; return on(d) ? d : d - Math.sign(d) * 2 * Math.PI; };
    const hit = ball && { t: phases.hit, a: null }; p.forEach((q, i) => { if (q.ok || q.est || q.t < phases.top || q.t > phases.hit + 0.02) return;
      // If the club was lost near the top, start from where it was in the backswing with the hands at this height.
      const a = know.filter(e => e.i < i && e.q.t >= from).at(-1)?.q, twin = a ? null : back.filter(b => Math.abs(b.g.y - q.g.y) < T * 0.5).sort((m, n) => Math.abs(m.g.y - q.g.y) - Math.abs(n.g.y - q.g.y))[0], z = know.find(e => e.i > i)?.q || (hit && hit.t > q.t ? { t: hit.t, a: Math.atan2(ball.y - q.g.y, ball.x - q.g.x), r: Math.hypot(ball.x - q.g.x, ball.y - q.g.y) } : null); let at = null;
      if (a && z) { const u = (q.t - a.t) / (z.t - a.t), all = arc(a.a, z.a), was = know.filter(e => e.q.t < a.t && e.q.t >= a.t - 0.07).at(0)?.q, w = was && Math.min(was.r, a.r) > T * 0.6 ? wrap(a.a - was.a) / (a.t - was.t) * (z.t - a.t) / (all || 1) : 0.6, k0 = Math.max(0.2, Math.min(1.8, w)), an = a.a + all * (k0 * u + (1 - k0) * u * u), r = a.r + (z.r - a.r) * u; at = { x: q.g.x + r * Math.cos(an), y: q.g.y + r * Math.sin(an) }; }
      else if (twin) at = { x: q.g.x + twin.r * Math.cos(twin.a), y: q.g.y + twin.r * Math.sin(twin.a) };
      let best = null; for (const c of C[i]) { if (c.ghost) continue; const off = at ? Math.hypot(c.x - at.x, c.y - at.y) / T : 0; if (off > 0.7) continue; const v = c.v - off * K.pull; if (!best || v > best.v) best = { x: c.hx ?? c.x, y: c.hy ?? c.y, v }; }
      const pick = best && (!at || best.v > K.trust) ? best : at; if (!pick) return; q.x = pick.x; q.y = pick.y; q.est = q.rough = true; q.out = false; q.shaft = null; q.a = Math.atan2(q.y - q.g.y, q.x - q.g.x); q.r = Math.hypot(q.x - q.g.x, q.y - q.g.y); });
    return p;
  }
  // Short gaps are bridged by a smooth curve and marked as estimates. Longer ones stay empty.
  function fill(p, most) {
    const know = p.map((q, i) => q.ok ? i : -1).filter(i => i >= 0);
    for (let j = 1; j < know.length; j++) { const a = know[j - 1], b = know[j]; if (b - a < 2 || b - a > most) continue; const a0 = know[j - 2] ?? a, b1 = know[j + 1] ?? b, m0 = a > a0 && a - a0 < 4 ? { x: (p[a].x - p[a0].x) / (a - a0), y: (p[a].y - p[a0].y) / (a - a0) } : { x: (p[b].x - p[a].x) / (b - a), y: (p[b].y - p[a].y) / (b - a) }, m1 = b1 > b && b1 - b < 4 ? { x: (p[b1].x - p[b].x) / (b1 - b), y: (p[b1].y - p[b].y) / (b1 - b) } : m0, L = b - a;
      for (let i = a + 1; i < b; i++) { const u = (i - a) / L, h0 = 2 * u ** 3 - 3 * u * u + 1, h1 = u ** 3 - 2 * u * u + u, h2 = 3 * u * u - 2 * u ** 3, h3 = u ** 3 - u * u; if (p[i].est) continue; for (const k of ['x', 'y']) p[i][k] = h0 * p[a][k] + h1 * L * m0[k] + h2 * p[b][k] + h3 * L * m1[k]; p[i].est = p[i].bridge = true; } }
    p.forEach(q => { q.a = Math.atan2(q.y - q.g.y, q.x - q.g.x); q.r = Math.hypot(q.x - q.g.x, q.y - q.g.y); }); return p;
  }
  // Steadies the clubhead with a small fitted curve, then reads the shaft itself: a straight line fitted to the
  // points where the shaft shows between the hands and the clubhead.
  function finish(p, seen) {
    const raw = p.map(q => q.ok || q.est ? { x: q.x, y: q.y, v: q.ok ? 1 : 0.35 } : null);
    p.forEach((q, i) => { if (!raw[i] || q.tap) return; const a = raw[i - 2], b = raw[i - 1], c = raw[i + 1], d = raw[i + 2]; if (!a || !b || !c || !d) return; const pace = Math.max(Math.hypot(b.x - q.x, b.y - q.y), Math.hypot(c.x - q.x, c.y - q.y)) / q.T; if (pace > 0.3) return; const m = curve(raw, i, pace < 0.12 && raw[i - 3] && raw[i + 3] ? 3 : 2); if (Math.hypot(m.x - q.x, m.y - q.y) < q.T * 0.12) { q.x = m.x; q.y = m.y; } });
    p.forEach(q => { if (q.est && Math.hypot(q.x - q.g.x, q.y - q.g.y) < q.T * 0.3) q.est = false; });
    if (seen.gray) for (const q of p) if (q.ok || q.est) shaft(q, seen);
    p.forEach(q => { q.a = Math.atan2(q.y - q.g.y, q.x - q.g.x); q.r = Math.hypot(q.x - q.g.x, q.y - q.g.y); }); return p;
  }
  function shaft(q, { gray, still }) {
    const { w, h, k } = gray, im = gray.img[q.i], ox = (gray.x || 0) + gray.s[q.i][0] / k, oy = (gray.y || 0) + gray.s[q.i][1] / k, gx = (q.g.x - ox) * k, gy = (q.g.y - oy) * k, dx = (q.x - ox) * k - gx, dy = (q.y - oy) * k - gy, L = Math.hypot(dx, dy), T = q.T * k; if (L < T * 0.5) return;
    const c = dx / L, s = dy / L, px = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) return null; const u = x - X, v = y - Y, p = Y * w + X; return [im[p] * (1 - u) * (1 - v) + im[p + 1] * u * (1 - v) + im[p + w] * (1 - u) * v + im[p + w + 1] * u * v, Math.max(0, Math.abs(im[p] - still.bg[p]) - still.dev[p] * 0.7)]; };
    const N = 30, wide = T * 0.11, gapw = Math.max(2, T / 38), pts = [];
    for (let i = 0; i < N; i++) { const u = 0.16 + 0.74 * i / (N - 1), bx = gx + dx * u, by = gy + dy * u, v = []; for (let o = -wide; o <= wide; o += 0.7) { const a = px(bx - s * o, by + c * o), l = px(bx - s * (o - gapw), by + c * (o - gapw)), r = px(bx - s * (o + gapw), by + c * (o + gapw)); if (!a || !l || !r) { v.push(0); continue; } const d1 = a[0] - l[0], d2 = a[0] - r[0]; v.push(d1 * d2 > 0 ? Math.min(1, Math.min(Math.abs(d1), Math.abs(d2)) / 24) * (0.1 + 0.9 * Math.min(1, a[1] / 16)) : 0); }
      let m = 0; v.forEach((e, j) => { if (e > v[m]) m = j; }); if (v[m] < 0.12) continue; const l = v[m - 1] ?? 0, r = v[m + 1] ?? 0, den = l - 2 * v[m] + r; pts.push({ u, o: -wide + 0.7 * (m + (den < -1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * den))) : 0)), w: v[m] }); }
    if (pts.length < N * 0.4) return; const near = Math.max(1.1, T * 0.018); let best = null; // the line most of the points agree on
    for (let i = 0; i < pts.length; i++) for (let j = i + 4; j < pts.length; j++) { const m = (pts[j].o - pts[i].o) / (pts[j].u - pts[i].u), b = pts[i].o - m * pts[i].u; if (Math.abs(b) > wide * 1.3 || Math.abs(b + m) > wide * 1.3) continue; let n = 0; for (const p of pts) if (Math.abs(p.o - b - m * p.u) < near) n += p.w; if (!best || n > best.n) best = { m, b, n }; }
    if (!best) return; const use = pts.filter(p => Math.abs(p.o - best.b - best.m * p.u) < near); if (use.length < N * 0.4 || use.at(-1).u - use[0].u < 0.35) return;
    let sw = 0, su = 0, so = 0, uu = 0, uo = 0; for (const p of use) { sw += p.w; su += p.w * p.u; so += p.w * p.o; uu += p.w * p.u * p.u; uo += p.w * p.u * p.o; } const m = (sw * uo - su * so) / (sw * uu - su * su), b = (so - m * su) / sw;
    const at = u => ({ x: (gx + dx * u - s * (b + m * u)) / k + ox, y: (gy + dy * u + c * (b + m * u)) / k + oy }); q.shaft = { a: at(0), b: at(1), n: use.length / N };
  }
  // One continuous curve through the whole swing, the way a clubhead really travels. Clear readings pull on it firmly, estimates
  // lightly, and a reading far from its neighbours is ignored. It may turn faster coming down than going back.
  // Returns fine steps of { t, x, y, sure, gap }, about four for each picture. gap: seconds to the nearest reading.
  function sweep(pts, { phases: P, ball = null, T, step, fine = 4, ease = 1 }) {
    pts = pts.filter(p => p.t >= P.start - step * 3 && p.t <= P.hit + (P.hit - P.top) * 0.45 && Number.isFinite(p.x)); if (pts.length < 5) return [];
    const list = pts.map(p => ({ t: p.t, x: p.x, y: p.y, tap: !!p.tap || !!p.mine, ok: p.ok, w: p.tap || p.mine ? 40 : p.held ? 3 : p.ok ? 1 : p.rough || p.bridge ? K.wr : p.out ? 0.05 : K.we * clamp(((p.v ?? 0.9) - 0.4) * 2) + 0.02 }));
    if (ball && !list.some(p => p.w >= 1 && Math.abs(p.t - P.hit) < step * 1.6)) list.push({ t: P.hit, x: ball.x, y: ball.y, w: K.wb });
    const t0 = Math.min(...list.map(p => p.t)), t1 = Math.max(...list.map(p => p.t)), h = step / fine, n = Math.max(8, Math.round((t1 - t0) / h) + 1); if (n > 6000) return [];
    const bk = P.top - P.start, dn = P.hit - P.top, tb = K.tb * bk * ease, td = K.td * dn * ease, soft = t => { const u = clamp((t - (P.top - bk * 0.12)) / (bk * 0.12 + dn * 0.3)); return tb + (td - tb) * u; };
    const mu = new Float64Array(n); for (let i = 0; i < n - 3; i++) mu[i] = soft(t0 + (i + 1.5) * h) ** 6 / h ** 5; const D = [-1, 3, -3, 1];
    const pos = list.map(p => { const u = (p.t - t0) / h, i = Math.max(0, Math.min(n - 2, Math.floor(u))); return [i, u - i]; }); let sol = null, scale = list.map(() => 1);
    for (let round = 0; round < 6; round++) {
      const B = [0, 1, 2, 3].map(() => new Float64Array(n)), bx = new Float64Array(n), by = new Float64Array(n); // B[k][i]: row i, column i + k
      for (let i = 0; i < n - 3; i++) for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) B[b - a][i + a] += mu[i] * D[a] * D[b];
      list.forEach((p, j) => { const [i, u] = pos[j], w = p.w * scale[j] * step, v = 1 - u; B[0][i] += w * v * v; B[1][i] += w * v * u; B[0][i + 1] += w * u * u; bx[i] += w * v * p.x; bx[i + 1] += w * u * p.x; by[i] += w * v * p.y; by[i + 1] += w * u * p.y; });
      for (let i = 0; i < n; i++) B[0][i] += 1e-12 * step; // LDL for a narrow band
      const d = new Float64Array(n), l = [null, new Float64Array(n), new Float64Array(n), new Float64Array(n)]; for (let i = 0; i < n; i++) { let q = B[0][i]; for (let k = 1; k <= 3 && k <= i; k++) q -= l[k][i - k] ** 2 * d[i - k]; d[i] = q; for (let k = 1; k <= 3 && i + k < n; k++) { let v = B[k][i]; for (let m = 1; m + k <= 3 && m <= i; m++) v -= l[m][i - m] * l[m + k][i - m] * d[i - m]; l[k][i] = v / q; } }
      const go = b => { const z = Float64Array.from(b); for (let i = 0; i < n; i++) for (let k = 1; k <= 3 && k <= i; k++) z[i] -= l[k][i - k] * z[i - k]; for (let i = 0; i < n; i++) z[i] /= d[i]; for (let i = n - 1; i >= 0; i--) for (let k = 1; k <= 3 && i + k < n; k++) z[i] -= l[k][i] * z[i + k]; return z; };
      sol = [go(bx), go(by)]; scale = list.map((p, j) => { if (p.tap) return 1; const [i, u] = pos[j], e = Math.hypot(sol[0][i] * (1 - u) + sol[0][i + 1] * u - p.x, sol[1][i] * (1 - u) + sol[1][i + 1] * u - p.y) / T; return 1 / (1 + (e / K.cut) ** 2) ** 2; });
    }
    const by0 = (a, b) => a - b, firm = list.filter((p, j) => (p.ok || p.tap) && scale[j] > 0.2).map(p => p.t).sort(by0), any = list.filter((p, j) => scale[j] > 0.2).map(p => p.t).sort(by0); let f = 0, m = 0; const out = [];
    for (let i = 0; i < n; i++) { const t = t0 + i * h; while (f < firm.length - 1 && Math.abs(firm[f + 1] - t) <= Math.abs(firm[f] - t)) f++; while (m < any.length - 1 && Math.abs(any[m + 1] - t) <= Math.abs(any[m] - t)) m++; out.push({ t, x: sol[0][i], y: sol[1][i], gap: any.length ? Math.abs(any[m] - t) : 9, sure: firm.length > 0 && Math.abs(firm[f] - t) <= step * 0.75 }); } return out;
  }
  // Impact is when the clubhead passes the ball, which is truer than judging it from the hands.
  const impact = p => p.find(q => q.held)?.t ?? null;
  // The ball: a small spot, brighter than the ground round it, that sits still by the club until impact and is gone afterwards.
  // Returns the best spot with a trust figure from 0 to 1, or null.
  function ball({ frames, gray, phases, torso, grip, path = [], view = 'dtl', hand = 'R' }) {
    const { img, w, h, k } = gray, gx = gray.x || 0, gy = gray.y || 0, near = t => frames.reduce((a, f, i) => Math.abs(f.t - t) < Math.abs(frames[a].t - t) ? i : a, 0), i0 = near(phases.start), iH = near(phases.hit), T = torso(frames[i0].lm) * k, g = grip(frames[i0].lm);
    const mid = list => { const n = w * h, o = new Float32Array(n), v = new Float32Array(list.length); for (let p = 0; p < n; p++) { for (let i = 0; i < list.length; i++) v[i] = img[list[i]][p]; v.sort(); o[p] = v[v.length >> 1]; } return o; };
    const pick = (a, b, m) => [...new Set(Array.from({ length: m }, (_, i) => Math.round(a + (b - a) * i / (m - 1))))].filter(i => i >= 0 && i < img.length);
    const before = pick(i0, Math.max(i0 + 1, iH - 2), 9), after = pick(iH + 2, img.length - 1, 5), A = mid(before), B = after.length >= 2 ? mid(after) : null;
    const sum = m => { const s = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += m[y * w + x]; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + r; } } return s; }, sa = sum(A), sb = B && sum(B);
    const spot = (s, x, y, r) => { const [a, n] = area(s, x, y, r), [b, m] = area(s, x, y, r * 2 + 2); return a / n - (b - a) / (m - n); };
    const area = (s, x, y, r) => { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1), W = w + 1; return [s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0], (x1 - x0) * (y1 - y0)]; };
    const L = frames[i0].lm, feet = [27, 28, 29, 30, 31, 32].map(i => (L[i].y - gy) * k), fy = feet.reduce((a, b) => a + b, 0) / 6, hx = (g.x - gx) * k, c0 = path.length ? path.reduce((a, p) => Math.abs(p.t - phases.start) < Math.abs(a.t - phases.start) ? p : a) : null, c1 = path.length ? path.reduce((a, p) => Math.abs(p.t - phases.hit) < Math.abs(a.t - phases.hit) ? p : a) : null;
    const legs = [[25, 27], [26, 28], [27, 29], [27, 31], [28, 30], [28, 32], [29, 31], [30, 32]].map(q => q.map(i => [(L[i].x - gx) * k, (L[i].y - gy) * k])), off = (x, y) => Math.min(...legs.map(([a, b]) => { const X = b[0] - a[0], Y = b[1] - a[1], u = clamp(((x - a[0]) * X + (y - a[1]) * Y) / (X * X + Y * Y || 1)); return Math.hypot(x - a[0] - u * X, y - a[1] - u * Y); })) / T;
    const ax = ((L[27].x + L[28].x) / 2 - gx) * k, way = hand === 'L' ? -1 : 1, side0 = view === 'dtl'; // From behind, the ball is always out past the toes on the hands' side.
    const want = [c0, c1].filter(Boolean).map(p => [(p.x - gx) * k, (p.y - gy) * k]).filter(p => p[1] > fy - T * 1.1), R = [1, 2, 3].filter(r => r * 2 + 1 <= T / 6 || r === 1), out = [];
    for (let y = Math.max(4, Math.round(fy - T * 0.4)); y < Math.min(h - 3, fy + T * 0.7); y++) for (let x = Math.max(4, Math.round(hx - T * 2.4)); x < Math.min(w - 4, hx + T * 2.4); x++) {
      if (side0 && ((x - ax) * way < T * 0.35 || (x - hx) * way < -T * 0.15)) continue;
      let best = 0, br = 1, gone = 0; for (const r of R) { const a = spot(sa, x, y, r); if (a < 7) continue; const b = sb ? Math.max(0, spot(sb, x, y, r)) : a, u = clamp((a - b) / a * 1.3 - 0.15), v = a * (0.45 + 0.55 * u); if (v > best) { best = v; br = r; gone = u; } } if (best < 5 || off(x, y) < 0.2) continue;
      // Shoes and lines on the mat are long: a ball falls away on every side.
      const q = br * 2 + 1, c = A[y * w + x]; let side = 255; for (let d = 0; d < 8; d++) { const X = Math.round(x + Math.cos(d * Math.PI / 4) * q), Y = Math.round(y + Math.sin(d * Math.PI / 4) * q); if (X >= 0 && X < w && Y >= 0 && Y < h) side = Math.min(side, c - A[Y * w + X]); } if (side < 4) continue;
      const d = want.length ? Math.min(...want.map(p => Math.hypot(p[0] - x, p[1] - y))) / T : 0.3, out0 = side0 ? ((x - hx) * way / T - 0.9) / 0.8 : (x - hx) / T / 0.8; out.push({ x, y, r: br, raw: best, side, gone, v: Math.min(best, 60) * Math.exp(-Math.min(d * d / 0.8, 1.6) - out0 * out0 / 2) });
    }
    out.sort((a, b) => b.v - a.v); const b = out[0]; if (!b) return null; const next = out.find(o => Math.hypot(o.x - b.x, o.y - b.y) > T * 0.12);
    const [sx, sy] = gray.s?.[i0] || [0, 0]; return { x: gx + (b.x + sx) / k, y: gy + (b.y + sy) / k, raw: b.raw, gone: b.gone, trust: clamp(b.v / 12) * (0.6 + 0.4 * b.gone) * clamp(1.25 - (next ? next.v / b.v : 0)), next: next ? { x: gx + next.x / k, y: gy + next.y / k, v: next.v } : null, v: b.v };
  }
  return { sweep, ball, look, solve, impact, background };
})();
if (typeof module !== 'undefined') module.exports = Club;
