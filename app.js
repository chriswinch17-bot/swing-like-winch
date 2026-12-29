{
const $ = id => document.getElementById(id), G = Golf;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nice = d => { const [y, m, x] = String(d).split('-').map(Number); return y ? new Date(y, m - 1, x).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const lr = v => v == null ? '' : Math.abs(v) < 0.05 ? '0.0°' : Math.abs(v).toFixed(1) + '° ' + (v > 0 ? 'right' : 'left');
const S = { sessions: [], swings: [], practice: [], hand: 'R', draft: null, lclub: null, justDone: null };
const flip = () => S.hand === 'L' ? -1 : 1;
let db = null, sample = null, limits = null, loaded = false;

let msgT; function say(text, undo) {
  const b = $('msg').querySelector('button'); $('msg').querySelector('span').textContent = text; $('msg').hidden = false;
  b.hidden = !undo; b.onclick = () => { $('msg').hidden = true; undo(); };
  clearTimeout(msgT); msgT = setTimeout(() => $('msg').hidden = true, undo ? 9000 : 5000);
}

// ---- storage: one document per item, readable by the owner only ----
async function put(col, item, quiet) {
  const i = S[col].findIndex(x => x.id === item.id); if (i < 0) S[col].push(item); else S[col][i] = item;
  render();
  if (!db) return quiet || say('Kept for this visit only. Saving is not available in this view.');
  try { await db.doc(col + '/' + item.id).set(JSON.parse(JSON.stringify(item))); } catch (e) { S[col] = S[col].filter(x => x !== item || !quiet); if (!quiet) say('That did not save. Check your connection and try again.'); return false; }
}
async function drop(col, id) {
  const item = S[col].find(x => x.id === id); if (!item) return;
  S[col] = S[col].filter(x => x.id !== id); render();
  try { if (db) await db.doc(col + '/' + id).delete(); say('Deleted.', () => put(col, item)); } catch (e) { S[col].push(item); render(); say('Could not delete that.'); }
}

// ---- impact picture ----
let flown = '';
function impact(play) { const p = +$('sp').value, f = +$('sf').value; $('op').textContent = lr(p); $('of').textContent = lr(f); Scene.face($('impact'), p, f, S.hand === 'L'); topView($('hole'), p, f, play === true); }
// The Swing button: hits the shot the sliders are set to.
function hitShot() {
  const p = +$('sp').value, f = +$('sf').value, name = G.shape(p * flip(), f * flip()); $('swing').closest('.desk').scrollIntoView({ block: innerWidth > 1060 ? 'nearest' : 'end', behavior: 'smooth' });
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return impact(); $('hole').classList.add('flying'); const job = hitShot.n = (hitShot.n || 0) + 1; Scene.fly($('hole'), p, f, name).then(() => { if (job === hitShot.n) $('hole').classList.remove('flying'); });
}
function topView(el, p, f, play) { Scene.draw(el, p, f, G.shape(p * flip(), f * flip()), play); }
function setSliders(p, f) { $('sp').value = p; $('sf').value = f; impact(true); }

// ---- numbers ----
function chosen() {
  const ss = S.sessions.filter(s => $('fs').value === 'all' || !$('fs').value || s.id === $('fs').value);
  return ss.flatMap(s => s.shots.map(x => ({ ...x, date: s.date }))).filter(x => $('fc').value === 'all' || !$('fc').value || x.club === $('fc').value);
}
const recent = () => { const s = [...S.sessions].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 3); return s.flatMap(x => x.shots); };
const fig = (n, l) => `<div><strong>${n}</strong><span>${l}</span></div>`;
function fillSelect(el, opts, first) { const v = el.value; el.innerHTML = `<option value="all">${first}</option>` + opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join(''); el.value = opts.some(o => o[0] === v) ? v : 'all'; }

let avg = null, lastKey = '';
function numbers() {
  const sorted = [...S.sessions].sort((a, b) => a.date < b.date ? 1 : -1);
  fillSelect($('fs'), sorted.map(s => [s.id, nice(s.date) + ', ' + s.name]), 'All sessions');
  const inS = S.sessions.filter(s => $('fs').value === 'all' || s.id === $('fs').value).flatMap(s => s.shots);
  fillSelect($('fc'), [...new Set(inS.map(s => s.club))].sort(G.byClub).map(c => [c, c]), 'All clubs');
  const shots = chosen(); avg = G.stats(shots, S.hand); $('shots').hidden = !avg; $('reset').hidden = !avg;
  if (!avg) { $('figs').innerHTML = ''; $('head').textContent = 'I’m Gus. Let’s fix that slice.'; $('sub').textContent = 'Move the sliders and watch what your path and face do to the ball. Add your TrackMan shots below and I will work from your own numbers.'; if (lastKey) { lastKey = ''; setSliders(-5 * flip(), 1 * flip()); } return impact(); }
  const d = G.diagnose(avg), k = JSON.stringify([avg, S.hand]); $('head').textContent = d.title; $('sub').textContent = d.text;
  $('figs').innerHTML = fig(lr(avg.f2p * flip()), 'face to path') + fig(Math.round(avg.slice * 100) + '%', 'curve to the slice side') + fig(avg.n, avg.n === 1 ? 'shot' : 'shots');
  if (k !== lastKey) { lastKey = k; setSliders(avg.path * flip(), avg.face * flip()); }
  scatter(shots); trend();
  const clubs = [...new Set(shots.map(s => s.club))].sort(G.byClub).map(c => [c, G.stats(shots.filter(s => s.club === c), S.hand)]);
  $('byclub').innerHTML = '<tr><th>Club</th><th>Path</th><th>Face</th><th>Face to path</th></tr>' + clubs.map(([c, s]) => `<tr><td>${esc(c)}</td><td>${lr(s.path * flip())}</td><td>${lr(s.face * flip())}</td><td class="${G.within(s.f2p, G.GOAL.f2p) ? '' : 'bad'}">${lr(s.f2p * flip())}</td></tr>`).join('');
  $('sess').innerHTML = '<tr><th>Session</th><th>Shots</th><th>Face to path</th><th></th></tr>' + sorted.map(s => `<tr><td>${esc(s.name)}<br><span class="soft small">${nice(s.date)}</span></td><td>${s.shots.length}</td><td>${lr(G.stats(s.shots, S.hand).f2p * flip())}</td><td><button class="ghost" data-del="sessions/${esc(s.id)}">Delete</button></td></tr>`).join('');
  $('shotlist').innerHTML = '<tr><th>Club</th><th>Path</th><th>Face</th><th>Face to path</th><th>Carry</th></tr>' + shots.slice(-300).map(s => `<tr><td>${esc(s.club)}</td><td>${lr(s.path)}</td><td>${lr(s.face)}</td><td>${lr(s.f2p)}</td><td>${s.carry == null ? '' : Math.round(s.carry)}</td></tr>`).join('');
}
function scatter(shots) {
  const el = $('scatter'), W = el.clientWidth || 500, H = 340, m = { l: 44, r: 12, t: 12, b: 42 };
  const M = Math.min(20, Math.max(8, Math.ceil(Math.max(...shots.flatMap(s => [Math.abs(s.path), Math.abs(s.face)])) + 1))), x = v => m.l + (v + M) / (2 * M) * (W - m.l - m.r), y = v => H - m.b - (v + M) / (2 * M) * (H - m.t - m.b);
  const f = flip(), g = G.GOAL, bx = g.path.map(v => x(v * f)).sort((a, b) => a - b), by = g.face.map(v => y(v * f)).sort((a, b) => a - b), step = M > 10 ? 5 : 4, ticks = []; for (let t = -Math.floor(M / step) * step; t <= M; t += step) ticks.push(t);
  const tl = t => t === 0 ? '0' : Math.abs(t) + (t > 0 ? ' R' : ' L');
  el.innerHTML = ticks.map(t => `<path d="M${x(t)} ${m.t}V${H - m.b}M${m.l} ${y(t)}H${W - m.r}" stroke="var(--line)" stroke-width="${t ? 1 : 2}"/><text x="${x(t)}" y="${H - 24}" text-anchor="middle" font-size="13" fill="var(--soft)">${tl(t)}</text><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end" font-size="13" fill="var(--soft)">${tl(t)}</text>`).join('')
    + `<rect x="${bx[0]}" y="${by[0]}" width="${bx[1] - bx[0]}" height="${by[1] - by[0]}" fill="var(--ink)" fill-opacity=".1"/><path d="M${x(-M)} ${y(-M)}L${x(M)} ${y(M)}" stroke="var(--soft)" stroke-dasharray="4 5"/>
    <text x="${(W + m.l) / 2}" y="${H - 5}" text-anchor="middle" font-size="13" fill="var(--ink)">Club path</text><text x="${m.l + 6}" y="${m.t + 13}" font-size="13" fill="var(--ink)">Face angle</text>`
    + shots.map((s, i) => Math.abs(s.path) > M || Math.abs(s.face) > M ? '' : `<circle cx="${x(s.path)}" cy="${y(s.face)}" r="5" fill="var(--hot)" stroke="var(--bg)" stroke-width="2"/><circle cx="${x(s.path)}" cy="${y(s.face)}" r="14" fill="transparent" data-i="${i}"/>`).join('')
    + `<circle cx="${x(avg.path * f)}" cy="${y(avg.face * f)}" r="9" fill="none" stroke="var(--ink)" stroke-width="3"/><text x="${Math.min(W - 60, x(avg.path * f) + 14)}" y="${y(avg.face * f) + 5}" font-size="14" font-weight="700" fill="var(--ink)" stroke="var(--bg)" stroke-width="4" paint-order="stroke">Average</text>`;
  const show = e => { const i = e.target.dataset?.i; $('tip').hidden = i == null; if (i == null) return; const s = shots[i]; $('tip').textContent = `${s.club}: path ${lr(s.path)}, face ${lr(s.face)}`; $('tip').style.left = Math.max(110, Math.min(W - 110, x(s.path))) + 'px'; $('tip').style.top = Math.max(40, y(s.face)) + 'px'; };
  el.onpointermove = show; el.onpointerdown = show; el.onpointerleave = () => $('tip').hidden = true;
}
function trend() {
  const ss = [...S.sessions].sort((a, b) => a.date < b.date ? -1 : 1).map(s => ({ d: s.date, st: G.stats(s.shots.filter(x => $('fc').value === 'all' || x.club === $('fc').value), S.hand) })).filter(s => s.st).slice(-12);
  $('trendbox').hidden = ss.length < 2; if (ss.length < 2) return;
  const el = $('trend'), W = el.clientWidth || 400, H = 200, v = ss.map(s => s.st.f2p), hi = Math.max(6, ...v) + 1, lo = Math.min(-3, ...v) - 1, x = i => 40 + i * (W - 80) / (ss.length - 1), y = n => 16 + (hi - n) / (hi - lo) * (H - 50), short = d => nice(d).split(',')[0];
  el.innerHTML = `<rect x="0" y="${y(2)}" width="${W}" height="${y(-2) - y(2)}" fill="var(--ink)" fill-opacity=".1"/><text x="${W - 6}" y="${y(-2) - 6}" text-anchor="end" font-size="13" fill="var(--soft)">Target</text><polyline points="${v.map((n, i) => x(i) + ',' + y(n)).join(' ')}" fill="none" stroke="var(--hot)" stroke-width="2"/>`
    + v.map((n, i) => `<circle cx="${x(i)}" cy="${y(n)}" r="5" fill="var(--hot)" stroke="var(--bg)" stroke-width="2"><title>${esc(nice(ss[i].d))}: ${lr(n * flip())}</title></circle>` + (i === 0 || i === v.length - 1 ? `<text x="${x(i)}" y="${y(n) - 11}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${Math.abs(n).toFixed(1)}°</text><text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="13" fill="var(--soft)">${esc(short(ss[i].d))}</text>` : '')).join('');
}

// ---- import ----
function review(shots, note, name) {
  S.draft = { shots, note, name: name || 'Sim session', date: today() }; $('r-name').value = S.draft.name; $('r-date').value = S.draft.date; drawReview(); $('review').scrollIntoView({ block: 'start' });
}
function drawReview() {
  const d = S.draft; $('review').hidden = !d; if (!d) return; $('rnote').textContent = d.note;
  $('rtable').innerHTML = '<tr><th>Club</th><th>Path</th><th>Face</th><th>Carry</th><th></th></tr>' + d.shots.map((s, i) => `<tr>${['club', 'path', 'face', 'carry'].map(k => `<td><input aria-label="${k} for shot ${i + 1}" data-r="${i}" data-k="${k}" value="${esc(s[k])}"></td>`).join('')}<td><button class="ghost" data-rx="${i}" aria-label="Remove shot ${i + 1}">Remove</button></td></tr>`).join('');
}
$('rtable').oninput = e => { const { r, k } = e.target.dataset; if (k) S.draft.shots[r][k] = e.target.value; };
$('rtable').onclick = e => { const i = e.target.dataset.rx; if (i != null) { S.draft.shots.splice(i, 1); drawReview(); } };
$('rdrop').onclick = () => { S.draft = null; drawReview(); };
$('rsave').onclick = async () => {
  const raw = S.draft.shots.map(s => ({ ...s, f2p: undefined })), shots = raw.map(G.clean), bad = shots.filter(s => !s).length;
  if (bad || !shots.length) return say(bad ? `${bad} row${bad > 1 ? 's need' : ' needs'} both a path and a face number. Fix or remove ${bad > 1 ? 'them' : 'it'}.` : 'There are no shots to save.');
  const item = { id: uid(), name: $('r-name').value.trim() || 'Sim session', date: $('r-date').value || today(), shots }; S.draft = null; drawReview(); $('fs').value = 'all'; say(`Saved ${shots.length} shots.`); await put('sessions', item); scrollTo(0, 0);
};
async function sync(text) { // returns the ids now safely stored, or false when the text is not a sync
  const got = G.parseSync(text); if (!got) return false;
  const fresh = got.filter(s => (S.sessions.find(x => x.id === s.id)?.shots.length ?? -1) !== s.shots.length), bad = new Set();
  for (const s of fresh) if (await put('sessions', { ...s, date: s.date || today() }, true) === false) bad.add(s.id);
  const ok = fresh.filter(s => !bad.has(s.id)), n = ok.reduce((t, s) => t + s.shots.length, 0);
  if (bad.size) say('Some TrackMan sessions did not save. They will be tried again next time.'); else if (n) say(`Added ${n} shots from ${ok.length} TrackMan session${ok.length > 1 ? 's' : ''}.`);
  await reconcile(); return got.filter(s => !bad.has(s.id)).map(s => s.id);
}

// ---- saving: each visitor's shots, swings and lessons stay in their own browser ----
function store() {
  const K = 'swing-like-winch:'; try { localStorage.setItem(K + 't', '1'); localStorage.removeItem(K + 't'); } catch (e) { return null; }
  const get = k => { try { return JSON.parse(localStorage.getItem(K + k)); } catch (e) { return null; } };
  return { collection: c => ({ get: async () => ({ docs: Object.keys(localStorage).filter(k => k.startsWith(K + c + '/')).map(k => get(k.slice(K.length))).filter(Boolean).map(v => ({ data: () => v })) }) }),
    doc: k => ({ get: async () => { const v = get(k); return { exists: !!v, data: () => v }; }, set: async v => localStorage.setItem(K + k, JSON.stringify(v)), delete: async () => localStorage.removeItem(K + k) }) };
}
function table(text, name) { if (G.parseSync(text)) return void (loaded ? sync(text) : say('Your saved sessions are still loading. Try again in a moment.')); const r = G.parseTable(text); if (r.error) return say(r.error); review(r.shots, `${r.shots.length} shots found.` + (r.skipped ? ` ${r.skipped} rows had no path or face reading and were left out.` : '') + ' Minus means left of target.', name); }
$('csv').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; let t = await f.text(); if (t.includes('\u0000')) t = new TextDecoder('utf-16').decode(await f.arrayBuffer()); table(t, f.name.replace(/\.\w+$/, '').slice(0, 60)); };
$('pasteGo').onclick = () => table($('paste').value);
$('one').onsubmit = async e => {
  e.preventDefault(); const s = G.clean({ club: $('o-club').value, path: $('o-path').value, face: $('o-face').value, carry: $('o-carry').value });
  if (!s) return say('Enter both club path and face angle.');
  const d = today(), old = S.sessions.find(x => x.date === d && x.typed), item = old ? { ...old, shots: [...old.shots, s] } : { id: uid(), typed: true, name: 'Typed shots', date: d, shots: [s] };
  $('o-path').value = $('o-face').value = $('o-carry').value = ''; $('o-path').focus(); say('Shot added.'); await put('sessions', item);
};
const why = e => ({ not_granted: 'Claude was not allowed on this page, so this part is off.', sampling_disabled: 'Claude is not available on this account.', rate_limited: 'Claude is at its limit for now. Try again later.', image_rejected: 'That picture could not be read. Try a JPEG or PNG screenshot.', refused: 'Claude could not answer that one. Try wording it differently.', cancelled: '' }[e?.code] ?? 'Claude did not answer. Try again in a moment.');
$('pics').onchange = async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  const max = limits.images.maxCount; $('picnote').textContent = 'Reading the numbers. This can take a minute.';
  try {
    const rows = await sample.json(`These are photos or screenshots of golf launch monitor data from TrackMan. Read every single shot row that shows. Leave out average and consistency rows. If only one shot is shown as tiles, return that one.
Reply with only a JSON array of objects with these keys, using null when a value is not shown: club (string), path (club path in degrees), face (face angle in degrees), f2p (face to path in degrees), attack, clubSpeed, ballSpeed, launchDir, spin, axis, carry, side.
Angles left of target are negative and right are positive. TrackMan may show direction with L or R or an arrow: convert it. Copy digits exactly. Never guess or calculate a number that is not visible. Example: [{"club":"7 Iron","path":-4.2,"face":1.1,"f2p":5.3,"carry":151}]`, { images: files.slice(0, max), cache: false });
    const all = Array.isArray(rows) ? rows : [], shots = all.map(G.clean).filter(Boolean);
    if (!shots.length) say('No shots with both club path and face angle were visible. Add those two tiles in TrackMan and try again.');
    else review(shots, `${shots.length} shots read from ${files.length > 1 ? 'your pictures' : 'your picture'}. Compare them with the original, since a photo can be misread.` + (files.length > max ? ` Only the first ${max} pictures were used.` : ''));
  } catch (x) { if (why(x)) say(x.code === 'invalid_json' ? 'Those pictures could not be turned into shots. Try a sharper screenshot.' : why(x)); }
  $('picnote').textContent = 'Add another picture any time. You check the numbers before they are saved.';
};

// ---- live bay ----
const cam = $('camV'), LV = { on: false, box: { x: .1, y: .1, w: .8, h: .8 }, ses: null, last: null, ref: null, prev: null, still: 0, dirty: false, reading: false, dud: 0, seen: 0, hasF2p: true, check: null };
try { LV.box = JSON.parse(localStorage.getItem('sf-box')) || LV.box; } catch (e) {}
let speaker = null, wake = null, liveT; const small = document.createElement('canvas'), lstate = t => $('lState').textContent = t;
const PROMPT = `This picture shows golf launch monitor numbers from a TrackMan screen in a simulator bay. Read the numbers for the most recent shot only.
Reply with only one JSON object with these keys, using null for anything not clearly visible: club (string), path (Club Path in degrees), face (Face Angle in degrees), f2p (Face To Path in degrees), ballSpeed, carry.
Angles left of target are negative and right are positive. TrackMan may mark direction with L or R, an arrow or a minus sign: convert it. Copy digits exactly, including the decimal. Never calculate a value from the others and never guess. If this is an average, or no shot numbers are showing, use null for all. Example: {"club":"7 Iron","path":-4.2,"face":1.1,"f2p":5.3,"ballSpeed":112.4,"carry":151}`;

function grab() { // the boxed part of the picture, at full detail
  const W = cam.videoWidth, H = cam.videoHeight, b = LV.box, w = b.w * W, h = b.h * H, z = Math.min(1, 1500 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, w * z); c.height = Math.max(1, h * z); c.getContext('2d').drawImage(cam, b.x * W, b.y * H, w, h, 0, 0, c.width, c.height); return new Promise(r => c.toBlob(r, 'image/jpeg', .92));
}
function glance() { const W = cam.videoWidth, H = cam.videoHeight, b = LV.box; small.width = 200; small.height = Math.max(20, Math.min(300, Math.round(200 * b.h * H / (b.w * W)))); const x = small.getContext('2d', { willReadFrequently: true }); x.drawImage(cam, b.x * W, b.y * H, b.w * W, b.h * H, 0, 0, small.width, small.height); const d = x.getImageData(0, 0, small.width, small.height).data, g = new Float32Array(d.length / 4); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; return g; }
function watch() { // read only when the numbers have changed and then held still
  if (!LV.on || !cam.videoWidth || LV.moving) return; const g = glance();
  if (LV.prev && LV.prev.length === g.length) { if (G.changed(g, LV.prev) < 0.004) LV.still++; else LV.still = 0; } else LV.still = 0; LV.prev = g;
  if (LV.still >= 3 && (!LV.ref || LV.ref.length !== g.length || G.changed(g, LV.ref) > 0.004)) { if (LV.reading) LV.dirty = true; else { LV.ref = g; readLive(); } }
  if (Date.now() - LV.seen > 15 * 60e3) { stopLive(); lstate('Camera stopped after 15 minutes without a new shot. Press Start camera to go on.'); }
}
async function askShot(blob) { // quick first, then a careful second look unless the numbers prove themselves
  if (LV.hasF2p) { const a = G.checkRead(await sample.json(PROMPT, { images: [blob], cache: false, modelTier: 'quick' }).catch(e => { if (e?.code === 'invalid_json') return null; throw e; })); if (a.state === 'proven') return a; }
  const b = G.checkRead(await sample.json(PROMPT, { images: [blob], cache: false }).catch(e => { if (e?.code === 'invalid_json') return null; throw e; })); if (b.shot) LV.hasF2p = b.state !== 'unproven'; return b;
}
async function readLive(blob) {
  if (!sample || LV.reading) return; LV.reading = true; const fromPic = !!blob, first = LV.on && !LV.tested; lstate(first ? 'Checking that the numbers can be read' : 'Reading the numbers');
  try {
    blob ??= await grab(); const r = await askShot(blob); if (!fromPic && !LV.on) return;
    if (!r.shot) { LV.dud++; lstate(fromPic ? 'No club path and face angle could be read in that picture.' : 'No club path and face angle in view yet. Waiting for the next shot'); }
    else if (G.sameShot(r.shot, LV.last)) { LV.dud++; lstate('Waiting for the next shot'); }
    else if (first && !fromPic) { LV.last = r.shot; LV.dud = 0; lstate(`Ready. I can read path ${lr(r.shot.path)} and face ${lr(r.shot.face)}. That shot was not counted. Swing when you like.`); }
    else { LV.dud = 0; LV.seen = Date.now(); LV.last = r.shot; if (r.state === 'wrong') { LV.check = r.shot; drawLive(); lstate('The three numbers did not add up, so this shot is waiting for you to check it.'); } else { await addLive(r.shot); lstate(LV.on ? 'Saved. Waiting for the next shot' : 'Saved.'); } }
    if (LV.on && r.shot) LV.tested = true;
  } catch (e) { const w = why(e); if (['not_granted', 'sampling_disabled', 'rate_limited', 'session_expired'].includes(e?.code)) { stopLive(); lstate(w); } else { LV.dud++; if (w) lstate(w); } }
  finally { LV.reading = false; if (LV.dirty && LV.on) { LV.dirty = false; LV.ref = null; } }
  if (LV.dud >= 4 && LV.on) { LV.held = true; lstate('Paused, to save your Claude usage. The last four readings found no new shot. Draw the box around only the numbers, or press Read now.'); }
}
async function addLive(shot) {
  const now = Date.now(); if (!LV.ses) LV.ses = { id: 'live_' + uid(), live: true, name: 'Live bay session', date: today(), shots: [] };
  const before = LV.ses.shots, c = G.liveCue(shot, before, S.hand); LV.ses = { ...LV.ses, at: now, shots: [...before, { ...shot, at: now }] }; LV.check = null; const les = active(), q = lessonCue(shot); if (les && counts(les, shot)) lessonTake([shot], les); drawLive(); if (speaker && $('lSay').checked) speaker.speak(q ? c.say.replace(c.cue, q.cue) : c.say, { language: 'en' }).catch(() => {});
  if (await put('sessions', LV.ses, true) === false) { S.sessions = S.sessions.filter(x => x.id !== LV.ses.id).concat(LV.ses); say('That shot is on screen but did not save. The next one will try again.'); }
}
function drawLive() {
  const n = LV.ses?.shots || [], s = n.at(-1); $('lBig').hidden = $('dotBox').hidden = !s; $('lNote').hidden = !n.length;
  if (s) { const c = G.liveCue(s, n.slice(0, -1), S.hand); $('lHead').textContent = c.shape + (c.good ? ', on target' : ''); $('lNum').textContent = Math.abs(c.d).toFixed(1) + '°'; $('lSub').textContent = `face ${c.d > 0.05 ? 'open' : c.d < -0.05 ? 'closed' : 'square'} to path. ${c.trend}`; $('lCue').textContent = lessonCue(s)?.cue || c.cue; { const k = n.length + ':' + s.path + s.face, w = $('lImpact').clientWidth; topView($('lImpact'), s.path, s.face, !!w && flown !== k); if (w) flown = k; }
    const l = n.slice(-12).map(q => Math.abs(q.face - q.path)), m = Math.max(8, ...l); $('dots').innerHTML = l.map(v => `<i class="${v <= 2 ? 'ok' : ''}" style="height:${v / m * 100}%"></i>`).join(''); }
  else { $('lHead').textContent = 'Let’s hit some balls'; $('lCue').textContent = 'Prop your phone where it can see the TrackMan numbers. After each swing I will give you one thing to feel next.'; topView($('lImpact'), -5 * flip(), flip()); }
  { const q = lessonCue(s); $('lLesson').hidden = !q; $('lLesson').textContent = q?.note || ''; }
  const k = LV.check; $('lList').innerHTML = (k ? `<tr><td><b class="bad">Check this shot</b></td><td><input id="ckP" aria-label="Club path" value="${esc(k.path)}"></td><td><input id="ckF" aria-label="Face angle" value="${esc(k.face)}"></td><td><button id="ckY">Save</button> <button class="ghost" id="ckN">Skip</button></td></tr>` : '')
    + (n.length ? '<tr><th>Club</th><th>Path</th><th>Face</th><th></th></tr>' + n.map((q, i) => `<tr><td>${esc(q.club)}</td><td>${lr(q.path)}</td><td>${lr(q.face)}</td><td><button class="ghost" data-lx="${i}" aria-label="Remove shot ${i + 1}">Remove</button></td></tr>`).reverse().join('') : k ? '' : '<tr><td>No shots yet.</td></tr>');
}
$('lList').onclick = async e => {
  if (e.target.id === 'ckN') { LV.check = null; drawLive(); } if (e.target.id === 'ckY') { const s = G.clean({ ...LV.check, path: $('ckP').value, face: $('ckF').value, f2p: undefined }); if (!s) return say('Enter both numbers.'); LV.last = s; await addLive(s); }
  const i = e.target.dataset.lx; if (i == null) return; const old = LV.ses, left = old.shots.filter((_, j) => j !== +i); LV.ses = { ...old, shots: left }; drawLive();
  if (left.length) await put('sessions', LV.ses, true); else { LV.ses = null; drawLive(); await drop('sessions', old.id); return; } say('Shot removed.', async () => { LV.ses = old; drawLive(); await put('sessions', old, true); });
};
$('lGo').onclick = async () => {
  if (LV.on) { stopLive(); return; } if (!sample) return lstate('Claude is still getting ready. Try again in a moment.'); $('lGo').disabled = true;
  try {
    const m = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); cam.srcObject = m; await cam.play().catch(() => {});
    Object.assign(LV, { on: true, tested: false, held: false, ref: null, prev: null, still: 0, dud: 0, dirty: false, seen: Date.now() }); m.getVideoTracks()[0].onended = () => { if (LV.on) { stopLive(); lstate('The camera was turned off. Press Start camera to go on.'); } };
    $('cam').hidden = $('lRead').hidden = $('lBox').hidden = false; $('lHelp').open = false; $('lGo').textContent = 'Stop camera'; $('lState').className = 'rec'; lstate('Camera is on. Drag a box around just the numbers.'); drawBox(); resumeLive();
    let had = false; try { had = !!localStorage.getItem('sf-box'); } catch (e) {} boxMode(!had); if (had) lstate('Camera is on. Looking for the numbers'); clearInterval(liveT); liveT = setInterval(() => { if (!LV.held) watch(); }, 400); navigator.wakeLock?.request('screen').then(w => wake = w).catch(() => {});
  } catch (e) { lstate(e.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera is not available here. If you just allowed it, press Start camera again. In the Claude app, use Take one picture, or open this page at claude.ai in your phone browser.'); }
  $('lGo').disabled = false;
};
function stopLive() { if (!LV.on) return; LV.on = false; clearInterval(liveT); cam.srcObject?.getTracks().forEach(t => { t.onended = null; t.stop(); }); cam.srcObject = null; wake?.release?.().catch(() => {}); wake = null; boxMode(false); $('cam').hidden = $('lRead').hidden = $('lBox').hidden = true; $('lGo').textContent = 'Start camera'; $('lState').className = ''; lstate('Camera is off.'); reconcile(); }
$('lRead').onclick = () => { LV.held = false; LV.dud = 0; LV.ref = glance(); if (LV.reading) LV.dirty = true; else readLive(); };
$('lPic').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { resumeLive(); if (LV.reading) return lstate('Still reading the last one.'); readLive(f); } };
function drawBox() { const b = LV.box; $('box').style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`; }
function boxMode(v) { LV.moving = v; $('lBox').setAttribute('aria-pressed', v); $('cam').classList.toggle('set', v); }
$('lBox').onclick = () => { boxMode(!LV.moving); lstate(LV.moving ? 'Drag a box around just the numbers.' : 'Looking for the numbers'); };
let corner = null; const spot = e => { const r = $('cam').getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
$('cam').onpointerdown = e => { if (!LV.moving) return; corner = spot(e); $('cam').setPointerCapture(e.pointerId); };
$('cam').onpointermove = e => { if (!corner) return; const p = spot(e); LV.draft = { x: Math.min(p.x, corner.x), y: Math.min(p.y, corner.y), w: Math.abs(p.x - corner.x), h: Math.abs(p.y - corner.y) }; const keep = LV.box; LV.box = LV.draft; drawBox(); LV.box = keep; };
$('cam').onpointerup = $('cam').onpointercancel = () => { if (!corner) return; corner = null; const d = LV.draft; LV.draft = null; if (!d || d.w < .05 || d.h < .03) { drawBox(); return lstate('Drag from one corner of the numbers to the other.'); } LV.box = d; try { localStorage.setItem('sf-box', JSON.stringify(d)); } catch (e) {} boxMode(false); Object.assign(LV, { ref: null, prev: null, still: 0, tested: false, held: false, dud: 0 }); lstate('Looking for the numbers'); };
function resumeLive() { if (!LV.ses) LV.ses = S.sessions.filter(s => s.live && s.date === today() && Date.now() - (s.at || 0) < 4 * 3600e3).sort((a, b) => b.at - a.at)[0] || null; if (LV.ses && !LV.last) LV.last = LV.ses.shots.at(-1); drawLive(); }
async function reconcile() { // TrackMan's own record replaces the live copy of the same shots
  if (LV.on || !loaded) return; for (const l of S.sessions.filter(s => s.live)) { const t = S.sessions.find(s => s.synced && G.covered(l, s)); if (!t) continue; if (await put('sessions', { ...l, replacedBy: t.id }, true) === false) continue; for (const x of l.shots) if (x.at) S_times.push({ date: l.date, path: x.path, face: x.face, at: x.at }); S.sessions = S.sessions.filter(x => x.id !== l.id); if (LV.ses?.id === l.id) LV.ses = null; render(); drawLive(); }
}

// ---- video ----
const vid = $('vid'), ov = $('ov'), PH = [['start', 'Takeaway'], ['top', 'Top'], ['half', 'Halfway down'], ['hit', 'Impact']];
let V = null, lmk = null, busy = false, stepT = 1 / 30, url;
function openVideo(f) {
  if (V?.mode && !busy) mode(null);
  if (!f) return; if (busy) return say('I am still reading the last one. Give me a moment.'); V = { frames: [], phases: null, ball: null, club: [], auto: [], seen: [], mode: null, order: [], date: today(), film: null, pair: null }; { const me = V; filmTime(f).then(t => { if (V !== me || !t) return; me.film = t; me.date = dayOf(t); pairing(); }); }
  $('v-video').classList.remove('fresh'); pairSaved = null; pairKey = ''; delete $('pair').dataset.change; delete $('pair').dataset.ses; $('drop').hidden = true; $('fit').hidden = $('vctl').hidden = $('vtools').hidden = false; $('setup').open = true; $('grade').hidden = $('after').hidden = $('layers').hidden = $('loop').hidden = $('vkey').hidden = $('deep').hidden = $('fixBox').hidden = $('cmpBox').hidden = true; fixStop(); loopOn(false); $('ans').textContent = ''; $('pnote').textContent = 'Opening your video'; onStage(true); $('track').disabled = true; drawPhases(); tracker().catch(() => {}); toStage(); load(f, 0);
}
// Phones hand over videos in different ways, so one failure is not the end: open the file as it is, then a fresh copy labelled
// as each kind of video. Only when all of those fail does Gus say so.
let opening = null, nudge;
async function load(f, n) {
  const me = V, job = opening = { f, n, me }; clearTimeout(nudge); let blob = f;
  if (n) { $('pnote').textContent = 'Trying another way to open it'; if (f.size > 900e6) return cannot('big'); try { f.copy ??= await f.arrayBuffer(); } catch (e) { return job === opening && cannot('read'); } if (job !== opening) return; blob = new Blob([f.copy], { type: ['', 'video/mp4', 'video/quicktime'][n] }); }
  if (!f.size) return cannot('read'); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); vid.src = url; vid.load();
  // Some phones wait for a play before showing a picture, for example in Low Power Mode.
  nudge = setTimeout(() => { if (job === opening && vid.readyState < 2 && !vid.error) vid.play().then(() => vid.pause()).catch(() => {}); }, 1500);
}
function ready() { if (busy || !V || !vid.videoWidth) return; if (opening) { opening.f.copy = null; opening = null; clearTimeout(nudge); $('pnote').textContent = ''; onStage(false); $('track').disabled = false; } }
function cannot(why) {
  const e = vid.error, code = e ? ` (video error ${e.code})` : ''; opening = null; clearTimeout(nudge); $('pnote').textContent = ''; onStage(false); $('fit').hidden = $('vctl').hidden = $('vtools').hidden = true; $('drop').hidden = false; $('v-video').classList.add('fresh'); const el = $('vbad'); el.hidden = false;
  el.textContent = why === 'read' ? 'Your phone did not hand over that video. It may still be in iCloud. Open it in Photos, wait for it to play all the way through, then choose it again.' : why === 'big' ? 'That video is too large to open here. In Photos, trim it to just the swing, save it as a new clip, and choose that one.' : `That video would not open${code}. In Photos, press Edit, trim it to just the swing, save it as a new clip, and choose that one.`;
  requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
}
// Progress sits on the video itself, so it stays in view on a phone.
function onStage(on) { const p = $('pwrap'); p.classList.toggle('over', on); on ? $('stage').append(p) : $('vtools').insertBefore(p, $('after')); }
function toStage() { if (innerWidth <= 760) requestAnimationFrame(() => $('stage').scrollIntoView({ block: 'start' })); }
vid.onloadeddata = ready; vid.addEventListener('seeked', ready);
for (const k of ['vf', 'vf2']) { $(k).onclick = e => { e.target.value = ''; }; $(k).onchange = e => { $('vbad').hidden = true; openVideo(e.target.files[0]); }; } // cleared on the next press, since some phones drop the file if it is cleared at once
vid.onerror = () => { if (!opening || !vid.src || !vid.error) return; const { f, n } = opening; n < 2 ? load(f, n + 1) : cannot('play'); };
vid.onloadedmetadata = () => { $('seek').max = vid.duration; ov.width = vid.videoWidth; ov.height = vid.videoHeight; seekTo(0.001); };
function seekTo(t) { return new Promise(r => { t = Math.max(0, Math.min((vid.duration || 0) - 0.001, t)); const to = setTimeout(r, 1500); vid.addEventListener('seeked', () => { clearTimeout(to); r(); }, { once: true }); vid.currentTime = t; }); }
vid.ontimeupdate = vid.onseeked = () => { if (busy) return; $('seek').value = vid.currentTime; $('time').textContent = vid.currentTime.toFixed(2) + ' s'; draw(); };
$('seek').oninput = () => { vid.pause(); vid.currentTime = +$('seek').value; };
$('prev').onclick = () => { vid.pause(); seekTo(vid.currentTime - stepT); }; $('next').onclick = () => { vid.pause(); seekTo(vid.currentTime + stepT); };
$('play').onclick = () => { vid.playbackRate = 0.25; vid.paused ? vid.play().catch(() => say('Press play again.')) : vid.pause(); };
vid.onplay = () => { $('play').textContent = 'Pause'; const loop = () => { if (!vid.paused) { draw(); requestAnimationFrame(loop); } }; loop(); }; vid.onpause = () => $('play').textContent = 'Play slowly';
document.addEventListener('keydown', e => { if ($('v-video').hidden || !V || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') $('prev').click(); if (e.key === 'ArrowRight') $('next').click(); });

async function bytes(path, total, from, to) {
  const r = await fetch(path); if (!r.ok) throw Error(path); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; $('prog').value = from + (to - from) * Math.min(1, n / total); if (busy) $('pnote').textContent = `Loading the body tracker, first time only: ${(n / 1e6).toFixed(1)} MB`; }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
let trk = null;
const tracker = () => trk ||= loadTracker().catch(e => { trk = null; throw e; });
async function loadTracker() { const base = new URL('vendor/', document.baseURI).href;
  const model = await bytes('vendor/pose_landmarker_full.bin', 9398198, 0, 0.5).catch(() => { throw Object.assign(Error('model'), { invited: true }); }), wasm = await bytes('vendor/vision_wasm_internal.wasm', 9574032, 0.5, 1);
  // Reuse the bytes already loaded where the browser allows blob addresses, otherwise load by path.
  const mod = await import(base + 'vision_bundle.mjs').catch(async () => import(URL.createObjectURL(new Blob([await (await fetch('vendor/vision_bundle.mjs')).text()], { type: 'text/javascript' }))));
  const { PoseLandmarker } = mod, blob = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })), wurl = await fetch(blob).then(() => blob, () => base + 'vision_wasm_internal.wasm');
  const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: wurl };
  const mk = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1 });
  try { lmk = await mk('GPU'); } catch (e) { lmk = await mk('CPU'); } return lmk;
}
let clock = 1;
// How many pictures a second the film really holds, measured by playing a moment of it with the sound off.
function frameRate() {
  if (!vid.requestVideoFrameCallback) return Promise.resolve(null);
  return new Promise(done => { const from = vid.currentTime, seen = []; let over = false; const end = async () => { if (over) return; over = true; clearTimeout(to); vid.pause(); vid.playbackRate = 1; await seekTo(from); const d = seen.slice(1).map((t, i) => t - seen[i]).filter(v => v > 0.003 && v < 0.2).sort((a, b) => a - b); if (d.length < 5) return done(null); const low = d[Math.floor(d.length * 0.25)], same = d.filter(v => v < low * 1.25); done({ dt: G.mean(same), at: seen.at(-1) }); }, to = setTimeout(end, 2200);
    const tick = (_, m) => { if (over) return; seen.push(m.mediaTime); if (seen.length > 14) return void end(); vid.requestVideoFrameCallback(tick); }; vid.requestVideoFrameCallback(tick); vid.muted = true; vid.playbackRate = 0.4; vid.play().catch(end); vid.addEventListener('ended', end, { once: true }); });
}
$('track').onclick = async () => {
  if (busy) return; if (V.mode) mode(null); V.ball = V.ballAuto ? null : V.ball; busy = true; vid.pause(); $('track').disabled = true; $('prog').hidden = false; $('prog').value = 0; $('pnote').textContent = 'Getting the body tracker ready'; onStage(true); toStage();
  try {
    const L = await tracker(), me = V, a0 = vid.currentTime; $('pnote').textContent = 'Checking how fast the video was filmed'; const rate = await frameRate(), W = vid.videoWidth, H = vid.videoHeight;
    const dt = rate?.dt || 1 / 30, zero = rate?.at || 0, b0 = Math.min(vid.duration - 0.01, a0 + +$('len').value);
    // Reads whole frames of the film at an even spacing. Aiming at the middle of a frame avoids reading one twice.
    const read = async (from, to, every, box, keep, p0, p1, word) => {
      const step = every * dt, first = Math.ceil((from - zero) / dt - 0.5), n = Math.max(1, Math.floor((to - from) / step)), z = Math.min(1, 960 / Math.max(box.w, box.h)), cv = document.createElement('canvas'), fr = [], pics = []; cv.width = Math.round(box.w * z); cv.height = Math.round(box.h * z); const cx = cv.getContext('2d');
      let gray = null, gc, gx, k; if (keep) { k = Math.min(1, 96 / keep.T, Math.sqrt(430000 / (box.w * box.h))); gc = document.createElement('canvas'); gc.width = Math.round(box.w * k); gc.height = Math.round(box.h * k); gx = gc.getContext('2d', { willReadFrequently: true }); gx.imageSmoothingQuality = 'high'; gray = { w: gc.width, h: gc.height, k, x: box.x, y: box.y, img: [] }; }
      const thin = Math.ceil(n / 90), look = () => { cx.drawImage(vid, box.x, box.y, box.w, box.h, 0, 0, cv.width, cv.height); clock += 33; return L.detectForVideo(cv, clock).landmarks[0]; };
      let posed = -9;
      for (let i = 0; i <= n; i++) {
        const t = zero + (first + i * every + 0.5) * dt; if (t < 0 || t > vid.duration - 0.005) continue; await seekTo(t); if (V !== me) return null; if (!i) look();
        // Away from the downswing the body moves slowly, so some frames there take their body position from the frames on either side.
        const skip = keep?.calm && i < n && fr.length && t - posed < keep.calm(t) - step * 0.5, lm = skip ? [] : look(); if (lm && !skip) posed = t;
        if (lm) {
          fr.push({ t, skip, lm: lm.map(p => ({ x: box.x + p.x * box.w, y: box.y + p.y * box.h, v: p.visibility ?? 1 })) });
          if (keep) { gx.drawImage(vid, box.x, box.y, box.w, box.h, 0, 0, gc.width, gc.height); const px = gx.getImageData(0, 0, gc.width, gc.height).data, g = new Uint8Array(gc.width * gc.height); for (let q = 0; q < g.length; q++) g[q] = (px[q * 4] * 77 + px[q * 4 + 1] * 150 + px[q * 4 + 2] * 29) >> 8; gray.img.push(g);
            if ((fr.length - 1) % thin) pics.push(pics.at(-1)); else { const s = Math.min(1, 480 / Math.max(W, H)), p = document.createElement('canvas'); p.width = Math.round(W * s); p.height = Math.round(H * s); p.getContext('2d').drawImage(vid, 0, 0, p.width, p.height); pics.push(p); } }
        }
        $('prog').value = p0 + (p1 - p0) * i / n; $('pnote').textContent = `${word}, ${Math.round(i / n * 100)}%`; if (i % 3 === 0) await new Promise(r => setTimeout(r));
      }
      while (fr.length && fr.at(-1).skip) { fr.pop(); gray.img.pop(); pics.pop(); }
      for (let i = 0, a = 0; i < fr.length; i++) { if (!fr[i].skip) { a = i; continue; } let b = i; while (fr[b].skip) b++; const A = fr[a], B = fr[b], u = (fr[i].t - A.t) / (B.t - A.t); fr[i].lm = A.lm.map((p, k) => ({ x: p.x + (B.lm[k].x - p.x) * u, y: p.y + (B.lm[k].y - p.y) * u, v: Math.min(p.v, B.lm[k].v) })); }
      return { fr, gray, pics, step };
    };
    // Playing the film is much quicker than jumping from frame to frame, and close enough for finding the swing.
    const scan = async (from, to, p1) => {
      if (!vid.requestVideoFrameCallback) return null; const z = Math.min(1, 640 / Math.max(W, H)), cv = document.createElement('canvas'), fr = [], gap = Math.max(1 / 15, (to - from) / 90); cv.width = Math.round(W * z); cv.height = Math.round(H * z); const cx = cv.getContext('2d');
      const look = () => { cx.drawImage(vid, 0, 0, cv.width, cv.height); clock += 33; return L.detectForVideo(cv, clock).landmarks[0]; };
      await seekTo(from); look(); const c0 = performance.now(); look(); look(); const cost = (performance.now() - c0) / 2;
      vid.muted = true; vid.playbackRate = Math.max(0.25, Math.min(2, gap * 1000 / (cost * 1.3 + 8)));
      await new Promise(done => { let last = -1, over = false, wd; const end = () => { if (over) return; over = true; clearTimeout(wd); vid.removeEventListener('ended', end); vid.pause(); vid.playbackRate = 1; done(); }, arm = () => { clearTimeout(wd); wd = setTimeout(end, 2500); };
        const tick = (_, m) => { if (over) return; if (V !== me || m.mediaTime >= to) return end(); arm(); if (m.mediaTime - last >= gap * 0.8) { last = m.mediaTime; const lm = look(); if (lm) fr.push({ t: last, lm: lm.map(p => ({ x: p.x * W, y: p.y * H, v: p.visibility ?? 1 })) }); const f = (last - from) / (to - from); $('prog').value = p1 * f; $('pnote').textContent = `Finding your swing, ${Math.round(f * 100)}%`; } vid.requestVideoFrameCallback(tick); };
        vid.addEventListener('ended', end); vid.requestVideoFrameCallback(tick); arm(); vid.play().catch(end); });
      const holes = fr.some((f, i) => i && f.t - fr[i - 1].t > gap * 3); return fr.length >= 12 && !holes && fr.at(-1).t > to - gap * 4 ? { fr, step: gap } : null;
    };
    // First pass finds the swing. The second goes back over just the swing, closer in and with every frame it can use.
    const all = { x: 0, y: 0, w: W, h: H }, e1 = Math.max(1, Math.round(1 / 20 / dt), Math.ceil((b0 - a0) / dt / 120)), quick = await scan(a0, b0, 0.35), found = quick && G.findPhases(quick.fr), one = found ? quick : await read(a0, b0, e1, all, null, 0, 0.35, 'Finding your swing'); if (!one || V !== me) throw Error('changed');
    let fr = one.fr, P1 = found || G.findPhases(fr), step = one.step;
    if (fr.length >= 8) {
      const T = G.mean(fr.map(f => G.torso(f.lm))) || H / 4, pad = Math.max(0.2, one.step * 5), a = P1 ? Math.max(a0, P1.start - pad) : a0, b = P1 ? Math.min(b0, P1.hit + pad + 0.05) : b0, xs = [], ys = []; for (const f of fr) if (f.t >= a - 0.1 && f.t <= b + 0.1) { const g = G.grip(f.lm); for (const p of f.lm) if (p.v > 0.5) { xs.push(p.x); ys.push(p.y); } xs.push(g.x - 2.6 * T, g.x + 2.6 * T); ys.push(g.y - 2.6 * T, g.y + 0.6 * T); }
      const x0 = Math.max(0, Math.floor(Math.min(...xs) - T * 0.3)), y0 = Math.max(0, Math.floor(Math.min(...ys) - T * 0.3)), box = { x: x0, y: y0, w: Math.min(W, Math.ceil(Math.max(...xs) + T * 0.3)) - x0, h: Math.min(H, Math.ceil(Math.max(...ys) + T * 0.4)) - y0 };
      const two = await read(a, b, Math.max(1, Math.round(1 / 125 / dt), Math.ceil((b - a) / dt / 190)), box, { T, calm: P1 && (t => t > P1.top - pad / 2 && t < P1.hit + pad ? 0 : Math.max(1 / 30, (P1.hit - P1.top) / 8)) }, 0.35, 1, 'Reading every detail'); if (!two) throw Error('changed');
      if (two.fr.length >= 8) { fr = two.fr; V.gray = two.gray; V.pics = two.pics; step = two.step; }
    }
    stepT = step; V.fps = rate ? 1 / dt : null; V.frames = fr; V.phases = V.gray ? G.findPhases(fr) || (P1 && { ...P1 }) : null;
    if (V.gray == null && fr.length >= 8) fr.length = 0;
    if (fr.length < 8) $('pnote').textContent = 'No golfer was found. Use a video with your whole body in view and good light.';
    else {
      const guessed = !V.phases; if (guessed) V.phases = { start: fr[0].t, top: fr[Math.floor(fr.length * .5)].t, half: fr[Math.floor(fr.length * .6)].t, hit: fr[Math.floor(fr.length * .7)].t };
      $('after').hidden = $('layers').hidden = $('loop').hidden = $('vkey').hidden = false; $('setup').open = false; await findClub(); V.hit0 = V.phases.hit; $('pnote').textContent = guessed ? 'A full swing was not clear in this stretch. Move the slider closer to the takeaway and track again, or set the four marks by hand.' : quality(); seekTo(V.phases.start);
    }
  } catch (e) { if (e.message !== 'changed') console.error(e); $('pnote').textContent = e.message === 'changed' ? '' : e.invited ? 'The body tracker did not load. Check your connection and press Track my swing again.' : 'The body tracker could not run in this browser. Try Safari or Chrome on a recent device.'; }
  busy = false; $('track').disabled = false; $('prog').hidden = true; onStage(false); toStage(); drawPhases(); metrics(); draw(); if (V.phases) strip();
};
function drawPhases() { $('phases').innerHTML = PH.map(([k, n]) => `<button class="ghost" data-ph="${k}" ${V?.phases ? '' : 'disabled'}><b>${n}</b><span class="soft">${V?.phases ? V.phases[k].toFixed(2) + ' s' : 'not set'}</span></button>`).join(''); }
$('phases').onclick = e => { const k = e.target.closest('button')?.dataset.ph; if (!k) return; const t = vid.currentTime;
  if (Math.abs(t - V.phases[k]) < stepT / 2) return; const old = V.phases[k];
  // If parked on another mark, treat the press as "go there". Otherwise it moves this mark.
  if (Object.values(V.phases).some(p => Math.abs(p - t) < stepT / 2)) return void seekTo(old);
  V.set = true; V.phases[k] = t; if (k === 'start' || k === 'hit') findClub().then(() => { metrics(); draw(); }); else solveClub(); drawPhases(); metrics(); draw(); strip(); say(t < V.frames[0].t - stepT || t > V.frames.at(-1).t + stepT ? 'That is outside the part that was read. Move the slider before your takeaway and track again.' : 'Mark moved here.', () => { V.phases[k] = old; solveClub(); drawPhases(); metrics(); seekTo(old); }); };
// ---- putting a marker right: a close up of the video, with a ring to drag onto the spot ----
let Z = null, zoomJob = 0;
function mode(m) { if (!V) return; if (!m || V.mode === m) { V.mode = null; Z = null; } else V.mode = m; $('mBall').setAttribute('aria-pressed', V.mode === 'ball'); $('mClub').setAttribute('aria-pressed', V.mode === 'club'); $('zoom').hidden = $('zbar').hidden = !V.mode; $('v-video').classList.toggle('fixing', !!V.mode); vid.pause(); $('mnote').textContent = clubNote(); if (V.mode) zoomTo(V.mode === 'ball' ? V.phases.start : V.phases.half, true); else strip(); }
async function zoomTo(t, first) {
  const me = V, m = V.mode, job = ++zoomJob; $('zset').disabled = true; if (first) $('ztext').textContent = 'Zooming in'; while (busy) await new Promise(r => setTimeout(r, 30)); await seekTo(t); if (V !== me || V.mode !== m || job !== zoomJob) return; $('zset').disabled = false;
  const now = vid.currentTime, f = G.nearest(V.frames, now), g = G.grip(f.lm), T = G.torso(f.lm), near = a => a.length ? a.reduce((p, c) => Math.abs(c.t - now) < Math.abs(p.t - now) ? c : p) : null, c = near(trail()), at = m === 'ball' ? V.ball || (V.guess?.trust >= 0.1 && V.guess) || (c && Math.abs(c.t - now) < 0.2 && c.y > g.y ? c : { x: g.x + flip() * T * 0.8, y: Math.max(f.lm[29].y, f.lm[30].y) }) : c && Math.abs(c.t - now) < Math.max(stepT * 2.5, 0.1) ? c : g;
  Z = { x: at.x, y: at.y, cx: at.x, cy: at.y, h: T * (m !== 'ball' ? 2 : V.ball ? 1.3 : 2.8) }; $('ztext').textContent = m === 'ball' ? 'Drag the ring onto the ball.' : first ? 'Drag the ring onto the clubhead.' : 'Set. Check the next frame, or press Done.';
  $('zset').textContent = m === 'ball' ? 'This is the ball' : 'Set clubhead'; $('zback').hidden = $('znext').hidden = m === 'ball'; $('zdone').textContent = m === 'ball' ? 'Cancel' : 'Done'; drawZoom(); if (first) { toStage(); $('zc').focus({ preventScroll: true }); }
}
function drawZoom() {
  if (!Z) return; const c = $('zc'), r = c.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); const x = c.getContext('2d'), s = Z.s = c.height / Z.h; Z.d = d; x.fillStyle = '#041a12'; x.fillRect(0, 0, c.width, c.height);
  const X = c.width / 2 - Z.cx * s, Y = c.height / 2 - Z.cy * s; x.imageSmoothingQuality = 'high'; x.drawImage(vid, X, Y, vid.videoWidth * s, vid.videoHeight * s); const mx = X + Z.x * s, my = Y + Z.y * s, R = 22 * d;
  for (const [w, col] of [[6, '#04241a'], [3, V.mode === 'ball' ? '#fff' : '#ffe14d']]) { x.lineWidth = w * d; x.strokeStyle = col; x.beginPath(); x.arc(mx, my, R, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(mx + a * R, my + b * R); x.lineTo(mx + a * R * 1.6, my + b * R * 1.6); } x.stroke(); }
}
{ const c = $('zc'); let from = null;
  const settle = () => { const r = c.getBoundingClientRect(), s = Z.s / Z.d; if (Math.abs(Z.x - Z.cx) * s > r.width * 0.3 || Math.abs(Z.y - Z.cy) * s > r.height * 0.3) { Z.cx = Z.x; Z.cy = Z.y; } Z.x = Math.max(0, Math.min(vid.videoWidth, Z.x)); Z.y = Math.max(0, Math.min(vid.videoHeight, Z.y)); drawZoom(); };
  c.onpointerdown = e => { if (!Z) return; e.preventDefault(); c.setPointerCapture(e.pointerId); from = { X: e.clientX, Y: e.clientY, x: Z.x, y: Z.y, moved: false }; };
  c.onpointermove = e => { if (!from || !Z) return; const s = Z.s / Z.d, dx = e.clientX - from.X, dy = e.clientY - from.Y; if (Math.hypot(dx, dy) > 6) from.moved = true; if (from.moved) { Z.x = from.x + dx / s; Z.y = from.y + dy / s; drawZoom(); } };
  c.onpointerup = e => { if (!from || !Z) return; if (!from.moved) { const r = c.getBoundingClientRect(), s = Z.s / Z.d; Z.x = Z.cx + (e.clientX - r.left - r.width / 2) / s; Z.y = Z.cy + (e.clientY - r.top - r.height / 2) / s; } from = null; settle(); };
  c.onpointercancel = () => { from = null; };
  c.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k || !Z) return; e.preventDefault(); e.stopPropagation(); Z.x += k[0] * 4 / Z.s * Z.d; Z.y += k[1] * 4 / Z.s * Z.d; settle(); };
  addEventListener('resize', drawZoom); }
$('zset').onclick = () => {
  if (!Z || busy) return; const p = { t: vid.currentTime, x: Z.x, y: Z.y };
  if (V.mode === 'ball') { V.order.push(['ball', V.ball]); V.ball = p; V.ballAuto = false; mode(null); solveClub(); metrics(); draw(); if (innerWidth <= 760) $('grade').scrollIntoView({ block: 'center' }); return; }
  const had = V.club; V.order.push(['club', had]); V.club = [...had.filter(c => Math.abs(c.t - p.t) > stepT / 2), p].sort((a, b) => a.t - b.t); solveClub(); metrics(); draw(); zoomTo(vid.currentTime + stepT);
};
$('zback').onclick = () => zoomTo(vid.currentTime - stepT, false).then(() => $('ztext').textContent = 'Drag the ring onto the clubhead.'); $('znext').onclick = () => zoomTo(vid.currentTime + stepT, false).then(() => $('ztext').textContent = 'Drag the ring onto the clubhead.');
$('zdone').onclick = () => { const club = V.mode === 'club'; mode(null); if (club && innerWidth <= 760) $('grade').scrollIntoView({ block: 'center' }); };
$('mBall').onclick = () => mode('ball'); $('mClub').onclick = () => mode('club');
function findBall() { // Looks for the ball by itself. A weak guess is only used as the place where the ring starts.
  if (!V?.gray || !V.phases || (V.ball && !V.ballAuto) || $('view').value !== 'dtl') return; let b = null; try { b = Club.ball({ frames: V.frames, gray: V.gray, phases: V.phases, torso: G.torso, grip: G.grip, hand: S.hand, path: V.auto.filter(c => c.ok) }); } catch (e) { console.error(e); }
  V.guess = b; V.ballAuto = !!b && b.trust >= 0.3; V.ball = V.ballAuto ? { t: V.phases.start, x: b.x, y: b.y } : null; if (V.ball) solveClub();
}
$('undo').onclick = () => { const l = V.order.pop(); if (!l) return; V[l[0]] = l[1]; solveClub(); if (l[0] === 'club') seekTo(vid.currentTime - stepT); else strip(); metrics(); draw(); };
$('view').onchange = () => { if (V && !V.ball) findBall(); metrics(); draw(); strip(); };
$('hand').onchange = async () => { S.hand = $('hand').value; if (V && (!V.ball || V.ballAuto)) findBall(); metrics(); draw(); render(); try { if (db) await db.doc('settings/me').set({ hand: S.hand }); } catch (e) {} };

// ---- club, pictures, graphs ----
// Your taps win over what the app found in the same frame.
// Halfway down matters most for the grade, so if the clubhead was not plainly seen there, the closest estimate stands in.
const halfGuess = () => { const h = V.phases?.half, near = l => l.filter(c => Math.abs(c.t - h) <= stepT * 1.6).sort((a, b) => Math.abs(a.t - h) - Math.abs(b.t - h))[0]; return h == null || near(V.club) || near(V.auto.filter(c => c.ok)) ? null : near(V.auto.filter(c => c.est)) || null; };
const clubs = () => { const g = halfGuess(), at = g && onArc(g.t); return [...V.auto.filter(c => c.ok || c === g).map(c => c === g && at ? { ...c, x: at.x, y: at.y } : c).filter(c => !V.club.some(p => Math.abs(p.t - c.t) < stepT / 2)), ...V.club].sort((a, b) => a.t - b.t); };
// Everything worth drawing: seen, estimated and tapped.
const trail = () => [...V.auto.filter(c => (c.ok || c.est) && !V.club.some(p => Math.abs(p.t - c.t) < stepT / 2)), ...V.club.map(p => ({ ...p, ok: true }))].sort((a, b) => a.t - b.t);
// The clubhead's whole path as one round curve. Rebuilt only when a reading, a tap, the ball or a swing mark changes.
function arc() {
  const P = V?.phases; if (!P || !V.auto) return []; const key = [V.auto.length, P.start, P.top, P.hit, V.ball?.x, V.ball?.y, ...V.club.flatMap(p => [p.t, p.x, p.y])].join(); if (V.arc?.key === key && V.arc.of === V.auto) return V.arc.list;
  let list = []; try { const all = trail().map(p => V.club.some(q => Math.abs(q.t - p.t) < 1e-6) ? { ...p, mine: true } : p); list = Club.sweep(all, { phases: P, ball: V.ball, T: G.torso(G.nearest(V.frames, P.start).lm), step: stepT }).filter(p => p.gap < 0.2); } catch (e) { console.error(e); }
  V.arc = { key, of: V.auto, list }; return list;
}
const onArc = t => { const a = arc(); if (!a.length) return null; const p = a.reduce((m, q) => Math.abs(q.t - t) < Math.abs(m.t - t) ? q : m); return Math.abs(p.t - t) <= stepT * 0.6 ? p : null; };
// Rounds a line drawn through one point per frame, without moving the points.
const rounded = p => p.length < 3 ? p : p.flatMap((b, i) => { const c = p[i + 1]; if (!c) return [b]; const a = p[i - 1] || b, d = p[i + 2] || c; return [0, 0.25, 0.5, 0.75].map(u => { const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3); return { t: b.t + (c.t - b.t) * u, x: f('x'), y: f('y') }; }); });
let clubJob = 0;
async function findClub() { // slow: looks at every frame once
  const job = ++clubJob, me = V; let seen = [];
  const finder = typeof Finder !== 'undefined' && await Finder.load() ? Finder : null; // without it the older rules still work
  try { seen = await Club.look({ frames: V.frames, gray: V.gray, phases: { ...V.phases }, grip: G.grip, torso: G.torso, finder }, f => { $('pnote').textContent = `Finding the clubhead, ${Math.round(f * 100)}%`; return new Promise(r => setTimeout(r)); }); } catch (e) { console.error(e); }
  if (V !== me || job !== clubJob) return; $('pnote').textContent = ''; V.seen = seen; solveClub(); findBall();
}
function solveClub() { // quick: repeated after each tap
  const run = () => { try { V.auto = Club.solve(V.seen, { taps: V.club, ball: V.ball, phases: V.phases }); } catch (e) { console.error(e); V.auto = []; } }; run();
  if (V.hit0 != null && !V.set) { const P = V.phases, t = V.ball ? Club.impact(V.auto) : null, hit = t && t > P.half && Math.abs(t - V.hit0) <= Math.max(0.15, (V.hit0 - P.top) * 0.5) ? t : V.hit0; if (hit !== P.hit) { P.hit = hit; run(); drawPhases(); } }
  $('mnote').textContent = clubNote();
}
// What the film itself allows, said plainly.
function quality() {
  const n = V.fps && Math.round(V.fps), use = Math.round(1 / stepT), down = V.frames.filter(f => f.t > V.phases.top && f.t <= V.phases.hit).length, all = V.auto.length || 1, sure = V.auto.filter(c => c.ok).length / all, held = V.gray?.s?.filter(s => Math.hypot(...s) > 2).length / (V.gray?.s?.length || 1);
  const tips = []; if (down < 12) tips.push(n && n < 50 ? 'Film at 120 or 240 frames a second, using your phone\'s slow motion setting, for a much sharper downswing.' : 'There are few pictures of the downswing, so its fastest part is estimated.'); if (sure < 0.7) tips.push('More light and a plain background would help the app see the club.'); if (V.auto.filter(c => c.out).length > 3) tips.unshift('The club leaves the picture near the top. Step the camera back so there is a club length of space above your hands.'); if (held > 0.3) tips.push('The camera moved. Prop the phone up next time.');
  return `Swing found. ${n ? `Filmed at ${n} frames a second, read at ${use}` : `Read at ${use} frames a second`}, with ${down} pictures of the downswing. ${tips[0] || 'That is a good film to measure from.'}`;
}
function clubNote() { const ball = V.ball && V.ballAuto ? 'I found the ball myself and put a white ring on it. If that is wrong, press Move the ball. ' : ''; const all = V.auto.length, n = V.auto.filter(c => c.ok).length, e = V.auto.filter(c => c.est && !c.out).length; return ball + (!n ? 'The club was hard to see on this film, so its path is estimated. If the ring is off, press Fix the clubhead.' : `Clubhead seen in ${n} of ${all} frames${e ? ` and estimated in ${e} more, shown dotted` : ''}. If the ring is off, press Fix the clubhead.`); }
function grade() {
  const el = $('grade'), dtl = $('view').value === 'dtl', P = V.phases; V.g = null; el.hidden = !V.m; $('mBall').textContent = V.ball ? 'Move the ball' : 'Mark the ball'; $('mBall').classList.toggle('go', !V.ball && dtl); $('mBall').classList.toggle('ghost', !!V.ball || !dtl); if (!V.m) return;
  const slow = P.hit - P.top > 0.6, g = G.grade(V.m, { view: $('view').value, slow }), need = !dtl ? '' : !V.ball ? 'I could not be sure which spot is the ball. Press Mark the ball, drag the ring onto it, and I will grade your swing.' : '', guess = dtl && (halfGuess() || !g?.full);
  if (need || !g) { el.innerHTML = `<div class="talk"><img class="face" src="gus-face.webp" width="256" height="256" alt=""><p class="gneed say">${need || 'There is not enough to grade in this clip.'}</p></div>`; return; } V.g = g;
  const an = /^[AF]/.test(g.letter) ? 'an' : 'a', plus = g.letter.replace('+', ' plus').replace('-', ' minus'), open = g.score >= 90 ? 'That is a swing you can trust.' : g.score >= 80 ? 'Good swing, with a little left on the table.' : g.score >= 70 ? 'There is a playable swing in there.' : 'We have work to do, and it is fixable.', r = G.report(V.m, g);
  const item = (q, i, bad) => `<li><h4>${bad && !i && r.work.length > 1 ? '<em>Start here</em>' : ''}${q.title}</h4><p>${q.note}</p>${bad ? `<p class="todo"><b>Try this:</b> ${q.todo}</p>` : ''}<p class="saw">${q.name}: ${q.value}</p></li>`;
  el.innerHTML = `<h2>Gus Report Card</h2><div class="gg"><img class="gus" src="gus.webp" width="537" height="1300" alt="Gus, your swing instructor"><div><strong class="gl">${g.letter}</strong><p class="gs">${g.score} out of 100</p></div></div><div class="rc"><p class="open"><b>I give that swing ${an} ${plus}.</b> ${open}</p>
    <h3 class="yes">What you did well</h3>${r.good.length ? `<ul>${r.good.map(q => item(q, 0, false)).join('')}</ul>` : '<p>Nothing landed in my target range this time. That happens, and it tells us where to start.</p>'}
    <h3 class="no">What to improve</h3>${r.work.length ? `<ul>${r.work.map((q, i) => item(q, i, true)).join('')}</ul>${r.work.length > 1 ? '<p>Work on the first one only, then film again and we will see what changed.</p>' : ''}` : '<p>Every reading is in my target range. Swing it the same way again and see if it repeats.</p>'}
    <p class="saw">${guess ? 'The club moved fast halfway down, so I used my closest estimate of it there. If the ring looks off, press Fix the clubhead. ' : ''}I cannot see your clubface on video, so it is not part of this grade.${slow ? ' Tempo is left out because this looks like slow motion.' : ''}</p></div><details><summary>Score for each part</summary><ul class="gp">${g.parts.map(p => `<li class="${p.score < 75 ? 'low' : ''}"><span>${p.name}</span><i aria-hidden="true"><u style="width:${p.score}%"></u></i><b>${p.score}</b></li>`).join('')}</ul></details>`;
}
let looping = false; function loopOn(v) { looping = v; $('loop').setAttribute('aria-pressed', v); }
$('loop').onclick = async () => { loopOn(!looping); if (!looping) return vid.pause(); await seekTo(V.phases.top - stepT * 2); vid.playbackRate = 0.25; vid.play().catch(() => loopOn(false)); };
$('layers').onchange = () => { draw(); strip(); };
const on = i => $(i).checked;
let stripJob = 0;
async function strip() { // five stills, cropped to the golfer
  const job = ++stripJob; await new Promise(r => setTimeout(r, 250)); if (job !== stripJob || busy || V?.mode || !V?.phases || !V.frames.length) return;
  const me = V, P = V.phases, keep = vid.currentTime, set = V.frames.filter(f => f.t >= P.start && f.t <= P.hit), xs = [], ys = []; for (const f of set) for (const p of f.lm) if (p.v > 0.5) { xs.push(p.x); ys.push(p.y); } for (const c of clubs()) { xs.push(c.x); ys.push(c.y); } if (V.ball) { xs.push(V.ball.x); ys.push(V.ball.y); }
  if (!xs.length) return; const pad = ov.height * 0.05, x0 = Math.max(0, Math.min(...xs) - pad), x1 = Math.min(ov.width, Math.max(...xs) + pad), y0 = Math.max(0, Math.min(...ys) - pad), y1 = Math.min(ov.height, Math.max(...ys) + pad), w = x1 - x0, h = y1 - y0, z = Math.min(1.5, 520 / h);
  busy = true; vid.pause(); loopOn(false); $('deep').hidden = false;
  const tiles = [...PH.map(([k, n]) => [k, n, '']), ['hit', 'Setup on impact', 'Blue is where you started']];
  $('strip').innerHTML = tiles.map(([k, n, s], i) => `<button data-go="${k}" data-i="${i}"><canvas width="${Math.round(w * z)}" height="${Math.round(h * z)}"></canvas><b>${n}</b>${s ? `<span>${s}</span>` : ''}</button>`).join('');
  const cs = $('strip').querySelectorAll('canvas');
  for (let i = 0; i < tiles.length; i++) { await seekTo(P[tiles[i][0]]); if (V !== me || V.mode) break; paint(vid.currentTime, i === 4 ? { ghost: true, only: true } : {}); const c = cs[i].getContext('2d'); c.drawImage(vid, x0, y0, w, h, 0, 0, cs[i].width, cs[i].height); c.drawImage(ov, x0, y0, w, h, 0, 0, cs[i].width, cs[i].height); }
  busy = false; if (V?.mode) return; await seekTo(keep); draw(); if (job !== stripJob) strip();
}
$('strip').onclick = e => { const k = e.target.closest('button')?.dataset.go; if (k) { vid.pause(); seekTo(V.phases[k]); $('stage').scrollIntoView({ block: 'center' }); } };

function charts() {
  if (!V?.m) return void ($('charts').innerHTML = ''); V.cv = G.curves({ frames: V.frames, phases: V.phases, ball: V.ball, view: $('view').value, hand: S.hand });
  $('charts').innerHTML = V.cv.map((c, i) => `<div><h3>${c.name}</h3><svg data-c="${i}" role="img" aria-label="${c.name} through the swing"></svg><p class="soft small">${c.note}</p></div>`).join('');
  const P = V.phases, a = Math.max(V.frames[0].t, P.start - 0.1), b = Math.min(V.frames.at(-1).t, P.hit + (P.hit - P.top) * 0.6); V.span = [a, b];
  $('charts').querySelectorAll('svg').forEach((el, i) => {
    const c = V.cv[i], W = el.clientWidth || 340, H = 190, x = t => 46 + (t - a) / (b - a) * (W - 54), lo = Math.min(c.lo, ...c.v.filter((_, j) => V.frames[j].t >= a && V.frames[j].t <= b)), hi = Math.max(c.hi, ...c.v.filter((_, j) => V.frames[j].t >= a && V.frames[j].t <= b)), y = v => 10 + (hi - v) / (hi - lo) * (H - 42);
    const pts = V.frames.map((f, j) => [f.t, c.v[j]]).filter(p => p[0] >= a && p[0] <= b), ticks = c.id === 'speed' ? [0, 50, 100] : [-20, 0, 20].filter(t => t >= lo && t <= hi);
    let last = -99; const names = [['start', 'Takeaway'], ['top', 'Top'], ['hit', 'Impact']].map(([k, n]) => { const X = x(P[k]), show = X - last > 58; if (show) last = X; return `<path d="M${X} 10V${H - 32}" stroke="var(--soft)" stroke-dasharray="3 4"/>` + (show ? `<text x="${Math.min(W - 24, Math.max(34, X))}" y="${H - 12}" text-anchor="middle" font-size="13" fill="var(--soft)">${n}</text>` : ''); }).join('');
    el.innerHTML = (c.ok ? `<rect x="46" width="${W - 54}" y="${y(Math.min(hi, c.ok[1]))}" height="${y(Math.max(lo, c.ok[0])) - y(Math.min(hi, c.ok[1]))}" fill="var(--good)" fill-opacity=".35"/>` : '') + ticks.map(t => `<path d="M46 ${y(t)}H${W - 8}" stroke="var(--line)"/><text x="40" y="${y(t) + 4}" text-anchor="end" font-size="13" fill="var(--soft)">${t}${c.unit}</text>`).join('') + names
      + `<polyline points="${pts.map(p => x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="var(--hot)" stroke-width="2.5" stroke-linejoin="round"/><path class="ph" stroke="var(--ink)" stroke-width="2"/><circle class="pd" r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><text class="pt" font-size="14" font-weight="700" fill="var(--ink)" stroke="var(--panel)" stroke-width="4" paint-order="stroke"/>`;
    c.x = x; c.y = y; c.W = W; const go = e => { if (e.type === 'pointermove' && !e.buttons) return; const r = el.getBoundingClientRect(); vid.pause(); loopOn(false); vid.currentTime = Math.max(a, Math.min(b, a + ((e.clientX - r.left) * W / r.width - 46) / (W - 54) * (b - a))); }; el.onpointerdown = go; el.onpointermove = go;
  }); playhead();
}
function playhead() {
  if (!V?.cv || !V.span) return; const t = Math.max(V.span[0], Math.min(V.span[1], vid.currentTime)), f = G.nearest(V.frames, t), j = V.frames.indexOf(f);
  $('charts').querySelectorAll('svg').forEach((el, i) => { const c = V.cv[i]; if (!c?.x) return; const X = c.x(t), Y = c.y(c.v[j]), n = el.querySelector('.pt'); el.querySelector('.ph').setAttribute('d', `M${X} 10V158`); el.querySelector('.pd').setAttribute('cx', X); el.querySelector('.pd').setAttribute('cy', Y); n.textContent = Math.round(c.v[j]) + c.unit; const left = X > c.W - 60; n.setAttribute('x', X + (left ? -10 : 10)); n.setAttribute('text-anchor', left ? 'end' : 'start'); n.setAttribute('y', Math.max(22, Y - 8)); });
}

// ---- pairing a swing with its TrackMan shot ----
const dayOf = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const hitTime = () => V.film + (V.phases ? V.phases.hit * 1000 : 0);
// When the clip was filmed: phones write it inside the file. The file's own date is the fallback, unless it is just the moment it was picked.
async function filmTime(f) {
  try {
    const head = async p => { const b = new DataView(await f.slice(p, p + 16).arrayBuffer()); if (b.byteLength < 8) return null; let n = b.getUint32(0), h = 8; if (n === 1 && b.byteLength >= 16) { n = Number(b.getBigUint64(8)); h = 16; } return { n: n || f.size - p, h, k: String.fromCharCode(b.getUint8(4), b.getUint8(5), b.getUint8(6), b.getUint8(7)) }; };
    let p = 0, end = f.size; for (let i = 0; i < 60 && p < end; i++) { const b = await head(p); if (!b || b.n < b.h) break; if (b.k === 'moov') { end = p + b.n; p += b.h; continue; } if (b.k === 'mvhd') { const d = new DataView(await f.slice(p + b.h, p + b.h + 12).arrayBuffer()), t = ((d.getUint8(0) === 1 ? Number(d.getBigUint64(4)) : d.getUint32(4)) - 2082844800) * 1000; if (t > 1.4e12 && t < Date.now() + 6e4) return t; break; } p += b.n; }
  } catch (e) {}
  return f.lastModified && Date.now() - f.lastModified > 12e4 ? f.lastModified : null;
}
const shotText = s => `${s.club}, club path ${lr(s.path)}, face angle ${lr(s.face)}, ${G.shape(s.path * flip(), s.face * flip()).toLowerCase()}${s.carry == null ? '' : `, carry ${Math.round(s.carry)}`}`;
let pairSaved = null; // the saved swing being paired from the list, if any
const S_times = []; // live readings with a time, kept after TrackMan's own record replaced them
const timed = ses => ses.shots.map(x => x.at ? x : { ...x, at: S_times.find(q => q.date === ses.date && Math.abs(q.path - x.path) < 0.07 && Math.abs(q.face - x.face) < 0.07)?.at });
function pairUI(el, sw, done) { // sw: { id, date, film, view, m, pair }
  const list = [...S.sessions].sort((a, b) => a.date < b.date ? 1 : -1);
  if (sw.pair && !el.dataset.change) {
    const x = sw.pair.shot; el.innerHTML = `<h3>Paired with TrackMan</h3><p><b>${esc(G.shape(x.path * flip(), x.face * flip()))}</b>, ${esc(x.club)}</p><div class="figs"><div><strong>${lr(x.path)}</strong><span>club path</span></div><div><strong>${lr(x.face)}</strong><span>face angle</span></div><div><strong>${lr(x.face - x.path)}</strong><span>face to path</span></div></div><p>${esc(G.explain(x, sw.m, sw.view, S.hand))}</p><div class="row"><button class="ghost" data-p="change">Change shot</button><button class="ghost" data-p="off">Remove pairing</button></div>`;
  } else if (!list.length) el.innerHTML = '<h3>Pair with its TrackMan shot</h3><p class="soft">No TrackMan shots are saved yet. Save this swing now, and you can pair it from Saved swings once your shots come in.</p>';
  else {
    const same = list.find(s => s.date === sw.date), ses = list.find(s => s.id === el.dataset.ses) || same || list[0], shots = timed(ses), others = S.swings.filter(s => s.id !== sw.id && s.view === sw.view && s.pair), where = s => shots.findIndex(x => G.sameHit(x, s.pair.shot)), used = others.filter(s => s.pair.date === ses.date).map(s => ({ i: where(s), film: s.film })).filter(u => u.i >= 0), taken = new Set(used.map(u => u.i)), g = ses.date === sw.date ? G.suggest(shots, sw.film, used, taken) : null;
    const why = g ? { time: 'Suggested because it was read by the live camera just after this video.', close: 'Two shots were read close together around this video, so check this one carefully.', order: 'Suggested because it is the next shot after your last paired video. If you did not film every swing, pick the right one.', only: 'This is the only shot in the session.' }[g.by] : same ? 'Pick the shot you filmed. They are listed in the order TrackMan gave them.' : 'No session is saved for the day this was filmed, so check the date before you pick.';
    el.innerHTML = `<h3>${el.dataset.change ? 'Change the shot' : 'Pair with its TrackMan shot'}</h3><label>Session<select data-p="ses">${list.map(s => `<option value="${esc(s.id)}"${s === ses ? ' selected' : ''}>${esc(nice(s.date) + ', ' + s.name)}</option>`).join('')}</select></label><label>Shot<select data-p="shot">${g ? '' : '<option value="">Choose a shot</option>'}${shots.map((x, i) => `<option value="${i}"${g?.i === i ? ' selected' : ''}>${esc(`${i + 1}. ${G.shape(x.path * flip(), x.face * flip())}, path ${lr(x.path)}, face ${lr(x.face)}, ${x.club}`)}${x.at ? ', ' + new Date(x.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''}${taken.has(i) ? ', already paired' : ''}</option>`).join('')}</select></label><p class="soft small">${why}</p><div class="row"><button data-p="go">Pair this shot</button>${el.dataset.change ? '<button class="ghost" data-p="back">Cancel</button>' : ''}</div>`;
    el.querySelector('[data-p=ses]').onchange = e => { el.dataset.ses = e.target.value; pairUI(el, sw, done); };
  }
  el.onclick = e => { const k = e.target.closest('button')?.dataset.p; if (!k) return;
    if (k === 'change') { el.dataset.change = 1; pairUI(el, sw, done); } if (k === 'back') { delete el.dataset.change; pairUI(el, sw, done); } if (k === 'off') { delete el.dataset.change; done(null); }
    if (k === 'go') { const i = el.querySelector('[data-p=shot]').value; if (i === '') return say('Choose the shot first.'); const ses = list.find(s => s.id === el.querySelector('[data-p=ses]').value), { club, path, face, carry } = ses.shots[+i]; delete el.dataset.change; done({ ses: ses.id, date: ses.date, shot: { club, path, face, carry: carry ?? null } }); } };
}
let keepT; // once a swing is saved, later marks and taps update that saved copy
function keepSaved() { clearTimeout(keepT); const me = V; if (!V.id || !V.m) return; keepT = setTimeout(() => { if (V !== me || !V.m) return; const old = S.swings.find(s => s.id === V.id); if (!old) return; const now = record(), k = s => JSON.stringify([s.view, s.m, s.grade, s.film]); if (k(now) !== k(old)) put('swings', { ...now, at: old.at }, true); }, 900); }
let pairKey = '';
function pairing() { // for the video that is open
  const el = $('pair'); el.hidden = !V?.m; if (!V?.m) return; const film = V.film ? hitTime() : null, key = JSON.stringify([V.id, V.pair, film, V.date, $('view').value, S.hand, V.m.map(q => q.value), S.sessions.map(s => [s.id, s.shots.length]), S.swings.map(s => s.pair?.shot)]);
  if (key === pairKey && el.innerHTML) return; pairKey = key; // leave a half made choice alone
  pairUI(el, { id: V.id, date: V.date, film, view: $('view').value, m: V.m, pair: V.pair }, p => { V.pair = p; say(p ? 'Paired and saved.' : 'Pairing removed.'); put('swings', record()); });
}
let listKey = '';
function pairList() { // for one already saved
  const el = $('pairOld'), s = S.swings.find(q => q.id === pairSaved); el.hidden = !s; if (!s) { listKey = ''; return; } const key = JSON.stringify([s.id, s.pair, S.hand, S.sessions.map(q => [q.id, q.shots.length])]); if (key === listKey) return; if (JSON.parse(listKey || '[0]')[0] !== s.id) { delete el.dataset.change; delete el.dataset.ses; } listKey = key;
  pairUI(el, s, p => { if (V && V.id === s.id) V.pair = p; say(p ? 'Paired.' : 'Pairing removed.'); put('swings', { ...s, pair: p }); }); el.insertAdjacentHTML('afterbegin', `<p class="soft small">Swing from ${nice(s.date)}${s.grade ? `, graded ${esc(s.grade.score)}` : ''}</p>`);
}
$('swings').addEventListener('click', e => { const id = e.target.closest('button')?.dataset.pair; if (!id) return; pairSaved = pairSaved === id ? null : id; pairList(); if (pairSaved) $('pairOld').scrollIntoView({ block: 'center' }); });

const READS = { slot: ['clubhead halfway down', 'the clubhead is higher halfway down', '°'], hands: ['hands, down against back', 'your hands come down farther out', '%'], shallow: ['shaft, down against back', 'the shaft gets steeper on the way down', '°'], plane: ['shaft halfway down, against setup', 'the shaft is steeper than at setup', '°'], hips: ['hips toward the ball', 'your hips move toward the ball', '%'], posture: ['posture change', 'you stand up through the ball', '°'] };
function patternText(p) {
  const out = []; if (p.n < 8) out.push(`${p.n} of 8 swings paired. At 8 the app starts looking for the move that goes with your slice.`);
  else if (!p.found) out.push(`${p.n} swings paired, and no single move stands out yet. Keep pairing, including your good shots, because the app learns from the difference.`);
  else { const q = p.found; out.push(`${p.firm ? 'Your pattern' : 'An early sign'}: when ${READS[q.id][1]}, ${q.y === 'curve' ? `the face is about ${Math.abs(q.gap).toFixed(1)}° more open to the path, so the ball slices more` : `your path goes about ${Math.abs(q.gap).toFixed(1)}° more across the ball`}.`); out.push(p.firm ? 'They move together, which makes it the first thing to test, not proof that one causes the other.' : 'It could still be chance, so keep pairing to see if it holds.'); }
  if (p.grade) out.push(p.grade === 'yes' ? 'Your higher graded swings do slice less.' : 'So far the video grade does not track how much you slice, so trust TrackMan over the grade.'); return out;
}
function patterns() {
  const p = G.pattern(S.swings, S.hand), box = $('patBox'); box.hidden = !p.n; if (!p.n) return; $('patText').textContent = patternText(p).join(' ');
  const sel = $('patSel'), auto = p.found?.id || 'slot'; if (!sel.options.length) { sel.innerHTML = Object.entries(READS).map(([k, r]) => `<option value="${k}">${r[0][0].toUpperCase() + r[0].slice(1)}</option>`).join(''); } if (!sel.dataset.own) sel.value = auto; const id = sel.value, k = READS[id][2] === '%' ? 100 : 1, u = READS[id][2];
  const pts = p.all.map(s => ({ s, x: s.m.find(q => q.id === id && (id !== 'slot' || /^Clubhead/.test(q.name)))?.raw * k, y: (s.pair.shot.face - s.pair.shot.path) * flip() })).filter(q => Number.isFinite(q.x)); $('patOn').hidden = p.n < 3; $('patNone').hidden = pts.length > 0; const el = $('patChart'); el.toggleAttribute('hidden', !pts.length); if (!pts.length || p.n < 3) return;
  const W = el.clientWidth || 600, H = 300, m = { l: 46, r: 14, t: 24, b: 46 }, xs = pts.map(q => q.x), ys = pts.map(q => q.y), pad = Math.max(2, (Math.max(...xs) - Math.min(...xs)) * .1), x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(-4, Math.floor(Math.min(...ys) - 1)), y1 = Math.max(6, Math.ceil(Math.max(...ys) + 1)), X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b), st = [1, 2, 5, 10, 20, 50].find(s => (x1 - x0) / s <= 7) || 100, tx = [], ty = []; for (let v = Math.ceil(x0 / st) * st; v <= x1; v += st) tx.push(v); const sy = y1 - y0 > 16 ? 5 : 2; for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) ty.push(v);
  el.innerHTML = `<rect x="${m.l}" width="${W - m.l - m.r}" y="${Y(2)}" height="${Y(-2) - Y(2)}" fill="var(--good)" fill-opacity=".35"/>` + ty.map(v => `<path d="M${m.l} ${Y(v)}H${W - m.r}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="13" fill="var(--soft)">${v}°</text>`).join('') + tx.map(v => `<text x="${X(v)}" y="${H - 26}" text-anchor="middle" font-size="13" fill="var(--soft)">${v}${u}</text>`).join('') + `<text x="${m.l}" y="14" font-size="13" fill="var(--ink)">Face open to path</text><text x="${W - m.r}" y="${H - 6}" text-anchor="end" font-size="13" fill="var(--ink)">${id === 'slot' ? 'Higher' : id === 'hands' ? 'Farther out' : id === 'hips' ? 'Closer to the ball' : id === 'posture' ? 'More upright' : 'Steeper'} to the right</text>` + pts.map(q => `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="6" fill="var(--hot)" stroke="var(--bg)" stroke-width="2"><title>${esc(`${nice(q.s.date)}, ${q.s.pair.shot.club}: ${q.x.toFixed(0)}${u}, face to path ${lr(q.y * flip())}`)}</title></circle>`).join('');
}
$('patSel').onchange = () => { $('patSel').dataset.own = 1; patterns(); };

// ---- compare ----
let cmpT; const older = () => S.swings.filter(s => s.sk?.length && s.id !== V?.id && s.view === $('view').value).sort((a, b) => (b.at || 0) - (a.at || 0));
function compare() {
  const list = V?.m ? older() : []; $('cmpBox').hidden = !list.length; if (!list.length) return; const v = $('cmpSel').value;
  $('cmpSel').innerHTML = list.map(s => `<option value="${esc(s.id)}">${nice(s.date)}${s.at ? ', ' + new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''}</option>`).join(''); if (list.some(s => s.id === v)) $('cmpSel').value = v; drawCmp();
}
function drawCmp() {
  const old = S.swings.find(s => s.id === $('cmpSel').value); if (!old || !V?.m) return; const now = V.pack ??= G.pack(V.frames, V.phases, clubs()), i = +$('cmpAt').value, el = $('cmp'), W = el.width = 920, H = el.height = 800, c = el.getContext('2d'), k = 175;
  const flipOld = Math.sign(G.unpack(old.sk, 0).p[0].x) !== Math.sign(G.unpack(now, 0).p[0].x) ? -1 : 1; c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, H - 60); c.lineTo(W, H - 60); c.stroke(); c.lineCap = 'round';
  for (const [d, col, f] of [[old.sk, '#7cc0ff', flipOld], [now, '#ff7a55', 1]]) { const at = p => [W / 2 + p.x * k * f, H - 60 + p.y * k], { p, club } = G.unpack(d, i); c.strokeStyle = c.fillStyle = col; c.lineWidth = 9; for (const [a, b] of G.BONES) { c.beginPath(); c.moveTo(...at(p[a])); c.lineTo(...at(p[b])); c.stroke(); } c.beginPath(); c.arc(...at(p[0]), 26, 0, 7); c.fill(); if (club) { c.lineWidth = 4; c.beginPath(); c.moveTo(...at({ x: (p[5].x + p[6].x) / 2, y: (p[5].y + p[6].y) / 2 })); c.lineTo(...at(club)); c.stroke(); } c.lineWidth = 3; c.globalAlpha = .7; c.beginPath(); for (let q = 0; q <= i; q++) { const h = G.unpack(d, q).p, m = at({ x: (h[5].x + h[6].x) / 2, y: (h[5].y + h[6].y) / 2 }); q ? c.lineTo(...m) : c.moveTo(...m); } c.stroke(); c.globalAlpha = 1; }
  $('cmpName').textContent = i < 1 ? 'Takeaway' : i < 16 ? 'Going back' : i === 16 ? 'Top' : i < 24 ? 'Starting down' : i === 24 ? 'Halfway down' : i < 34 ? 'Into the ball' : i === 34 ? 'Impact' : 'Through';
}
$('cmpSel').onchange = () => { drawCmp(); metrics(); }; $('cmpAt').oninput = () => { clearInterval(cmpT); cmpT = null; $('cmpPlay').textContent = 'Play both'; drawCmp(); };
$('cmpPlay').onclick = () => { if (cmpT) { clearInterval(cmpT); cmpT = null; return void ($('cmpPlay').textContent = 'Play both'); } $('cmpPlay').textContent = 'Pause'; cmpT = setInterval(() => { $('cmpAt').value = (+$('cmpAt').value + 1) % 40; drawCmp(); }, 90); };

// ---- corrected swing ----
let fixT = null, fixCrop = null; const FIXN = 60;
function fixStop() { clearInterval(fixT); fixT = null; $('fixPlay').textContent = 'Play'; }
function fixer() {
  const dtl = $('view').value === 'dtl'; V.fix = V.m && dtl && V.ball ? G.ideal({ frames: V.frames, phases: V.phases, ball: V.ball }) : null; $('fixBox').hidden = !V.m; $('fixOn').hidden = !V.fix; if (!V.fix) { fixStop(); $('fixWhy').textContent = !dtl ? 'Coming over the top can only be judged from behind your hands, so this works with a down the line video.' : V.ball ? 'The marks are too close together to build this. Check the four marks.' : 'Press Mark the ball and tap it in the video. The corrected swing is built from where the ball sits.'; return; }
  const m = V.fix.moved, bits = [], over = V.m.some(q => (q.id === 'hands' && !q.ok) || (q.id === 'slot' && q.value === 'Above')); if (m.hands > 0.03) bits.push(`your hands come down ${Math.round(m.hands * 100)}% of a torso length closer to you`); if (m.hips > 0.02) bits.push('your hips stay back instead of moving toward the ball'); if (m.posture > 2) bits.push(`you keep ${Math.round(m.posture)}° more of your forward bend`);
  $('fixWhy').textContent = bits.length ? `In the corrected swing ${bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits.at(-1) : bits[0]}. ${over ? 'That lets the club drop into the slot instead of coming over the top.' : 'This swing does not read as clearly over the top, so these are smaller changes.'}` : 'Your downswing is already very close to the corrected one. Compare them to see the small differences.';
  const pts = V.fix.list.flatMap(q => [...q.lm, ...q.own, q.club]).concat(V.ball), W = ov.width, H = ov.height, pad = V.fix.T * .35, x0 = Math.max(0, Math.min(...pts.map(p => p.x)) - pad), x1 = Math.min(W, Math.max(...pts.map(p => p.x)) + pad), y0 = Math.max(0, Math.min(...pts.map(p => p.y)) - pad), y1 = Math.min(H, Math.max(...pts.map(p => p.y)) + pad); fixCrop = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; drawFix();
}
function drawFix() {
  if (!V?.fix) return; const el = $('fix'), k = fixCrop, z = 620 / k.w, H = Math.round(k.h * z), i = +$('fixAt').value, P = V.phases, t = P.start + (P.hit - P.start) * i / (FIXN - 1); if (el.width !== 1252 || el.height !== H) { el.width = 1252; el.height = H; }
  const c = el.getContext('2d'), q = G.nearest(V.fix.list, t), n = V.frames.findIndex(f => f.t === q.t), pic = V.pics?.[n], T = V.fix.T * z; c.clearRect(0, 0, 1252, H); c.lineCap = c.lineJoin = 'round';
  const X = (p, o) => [o + (p.x - k.x) * z, (p.y - k.y) * z], line = (l, o, col, w, dash) => { if (l.length < 2) return; c.beginPath(); l.forEach((p, j) => j ? c.lineTo(...X(p, o)) : c.moveTo(...X(p, o))); c.setLineDash(dash || []); c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.setLineDash([]); }, clip = (o, f) => { c.save(); c.beginPath(); c.rect(o, 0, 620, H); c.clip(); f(); c.restore(); };
  const L = G.slotLines(V.frames, P, V.ball, S.hand), wedge = o => { if (!L) return; const D = 3000, at = a => ({ x: V.ball.x - L.s * Math.cos(a * Math.PI / 180) * D, y: V.ball.y - Math.sin(a * Math.PI / 180) * D }); c.beginPath(); c.moveTo(...X(V.ball, o)); c.lineTo(...X(at(L.low), o)); c.lineTo(...X(at(L.high), o)); c.closePath(); c.fillStyle = 'rgba(120,255,190,.17)'; c.fill(); };
  const past = V.fix.list.filter(p => p.t <= q.t + 1e-6), bk = past.filter(p => p.t <= P.top), dn = past.filter(p => p.t >= P.top), O = 632;
  clip(0, () => { if (pic) { const s = pic.width / ov.width; c.drawImage(pic, k.x * s, k.y * s, k.w * s, k.h * s, 0, 0, 620, H); } wedge(0); line(arc().filter(p => p.t >= P.top - 1e-6 && p.t <= q.t + stepT / 2), 0, 'rgba(255,225,77,.6)', 4); line(bk.map(p => p.was), 0, '#fff', 4, [9, 9]); line(dn.map(p => p.was), 0, '#ff6a45', 6); const cl = onArc(q.t); if (cl) line([q.was, cl], 0, '#ffe14d', 5); });
  clip(O, () => {
    c.fillStyle = '#123f2e'; c.fillRect(O, 0, 620, H); const lm = q.lm, foot = Math.max(...V.fix.list[0].lm.slice(27, 33).map(p => p.y)); c.fillStyle = '#1c5a41'; c.fillRect(O, X({ x: 0, y: foot }, 0)[1], 620, H); wedge(O);
    const limb = (a, col, w) => line(a.map(j => lm[j]), O, col, w), side = (R, col) => { const d = R ? 1 : 0; limb([23 + d, 25 + d, 27 + d], col, T * .24); limb([27 + d, 31 + d], col, T * .15); };
    side(0, '#7fb79b'); limb([11, 13, 15], '#7fb79b', T * .15); side(1, '#cfeedd');
    c.beginPath(); for (const j of [11, 12, 24, 23]) c.lineTo(...X(lm[j], O)); c.closePath(); c.fillStyle = c.strokeStyle = '#e9fff3'; c.lineWidth = T * .28; c.fill(); c.stroke();
    const sh = G.mid(lm[11], lm[12]), hd = { x: (lm[7].x + lm[8].x + lm[0].x) / 3, y: (lm[7].y + lm[8].y + lm[0].y) / 3 }; line([sh, hd], O, '#cfeedd', T * .16); c.beginPath(); c.arc(...X(hd, O), T * .19, 0, 7); c.fillStyle = '#e9fff3'; c.fill(); limb([12, 14, 16], '#a8dcc0', T * .15);
    line(bk.map(p => p.grip), O, '#fff', 4, [9, 9]); line(dn.map(p => p.was), O, 'rgba(255,106,69,.75)', 4, [4, 10]); line(dn.map(p => p.club), O, 'rgba(255,225,77,.6)', 4); line(dn.map(p => p.grip), O, '#5dffa8', 7); line([q.grip, q.club], O, '#ffe14d', 6); c.beginPath(); c.arc(...X(q.club, O), 9, 0, 7); c.fillStyle = '#ffe14d'; c.fill();
    c.beginPath(); c.arc(...X(V.ball, O), 8, 0, 7); c.fillStyle = '#fff'; c.fill(); });
  const fs = Math.max(30, Math.round(14 * 1252 / (el.clientWidth || 1252))); c.font = `700 ${fs}px Sofia Sans, sans-serif`; for (const [w, o] of [['You', 0], ['Corrected', O]]) { const g = c.measureText(w).width; c.fillStyle = 'rgba(6,18,13,.72)'; c.fillRect(o + 12, 12, g + 28, fs * 1.6); c.fillStyle = '#fff'; c.fillText(w, o + 26, 12 + fs * 1.15); }
  $('fixName').textContent = i >= FIXN - 1 ? 'Impact' : t < P.top - stepT ? 'Going back' : t <= P.top + stepT ? 'Top' : Math.abs(t - P.half) <= stepT * 1.2 ? 'Halfway down' : t < P.half ? 'Starting down' : 'Into the ball';
}
$('fixAt').oninput = () => { fixStop(); drawFix(); };
$('fixHalf').onclick = () => { fixStop(); const P = V.phases; $('fixAt').value = Math.round((P.half - P.start) / (P.hit - P.start) * (FIXN - 1)); drawFix(); };
$('fixPlay').onclick = () => { if (fixT) return fixStop(); let hold = 0; $('fixPlay').textContent = 'Pause'; const go = () => { const v = +$('fixAt').value; if (v >= FIXN - 1 && hold++ < 10) return; hold = 0; $('fixAt').value = v >= FIXN - 1 ? 0 : v + 1; drawFix(); }; const start = () => { clearInterval(fixT); fixT = setInterval(go, $('fixSlow').checked ? 170 : 65); }; start(); $('fixSlow').onchange = () => { if (fixT) start(); }; };

function draw() { paint(vid.currentTime); playhead(); if (looping && !vid.paused && V?.phases && vid.currentTime > V.phases.hit + stepT * 4) vid.currentTime = Math.max(0, V.phases.top - stepT * 2); }
function paint(T0, opt = {}) {
  if (!V) return; const c = ov.getContext('2d'), W = ov.width, H = ov.height, u = Math.max(W, H) / 500; c.clearRect(0, 0, W, H); if (!V.frames.length || !V.phases) return;
  c.lineCap = c.lineJoin = 'round'; const line = (p, col, w, dash) => { if (p.length < 2) return; c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.setLineDash(dash || []); c.strokeStyle = col; c.lineWidth = w * u; c.stroke(); c.setLineDash([]); };
  const f = G.nearest(V.frames, T0), L = !opt.only && on('lSlot') && $('view').value === 'dtl' ? G.slotLines(V.frames, V.phases, V.ball, S.hand) : null;
  if (L) { const D = Math.hypot(W, H), at = a => ({ x: V.ball.x - L.s * Math.cos(a * Math.PI / 180) * D, y: V.ball.y - Math.sin(a * Math.PI / 180) * D }), a = at(L.low), b = at(L.high); c.beginPath(); c.moveTo(V.ball.x, V.ball.y); c.lineTo(a.x, a.y); c.lineTo(b.x, b.y); c.closePath(); c.fillStyle = 'rgba(120,255,190,.2)'; c.fill(); line([V.ball, a], '#c9ffe2', 1.2); line([V.ball, b], '#c9ffe2', 1.2); }
  const body = (lm, col, w) => { for (const [a, b] of [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) line([lm[a], lm[b]], col, w); };
  if (opt.ghost || on('lGhost')) { const s = G.nearest(V.frames, V.phases.start).lm, r = G.torso(s) * 0.2; body(s, '#6db8ff', 2.4); c.beginPath(); c.arc(s[0].x, s[0].y, r, 0, 7); c.strokeStyle = '#6db8ff'; c.lineWidth = 2 * u; c.stroke(); }
  if ((opt.only || on('lBody')) && Math.abs(f.t - T0) < stepT * 2) body(f.lm, 'rgba(255,255,255,.8)', opt.only ? 2 : 1.4);
  if (opt.only) return;
  if (on('lModel') && !busy && V.fix) { const m = G.nearest(V.fix.list, T0); if (Math.abs(m.t - T0) < stepT * 2) { body(m.lm, '#5dffa8', 2.6); line([m.grip, m.club], '#5dffa8', 3); } line(V.fix.list.filter(q => q.t >= V.phases.top && q.t <= T0 + stepT / 2).map(q => q.grip), '#5dffa8', 3); }
  const g = G.smoothGrip(V.frames).map((p, i) => ({ ...p, t: V.frames[i].t })), P = V.phases, now = T0 + stepT / 2;
  if (on('lHands')) { line(rounded(g.filter(p => p.t >= P.start && p.t <= P.top && p.t <= now)), 'rgba(124,200,255,.6)', 1.6); line(rounded(g.filter(p => p.t >= P.top && p.t <= P.hit && p.t <= now)), '#7cc8ff', 2.6); }
  if (on('lFan')) { const D = V.auto.filter(q => q.shaft && q.ok && q.t >= P.top && q.t <= now); let last = null; for (const q of D) { const a = Math.atan2(q.shaft.b.y - q.shaft.a.y, q.shaft.b.x - q.shaft.a.x); if (last == null || Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last))) > 0.16) { line([q.shaft.a, q.shaft.b], 'rgba(255,255,255,.75)', 1.4); last = a; } } }
  if (on('lClub')) { // the main line: solid where the clubhead was seen, dotted where it is estimated, broken where unknown
    const past = arc().filter(p => p.t <= now), kind = p => (p.t >= P.top ? 2 : 0) + (p.sure ? 1 : 0); for (let i = 1, from = 0; i <= past.length; i++) if (i === past.length || past[i].t - past[i - 1].t > stepT || kind(past[i]) !== kind(past[from])) { const joined = i < past.length && past[i].t - past[i - 1].t <= stepT, k = kind(past[from]); line(past.slice(from, joined ? i + 1 : i), k > 1 ? '#ffe14d' : 'rgba(255,240,170,.75)', k > 1 ? 4 : 2.6, k % 2 ? null : [0.1, 6 * u]); from = i; }
    const was = trail().find(p => Math.abs(p.t - T0) <= stepT * 0.6), on1 = onArc(T0), cur = on1 && { ...on1, ok: !!was?.ok, shaft: was?.shaft }; if (cur) { const hd = cur.shaft?.a || G.nearest(g, cur.t); line([hd, cur], '#06120d', 4); line([hd, cur], '#fff', 2.2, cur.shaft ? null : [4 * u, 4 * u]); if (on('lHands')) { c.beginPath(); c.arc(hd.x, hd.y, 4.5 * u, 0, 7); c.fillStyle = '#7cc8ff'; c.fill(); c.strokeStyle = '#06120d'; c.lineWidth = 1.5 * u; c.stroke(); } { c.beginPath(); c.arc(cur.x, cur.y, 8 * u, 0, 7); c.strokeStyle = '#06120d'; c.lineWidth = 4.5 * u; c.stroke(); c.strokeStyle = '#ffe14d'; c.lineWidth = 2.6 * u; c.setLineDash(cur.ok ? [] : [4 * u, 4 * u]); c.stroke(); c.setLineDash([]); } }
  }
  if (on('lClub')) for (const p of V.club.filter(p => Math.abs(p.t - T0) > stepT)) { c.beginPath(); c.arc(p.x, p.y, 2.6 * u, 0, 7); c.fillStyle = '#ffe14d'; c.fill(); }
  if (V.ball) { c.beginPath(); c.arc(V.ball.x, V.ball.y, 5 * u, 0, 7); c.strokeStyle = '#fff'; c.lineWidth = 1.5 * u; c.stroke(); }
}
function metrics() { if (V?.phases) V.pack = null;
  if (!V?.phases || !V.frames.length) return; const P = V.phases;
  V.m = P.start < P.top && P.top < P.half && P.half < P.hit ? G.measure({ frames: V.frames, phases: P, ball: V.ball, club: clubs(), view: $('view').value, hand: S.hand }) : null;
  fixer(); compare(); grade(); pairing(); keepSaved();
  $('met').innerHTML = V.m ? V.m.map(m => { const old = S.swings.find(s => !$('cmpBox').hidden && s.id === $('cmpSel').value)?.m.find(q => q.id === m.id), [a, b, lo, hi] = m.g, at = v => Math.max(0, Math.min(100, (v - a) / (b - a) * 100)); return `<div><span>${m.name}</span><b class="${m.ok ? '' : 'bad'}">${m.value}</b><span class="g" aria-hidden="true"><i style="left:${at(lo)}%;right:${100 - at(hi)}%"></i>${old && m.id !== 'slot' && old.raw != null ? `<s style="left:${at(old.raw)}%"></s>` : ''}<u style="left:${at(m.raw)}%"></u></span><p>${m.note}${old ? ` Earlier: ${esc(old.value)}.` : ''}</p></div>`; }).join('') : '<p class="soft">The four marks are out of order. They should run takeaway, top, halfway down, impact.</p>';
  charts();
}
const record = () => { V.id ??= uid(); return { id: V.id, date: V.date, at: Date.now(), sk: G.pack(V.frames, V.phases, clubs()), view: $('view').value, m: V.m.map(({ id, name, value, raw, ok }) => ({ id, name, value, raw, ok })), grade: V.g ? { score: V.g.score, letter: V.g.letter } : null, slow: V.phases.hit - V.phases.top > 0.6, advice: $('ans').textContent.slice(0, 6000), film: V.film ? hitTime() : null, pair: V.pair }; };
$('vsave').onclick = async () => { if (!V?.m) return say('Fix the four marks first.'); say('Swing saved. The video itself stays on your device.'); await put('swings', record()); };

function context() {
  const r = recent(), s = G.stats(r, S.hand); let t = `Golfer: ${S.hand === 'L' ? 'left' : 'right'} handed, tends to slice, working on dropping the club into the slot on the downswing and closing the face by impact.\n`;
  if (s) { t += `Recent TrackMan averages over ${s.n} shots, positive is right of target: club path ${(s.path * flip()).toFixed(1)}, face angle ${(s.face * flip()).toFixed(1)}, face to path ${(s.f2p * flip()).toFixed(1)}, spread of face to path ${s.f2pSd?.toFixed(1) ?? 'unknown'}.\n`;
    for (const c of [...new Set(r.map(x => x.club))].sort(G.byClub).slice(0, 14)) { const q = G.stats(r.filter(x => x.club === c), S.hand); t += `${c}, ${q.n} shots: path ${(q.path * flip()).toFixed(1)}, face ${(q.face * flip()).toFixed(1)}\n`; } }
  else t += 'No TrackMan data yet.\n';
  { const x = seen(), h = pastLessons().slice(-6); if (x.r) t += `Lesson club ${x.r.club}: ${x.r.title}. ${x.r.checks.map(c => c.n + ' ' + c.v + ', target ' + c.goal).join('; ')}.\n`; if (h.length) t += `Lessons so far, oldest first: ${h.map(p => `${p.date} ${p.club}, ${p.drill}, ${RESULT[p.result]}, ${L.METRIC[p.fault].n} ${p.from} to ${p.to}`).join('; ')}.\n`; const l = active(); if (l?.drill) t += `Current drill: ${l.drill}.\n`; }
  const p = G.pattern(S.swings, S.hand); if (p.n) t += `${p.n} swing videos are paired with their TrackMan shot. ${patternText(p).join(' ')}\n`;
  return t;
}
const STYLE = 'Write to the golfer as "you" in plain text with no markdown, no headings with symbols, no dashes and no bullets. Separate short paragraphs with a blank line. Curve comes from face relative to path, and the ball starts mostly where the face points. Be honest about uncertainty.';
let ctl;
async function claudeInto(out, prompt, opts, btn) {
  btn.disabled = true; out.textContent = 'Thinking...'; ctl = new AbortController();
  try { const r = await sample(prompt, { signal: ctl.signal, onText: ({ text }) => out.textContent = text, ...opts }); out.textContent = r.text + (r.truncated ? '\n\nThe answer was cut short.' : ''); } catch (e) { out.textContent = [e?.text, why(e)].filter(Boolean).join('\n\n'); }
  btn.disabled = false;
}
$('coach').onclick = async () => {
  if (!V?.m || busy) return say('Fix the four marks first.'); busy = true; $('coach').disabled = true; const keep = vid.currentTime, names = [], imgs = [];
  for (const [k, n] of PH.slice(0, limits?.images ? limits.images.maxCount : 0)) {
    await seekTo(V.phases[k]); draw(); const z = Math.min(1, 1100 / Math.max(ov.width, ov.height)), c = document.createElement('canvas'); c.width = ov.width * z; c.height = ov.height * z; const x = c.getContext('2d'); x.drawImage(vid, 0, 0, c.width, c.height); x.drawImage(ov, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .88)); if (b) { imgs.push(b); names.push(n); }
  }
  busy = false; seekTo(keep);
  await claudeInto($('ans'), `You are Gus, an experienced golf swing instructor: warm, plain spoken and direct, speaking as I. Never invent a life story, credentials or past students. You are reviewing one swing.\n${context()}\nFilmed ${$('view').value === 'dtl' ? 'down the line' : 'face on'}. ${imgs.length ? 'Images in order: ' + names.join(', ') + '. White lines are body tracking, yellow is the path of the clubhead (dotted where the app is estimating) with a ring on the clubhead, the white line from the hands to the ring is the shaft (dashed where estimated), blue is the path of the hands, and the pale green wedge is the slot.' : 'No images are available.'}${V.g ? `\nApp grade: ${V.g.score} out of 100.` : ''}${V.pair ? `\nTrackMan measured this exact shot: ${shotText(V.pair.shot)}.` : ''}\nApp readings, which are camera estimates:\n${V.m.map(m => `${m.name}: ${m.value}. ${m.note}`).join('\n')}\n\nIn under 260 words: say what you see that most explains the slice, give the one change to make first and the feel for it, one drill with a rep count, and the TrackMan number that will prove it worked. Do not claim to measure face angle at impact from the images. If the images disagree with the readings or the camera angle is poor, say so. ${STYLE}`, imgs.length ? { images: imgs } : {}, $('coach'));
};

// ---- lessons ----
const L = Lesson, WORK = { path: 'the slot', face: 'the clubface', strike: 'the strike', hook: 'the hook', out: 'swinging too far out', down: 'hitting up on the driver', steep: 'a steep strike', scoop: 'ball first contact', spread: 'consistency', keep: 'holding the pattern' };
const allLessons = () => S.practice.filter(p => p.type === 'lesson').sort((a, b) => a.at - b.at), pastLessons = () => allLessons().filter(p => p.step === 'done'), active = () => allLessons().filter(p => p.step !== 'done').at(-1);
const drillOf = l => L.DRILLS.find(d => d.n === l.drill), lower = c => c === 'Unknown club' ? 'club' : c.toLowerCase();
const clubShots = c => { const out = []; for (const x of [...S.sessions].sort((a, b) => a.date < b.date ? 1 : -1)) { out.push(...x.shots.filter(q => q.club === c).reverse()); if (out.length >= 40) break; } return out.slice(0, 40); };
const clubList = () => { const n = {}; for (const x of S.sessions) for (const q of x.shots) n[q.club] = (n[q.club] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a]); };
function lessonClub() { const l = active(), c = clubList(); if (l) return l.club; if (S.lclub) return S.lclub; const ok = c.filter(x => x !== 'Unknown club' && clubShots(x).length >= 5).map(x => [x, G.stats(clubShots(x), S.hand).f2p]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])); return ok[0]?.[0] || c[0] || '7 Iron'; }
const seen = () => { const l = active(), c = lessonClub(); if (l?.base.length >= 5) return { r: L.read(l.base, S.hand, c), from: `From the ${l.base.length} balls in this lesson's baseline.` }; const q = clubShots(c); return { r: q.length >= 5 ? L.read(q, S.hand, c) : null, from: q.length >= 5 ? `From your last ${q.length} shots with ${c === 'Unknown club' ? 'an unnamed club' : 'your ' + lower(c)}.` : '' }; };
const slim = s => Object.fromEntries(['club', 'path', 'face', 'f2p', 'attack', 'axis', 'carry'].filter(k => s[k] != null).map(k => [k, s[k]]));
const saveLesson = l => put('practice', l);
function lessonTake(shots, l = active()) { if (!l || !['base', 'test'].includes(l.step)) return; const k = l.step, room = 20 - l[k].length; if (room > 0) return saveLesson({ ...l, [k]: [...l[k], ...shots.slice(0, room).map(slim)] }); }
const counts = (l, shot) => { const a = L.kind(l.club), b = L.kind(shot.club); return a === 'any' || b === 'any' || a === b; };
function lessonCue(shot) { const l = active(); if (!l) return null; const d = drillOf(l); return { cue: l.step === 'base' ? 'Just swing. I am only watching.' : d?.feel, note: l.step === 'drill' ? `Lesson: ${l.drill}. These balls are practice and do not count.` : shot && !counts(l, shot) ? `This was not your ${lower(l.club)}, so it does not count toward the lesson.` : `Lesson ${l.step === 'base' ? 'baseline' : 'retest'}: ${l[l.step].length} of 10 balls with your ${lower(l.club)}.` }; }

const slots = a => `<div class="slots">${Array.from({ length: Math.max(10, a.length) }, (_, i) => `<i class="${a[i] ? 'in' : ''}"${a[i] ? ` title="${esc(`Path ${lr(a[i].path)}, face ${lr(a[i].face)}`)}"` : ''}>${i + 1}</i>`).join('')}</div>`;
const talk = t => `<div class="talk"><img class="face" src="gus-face.webp" width="256" height="256" alt="Gus"><p class="say">${t}</p></div>`;
const plain = d => `<dl class="plain"><dt>Do</dt><dd>${d.how}</dd><dt>Feel</dt><dd>${d.feel}</dd><dt>Avoid</dt><dd>${d.miss}</dd></dl>`;
function ways() {
  const ses = [...S.sessions].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 30);
  return `<div class="row"><button class="ghost" data-l="back">Remove last ball</button></div><details open><summary>Add your balls</summary><div class="stackg"><div class="row" style="align-items:end"><label>Club path<input id="lp" inputmode="text" placeholder="4.2 L" style="width:120px"></label><label>Face angle<input id="lf" inputmode="text" placeholder="1.5 R" style="width:120px"></label><button data-l="type">Add ball</button></div>${ses.length ? `<div class="row" style="align-items:end"><label>From a saved session<select id="ls">${ses.map(x => `<option value="${esc(x.id)}">${esc(nice(x.date) + ', ' + x.name + ', ' + x.shots.length)} shots</option>`).join('')}</select></label><label>First shot<input id="la" type="number" min="1" value="1" style="width:92px"></label><label>Last shot<input id="lz" type="number" min="1" value="10" style="width:92px"></label><button data-l="ses">Use these</button></div>` : ''}</div></details>`;
}
let lKey = '';
function lessonBody() {
  const el = $('lbody'), l = active(), past = pastLessons(), last = past.at(-1), club = lessonClub(), done = !l && last && last.id === S.justDone ? last : null, key = JSON.stringify([l, done?.id, club, S.hand, S.sessions.map(x => [x.id, x.shots.length]), past.length, seen().r?.fault]); if (key === lKey) return; lKey = key;
  const st = l ? { base: 0, drill: 1, test: 2 }[l.step] : done ? 3 : -1, head = t => `<h2>${t}</h2><ol class="steps3">${['Baseline', 'Drill', 'Retest'].map((n, i) => `<li class="${i === st ? 'on' : i < st ? 'ok' : ''}"${i === st ? ' aria-current="step"' : ''}>${n}</li>`).join('')}</ol>`, old = l && l.date !== today() ? `<p class="soft small">You started this on ${nice(l.date)}. If your swing or the bay has changed since, start over for a fair test.</p>` : '', over = '<button class="ghost" data-l="over">Start over</button>';
  if (done) { const j = L.judge(done, S.hand), v = L.verdict(done, j, past.filter(p => p.id !== done.id)); el.innerHTML = head(esc(v.title)) + talk(esc(v.text)) + (j.A.length && j.B.length ? `<svg class="chart" id="lchart" style="height:170px" role="img" aria-label="${esc(j.m.n)} for each ball before and after the drill"></svg><p class="soft small">Each dot is one ball, the tall line is the average, and the shaded band is your target.</p>` : '') + '<div class="row"><button class="go" data-l="new">Start another lesson</button></div>'; return lessonChart(); }
  if (!l) { const r = seen().r, p = r && L.pick(r.fault, club, past); el.innerHTML = head(last ? 'Ready for the next lesson?' : 'Your first lesson') + talk(`Hit ten balls the way you normally swing. I pick one thing to fix, you drill it, then ten more balls tell us whether it worked.${r ? ` Going by your last shots I expect we will work on ${WORK[r.fault]}, but the baseline decides.` : ''}${p?.stuck ? ' You have now tried every drill I have for that one. Have an instructor watch you in person, because something I cannot see may be causing it.' : ''}`) + `<div class="row"><button class="go" data-l="start">Start with my ${esc(lower(club))}</button></div>`; return; }
  if (l.step === 'drill') { const d = drillOf(l), r = L.read(l.base, S.hand, l.club), p = L.pick(l.fault, l.club, past); el.innerHTML = head(`Today we work on ${WORK[l.fault]}`) + talk(esc(r.text) + (l.drill === p.drill.n && p.why ? ' ' + esc(p.why) : '')) + `<h3>${d.n}, ${d.b} balls</h3>` + plain(d) + old + `<div class="row"><button class="go" data-l="test">Done, start the retest</button>${L.DRILLS.filter(x => x.f === l.fault).length > 1 ? '<button class="ghost" data-l="other">Different drill</button>' : ''}${over}</div>`; return; }
  const base = l.step === 'base', a = l[l.step], n = a.length, d = drillOf(l);
  el.innerHTML = head(n >= 10 ? 'That is enough to judge' : `Ball ${n + 1} of 10`) + talk(base ? 'Swing the way you always do. Do not fix anything yet, because I need to see your real pattern.' : `Normal swings now, not drill swings. Keep one thought: ${esc(d.feel)}`) + slots(a) + old + `<div class="row"><button class="${n >= 5 ? 'go' : 'ghost'}" data-l="${base ? 'read' : 'judge'}"${n < 5 ? ' disabled' : ''}>${base ? 'What do you see, Gus?' : 'Did it work?'}</button>${over}</div>${n < 10 ? `<p class="soft small">${n < 5 ? 'I need at least five balls, and ten gives a fairer answer.' : 'You can stop here, but ten balls gives a fairer answer.'}</p>` : ''}` + ways();
}
function lessonChart() {
  const el = $('lchart'), l = pastLessons().find(x => x.id === S.justDone); if (!el || !l || !el.clientWidth) return; const j = L.judge(l, S.hand), W = el.clientWidth, H = 170, x0 = 58, all = [...j.A, ...j.B, ...j.goal], lo = Math.min(...all) - 1, hi = Math.max(...all) + 1, X = v => x0 + (v - lo) / (hi - lo) * (W - x0 - 14), st = [1, 2, 5, 10, 20].find(q => (hi - lo) / q <= 7) || 50, t = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) t.push(v); const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  el.innerHTML = `<rect x="${X(j.goal[0])}" y="8" width="${X(j.goal[1]) - X(j.goal[0])}" height="112" fill="var(--good)" fill-opacity=".4"/>` + t.map(v => `<text x="${X(v)}" y="140" text-anchor="middle" font-size="13" fill="var(--soft)">${Math.abs(v)}°</text>`).join('') + `<text x="${x0}" y="163" font-size="13" fill="var(--ink)">${j.m.words[1]}</text><text x="${W - 14}" y="163" text-anchor="end" font-size="13" fill="var(--ink)">${j.m.words[0]}</text>` + [['Before', j.A, 36, 'var(--blue)'], ['After', j.B, 92, 'var(--hot)']].map(([n, a, y, c]) => `<text x="0" y="${y + 5}" font-size="15" font-weight="700" fill="var(--ink)">${n}</text><path d="M${x0} ${y}H${W - 14}" stroke="var(--line)"/><path d="M${X(avg(a))} ${y - 20}V${y + 20}" stroke="var(--ink)" stroke-width="3"/>` + a.map(v => `<circle cx="${X(v)}" cy="${y}" r="6" fill="${c}" stroke="var(--bg)" stroke-width="2"><title>${Math.abs(v).toFixed(1)}° ${j.m.words[v > 0 ? 0 : 1]}</title></circle>`).join('')).join('');
}
$('lbody').onclick = async e => {
  const k = e.target.closest('button')?.dataset.l, l = active(); if (!k) return;
  if (k === 'start') return saveLesson({ id: uid(), type: 'lesson', date: today(), at: Date.now(), club: lessonClub(), step: 'base', base: [], test: [] });
  if (k === 'new') { S.justDone = null; return plan(); } if (!l) return;
  if (k === 'live') location.hash = 'live';
  if (k === 'over') return drop('practice', l.id);
  if (k === 'back') return l[l.step].length ? saveLesson({ ...l, [l.step]: l[l.step].slice(0, -1) }) : say('There are no balls to remove yet.');
  if (k === 'type') { const s = G.clean({ club: l.club, path: $('lp').value, face: $('lf').value }); if (!s) return say('Enter both numbers, such as 4.2 L and 1.5 R.'); await lessonTake([s]); $('lp')?.closest('details')?.setAttribute('open', ''); return $('lp')?.focus(); }
  if (k === 'ses') { const x = S.sessions.find(q => q.id === $('ls').value), a = +$('la').value, z = +$('lz').value; if (!x || !(a >= 1 && z >= a)) return say('Check the first and last shot numbers.'); const cut = x.shots.slice(a - 1, z), got = cut.filter(q => counts(l, q)); if (!got.length) return say(`None of those shots were hit with your ${lower(l.club)}.`); if (got.length < cut.length) say(`Used ${got.length}. The others were a different kind of club.`); return lessonTake(got); }
  if (k === 'read') { const r = L.read(l.base, S.hand, l.club), p = L.pick(r.fault, l.club, pastLessons()); return saveLesson({ ...l, fault: r.fault, drill: p.drill.n, step: 'drill' }); }
  if (k === 'other') return saveLesson({ ...l, drill: L.pick(l.fault, l.club, pastLessons(), l.drill).drill.n });
  if (k === 'test') return saveLesson({ ...l, step: 'test', test: [] });
  if (k === 'judge') { const j = L.judge(l, S.hand); if (!j.result) return say(L.verdict(l, j, []).text); S.justDone = l.id; return saveLesson({ ...l, step: 'done', result: j.result, from: +j.a.toFixed(1), to: +j.b.toFixed(1) }); }
};
const RESULT = { passed: 'Passed', better: 'Better', same: 'No change', worse: 'Worse' };
function plan() {
  const { r, from } = seen(), l = active(), club = lessonClub(), clubs = [...new Set([club, ...clubList(), 'Driver', '7 Iron'])].sort(G.byClub);
  $('phead').textContent = r ? r.title : 'Let’s find out what your swing is doing'; $('psub').textContent = r ? r.text : `I have not seen five shots with your ${lower(club)} yet. Start a lesson and I will work from your own numbers.`; $('pfrom').textContent = from;
  { const p = G.pattern(S.swings, S.hand); if (p.found) $('psub').textContent += ' ' + patternText(p)[0].replace('Your pattern:', 'Your paired videos show a pattern:').replace('An early sign:', 'Your paired videos show an early sign:'); }
  $('lclub').innerHTML = clubs.map(c => `<option${c === club ? ' selected' : ''}>${esc(c)}</option>`).join(''); $('lclub').disabled = !!l;
  $('lchecks').innerHTML = r ? r.checks.map(c => `<div><b>${c.n}</b><b class="${c.ok === false ? 'bad' : ''}">${c.v}</b><p>Target: ${c.goal}${c.ok === true ? '. On target' : c.ok === false ? '. Needs work' : ''}</p></div>`).join('') : '<p class="soft">Your checks show up here after five shots with this club.</p>';
  const d = l?.drill ? drillOf(l) : r ? L.pick(r.fault, club, pastLessons()).drill : { b: 15 }, st = l ? { base: 0, drill: 1, test: 2 }[l.step] : S.justDone ? 3 : 0, tray = [['Baseline', 10, st > 0 ? 10 : l?.base.length || 0], ['Drill', d.b, st > 1 ? d.b : 0], ['Retest', 10, st > 2 ? 10 : l?.test.length || 0]];
  $('ltitle').textContent = `Your lesson, ${20 + d.b} balls`; $('tray').innerHTML = tray.map(([n, b, k]) => `<div><i style="--c:5" aria-hidden="true">${Array.from({ length: b }, (_, i) => `<u class="${i < k ? 'hit' : ''}"></u>`).join('')}</i><span>${n}</span></div>`).join('');
  lessonBody();
  const past = [...S.practice].filter(p => p.type !== 'lesson' || p.step === 'done').sort((a, b) => b.at - a.at).slice(0, 30);
  $('log').innerHTML = past.length ? '<tr><th>Lesson</th><th>Result</th><th></th></tr>' + past.map(p => `<tr><td>${p.type === 'lesson' ? `${esc(p.drill)}<br><span class="soft small">${nice(p.date)}, ${esc(p.club)}</span>` : `${esc(p.name)}<br><span class="soft small">${nice(p.date)}, drill only</span>`}</td><td>${p.type === 'lesson' ? RESULT[p.result] || '' : 'Logged'}</td><td><button class="ghost" data-del="practice/${esc(p.id)}">Delete</button></td></tr>`).join('') : '<tr><td>No lessons yet.</td></tr>';
  if (!$('lib').options.length) { $('lib').innerHTML = Object.entries(WORK).map(([k, n]) => `<option value="${k}">${n[0].toUpperCase() + n.slice(1)}</option>`).join(''); } library();
}
function library() { $('drills').innerHTML = L.DRILLS.filter(d => d.f === $('lib').value).map(d => `<div class="lib"><h3>${d.n}</h3>${plain(d)}</div>`).join(''); }
$('lib').onchange = library; $('lclub').onchange = () => { S.lclub = $('lclub').value; plan(); };
const rl = new ResizeObserver(lessonChart); rl.observe($('lbody'));
$('ask').onclick = async () => { const q = $('q').value.trim(); if (!q) return $('q').focus(); $('stop').hidden = false; const l = [...S.swings].sort((a, b) => a.date < b.date ? 1 : -1)[0];
  await claudeInto($('qa'), `You are Gus, an experienced golf swing instructor: warm, plain spoken and direct, speaking as I. Never invent a life story, credentials or past students.\n${context()}${l ? 'Latest video readings: ' + l.m.map(m => m.name + ' ' + m.value).join('; ') + '\n' : ''}\nQuestion: ${q}\n\nAnswer in under 220 words, starting with the answer. ${STYLE}`, { cache: false }, $('ask')); $('stop').hidden = true; };
$('stop').onclick = () => ctl?.abort();

function swings() { compare(); pairing(); pairList(); patterns(); const gs = S.swings.filter(s => s.grade && s.view === 'dtl').sort((a, b) => (b.at || 0) - (a.at || 0)), dg = gs.length > 1 ? gs[0].grade.score - gs[1].grade.score : 0; $('gtrend').textContent = gs.length > 1 ? `Your latest swing from behind scored ${gs[0].grade.score}, ${dg ? Math.abs(dg) + (dg > 0 ? ' points higher' : ' points lower') + ' than' : 'the same as'} the one before.` : ''; $('vhist').hidden = !S.swings.length; $('swings').innerHTML = '<tr><th>Swing</th><th>Gus’s grade</th><th>TrackMan shot</th><th></th></tr>' + [...S.swings].sort((a, b) => a.date < b.date ? 1 : -1).map(s => { const v = k => esc(s.m.find(m => m.id === k)?.value ?? 'Not read'); return `<tr><td>${nice(s.date)}<br><span class="soft small">${s.view === 'dtl' ? 'Down the line, ' + v('slot').toLowerCase() : 'Face on'}</span></td><td>${s.grade ? `<b>${esc(s.grade.letter)}</b> ${esc(s.grade.score)}` : 'None'}</td><td>${s.pair ? `<button class="ghost" data-pair="${esc(s.id)}">${esc(G.shape(s.pair.shot.path * flip(), s.pair.shot.face * flip()))} ${Math.abs(s.pair.shot.face - s.pair.shot.path).toFixed(1)}°</button>` : `<button class="ghost" data-pair="${esc(s.id)}">Pair</button>`}</td><td><button class="ghost" data-del="swings/${esc(s.id)}">Delete</button></td></tr>`; }).join(''); }
document.addEventListener('click', e => { const d = e.target.dataset?.del; if (d) { const [c, i] = d.split('/'); drop(c, i); } });
function render() { $('hand').value = S.hand; $('gate')?._tee?.(); drawLive(); numbers(); plan(); swings(); }
function route() { const t = ['numbers', 'video', 'plan'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'numbers'; for (const k of ['numbers', 'live', 'video', 'plan']) $('v-' + k).hidden = k !== t; document.querySelectorAll('nav a').forEach(a => a.hash === '#' + t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); vid.pause(); if (t !== 'video') fixStop(); if (t !== 'live') stopLive(); render(); scrollTo(0, 0); }
addEventListener('hashchange', route); $('sp').oninput = $('sf').oninput = () => impact(); $('swing').onclick = hitShot; $('reset').onclick = () => setSliders(avg.path * flip(), avg.face * flip()); $('fs').onchange = $('fc').onchange = numbers;
const ro = new ResizeObserver(() => { if (avg && !$('v-numbers').hidden) { scatter(chosen()); trend(); } }); ro.observe($('scatter'));
const rh = new ResizeObserver(() => { if (!$('v-numbers').hidden) impact(); if (!$('v-live').hidden) drawLive(); }); rh.observe($('hole')); rh.observe($('lImpact'));
const rc = new ResizeObserver(() => { if (V?.cv && !$("v-video").hidden) charts(); if (!$('v-video').hidden) patterns(); }); rc.observe($('patBox')); rc.observe($("deep"));
const FIELDS = ['paste', 'o-club', 'o-carry', 'o-path', 'o-face', 'q', 'r-name', 'r-date'];
window.claude?.hot?.snapshot?.(() => ({ draft: S.draft, f: FIELDS.map(i => $(i).value) }));
const start = d => { d?.f?.forEach((v, i) => { if (v) $(FIELDS[i]).value = v; }); if (d?.draft) { S.draft = d.draft; drawReview(); } };
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
drawLive(); route();

// ---- opening shot ----
if (document.documentElement.classList.contains('gated')) {
  const gate = $('gate'), svg = $('teeOff'), rest = [...document.querySelectorAll('header,main')], still = matchMedia('(prefers-reduced-motion:reduce)').matches; let state = 0;
  const tee = () => { if (state) return; gate.querySelector('.by').classList.toggle('lefty', flip() < 0); const p = -5 * flip(), f = flip(); Scene.draw(svg, p, f, ''); svg.querySelector('.shot').querySelectorAll('.tr,ellipse:first-of-type,path,text').forEach(e => e.remove()); };
  const rg = new ResizeObserver(tee); rg.observe(svg); tee(); rest.forEach(e => e.inert = true); $('enter').focus({ preventScroll: true });
  const open = b => { if (state === 2) return; state = 2; rg.disconnect(); try { sessionStorage.setItem('teed', '1'); } catch (e) {} if (b) gate.style.transformOrigin = `${b[0]}px ${b[1]}px`; gate.classList.add('open'); rest.forEach(e => e.inert = false); setTimeout(() => { document.documentElement.classList.remove('gated'); gate.remove(); }, still ? 320 : 780); };
  gate.onclick = async () => { if (state) return open(); state = 1; gate.classList.add('fly'); for (let i = 0; !loaded && i < 12; i++) await new Promise(r => setTimeout(r, 100)); if (state !== 1) return; if (still) return open();
    const a = G.stats(S.sessions.flatMap(s => s.shots), S.hand), p = (a ? a.path : -5) * flip(), f = (a ? a.face : 1) * flip(), b = await Scene.fly(svg, p, f, G.shape(p * flip(), f * flip())); await new Promise(r => setTimeout(r, 650)); open(b); };
  gate._tee = tee;
}

const aiOff = () => { $('lGo').hidden = $('lPicWrap').hidden = $('lHelp').hidden = true; $('lState').textContent = 'Live reading needs Claude, which is not available in this view.'; for (const i of ['shotpic', 'picnote', 'coach', 'cnote', 'ask']) $(i).hidden = true; $('q').closest('.stackg').hidden = true; };
(async () => {
  if (window.claude?.use) claude.use('tts').then(t => { speaker = t; $('lSayWrap').hidden = !t; }).catch(() => {});
  if (!window.claude?.use) aiOff(); else claude.use('sample').then(async s => { sample = s; if (!s) return aiOff(); limits = await s.limits().catch(() => null); if (!limits?.images) { $('shotpic').hidden = $('picnote').hidden = $('lGo').hidden = $('lPicWrap').hidden = true; $('lState').textContent = 'This view cannot send pictures to Claude.'; } }).catch(aiOff);
  try {
    db = store(); if (!db) { loaded = true; return say('Saving is not available in this view. You can still look around.'); }
    const slow = setTimeout(() => say('Your saved sessions are taking a while to load.'), 10000);
    const [a, b, c, d, y] = await Promise.all([...['sessions', 'swings', 'practice'].map(n => db.collection(n).get()), db.doc('settings/me').get(), db.doc('settings/sync').get()]); clearTimeout(slow);
    const merge = (k, q) => { const got = q.docs.map(x => ({ ...x.data() })), ids = new Set(got.map(x => x.id)); S[k] = [...got, ...S[k].filter(x => !ids.has(x.id))]; };
    merge('sessions', a); for (const l of S.sessions) if (l.live) for (const x of l.shots) if (x.at) S_times.push({ date: l.date, path: x.path, face: x.face, at: x.at }); S.sessions = S.sessions.filter(x => !x.replacedBy); merge('swings', b); merge('practice', c); if (d.exists && d.data().hand) S.hand = d.data().hand; S.synced = y.exists ? y.data().at : null; loaded = true; render(); reconcile(); resumeLive();
  } catch (e) { say('Your saved sessions could not be loaded. Reload to try again.'); }
})();
}
