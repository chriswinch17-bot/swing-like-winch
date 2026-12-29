// Gus's lessons: read the numbers for one club, pick one fault, one drill, then test whether it worked. No page access, so it runs in Node.
const Lesson = (G => {
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const kind = c => { const s = String(c || '').toLowerCase(); return /driver|^1 ?w/.test(s) ? 'driver' : /wedge|^[pslga]w$|^\d\d ?(°|deg)/.test(s) ? 'wedge' : /hyb|rescue|^\d ?h/.test(s) ? 'hybrid' : /wood|^\d ?w/.test(s) ? 'wood' : /iron|^\d ?i/.test(s) ? 'iron' : 'any'; };
  // Working targets. A driver has less loft, so the same face to path bends the ball more. sl is a typical spin loft, used only to estimate spin axis.
  const AIM = { driver: { f2p: 2, attack: [-1, 6], sl: 14 }, wood: { f2p: 2, attack: [-5, 1], sl: 17 }, hybrid: { f2p: 2.5, attack: [-6, 0], sl: 21 }, iron: { f2p: 3, attack: [-7, -1], sl: 27 }, wedge: { f2p: 4, attack: [-10, -2], sl: 38 }, any: { f2p: 2.5, attack: null, sl: 25 } };
  // Spin axis beyond what face to path explains. On clubs with a deep head that points to an off center strike: plus is the heel.
  const extra = (s, k, f) => s.axis == null ? null : s.axis * f - Math.atan2((s.face - s.path) * f, AIM[k].sl) * 180 / Math.PI;
  function facts(shots, hand, club) {
    const f = hand === 'L' ? -1 : 1, k = kind(club), s = G.stats(shots, hand); if (!s) return null;
    const x = ['driver', 'wood', 'hybrid'].includes(k) ? shots.map(q => extra(q, k, f)).filter(v => v != null) : [], at = shots.map(q => q.attack).filter(v => v != null), sx = sd(x);
    return { ...s, kind: k, heel: x.length >= 5 ? mean(x) : null, heelSure: x.length >= 5 && Math.abs(mean(x)) > 2 * sx / Math.sqrt(x.length), attack: at.length >= 4 ? mean(at) : null };
  }
  function read(shots, hand, club) {
    const s = facts(shots, hand, club); if (!s) return null; const a = AIM[s.kind], n = club && club !== 'Unknown club' ? `your ${club.toLowerCase()}` : 'this club', heel = s.heel != null && s.heelSure && s.heel > 6, curve = Math.atan2(s.f2p, a.sl) * 180 / Math.PI;
    let fault, title, text; const set = (f, t, x) => { fault = f; title = t; text = x; };
    if (heel && s.f2p > -a.f2p && (s.f2p <= a.f2p || s.heel > curve)) set('strike', 'Check where you are hitting it on the face', `The ball is spinning more to the slice side than your path and face explain with ${n}. That usually means contact toward the heel. It is a suspicion until we see the mark on the club.`);
    else if (s.f2p > a.f2p) { const d = G.diagnose({ ...s, f2p: Math.max(2.1, s.f2p) }); set(d.focus === 'path' ? 'path' : 'face', d.title, d.text); }
    else if (s.f2p < -a.f2p) set('hook', 'The face is closing too much', 'The curve has flipped to the hook side. We ease off the closing feel before it becomes the new problem.');
    else if (s.path < -4) set('path', 'Little curve, but still swinging across it', 'Face and path match, so these fly as pulls more than slices. We work on the slot and let the face follow.');
    else if (s.path > 6) set('out', 'Now you are swinging too far out to the side', 'You have overcooked the slot feel. Bring the path back toward the target and it will be easier to repeat.');
    else if (s.attack != null && a.attack && (s.attack < a.attack[0] || s.attack > a.attack[1])) s.attack < a.attack[0] ? set(s.kind === 'driver' ? 'down' : 'steep', s.kind === 'driver' ? 'You are hitting down on the driver' : 'You are chopping down too steeply', s.kind === 'driver' ? 'Path and face are playable. Hitting down adds spin and costs you distance, so the next gain is a level or upward strike.' : 'Path and face are playable. The strike is too steep, which makes contact hard to repeat.') : set('scoop', 'You are helping the ball into the air', 'Path and face are playable. The club is coming up too soon, so we get you hitting the ball first and the turf after.');
    else if (s.f2pSd > 3.5) set('spread', 'Good average, wide spread', 'The average is where we want it, but single shots vary a lot. We slow down and tighten the pattern.');
    else set('keep', 'This is a pattern you can play with', 'Path, face and curve are all in range. Now we make it hold up when the club and the target change.');
    return { ...s, club, fault, title, text, checks: checks(s) };
  }
  function checks(s) {
    const a = AIM[s.kind], z = (v, w, t) => Math.abs(v) < 0.05 ? '0°' : `${Math.abs(v).toFixed(1)}° ${v > 0 ? w : t}`;
    return [
      { n: 'Club path', v: z(s.path, 'in to out', 'out to in'), goal: '2° out to in through 3° in to out', ok: G.within(s.path, G.GOAL.path) },
      { n: 'Face to path', v: z(s.f2p, 'open', 'closed'), goal: `within ${a.f2p}°`, ok: Math.abs(s.f2p) <= a.f2p },
      ['driver', 'wood', 'hybrid'].includes(s.kind) ? { n: 'Strike', v: s.heel == null ? 'Not enough spin axis readings' : !s.heelSure || Math.abs(s.heel) <= 6 ? 'No sign of a miss' : s.heel > 0 ? 'Looks heel side' : 'Looks toe side', goal: 'estimated from spin axis', ok: s.heel == null ? null : !(s.heelSure && Math.abs(s.heel) > 6) } : null,
      a.attack ? { n: 'Attack angle', v: s.attack == null ? 'Not in these shots' : z(s.attack, 'up', 'down'), goal: s.kind === 'driver' ? '1° down through 6° up' : `${-a.attack[0]}° down through ${a.attack[1] > 0 ? a.attack[1] + '° up' : a.attack[1] ? -a.attack[1] + '° down' : 'level'}`, ok: s.attack == null ? null : G.within(s.attack, a.attack) } : null,
      { n: 'Spread', v: s.f2pSd == null ? 'One shot only' : `${s.f2pSd.toFixed(1)}°`, goal: 'under 3.5° shot to shot', ok: s.f2pSd == null ? null : s.f2pSd <= 3.5 }].filter(Boolean);
  }
  // feel is the one swing thought used at the bay, miss is what usually goes wrong.
  const DRILLS = [
    { f: 'path', n: 'Pump and go', b: 15, feel: 'Hands drop first, back stays turned.', how: 'Swing to the top. Lower your arms halfway while your back stays turned to the target, return to the top, and do it again. On the third, hit the ball at half speed.', miss: 'Spinning the shoulders open on the third pump. Pause at the top if that happens.' },
    { f: 'path', n: 'Headcover outside the ball', b: 15, feel: 'Miss the headcover on the way down.', how: 'Lay a soft headcover just outside and slightly behind the ball. Hit half shots without touching it. An over the top move will clip it.', miss: 'Setting it so close that you swing around it. Leave a clubhead of room.' },
    { f: 'path', n: 'Closed stance drop', b: 15, feel: 'Handle falls, then turn.', how: 'Pull your trail foot back about half a foot and keep your shoulders in line with your feet. Hit smooth three quarter shots and feel the handle fall before you turn.', miss: 'Letting the shoulders drift open at setup, which puts the old path straight back.' },
    { f: 'face', n: 'Grip check, then fifteen', b: 15, feel: 'Two to three knuckles showing.', how: 'Set your lead hand so you can see two to three knuckles, with your trail palm more under than on top. Regrip for every ball and change nothing else.', miss: 'Turning the hands and the clubface together. Square the face first, then take the grip.' },
    { f: 'face', n: 'Bowed wrist half swings', b: 15, feel: 'Rev the motorcycle early.', how: 'From the top, feel your lead wrist flex as if revving a motorcycle. Hit waist high to waist high shots and hold the finish. The face should look at the ground more than the sky.', miss: 'Saving it for impact. It has to happen on the way down or it is too late.' },
    { f: 'face', n: 'Split hand swings', b: 15, feel: 'Trail hand turns over the lead.', how: 'Leave a two inch gap between your hands. Make slow half swings and feel the trail hand turn over the lead through the ball. Tap shots only.', miss: 'Swinging hard. This one is slow or it does nothing.' },
    { f: 'strike', n: 'Foot spray check', b: 12, feel: 'Brush the turf under the middle of the face.', how: 'Dust the clubface with foot powder spray and hit four balls. Look where the marks are. If they sit toward the heel, stand a touch farther away, keep your weight off your toes, and hit eight more.', miss: 'Guessing. If the marks are in the center, tell me and we go back to path and face.' },
    { f: 'strike', n: 'Tee gate', b: 15, feel: 'Swing through the gate.', how: 'Push one tee into the turf just outside the toe and one just inside the heel. Hit half shots through the gap without touching either.', miss: 'Moving toward the ball on the way down, which hits the outside tee.' },
    { f: 'strike', n: 'Start off the toe', b: 15, feel: 'Hips stay back, arms have room.', how: 'Set up with the ball opposite the toe, then swing and find the center. You can only do it by keeping your hips back.', miss: 'Reaching with the arms rather than making room with the hips.' },
    { f: 'hook', n: 'Hold the face off', b: 15, feel: 'Quiet hands through the ball.', how: 'Hit waist high to waist high shots and finish with the clubface looking at the target rather than the ground. Let your chest keep turning.', miss: 'Stopping the body, which makes the hands flip.' },
    { f: 'hook', n: 'Neutral grip reset', b: 15, feel: 'Two knuckles, no more.', how: 'Set your lead hand so you see two knuckles and your trail palm faces the target. Regrip for every ball.', miss: 'Creeping back to the stronger grip after a few balls. Check every one.' },
    { f: 'out', n: 'Two stick lane', b: 15, feel: 'Swing down the lane.', how: 'Lay two alignment sticks on the ground pointing at the target, a clubhead and a half apart, with the ball between them. Make half swings that send the clubhead down the lane.', miss: 'Aiming the sticks right of the target. Check them from behind.' },
    { f: 'out', n: 'Chest to target', b: 15, feel: 'Belt buckle finishes at the target.', how: 'Hit three quarter shots and hold the finish with your chest and belt buckle facing the target. The turn brings the path back.', miss: 'Turning from the top. Drop first, then turn.' },
    { f: 'down', n: 'Tee it high, tilt away', b: 15, feel: 'Lead shoulder higher than the trail one.', how: 'Tee the ball so half of it sits above the driver. Play it off your lead heel and set your lead shoulder a little higher than your trail shoulder. Hold that tilt through impact.', miss: 'Letting the shoulders open when the ball moves forward. That brings the slice path back.' },
    { f: 'down', n: 'Clear the headcover', b: 15, feel: 'Miss the headcover after the ball.', how: 'Lay a soft headcover flat about a foot in front of the ball. Sweep the ball off a high tee and pass over the headcover.', miss: 'Leaning back to lift it. Keep turning.' },
    { f: 'steep', n: 'Sweep the grass', b: 15, feel: 'Brush, do not dig.', how: 'Put the ball on a low tee and clip it off with half swings, leaving no divot. Let your arms fall before you turn.', miss: 'Picking it up with the arms. Keep the chest moving.' },
    { f: 'scoop', n: 'Towel behind the ball', b: 15, feel: 'Ball first, then turf.', how: 'Lay a small towel a grip length behind the ball. Hit half shots and miss the towel.', miss: 'Hanging on the trail foot. Finish with your weight on the lead side.' },
    { f: 'scoop', n: 'Lead side strikes', b: 15, feel: 'Weight stays on the lead foot.', how: 'Start with most of your weight on your lead foot and keep it there. Hit waist high shots with the handle just ahead of the clubhead.', miss: 'Swaying back to get power. These are short, quiet shots.' },
    { f: 'spread', n: 'Three speed ladder', b: 15, feel: 'Same shape at every speed.', how: 'Hit five balls at half speed, five at three quarters and five at full. Move up only when all five hold their shape.', miss: 'Racing to full speed. The first five are the lesson.' },
    { f: 'keep', n: 'Alternate fade and draw', b: 15, feel: 'Change the shape on purpose.', how: 'Swap shapes every ball with the same setup. This teaches you what moves the face and what moves the path.', miss: 'Changing your aim to fake the curve.' },
    { f: 'keep', n: 'Three club shuffle', b: 15, feel: 'Full routine, every ball.', how: 'Hit a wedge, a 7 iron and your driver in turn, with a new target each time.', miss: 'Rushing. Step away and start over between balls.' }];
  // Same drill while it is working, another once it is not, and say so when they have all been tried.
  function pick(fault, club, past, not) {
    const list = DRILLS.filter(d => d.f === fault), k = kind(club), mine = past.filter(l => l.fault === fault && l.result && kind(l.club) === k).sort((a, b) => a.at - b.at), last = mine.at(-1);
    if (last && ['passed', 'better'].includes(last.result) && last.drill !== not) { const d = list.find(x => x.n === last.drill); if (d) return { drill: d, why: last.result === 'passed' ? 'It worked last time, so we find out whether it holds.' : 'It was working last time, so we stay with it.', stuck: false }; }
    const failed = new Set(mine.filter(l => ['same', 'worse'].includes(l.result)).slice(-list.length).map(l => l.drill)), open = list.filter(d => !failed.has(d.n) && d.n !== not), stuck = !!list.length && list.every(d => failed.has(d.n));
    const oldest = list.filter(d => d.n !== not); return { drill: open[0] || oldest[0] || list[0], why: failed.size && !stuck ? `${last && !['passed', 'better'].includes(last.result) ? last.drill : 'The last one'} did not move your number, so we try a different way in.` : '', stuck };
  }
  const METRIC = {
    path: { n: 'Club path', get: (s, f) => s.path * f, goal: () => [-2, 3], words: ['in to out', 'out to in'] }, out: { n: 'Club path', get: (s, f) => s.path * f, goal: () => [-2, 4], words: ['in to out', 'out to in'] },
    face: { n: 'Face to path', get: (s, f) => (s.face - s.path) * f, goal: k => [-AIM[k].f2p, AIM[k].f2p], words: ['open', 'closed'] },
    strike: { n: 'Spin axis beyond path and face', get: (s, f, k) => extra(s, k, f), goal: () => [-6, 4], words: ['heel side', 'toe side'] },
    down: { n: 'Attack angle', get: s => s.attack ?? null, goal: k => AIM[k].attack || [-7, 0], words: ['up', 'down'] } };
  METRIC.hook = METRIC.spread = METRIC.keep = METRIC.face; METRIC.steep = METRIC.scoop = METRIC.down;
  const values = (shots, l, hand) => { const m = METRIC[l.fault], f = hand === 'L' ? -1 : 1, k = kind(l.club); return shots.map(s => m.get(s, f, k)).filter(v => v != null && Number.isFinite(v)); };
  const off = (v, [a, b]) => v < a ? a - v : v > b ? v - b : 0;
  // Did it work? A change has to be big enough to matter and bigger than ordinary shot to shot scatter.
  function judge(l, hand) {
    const m = METRIC[l.fault], k = kind(l.club), goal = m.goal(k), A = values(l.base, l, hand), B = values(l.test, l, hand); if (A.length < 5 || B.length < 5) return { result: null, m, goal, A, B };
    const a = mean(A), b = mean(B), sa = sd(A), sb = sd(B); let result;
    if (l.fault === 'spread' || l.fault === 'keep') { const inn = !off(b, goal); result = inn && sb <= 3 ? 'passed' : sa - sb >= 1 && inn ? 'better' : off(b, goal) - off(a, goal) >= 1.5 || sb - sa >= 1.5 ? 'worse' : 'same'; }
    else { const gain = off(a, goal) - off(b, goal), noise = Math.sqrt(sa * sa / A.length + sb * sb / B.length), real = Math.abs(a - b) >= 1.7 * noise; result = !off(b, goal) && (off(a, goal) ? real || gain >= 1.5 : true) ? 'passed' : gain >= 1 && real ? 'better' : gain <= -1 && real ? 'worse' : 'same'; }
    const x = facts(l.base, hand, l.club), y = facts(l.test, hand, l.club), side = l.fault === 'path' && ['passed', 'better'].includes(result) && y.f2p > x.f2p + 1 ? 'face' : ['face', 'strike'].includes(l.fault) && y.path < x.path - 2 ? 'path' : null;
    return { result, m, goal, A, B, a, b, sa, sb, side };
  }
  const holds = (l, past) => past.filter(p => p.fault === l.fault && p.result === 'passed' && kind(p.club) === kind(l.club) && p.date !== l.date).length;
  function verdict(l, j, past) {
    if (!j.result) return { title: 'I need at least five balls I can read', text: j.m === METRIC.strike ? 'This test uses spin axis, so the retest has to come from TrackMan or the live camera with Spin Axis showing.' : j.m === METRIC.down ? 'This test uses attack angle, so the retest has to come from TrackMan or the live camera with Attack Angle showing.' : 'Add more shots and I will tell you whether it worked.' };
    const w = v => Math.abs(v) < 0.05 ? '0°' : `${Math.abs(v).toFixed(1)}° ${j.m.words[v > 0 ? 0 : 1]}`, sp = l.fault === 'spread' || l.fault === 'keep', move = sp ? `Your spread went from ${j.sa.toFixed(1)}° to ${j.sb.toFixed(1)}°.` : `${j.m.n} went from ${w(j.a)} to ${w(j.b)}.`;
    const extra = j.side === 'face' ? ' The face has not caught up with the new path yet, so expect some push slices. That is progress, and the face is next.' : j.side === 'path' ? ' Watch your path though, it moved more across the ball while you worked on this.' : '';
    const T = { passed: holds(l, past) ? ['That is holding up', 'You have now passed this on more than one day, so I will move on when your next baseline says so.'] : ['That worked', 'One good test can be luck. Pass it again on another day and I will believe it.'], better: ['Better, not there yet', 'The change is bigger than your normal scatter, so stay with this drill next time.'], same: ['No real change yet', 'The difference is within your normal scatter. Next lesson I will give you a different drill for the same fault.'], worse: ['That one is not for you', 'The number moved the wrong way. We drop this drill and come at it differently next time.'] }[j.result];
    return { title: T[0], text: `${move} ${T[1]}${extra}` };
  }
  return { kind, AIM, facts, read, DRILLS, pick, METRIC, values, judge, verdict };
})(typeof Golf === 'undefined' ? require('./golf.js') : Golf);
if (typeof module !== 'undefined') module.exports = Lesson;
