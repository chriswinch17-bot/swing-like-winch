// Pure golf logic: no page access, so it can be tested in Node.
// Angles are stored the way TrackMan reports them: positive is right of target, negative is left.
// Analysis flips the sign for left handed players, so "positive face to path" always means slice side.
const Golf = (() => {
  const FIELDS = {
    club: ['club', 'clubname', 'clubtype'], path: ['clubpath', 'path'], face: ['faceangle', 'face'],
    f2p: ['facetopath', 'ftp'], attack: ['attackangle', 'aoa', 'angleofattack'], dir: ['swingdirection', 'swingdir'],
    plane: ['swingplane'], clubSpeed: ['clubspeed'], ballSpeed: ['ballspeed'], smash: ['smashfactor', 'smash'],
    launchDir: ['launchdirection', 'launchdir'], spin: ['spinrate', 'totalspin'], axis: ['spinaxis'],
    carry: ['carry', 'carryflatlength', 'carrydistance', 'carryflat'], side: ['side', 'carryside', 'carryflatside', 'totalside'], curve: ['curve']
  };
  const NUM = Object.keys(FIELDS).filter(k => k !== 'club');
  const norm = s => String(s).replace(/\[[^\]]*\]|\([^)]*\)/g, '').toLowerCase().replace(/[^a-z]/g, '');
  const keyFor = h => { const n = norm(h); return Object.keys(FIELDS).find(k => FIELDS[k].includes(n)); };

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v ?? '').trim().replace(/\u2212/g, '-');
    const m = s.match(/-?\d[\d.,]*/);
    if (!m) return null;
    let d = m[0];
    if (/,\d{1,2}$/.test(d) && !d.includes('.')) d = d.replace(',', '.'); else d = d.replace(/,/g, '');
    let n = parseFloat(d);
    if (!isFinite(n)) return null;
    if (/\d\s*°?\s*(L|left)\b/i.test(s) || /^L\s*\d/i.test(s)) n = -Math.abs(n);
    return n;
  }

  function splitLine(line, d) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === d && !q) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out.map(x => x.trim());
  }

  function clean(o) {
    const s = { club: String(o.club ?? '').trim().slice(0, 30) || 'Unknown club' };
    for (const k of NUM) { const n = num(o[k]); if (n !== null) s[k] = n; }
    if (s.path != null && s.face == null && s.f2p != null) s.face = +(s.path + s.f2p).toFixed(2);
    if (s.face != null && s.path == null && s.f2p != null) s.path = +(s.face - s.f2p).toFixed(2);
    if (s.path == null || s.face == null || Math.abs(s.path) > 45 || Math.abs(s.face) > 45) return null;
    s.f2p = +(s.face - s.path).toFixed(2);
    return s;
  }

  function parseTable(text) {
    const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() && !/^sep=/i.test(l));
    let best = null;
    lines.slice(0, 30).forEach((l, i) => ['\t', ';', ','].forEach(d => {
      const keys = splitLine(l, d).map(keyFor), n = new Set(keys.filter(Boolean)).size;
      if (n >= 2 && (!best || n > best.n)) best = { i, d, keys, n };
    }));
    if (!best) return { shots: [], skipped: 0, error: 'No header row found. The first row needs column names such as Club, Club Path and Face Angle.' };
    const has = k => best.keys.includes(k);
    if ([has('path'), has('face'), has('f2p')].filter(Boolean).length < 2)
      return { shots: [], skipped: 0, error: 'This file has no Club Path and Face Angle columns, which are the two numbers this app needs. In TrackMan, add those tiles or columns before exporting.' };
    const shots = []; let skipped = 0;
    for (const l of lines.slice(best.i + 1)) {
      const cells = splitLine(l, best.d);
      if (/^(average|avg|consistency|std|mean|total)/i.test(cells.find(Boolean) || '')) continue;
      const o = {};
      best.keys.forEach((k, j) => { if (k && o[k] === undefined && cells[j]) o[k] = cells[j]; });
      const s = clean(o);
      if (s) shots.push(s); else if (cells.some(c => num(c) !== null)) skipped++;
    }
    return { shots, skipped, error: shots.length ? '' : 'I found the columns but no rows with both club path and face angle.' };
  }

  // Text produced by the TrackMan sync button. Returns null when the text is something else.
  const syncId = id => 'tm_' + String(id).replace(/[^A-Za-z0-9]/g, '_').slice(-120);
  function parseSync(text) {
    let d; try { d = JSON.parse(String(text).trim()); } catch (e) { return null; }
    if (d?.sliceFixer !== 1 || !Array.isArray(d.sessions)) return null;
    return d.sessions.map(s => ({ id: syncId(s.id), synced: true, name: String(s.name || 'TrackMan session').slice(0, 60),
      date: /^\d{4}-\d\d-\d\d$/.test(s.date) ? s.date : '', shots: (Array.isArray(s.shots) ? s.shots : []).map(clean).filter(Boolean) })).filter(s => s.shots.length);
  }

  // Bag order: driver, woods, hybrids, irons, wedges, putter, then anything unnamed.
  function clubRank(c) {
    const s = String(c || '').toLowerCase().replace(/[_-]/g, ' ').trim(), n = +(s.match(/\d+/)?.[0] || 0);
    if (/driver|^1 ?w/.test(s)) return 0; if (/putter/.test(s)) return 800;
    if (/hyb|rescue|^\d ?h/.test(s)) return 200 + n;
    if (/wedge|^[pslga]w$|^\d\d ?(°|deg|$)/.test(s)) return 400 + (n >= 40 ? n : /pitch|^p/.test(s) ? 46 : /gap|approach|attack|^[ga]w?\b/.test(s) ? 51 : /sand|^s/.test(s) ? 56 : /lob|^l/.test(s) ? 60 : 65);
    if (/wood|^\d ?w/.test(s)) return 100 + n; if (/iron|^\d ?i/.test(s)) return 300 + n; return 900;
  }
  const byClub = (a, b) => clubRank(a) - clubRank(b) || String(a).localeCompare(String(b));
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };

  function stats(shots, hand) {
    if (!shots.length) return null;
    const f = hand === 'L' ? -1 : 1;
    const p = shots.map(s => s.path * f), a = shots.map(s => s.face * f), d = shots.map(s => (s.face - s.path) * f);
    return { n: shots.length, path: mean(p), face: mean(a), f2p: mean(d), pathSd: sd(p), faceSd: sd(a), f2pSd: sd(d),
      slice: d.filter(x => x > 2).length / d.length, carry: mean(shots.map(s => s.carry).filter(x => x != null)) };
  }

  // Working targets for a slicer. Numbers are for the trail side being positive.
  const GOAL = { path: [-2, 3], f2p: [-2, 2], face: [-2, 2] };
  const within = (v, [a, b]) => v >= a && v <= b;

  function diagnose(s) {
    const { path, face, f2p } = s;
    if (f2p > 2) {
      const pathErr = Math.max(0, 1 - path), faceErr = Math.max(0, face - 0.5);
      if (pathErr >= faceErr && path < -2) return { focus: 'path', title: 'Your path is feeding the slice',
        text: face <= 1 ? 'The face is already close to the target line, so closing it further would mostly turn the slice into a pull. Move the path first.'
          : 'Swinging across the ball adds more to the curve than the open face does. Get the club into the slot first, then square the face to the new path.' };
      if (path >= -2) return { focus: 'face', title: 'Your path is fine, the face is late',
        text: 'The club is arriving on a playable path with the face open to it. More work on the slot would give you a push slice. Spend your time on closing the face.' };
      return { focus: 'face', title: 'The open face is the bigger leak',
        text: 'Face angle adds more to this curve than path does. Square the face first, then work the club into the slot.' };
    }
    if (f2p < -4) return { focus: 'neutral', title: 'The face is now closing too much',
      text: 'The curve has flipped to a hook pattern. Ease off the closing feel and return to a neutral grip and tempo work.' };
    if (path < -4) return { focus: 'path', title: 'Little curve, but still swinging across it',
      text: 'Face and path match, so these fly as pulls more than slices. Work on the slot and let the face follow.' };
    if (s.f2pSd > 4) return { focus: 'neutral', title: 'Good average, wide spread',
      text: 'The average is where you want it, but single shots vary a lot. Slow down and tighten the pattern before adding speed.' };
    return { focus: 'neutral', title: 'Face and path are working together',
      text: 'This pattern flies fairly straight. Hold it at higher speed and with longer clubs.' };
  }

  function shape(path, face) { // trail side positive
    const d = face - path, start = 0.8 * face + 0.2 * path;
    const a = start < -2 ? 'Pull' : start > 2 ? 'Push' : '';
    const b = d > 5 ? 'slice' : d > 2 ? 'fade' : d < -5 ? 'hook' : d < -2 ? 'draw' : '';
    return a && b ? a + ' ' + b : a ? a : b ? b[0].toUpperCase() + b.slice(1) : 'Straight';
  }

  // ---- Live bay ----
  // The screen shows face to path as well as path and face, so the three numbers check each other.
  function checkRead(r) {
    const path = num(r?.path), face = num(r?.face), f2p = num(r?.f2p); if (path == null || face == null) return { shot: null, state: 'blank' };
    const shot = clean({ ...r, f2p: undefined }); if (!shot) return { shot: null, state: 'blank' };
    return { shot, state: f2p == null ? 'unproven' : Math.abs(face - path - f2p) <= 0.25 ? 'proven' : 'wrong' };
  }
  const sameShot = (a, b) => !!a && !!b && ['path', 'face', 'carry', 'ballSpeed'].every(k => a[k] == null || b[k] == null || Math.abs(a[k] - b[k]) < 0.051);
  // Difference between two small grey pictures, ignoring overall brightness: share of points that changed.
  function changed(a, b) { const n = a.length; let ma = 0, mb = 0, c = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; for (let i = 0; i < n; i++) if (Math.abs(a[i] - ma - b[i] + mb) > 30) c++; return c / n; }
  // Compares the new shot with up to five before it and picks one thing to feel next.
  function liveCue(shot, before, hand) {
    const f = hand === 'L' ? -1 : 1, d = (shot.face - shot.path) * f, p = shot.path * f, a = shot.face * f, last = before.slice(-5).map(s => Math.abs(s.face - s.path)), avg = mean(last);
    const trend = avg == null ? '' : Math.abs(d) < avg - 0.7 ? 'Better than your recent shots' : Math.abs(d) > avg + 0.7 ? 'More curve than your recent shots' : 'About the same as your recent shots';
    const good = within(d, GOAL.f2p) && within(p, GOAL.path), sh = shape(p, a); let cue;
    if (good) cue = 'That is the pattern. Same feel again.';
    else if (d < -2) cue = 'The face closed too much. Quiet your hands and hold the finish.';
    else if (within(d, GOAL.f2p)) cue = p < -2 ? 'Face matched the path, but you still swung across it. Let your hands drop before you turn.' : 'Face matched the path, but you swung well out to the side. Turn your chest through.';
    else if (p < -2 && 1 - p >= a - 0.5) cue = 'Let your hands drop before your shoulders turn.';
    else cue = 'Feel your lead wrist bow and close the face sooner.';
    return { d, good, shape: sh, trend, cue, say: `${sh}. Face to path ${Math.abs(d).toFixed(1)} ${d > 0.05 ? 'open' : d < -0.05 ? 'closed' : 'square'}. ${trend ? trend + '. ' : ''}${cue}` };
  }
  // True when most of a live session is already in a synced TrackMan session.
  function covered(live, synced) { const left = [...synced.shots]; let hit = 0; for (const s of live.shots) { const i = left.findIndex(q => Math.abs(q.path - s.path) < 0.07 && Math.abs(q.face - s.face) < 0.07); if (i >= 0) { left.splice(i, 1); hit++; } } return live.shots.length > 0 && hit / live.shots.length >= 0.6; }

  // ---- Swing video ----
  // frames: [{t, lm:[{x,y,v}]}] in pixels, y grows downward
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function grip(lm) {
    const a = lm[15], b = lm[16], w = a.v + b.v || 1;
    return { x: (a.x * a.v + b.x * b.v) / w, y: (a.y * a.v + b.y * b.v) / w };
  }
  const torso = lm => dist(mid(lm[11], lm[12]), mid(lm[23], lm[24]));

  // Value at i of a parabola fitted to the points within r, weighted by v and by closeness.
  function curveAt(p, i, r) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0; const b = { x: [0, 0, 0], y: [0, 0, 0] };
    for (let j = Math.max(0, i - r); j <= Math.min(p.length - 1, i + r); j++) { if (!p[j]) continue; const d = j - i, w = (p[j].v ?? 1) * (1 - (Math.abs(d) / (r + 1)) ** 2), d2 = d * d; s0 += w; s1 += w * d; s2 += w * d2; s3 += w * d2 * d; s4 += w * d2 * d2; for (const k of ['x', 'y']) { b[k][0] += w * p[j][k]; b[k][1] += w * d * p[j][k]; b[k][2] += w * d2 * p[j][k]; } }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2); if (Math.abs(det) < 1e-6) return { x: p[i].x, y: p[i].y };
    const at = q => (q[0] * (s2 * s4 - s3 * s3) - s1 * (q[1] * s4 - s3 * q[2]) + s2 * (q[1] * s3 - s2 * q[2])) / det; return { x: at(b.x), y: at(b.y) };
  }
  const smoothed = new WeakMap();
  function smoothGrip(frames) {
    const kept = smoothed.get(frames); if (kept?.n === frames.length) return kept.g;
    const g = frames.map(f => ({ ...grip(f.lm), v: Math.max(0.05, Math.max(f.lm[15].v, f.lm[16].v)) })), step = frames.length > 1 ? (frames.at(-1).t - frames[0].t) / (frames.length - 1) : 0.033, r = Math.max(1, Math.min(4, Math.round(0.04 / (step || 0.033))));
    // Few frames a second: a short average. Many: a small curve fitted through the neighbours, which steadies the hands without cutting corners.
    const out = r === 1 ? g.map((_, i) => { const w = g.slice(Math.max(0, i - 1), i + 2); return { x: mean(w.map(p => p.x)), y: mean(w.map(p => p.y)) }; }) : g.map((_, i) => curveAt(g, i, r));
    smoothed.set(frames, { n: frames.length, g: out }); return out;
  }

  function findPhases(frames) {
    if (frames.length < 8) return null;
    const g = smoothGrip(frames), n = g.length, T = mean(frames.map(f => torso(f.lm))) || 1, eps = T * 0.01 * Math.min(1, Math.max(0.25, (frames.at(-1).t - frames[0].t) / (frames.length - 1) / 0.033));
    let dm = 1, bestV = 0;
    for (let i = 1; i < n; i++) { const v = (g[i].y - g[i - 1].y) / ((frames[i].t - frames[i - 1].t) || 1); if (v > bestV) { bestV = v; dm = i; } }
    let top = dm, i = dm;
    while (i > 0 && g[i - 1].y <= g[i].y + eps) { i--; if (g[i].y < g[top].y) top = i; }
    let hit = dm; i = dm;
    const ahead = Math.max(2, Math.round(0.12 / ((frames.at(-1).t - frames[0].t) / (n - 1) || 0.033))); // blurred hands can seem to rise for a moment
    while (i < n - 1) { let j = i + 1; while (j < Math.min(n - 1, i + ahead) && g[j].y < g[i].y - eps) j++; if (g[j].y < g[i].y - eps) break; i = j; if (g[i].y > g[hit].y) hit = i; }
    if (g[hit].y - g[top].y < T * 0.5) return null;
    const low = Math.max(...g.slice(0, top + 1).map(p => p.y)), cut = low - 0.08 * (low - g[top].y);
    let start = 0; for (let k = 0; k < top; k++) if (g[k].y >= cut) start = k;
    const my = (g[top].y + g[hit].y) / 2; let half = top;
    while (half < hit && g[half].y < my) half++;
    return { start: frames[start].t, top: frames[top].t, half: frames[half].t, hit: frames[hit].t };
  }

  const nearest = (list, t) => list.reduce((b, f) => !b || Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b, null);

  function slotLines(frames, phases, ball, hand) {
    const a = nearest(frames, phases.start); if (!a || !ball) return null;
    const hips = mid(a.lm[23], a.lm[24]), s = Math.sign(ball.x - hips.x) || 1, sh = a.lm[hand === 'L' ? 11 : 12];
    const elev = p => Math.atan2(ball.y - p.y, s * (ball.x - p.x)) * 180 / Math.PI;
    return { s, elev, low: elev(grip(a.lm)), high: elev(sh) };
  }

  const lean = (lm, s) => { const a = mid(lm[11], lm[12]), b = mid(lm[23], lm[24]); return Math.atan2(s * (a.x - b.x), b.y - a.y) * 180 / Math.PI; };
  const steep = (g, c) => Math.atan2(Math.abs(c.y - g.y), Math.abs(c.x - g.x)) * 180 / Math.PI; // shaft against level ground
  const ballSide = (lm, ball) => { const h = mid(lm[23], lm[24]); return Math.sign((ball || grip(lm)).x - h.x) || 1; };

  // One value per frame for the graphs. Speeds are in torso lengths a second.
  function curves({ frames, phases, ball, view, hand }) {
    const A = nearest(frames, phases.start), T = torso(A.lm) || 1, g = smoothGrip(frames), s = ballSide(A.lm, ball), hA = mid(A.lm[23], A.lm[24]);
    const away = Math.sign(A.lm[hand === 'L' ? 12 : 11].x - A.lm[hand === 'L' ? 11 : 12].x) || 1;
    const calm = v => v.map((_, i) => mean(v.slice(Math.max(0, i - 2), i + 3)));
    const speed = calm(g.map((p, i) => i ? dist(p, g[i - 1]) / T / ((frames[i].t - frames[i - 1].t) || 1) : 0)), peak = Math.max(...speed.filter((_, i) => frames[i].t >= phases.top && frames[i].t <= phases.hit + 0.05), 0.001);
    const out = [{ id: 'speed', name: 'Hand speed', unit: '%', v: speed.map(x => Math.min(110, x / peak * 100)), lo: 0, hi: 110, note: 'Share of your fastest hand speed coming down. A smooth climb is better than a sudden jump at the top. Not reliable if the clip changes to slow motion partway.' }];
    if (view === 'dtl') out.push({ id: 'posture', name: 'Standing up out of posture', unit: '°', v: calm(frames.map(f => lean(A.lm, s) - lean(f.lm, s))), lo: -15, hi: 30, ok: [-15, 10], note: 'Zero is your setup spine angle. Rising above the shaded area before impact means you stood up.' },
      { id: 'hips', name: 'Hips moving toward the ball', unit: '%', v: calm(frames.map(f => s * (mid(f.lm[23], f.lm[24]).x - hA.x) / T * 100)), lo: -20, hi: 35, ok: [-20, 12], note: 'Share of your torso length. Rising above the shaded area crowds the club out of the slot.' });
    else out.push({ id: 'head', name: 'Head moving toward the target', unit: '%', v: calm(frames.map(f => away * (f.lm[0].x - A.lm[0].x) / T * 100)), lo: -40, hi: 40, ok: [-40, 12], note: 'Share of your torso length. Staying low through impact helps you swing from the inside.' });
    return out;
  }

  // A swing as a small list of whole numbers: 40 moments, lined up by the four marks, sized by torso.
  const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], BONES = [[1, 2], [1, 7], [2, 8], [7, 8], [1, 3], [3, 5], [2, 4], [4, 6], [7, 9], [9, 11], [8, 10], [10, 12]], NONE = -99999;
  function pack(frames, phases, club) {
    const A = nearest(frames, phases.start), T = torso(A.lm) || 1, o = mid(A.lm[27], A.lm[28]), P = phases, out = [], end = Math.min(frames.at(-1).t, P.hit + (P.hit - P.top) * 0.5);
    const at = i => i < 16 ? P.start + (P.top - P.start) * i / 16 : i < 24 ? P.top + (P.half - P.top) * (i - 16) / 8 : i < 34 ? P.half + (P.hit - P.half) * (i - 24) / 10 : P.hit + (end - P.hit) * (i - 34) / 5;
    const step = frames.length > 1 ? frames[1].t - frames[0].t : 0.03, n = v => Math.round(v * 1000);
    for (let i = 0; i < 40; i++) { const t = at(i), f = nearest(frames, t), c = club.length ? nearest(club, t) : null; for (const j of JOINTS) out.push(n((f.lm[j].x - o.x) / T), n((f.lm[j].y - o.y) / T)); c && Math.abs(c.t - t) <= step ? out.push(n((c.x - o.x) / T), n((c.y - o.y) / T)) : out.push(NONE, NONE); }
    return out;
  }
  function unpack(list, i) { const n = (JOINTS.length + 1) * 2, r = list.slice(i * n, i * n + n), p = []; for (let j = 0; j < n; j += 2) p.push({ x: r[j] / 1000, y: r[j + 1] / 1000 }); const c = p.pop(); return { p, club: r[n - 2] === NONE ? null : c }; }

  // The golfer's own swing with the downswing corrected: same body, same timing. Down the line only.
  // Hands return just inside the way they went back, hips and spine keep their setup, and the club stays on the line from ball to hands.
  function ideal({ frames, phases, ball }) {
    const A = nearest(frames, phases.start), T = torso(A.lm) || 1, P = phases; if (!ball) return null;
    const hA = mid(A.lm[23], A.lm[24]), s = ballSide(A.lm, ball), use = frames.filter(f => f.t >= P.start - 1e-6 && f.t <= P.hit + 1e-6); if (use.length < 6) return null;
    const soft = use.map((f, i) => { const w = use.slice(Math.max(0, i - 1), i + 2); return f.lm.map((_, j) => ({ x: mean(w.map(q => q.lm[j].x)), y: mean(w.map(q => q.lm[j].y)), v: f.lm[j].v })); });
    const hands = soft.map(grip), back = hands.filter((_, i) => use[i].t <= P.top), gA = grip(A.lm), len = dist(gA, ball), a0 = lean(A.lm, s);
    const backX = y => { let n = 0, d = 0; for (const p of back) { const w = Math.exp(-(((p.y - y) / (T * 0.07)) ** 2)); n += p.x * w; d += w; } return d > 1e-6 ? n / d : gA.x; };
    const topY = back.at(-1).y, frame = (f, lm, i) => {
      const down = f.t > P.top, u = down ? (f.t - P.top) / (P.hit - P.top) : 0, ease = Math.min(1, u * 3), out = lm.map(p => ({ ...p }));
      if (down) {
        const h = mid(lm[23], lm[24]), over = Math.max(0, s * (h.x - hA.x) - 0.04 * T) * ease, up = Math.max(0, a0 - lean(lm, s) - 3) * ease * Math.PI / 180, r = s * up, c = Math.cos(r), n = Math.sin(r);
        for (const j of [23, 24]) out[j].x -= s * over; for (const j of [25, 26]) out[j].x -= s * over / 2;
        for (let j = 0; j <= 22; j++) { const x = lm[j].x - h.x, y = lm[j].y - h.y; out[j].x = h.x - s * over + x * c - y * n; out[j].y = h.y + x * n + y * c; }
        const own = grip(lm), g = grip(out), near = Math.max(0, Math.min(1, (own.y - topY) / Math.max(1, gA.y - topY))), aim = backX(Math.min(own.y, gA.y)) - s * 0.05 * T * Math.sin(Math.PI * near);
        const want = { x: s * aim < s * own.x ? own.x + (aim - own.x) * ease : own.x, y: own.y }, dx = want.x - g.x, dy = want.y - g.y;
        for (let j = 15; j <= 22; j++) { out[j].x += dx; out[j].y += dy; } for (const j of [13, 14]) { out[j].x += dx / 2; out[j].y += dy / 2; }
      }
      const g = grip(out), q = (f.t - P.start) / (P.top - P.start), m = !down ? Math.cos(1.5 * Math.PI * q) * (q > 1 / 3 ? 0.9 : 1) : f.t <= P.half ? -0.9 * Math.sin(Math.PI / 2 * (f.t - P.top) / (P.half - P.top)) : (b => (1 - Math.cos(Math.PI * b)) / 2 * 1.9 - 0.9)((f.t - P.half) / (P.hit - P.half));
      const d = dist(ball, g) || 1, reach = f.t >= P.half ? len + (d - len) * Math.max(0, m) : len;
      return { t: f.t, lm: out, own: soft[i], grip: g, was: grip(lm), club: { x: g.x + (ball.x - g.x) / d * reach * m, y: g.y + (ball.y - g.y) / d * reach * m } };
    };
    const list = use.map((f, i) => frame(f, soft[i], i)), H = nearest(list, P.half), I = list.at(-1), hip = lm => s * mid(lm[23], lm[24]).x / T;
    return { list, s, T, moved: { hands: s * (H.was.x - H.grip.x) / T, hips: hip(I.own) - hip(I.lm), posture: lean(I.lm, s) - lean(I.own, s) } };
  }

  function measure({ frames, phases, ball, club, view, hand }) {
    const at = t => nearest(frames, t), out = [];
    const A = at(phases.start), H = at(phases.half), I = at(phases.hit), T = torso(A.lm) || 1;
    const back = phases.top - phases.start, down = phases.hit - phases.top;
    if (back > 0 && down > 0) { const r = back / down;
      out.push({ id: 'tempo', name: 'Tempo', value: r.toFixed(1) + ' to 1', raw: r, ok: r >= 2.3 && r <= 3.9, g: [1, 6, 2.3, 3.9],
        note: (r < 2.3 ? 'Your backswing is quick compared with your downswing. That makes it hard to set the club at the top before you start down.' : r > 3.9 ? 'Long backswing compared with the downswing. Check the start mark first.' : 'Close to the usual 3 to 1 rhythm.') + ' Ignore this one if part of the clip is in slow motion.' }); }
    if (view === 'dtl') {
      const hipsA = mid(A.lm[23], A.lm[24]), hipsI = mid(I.lm[23], I.lm[24]);
      const s = ball ? (Math.sign(ball.x - hipsA.x) || 1) : (Math.sign(grip(A.lm).x - hipsA.x) || 1);
      const g = frames.map((f, i) => ({ t: f.t, ...smoothGrip(frames)[i] })), gh = nearest(g, phases.half);
      const bs = g.filter(p => p.t >= phases.start && p.t <= phases.top).reduce((b, p) => !b || Math.abs(p.y - gh.y) < Math.abs(b.y - gh.y) ? p : b, null);
      if (bs) { const d = s * (gh.x - bs.x) / T;
        out.push({ id: 'hands', name: 'Hands, down against back', value: Math.abs(d * 100).toFixed(0) + '% ' + (d > 0 ? 'farther out' : 'farther in'), raw: d, ok: d <= 0.12, g: [-0.5, 0.5, -0.5, 0.12],
          note: d > 0.12 ? 'Your hands come down closer to the ball than they went up. That is the over the top move that sends path left.' : 'Your hands come down close to or inside the backswing track, which leaves room for the slot.' }); }
      const L = slotLines(frames, phases, ball, hand);
      if (L) {
        const c = club.length ? nearest(club, phases.half) : null, step = frames.length > 1 ? frames[1].t - frames[0].t : 0.03;
        const useClub = c && Math.abs(c.t - phases.half) <= step * 1.6, e = L.elev(useClub ? c : gh);
        const where = e > L.high + 3 ? 'Above' : e < L.low - 3 ? 'Below' : 'In the slot';
        out.push({ id: 'slot', name: useClub ? 'Clubhead halfway down' : 'Hands halfway down', value: where, raw: e, ok: where === 'In the slot', g: [L.low - 25, L.high + 25, L.low - 3, L.high + 3],
          note: (where === 'Above' ? 'Steeper than the slot, which matches an out to in path.' : where === 'Below' ? 'Under the slot. Common when overcorrecting, and it can leave the face open and blocked right.' : 'Halfway down, it sits between the shaft line and the shoulder line from your setup.')
            + (useClub ? '' : ' Tap the clubhead near halfway down for a truer reading.') });
      }
      // Shaft angle coming down against going back, at the same hand height: this is shallowing.
      const step3 = (frames.length > 1 ? frames[1].t - frames[0].t : 0.03) * 3.1, seen = t => { const c = club.length ? nearest(club, t) : null; return c && Math.abs(c.t - t) <= (t === phases.half ? step3 / 2 : step3) ? c.shaft ? steep(c.shaft.a, c.shaft.b) : steep(nearest(g, c.t), c) : null; };
      const dn = seen(phases.half), bk = bs ? seen(bs.t) : null, st = seen(phases.start), way = d => Math.abs(d) < 1 ? 'the same' : Math.abs(d).toFixed(0) + '° ' + (d > 0 ? 'steeper' : 'flatter');
      if (dn != null && bk != null) { const d = dn - bk; out.push({ id: 'shallow', name: 'Shaft, down against back', value: way(d), raw: d, ok: d <= 3, g: [-30, 30, -30, 3],
        note: d > 3 ? 'The shaft gets steeper on the way down. That is the opposite of dropping into the slot.' : 'The shaft holds or flattens on the way down, which is the move that finds the slot.' }); }
      if (dn != null && st != null) { const d = dn - st; out.push({ id: 'plane', name: 'Shaft halfway down, against setup', value: way(d), raw: d, ok: d <= 10 && d >= -20, g: [-35, 35, -20, 10],
        note: d > 10 ? 'Much steeper than your setup angle, so the club wants to cut across the ball.' : d < -20 ? 'Much flatter than setup. The club can get stuck behind you.' : 'Within a good range of the angle you started with.' }); }
      const push = s * (hipsI.x - hipsA.x) / T, up = lean(A.lm, s) - lean(I.lm, s);
      out.push({ id: 'hips', name: 'Hips toward the ball', value: (push * 100).toFixed(0) + '% of torso', raw: push, ok: push < 0.12, g: [-0.2, 0.35, -0.2, 0.12],
        note: push >= 0.12 ? 'Your hips move in and take away the space the club needs to drop into the slot.' : 'You keep your space through impact.' });
      out.push({ id: 'posture', name: 'Posture change at impact', value: Math.abs(up).toFixed(0) + '° ' + (up >= 0 ? 'more upright' : 'more bent'), raw: up, ok: up < 10, g: [-15, 30, -15, 10],
        note: up >= 10 ? 'You are standing up through the ball, which tends to leave the face open.' : 'You stay close enough to the spine angle you started with.' });
    } else {
      const s = hand === 'L' ? -1 : 1, headA = A.lm[0], headI = I.lm[0], away = Math.sign(A.lm[hand === 'L' ? 12 : 11].x - A.lm[hand === 'L' ? 11 : 12].x) || s;
      const h = away * (headI.x - headA.x) / T, hip = away * (mid(I.lm[23], I.lm[24]).x - mid(A.lm[23], A.lm[24]).x) / T;
      out.push({ id: 'head', name: 'Head at impact', value: Math.abs(h * 100).toFixed(0) + '% ' + (h > 0 ? 'toward target' : 'behind'), raw: h, ok: h < 0.12, g: [-0.4, 0.4, -0.4, 0.12],
        note: h >= 0.12 ? 'Your head slides ahead of the ball. That steepens the club and holds the face open.' : 'Your head stays back enough to swing from the inside.' });
      out.push({ id: 'shift', name: 'Hip shift to the target', value: (hip * 100).toFixed(0) + '% of torso', raw: hip, ok: hip > 0.05, g: [-0.2, 0.6, 0.05, 0.6],
        note: hip > 0.05 ? 'Your lower body is moving first toward the target.' : 'Little shift forward. When the lower body stalls, the shoulders tend to throw the club over the top.' });
    }
    return out;
  }
  // Swing grade. Each reading earns full marks inside its good range and loses them steadily outside it.
  // Weights lean toward what causes a slice: where the clubhead comes down counts most.
  const WEIGHT = { slot: 30, hands: 15, shallow: 15, plane: 10, hips: 10, posture: 10, tempo: 10, head: 45, shift: 45 };
  const TIP = { slot: 'Get the clubhead down into the slot', hands: 'Drop your hands closer to you on the way down', shallow: 'Let the shaft flatten as you start down', plane: 'Match the shaft to its setup angle halfway down', hips: 'Keep your hips back from the ball', posture: 'Hold your forward bend through impact', tempo: 'Smooth out the start of the downswing', head: 'Keep your head behind the ball', shift: 'Move your hips toward the target first' };
  // Too low is a different fault from too high, so it needs different advice.
  const LOW = { slot: 'Swing down a little less from the inside', plane: 'Keep the club out in front of you coming down', tempo: 'Take your time going back, then let the downswing build' }, HIGH = { tempo: 'Check the takeaway mark, then try a shorter backswing' };
  const side = q => q.raw < q.g[2] ? -1 : q.raw > q.g[3] ? 1 : 0, tipFor = q => (side(q) < 0 ? LOW[q.id] : side(q) > 0 ? HIGH[q.id] : '') || TIP[q.id];
  // The report card: each reading as something done well or something to work on, with what to do about it.
  const GOOD = { slot: 'Your club finds the slot', hands: 'Your hands stay in close', shallow: 'You keep the shaft from steepening', plane: 'Your shaft comes down on a good angle', hips: 'You keep your space', posture: 'You stay in your posture', tempo: 'Good rhythm', head: 'You stay behind the ball', shift: 'Your hips lead' };
  const BAD = { slot: ['You come down under the slot', 'You come down over the slot'], hands: ['', 'Your hands move out toward the ball'], shallow: ['', 'The shaft steepens coming down'], plane: ['The club gets too flat', 'The club is steeper than your setup'], hips: ['', 'Your hips crowd the ball'], posture: ['', 'You stand up through impact'], tempo: ['Your backswing is rushed', 'The backswing is long for your downswing'], head: ['', 'Your head slides ahead'], shift: ['Your hips stall', ''] };
  const DO = { slot: ['Feel your chest keep turning so the club does not get stuck behind you.', 'From the top, let your arms drop before your shoulders turn. Feel the club fall behind your hands.'], hands: ['', 'Feel your hands drop toward your trail pocket before you turn through.'], shallow: ['', 'Pause at the top, then feel the clubhead fall behind you while the handle comes down.'], plane: ['Keep your trail elbow in front of your hip instead of behind it.', 'Rehearse to halfway down and stop. The shaft should sit close to where it was at setup.'], hips: ['', 'Set up with your backside just touching a chair or your bag, and keep touching it through the hit.'], posture: ['', 'Keep your chest pointed at the ball until after you hit it.'], tempo: ['Count one, two, three going back and one coming down.', 'Check that the takeaway mark is right first. If it is, make a shorter backswing.'], head: ['', 'Feel your nose stay behind the ball until it is gone.'], shift: ['Press into your lead foot before your arms start down.', ''] };
  function report(m, g) {
    const by = Object.fromEntries(g.parts.map(p => [p.id, p])), good = [], work = [];
    for (const q of m) { const p = by[q.id]; if (!p) continue; const s = side(q), note = q.note.replace(' Ignore this one if part of the clip is in slow motion.', '').replace(' Tap the clubhead near halfway down for a truer reading.', ''), w = p.w * (s ? 100 - p.score : p.score), row = { id: q.id, name: q.name, value: q.value, note, score: p.score, w }; if (s) work.push({ ...row, title: BAD[q.id][s < 0 ? 0 : 1], todo: DO[q.id][s < 0 ? 0 : 1] }); else good.push({ ...row, title: GOOD[q.id] }); }
    const o = (a, b) => b.w - a.w; return { good: good.sort(o), work: work.sort(o) };
  }
  function points(m) { const [a, b, lo, hi] = m.g, v = m.raw; if (v >= lo && v <= hi) { const room = Math.min(lo > a ? v - lo : 1e9, hi < b ? hi - v : 1e9); return Math.round(90 + 10 * Math.min(1, room / ((hi - lo) * 0.25))); } const edge = v < lo ? lo - a : b - hi, off = v < lo ? lo - v : v - hi; return Math.round(Math.max(20, 75 - 60 * Math.min(1, off / (edge || 1)))); }
  const letter = n => { const L = n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F'; if (L === 'F') return L; const r = n >= 100 ? 9 : n % 10; return L + (r >= 7 && L !== 'A' ? '+' : r < 3 ? '-' : ''); };
  function grade(m, { slow = false, view = 'dtl' } = {}) {
    const parts = m.filter(q => WEIGHT[q.id] && !(slow && q.id === 'tempo')).map(q => ({ id: q.id, name: q.name, value: q.value, w: WEIGHT[q.id], score: points(q), tip: tipFor(q) })); if (!parts.length) return null;
    const W = parts.reduce((s, q) => s + q.w, 0), score = Math.round(parts.reduce((s, q) => s + q.w * q.score, 0) / W), club = m.some(q => q.id === 'slot' && /^Clubhead/.test(q.name)), lost = q => q.w * (100 - q.score);
    const worst = [...parts].sort((a, b) => lost(b) - lost(a))[0], best = [...parts].sort((a, b) => b.score * b.w - a.score * a.w)[0];
    return { score, letter: letter(score), parts, fix: worst.score < 90 ? worst : null, best: best.score >= 90 ? best : null, full: view === 'dtl' && club };
  }
  // ---- pairing a video with its TrackMan shot ----
  const sameHit = (a, b) => !!a && !!b && Math.abs(a.path - b.path) < 0.07 && Math.abs(a.face - b.face) < 0.07 && (a.carry == null || b.carry == null || Math.abs(a.carry - b.carry) < 1.5);
  // shots: one session in order, some with at (when the live camera read them). film: when the ball was hit in the video.
  // used: earlier pairs from this session, each { i, film }. Returns { i, by } or null. It is only ever a suggestion.
  function suggest(shots, film, used = [], taken = new Set()) {
    if (!shots.length) return null; const free = i => i >= 0 && i < shots.length && !taken.has(i);
    if (film) { // a live reading comes a few seconds after the ball is hit
      const near = shots.map((s, i) => ({ i, gap: s.at ? s.at - film : NaN })).filter(q => free(q.i) && q.gap > -15e3 && q.gap < 75e3).sort((a, b) => Math.abs(a.gap - 6e3) - Math.abs(b.gap - 6e3));
      if (near.length) return { i: near[0].i, by: near.length > 1 && Math.abs(near[1].gap - near[0].gap) < 12e3 ? 'close' : 'time' };
      const past = used.filter(u => u.film && u.film < film).sort((a, b) => b.film - a.film)[0]; if (past) { let i = past.i + 1; while (i < shots.length && taken.has(i)) i++; if (free(i)) return { i, by: 'order' }; }
    }
    return shots.length === 1 && free(0) ? { i: 0, by: 'only' } : null;
  }
  // Does the video explain the shot? Path and face are turned so that minus is out to in and plus is open.
  function explain(shot, m, view, hand) {
    const f = hand === 'L' ? -1 : 1, p = shot.path * f, d = (shot.face - shot.path) * f, bad = m.filter(q => ['slot', 'hands', 'shallow', 'plane'].includes(q.id) && !q.ok && !(q.id === 'slot' && q.value === 'Below') && !(q.id === 'plane' && q.raw < 0)), over = bad.length > 0;
    const out = [], read = m.some(q => q.id === 'slot'); if (view === 'dtl' && !read && !over) out.push('This swing has no slot reading yet, so the video cannot say much about the path. Mark the ball to get one.'); else if (view === 'dtl') out.push(p < GOAL.path[0] ? (over ? 'The video and TrackMan agree: the club came down steep or outside, and the path went across the ball.' : 'TrackMan measured a path across the ball, but the video did not catch the move. Check the marks and the ring, and that this is the right shot.') : over ? 'The video looked a little steep or outside, but TrackMan measured a path inside your target range. Trust TrackMan on this one.' : 'The video and TrackMan agree: the club came down on a good route.');
    if (d > GOAL.f2p[1]) out.push(`The face was ${d.toFixed(1)}° open to that path, which is what bent the ball.`); else if (d < GOAL.f2p[0]) out.push(`The face was ${(-d).toFixed(1)}° closed to that path.`); else out.push('The face matched the path, so it flew without much curve.');
    return out.join(' ');
  }
  // Which reading moves together with the slice? Swings are compared only with others hit with the same club.
  function pattern(swings, hand) {
    const f = hand === 'L' ? -1 : 1, all = swings.filter(s => s.pair?.shot && s.view === 'dtl' && s.m?.length), by = {}; for (const s of all) (by[s.pair.shot.club] ??= []).push(s);
    const out = []; for (const id of ['slot', 'hands', 'shallow', 'plane', 'hips', 'posture', 'grade']) {
      const X = s => id === 'grade' ? s.grade?.score : s.m.find(q => q.id === id && (id !== 'slot' || /^Clubhead/.test(q.name)))?.raw;
      for (const [y, Y] of [['curve', s => (s.pair.shot.face - s.pair.shot.path) * f], ['path', s => s.pair.shot.path * f]]) {
        const pts = [], raw = []; let groups = 0; for (const g of Object.values(by)) { const u = g.filter(s => Number.isFinite(X(s))); if (u.length < 2) continue; groups++; const mx = mean(u.map(X)), my = mean(u.map(Y)); for (const s of u) { pts.push([X(s) - mx, Y(s) - my]); raw.push([X(s), Y(s)]); } }
        const n = pts.length, df = n - groups - 1; if (df < 3) continue; let a = 0, b = 0, c = 0; for (const [p, q] of pts) { a += p * p; b += q * q; c += p * q; } if (a < 1e-9 || b < 1e-9) continue;
        const r = c / Math.sqrt(a * b), t = Math.abs(r) * Math.sqrt(df / Math.max(1e-6, 1 - r * r)), o = pts.map((p, i) => [p[0], pts[i][1]]).sort((p, q) => p[0] - q[0]), h = Math.floor(n / 2), gap = mean(o.slice(-h).map(p => p[1])) - mean(o.slice(0, h).map(p => p[1])); out.push({ id, y, n, r, t, gap });
      } }
    const n = all.length, bad = q => q.id !== 'grade' && (q.y === 'curve' ? q.r > 0 : q.r < 0), found = out.filter(q => bad(q) && n >= 8 && q.t >= 2.3 && Math.abs(q.gap) >= 1).sort((a, b) => b.t - a.t)[0] || null, g = out.find(q => q.id === 'grade' && q.y === 'curve');
    return { n, all, found, firm: !!found && n >= 15 && found.t >= 3.2, grade: g && n >= 12 ? (g.r < 0 && g.t >= 2.3 ? 'yes' : 'no') : null };
  }
  return { report, clubRank, byClub, sameHit, suggest, explain, pattern, curveAt, grade, points, letter, checkRead, sameShot, changed, liveCue, covered, num, parseTable, parseSync, syncId, clean, stats, diagnose, shape, GOAL, within, grip, mid, torso, smoothGrip, findPhases, slotLines, ideal, measure, curves, pack, unpack, BONES, nearest, mean };
})();
if (typeof module !== 'undefined') module.exports = Golf;
