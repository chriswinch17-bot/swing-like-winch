// The golf hole behind the numbers, with the shot drawn the way television traces it. Seen from behind the ball.
const Scene = (() => {
  const n = v => v.toFixed(1), lit = '#ff6a3d';
  function ground(W, H, cx, hz, F) {
    const P = (X, d, Y = 0) => [cx + F * X / (d + 5), hz - F * (Y - 2) / (d + 5)], poly = (l, fill, more = '') => `<path d="M${l.map(p => p.map(n).join(' ')).join('L')}Z" fill="${fill}" ${more}/>`;
    const edge = (d, s) => s * (15 + 3 * Math.sin(d / 21)) + 5 * Math.sin(d / 48), ds = [-3, 0, 3, 7, 12, 19, 28, 40, 56, 78, 106, 142]; let o = '';
    // rough, then the mown fairway in alternating bands
    o += `<rect y="${n(hz)}" width="${W}" height="${n(H - hz)}" fill="url(#gr)"/>`;
    const strip = (a, b) => { const L = [], R = []; for (let i = 0; i <= 5; i++) { const d = a + (b - a) * i / 5; L.push(P(edge(d, -1), d)); R.unshift(P(edge(d, 1), d)); } return [...L, ...R]; };
    ds.slice(1).forEach((d, i) => o += poly(strip(ds[i], d), i % 2 ? '#2f8f57' : '#3a9f63'));
    const g = P(0, 150), gw = F * 15 / 155; o += `<ellipse cx="${n(cx)}" cy="${n(g[1])}" rx="${n(gw)}" ry="${n(gw * .17 + 2)}" fill="#7fd08f"/>`;
    for (const [X, d, w] of [[-21, 118, 6], [19, 132, 5]]) { const b = P(X, d), r = F * w / (d + 5); o += `<ellipse cx="${n(b[0])}" cy="${n(b[1])}" rx="${n(r)}" ry="${n(r * .22 + 1.5)}" fill="#f3e3bd"/><ellipse cx="${n(b[0])}" cy="${n(b[1] - r * .06 - .5)}" rx="${n(r)}" ry="${n(r * .14 + 1)}" fill="#d9bf8a"/>`; }
    return { o, P };
  }
  function trees(W, hz, u, seed, y, size, a, b, gap) { // one layer: body, shade on the left, light on the right
    let s = seed, r = () => (s = (s * 16807) % 2147483647) / 2147483647, base = '', shade = '', light = ''; for (let x = -size; x < W + size; x += size * (.7 + r() * .5)) { const mid = gap ? Math.abs(x - gap[0]) / gap[1] : 9; if (mid < 1) { r(); continue; } const h = size * (.8 + r() * .7) * Math.min(1.5, .5 + mid * .35), w = size * (.55 + r() * .25), t = y - h; base += `M${n(x - w)} ${n(y + 2)}C${n(x - w * 1.3)} ${n(y - h * .5)} ${n(x - w * .7)} ${n(t)} ${n(x)} ${n(t)}S${n(x + w * 1.3)} ${n(y - h * .5)} ${n(x + w)} ${n(y + 2)}Z`; light += `M${n(x + w * .1)} ${n(t + h * .1)}C${n(x + w * .8)} ${n(t + h * .12)} ${n(x + w * 1.05)} ${n(y - h * .5)} ${n(x + w * .85)} ${n(y - h * .22)}C${n(x + w * .7)} ${n(y - h * .5)} ${n(x + w * .5)} ${n(t + h * .3)} ${n(x + w * .1)} ${n(t + h * .1)}Z`; }
    return `<path d="${base}" fill="${a}"/><path d="${light}" fill="${b}"/>`;
  }
  function back(el, W, H, cx, hz, F) {
    const u = F / 516, g = ground(W, H, cx, hz, F), sx = W * .93, cloud = (x, y, s) => `<path transform="translate(${n(x)} ${n(y)}) scale(${s})" d="M0 0C6-14 26-16 34-6 42-26 74-26 82-8 96-18 120-10 122 0Z" fill="#ffe2c4" fill-opacity=".55"/>`;
    const flag = g.P(0, 150), fh = 54 * u + 8;
    el.innerHTML = `<defs><linearGradient id="sk" x2="0" y2="1"><stop stop-color="#0b3a4a"/><stop offset=".55" stop-color="#2f7f86"/><stop offset="1" stop-color="#ffcf9a"/></linearGradient><linearGradient id="gr" x2="0" y2="1"><stop stop-color="#23764a"/><stop offset="1" stop-color="#0d3f2b"/></linearGradient><radialGradient id="su"><stop stop-color="#fff3d6"/><stop offset=".22" stop-color="#ffe0a6" stop-opacity=".9"/><stop offset="1" stop-color="#ffc27a" stop-opacity="0"/></radialGradient><linearGradient id="fg" x2="0" y2="1"><stop stop-color="#062a1e" stop-opacity="0"/><stop offset="1" stop-color="#062a1e" stop-opacity=".75"/></linearGradient></defs>
    <rect width="${W}" height="${n(hz + 2)}" fill="url(#sk)"/><circle cx="${n(sx)}" cy="${n(hz - 26 * u)}" r="${n(190 * u)}" fill="url(#su)"/>${cloud(W * .7, hz * .42, u * 1.1)}${cloud(W * .36, hz * .74, u * .8)}
    <path d="M0 ${n(hz - 40 * u)}C${n(W * .16)} ${n(hz - 92 * u)} ${n(W * .3)} ${n(hz - 30 * u)} ${n(W * .46)} ${n(hz - 50 * u)}S${n(W * .8)} ${n(hz - 84 * u)} ${W} ${n(hz - 34 * u)}V${n(hz + 2)}H0Z" fill="#4b8d86"/>
    ${trees(W, hz, u, 11, hz + 1, 30 * u, '#2a6b5a', '#5a9a72', null)}${g.o}
    ${trees(W, hz, u, 29, hz + 15 * u, 62 * u, '#13503a', '#3f8a55', [cx, 150 * u])}${trees(W, hz, u, 5, hz + 46 * u, 128 * u, '#0a3a2a', '#256b45', [cx, 350 * u])}
    <rect y="${n(H * .72)}" width="${W}" height="${n(H * .28 + 1)}" fill="url(#fg)"/>
    <path d="M${n(flag[0])} ${n(flag[1])}V${n(flag[1] - fh)}" stroke="#fff" stroke-width="2.5"/><path d="M${n(flag[0])} ${n(flag[1] - fh)}l${n(26 * u + 4)} ${n(8 * u + 1)}l${n(-26 * u - 4)} ${n(8 * u + 1)}Z" fill="#fff"/><g class="shot"></g>`;
    return g.P;
  }
  // p and f are true degrees, right is plus. name is the shape to print by the landing spot.
  function draw(el, p, f, name, play) {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; const mid = el.id === 'teeOff', wide = mid || innerWidth > 1060, low = el.parentNode.querySelector('.desk,#dotBox'), ball = (low?.offsetHeight ? low.offsetTop : H) - 44, cx = W * (mid ? .5 : wide ? .79 : W > 600 ? .56 : .66), F = mid ? H * .72 : wide ? H * .86 : 330, hz = mid ? H * .52 : wide ? H * .55 : ball - F * .4, key = [W, H, Math.round(hz)].join();
    if (el._k !== key) { el.setAttribute('viewBox', `0 0 ${W} ${H}`); el._P = back(el, W, H, cx, hz, F); el._k = key; }
    const P = el._P, d0 = f - p, dir = (.8 * f + .2 * p) * 1.5, tan = Math.tan(dir * Math.PI / 180), pts = [], shade = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60, d = 148 * t, X = tan * d + d0 * 4.6 * t ** 2.3, Y = 118 * t * (1 - t) ** 1.15 + .12; pts.push(P(X, d, Y)); shade.push(P(X, d, .05)); }
    const path = l => 'M' + l.map(q => n(q[0]) + ' ' + n(q[1])).join('L'), e = pts.at(-1), b = P(0, 0, .1), off = e[0] < 40 || e[0] > W - 40, lx = Math.max(64, Math.min(W - 64, e[0])), g = el.querySelector('.shot');
    g.innerHTML = `<path d="${path(shade)}" fill="none" stroke="#04241a" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/><path d="M${n(b[0])} ${n(b[1])}L${n(P(0, 148)[0])} ${n(P(0, 148)[1])}" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-dasharray="3 9"/>
    <path d="${path(pts)}" pathLength="1" class="tr${play ? ' play' : ''}" fill="none" stroke="${lit}" stroke-opacity=".35" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="${path(pts)}" pathLength="1" class="tr${play ? ' play' : ''}" fill="none" stroke="${lit}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${off ? '' : `<ellipse cx="${n(e[0])}" cy="${n(e[1])}" rx="13" ry="5" fill="none" stroke="#fff" stroke-width="2.5"/>`}<ellipse cx="${n(b[0])}" cy="${n(b[1] + 11)}" rx="15" ry="5" fill="#04241a" fill-opacity=".5"/><circle cx="${n(b[0])}" cy="${n(b[1])}" r="12" fill="#dfe7e2"/><circle cx="${n(b[0] + 2.5)}" cy="${n(b[1] - 2.5)}" r="8.5" fill="#fff"/>
    <text x="${n(lx)}" y="${n(e[1] + 36)}" text-anchor="middle" font-size="24" font-weight="800" fill="#fff" stroke="#07301f" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${name}</text>`;
  }
  // The opening shot: the ball leaves, curves by the same rule as draw, bounces twice and stops. Resolves with where it stopped.
  function fly(el, p, f, name, ms = 2300) {
    draw(el, p, f, ''); const P = el._P, d0 = f - p, tan = Math.tan((.8 * f + .2 * p) * 1.5 * Math.PI / 180), side = tan * 148 + d0 * 4.6, W = el.clientWidth, NS = 'http://www.w3.org/2000/svg', g = el.querySelector('.shot');
    const at = t => { if (t <= 1) return [tan * 148 * t + d0 * 4.6 * t ** 2.3, 148 * t, 118 * t * (1 - t) ** 1.15 + .12]; const r = (t - 1) / .22, hop = r < .6 ? 2.6 * Math.sin(r / .6 * Math.PI) : 1 * Math.sin((r - .6) / .4 * Math.PI); return [side * (1 + r * .07), 148 + 9 * r, Math.max(0, hop) + .12]; };
    g.innerHTML = `<path class="sh" fill="none" stroke="#04241a" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"/><path class="gl" fill="none" stroke="${lit}" stroke-opacity=".35" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path class="ln" fill="none" stroke="${lit}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle class="bl" fill="#fff"/>`;
    const q = c => g.querySelector(c), line = [], floor = []; let last = 0;
    const step = t => { for (let u = last; u < t; u += .008) { const [X, d, Y] = at(u); line.push(P(X, d, Y).map(n).join(' ')); floor.push(P(X, d, .05).map(n).join(' ')); } last = Math.max(last, t); const [X, d, Y] = at(t), b = P(X, d, Y); if (line.length) { q('.ln').setAttribute('d', 'M' + line.join('L') + 'L' + b.map(n).join(' ')); q('.gl').setAttribute('d', q('.ln').getAttribute('d')); q('.sh').setAttribute('d', 'M' + floor.join('L')); } const c = q('.bl'); c.setAttribute('cx', n(b[0])); c.setAttribute('cy', n(b[1])); c.setAttribute('r', n(Math.max(4.5, 60 / (d + 5)))); return b; };
    // Moving a slider or swinging again redraws the shot, which ends this flight.
    const mine = q('.bl');
    return new Promise(done => { const t0 = performance.now(), go = now => { if (!mine.isConnected) return done(null); const k = Math.min(1, Math.max(0, now - t0) / ms), t = 1.22 * (1 - (1 - k) ** 1.7), b = step(t); if (k < 1) return requestAnimationFrame(go);
      const e = document.createElementNS(NS, 'g'); e.innerHTML = `<ellipse cx="${n(b[0])}" cy="${n(b[1])}" rx="20" ry="7" fill="none" stroke="#fff" stroke-width="3"/><text x="${n(Math.max(80, Math.min(W - 80, b[0])))}" y="${n(b[1] + 48)}" text-anchor="middle" font-size="34" font-weight="800" fill="#fff" stroke="#07301f" stroke-width="7" stroke-linejoin="round" paint-order="stroke">${name}</text>`; g.append(e); done(b); }; requestAnimationFrame(go); });
  }
  // Close view of the club from above: the arrow is the path, the bar is the face.
  function face(el, p, f, left) {
    const k = 3; el.innerHTML = `<circle cx="80" cy="80" r="80" fill="#1b6243"/><path d="M80 78V6" stroke="#fff" stroke-opacity=".65" stroke-width="2" stroke-dasharray="4 6"/><g transform="rotate(${p * k} 80 80)"><path d="M80 152V34" stroke="${lit}" stroke-width="5" stroke-linecap="round"/><path d="M68 44 80 26 92 44" fill="none" stroke="${lit}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g><g transform="translate(80 92) rotate(${f * k})${left ? ' scale(-1 1)' : ''}"><path d="M-38-5H26C38-5 42 1 42 8S36 21 25 20L-36 9C-43 8-44-5-38-5Z" fill="#c9d4ce"/><path d="M-38-5H26C31-5 35-4 38-1H-41C-41-3-40-5-38-5Z" fill="#fff"/></g><circle cx="80" cy="78" r="8" fill="#fff"/>`;
  }
  return { draw, face, fly };
})();
