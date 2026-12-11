// screens/views.js: pictures of the songs' space, shared by the why tab, the playlist, the story and today's
// record. A song is several hundred numbers, so a flat picture of the songs keeps two directions and drops
// the rest. These helpers draw such pictures, the spread of distances from one song, and the hexagon.

const PLUS = '#e97aa0';    // numbers above zero, and the visitor's coin
const MINUS = '#6b9be0';   // numbers below zero

// The right Korean particle after a word: josa('신남', '과', '와') -> '과'.
function josa(word, withFinal, without) {
  const ch = String(word).trim().slice(-1), code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? withFinal : without;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch) ? withFinal : without;
  return without;
}

// Sizes: n design units, never under `least` pixels (phones).
function px(n, least = 11) {
  return max(least, n * U());
}

// Text in one call. o: { size, title (the round title font), color, align, valign, max (width: cut with …) }
function say(str, x, y, o = {}) {
  push();
  noStroke();
  fill(o.color || INK);
  textFont(o.title ? TITLE_FONT : BODY_FONT);
  textSize(o.size || px(15));
  textAlign(o.align || LEFT, o.valign || TOP);
  text(o.max ? ellipsize(str, o.max) : str, x, y);
  pop();
}

// A cream panel with a soft shadow.
function drawPanel(x, y, w, h, r = 22 * U(), fillHex = PAPER) {
  push();
  noStroke();
  fill(58, 51, 70, 28);
  rect(x + 5, y + 7, w, h, r);
  stroke(INK);
  strokeWeight(2.2);
  fill(fillHex);
  rect(x, y, w, h, r);
  pop();
}

// A row of tab pills; returns the height used. tabs: labels; active: index; onPick(i).
function drawTabs(tabs, active, x, y, w, onPick, h = px(40, 30)) {
  const gap = 8 * U(), tw = (w - gap * (tabs.length - 1)) / tabs.length;
  tabs.forEach((t, i) => addButton(t, x + i * (tw + gap), y, tw, h, () => onPick(i), {
    color: i === active ? TINT.lavender : TINT.cream, size: min(h * 0.42, px(17)),
  }));
  return h;
}

// ---------- the directions a picture can show ----------

// The two ends of a direction, in words.
function axisWords(name) {
  if (name === 'energy') return ['잔잔한', '신나는'];
  if (name === 'valence') return ['어두운', '밝은'];
  if (name.startsWith('tag:')) return ['', '#' + name.slice(4)];
  if (name.startsWith('axis:')) {
    const a = music.axes && music.axes[+name.slice(5)];
    return a ? [a.low.slice(0, 2).map(t => '#' + t).join(' '), a.high.slice(0, 2).map(t => '#' + t).join(' ')] : ['', ''];
  }
  return ['', ''];
}

function axisName(name) {
  if (name === 'energy') return '신남';
  if (name === 'valence') return '밝음';
  if (name.startsWith('tag:')) return '#' + name.slice(4);
  if (name.startsWith('axis:')) return `지도 축 ${+name.slice(5) + 1}`;
  return name;
}

// The directions the 축 바꾸기 chips cycle through: mood first, then the map's axes, then common tags.
function axisChoices() {
  return ['energy', 'valence', 'axis:2', ...music.topTags(14).map(([t]) => 'tag:' + t)];
}

// Where the songs sit when only two directions are kept: { key, xs, ys, range: [x0, x1, y0, y1], at(v) }.
function axisSpace(xName, yName) {
  const xs = music.alongAll(xName), ys = music.alongAll(yName);
  return {
    key: xName + '×' + yName, x: xName, y: yName, xs, ys, range: [...spreadOf(xs), ...spreadOf(ys)],
    at: v => [music.along(v, xName), music.along(v, yName)],
  };
}

// The flat slice that holds both a and b (music.plane): the angle between them is their real angle.
function planeSpace(a, b) {
  const p = music.plane(a, b), n = music.songs.length, xs = new Float32Array(n), ys = new Float32Array(n);
  for (let i = 0; i < n; i++) { xs[i] = p.all[2 * i]; ys[i] = p.all[2 * i + 1]; }
  return { key: 'plane:' + a.id + '|' + b.id, plane: true, xs, ys, range: [-1.12, 1.12, -1.12, 1.12], at: p.at };
}

// The middle 98% of the values, with a margin.
function spreadOf(values) {
  const v = Array.from(values).filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return [-1, 1];
  const lo = v[Math.floor(v.length * 0.01)], hi = v[Math.floor(v.length * 0.99)], pad = (hi - lo) * 0.1 || 0.1;
  return [lo - pad, hi + pad];
}

// The drawing area of a picture in box b (square for the flat slice, so its angles stay true).
function spaceArea(b, sp) {
  const pad = 26 * U();
  if (!sp.plane) return { x: b.x + pad, y: b.y + pad * 0.6, w: b.w - pad * 1.6, h: b.h - pad * 1.6 };
  const s = min(b.w, b.h) - 2 * pad;
  return { x: b.x + (b.w - s) / 2, y: b.y + (b.h - s) / 2, w: s, h: s };
}

// Screen position of a point [x, y] of the space in area a. Points past the edge stay on it.
function spaceToScreen(sp, a, p) {
  const [x0, x1, y0, y1] = sp.range;
  return {
    x: a.x + constrain((p[0] - x0) / (x1 - x0), 0, 1) * a.w,
    y: a.y + a.h - constrain((p[1] - y0) / (y1 - y0), 0, 1) * a.h,
  };
}

const spaceLayers = new Map();   // the dots of every song, drawn once per picture and size
const genreFaint = {};

function spaceLayer(sp, a, dark = false) {
  const key = `${sp.key}|${round(a.w)}|${round(a.h)}|${music.songs.length}|${dark}`;
  if (spaceLayers.has(key)) return spaceLayers.get(key);
  const g = createGraphics(max(1, round(a.w)), max(1, round(a.h)));
  g.noStroke();
  const local = { x: 0, y: 0, w: a.w, h: a.h }, r = dark ? 1.4 : max(2.2, 2.8 * U());
  music.songs.forEach((s, i) => {
    if (!Number.isFinite(sp.xs[i])) return;
    const p = spaceToScreen(sp, local, [sp.xs[i], sp.ys[i]]);
    if (dark) g.fill(200, 240, 170, 110);
    else {
      if (!genreFaint[s.genre]) { genreFaint[s.genre] = color(music.genreColor(s.genre)); genreFaint[s.genre].setAlpha(150); }
      g.fill(genreFaint[s.genre]);
    }
    g.circle(p.x, p.y, r);
  });
  spaceLayers.set(key, g);
  if (spaceLayers.size > 8) {   // keep a few
    const [k, old] = spaceLayers.entries().next().value;
    old.remove();
    spaceLayers.delete(k);
  }
  return g;
}

// Draws a picture of the space in box b: the frame, every song as a faint dot, and the words at the
// ends of the two directions. Returns pos(v) -> screen { x, y } for a song, coin or vector.
function drawSpace(b, sp) {
  const u = U(), a = spaceArea(b, sp);
  drawPanel(b.x, b.y, b.w, b.h, 18 * u);
  if (sp.plane) {   // the circle of directions: a song is an arrow from the middle
    push();
    const c = spaceToScreen(sp, a, [0, 0]), r = a.w / 2 / 1.12;
    noFill();
    stroke(INK);
    strokeWeight(1);
    drawingContext.setLineDash([4, 5]);
    circle(c.x, c.y, 2 * r);
    line(a.x, c.y, a.x + a.w, c.y);
    line(c.x, a.y, c.x, a.y + a.h);
    drawingContext.setLineDash([]);
    pop();
  }
  image(spaceLayer(sp, a), a.x, a.y, a.w, a.h);
  if (!sp.plane) {
    const [xl, xh] = axisWords(sp.x), [yl, yh] = axisWords(sp.y), s = px(13);
    push();
    stroke(INK);
    strokeWeight(1.5);
    line(a.x, a.y + a.h, a.x + a.w, a.y + a.h);
    line(a.x, a.y, a.x, a.y + a.h);
    pop();
    if (xl) say('← ' + xl, a.x + 4, a.y + a.h + 4, { size: s, color: '#6b6378' });
    say(xh + ' →', a.x + a.w, a.y + a.h + 4, { size: s, align: RIGHT, title: true });
    push();
    translate(a.x - 4, a.y + a.h);
    rotate(-HALF_PI);
    if (yl) say('← ' + yl, 4, 0, { size: s, color: '#6b6378', valign: BOTTOM });
    say(yh + ' →', a.h, 0, { size: s, align: RIGHT, valign: BOTTOM, title: true });
    pop();
  }
  return v => {
    const p = v && v.length === 2 && !(v instanceof Float32Array) ? v : sp.at(v);
    return spaceToScreen(sp, a, p);
  };
}

// ---------- marks on a picture ----------

// The visitor's coin: a pink dot with a white ring, pulsing.
function drawCoinDot(p, size = 16 * U()) {
  placedMarks.push({ x: p.x, y: p.y, r: size / 2 + 2 });
  push();
  noStroke();
  fill(233, 122, 160, 60);
  circle(p.x, p.y, size * (1.9 + 0.25 * sin(millis() / 220)));
  stroke(255);
  strokeWeight(2.5);
  fill(PLUS);
  circle(p.x, p.y, size);
  pop();
}

function drawSongDot(p, song, size = 12 * U(), ring = INK) {
  placedMarks.push({ x: p.x, y: p.y, r: size / 2 + 2 });
  push();
  stroke(ring);
  strokeWeight(2);
  fill(music.genreColor(song.genre));
  circle(p.x, p.y, size);
  pop();
}

// A small numbered badge (a button's number on a picture).
function drawBadge(p, n, fillHex = PAPER, size = px(18, 14)) {
  placedMarks.push({ x: p.x, y: p.y, r: size / 2 + 2 });
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill(fillHex);
  circle(p.x, p.y, size);
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(size * 0.62);
  textAlign(CENTER, CENTER);
  text(n, p.x, p.y + 1);
  pop();
}

function drawArrowLine(a, b, hex = INK, weight = 2, dashed = false, k = 1) {
  const x = lerp(a.x, b.x, k), y = lerp(a.y, b.y, k), ang = atan2(y - a.y, x - a.x), h = 8 * U();
  placedMarks.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });   // tags keep off the whole line
  push();
  stroke(hex);
  strokeWeight(weight);
  if (dashed) drawingContext.setLineDash([5, 5]);
  line(a.x, a.y, x, y);
  drawingContext.setLineDash([]);
  if (dist(a.x, a.y, x, y) > h * 1.5) {
    line(x, y, x - h * cos(ang - 0.45), y - h * sin(ang - 0.45));
    line(x, y, x - h * cos(ang + 0.45), y - h * sin(ang + 0.45));
  }
  pop();
}

// A name tag next to a point, kept inside box b. It tries above, below, then beside the point, and is left
// out when all of those cover a tag already drawn this frame (force: draw it anyway).
let placedTags = [];
let placedMarks = [];   // lines ({ a, b }) and dots ({ x, y, r }) drawn this frame: tags go where they are not

// Does the segment a-b cross the rectangle r? (Liang-Barsky clipping)
function segmentHitsRect(a, b, r) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y, p = [-dx, dx, -dy, dy], q = [a.x - r.x, r.x + r.w - a.x, a.y - r.y, r.y + r.h - a.y];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return false; t0 = max(t0, t); } else { if (t < t0) return false; t1 = min(t1, t); }
  }
  return true;
}

// A name tag for the point p: tried above, below, right, left and the four corners, in the box b; the spot
// that covers the fewest other tags, lines and dots wins (ties: the earlier spot). A tag that would sit on
// another tag is left out unless `force`.
function drawTag(p, str, b, hex = PAPER, above = true, force = false) {
  push();
  textFont(TITLE_FONT);
  const s = px(13);
  textSize(s);
  const w = min(textWidth(str) + 16, b.w * 0.6), h = s + 10;
  const spots = [[p.x - w / 2, p.y - h - 10], [p.x - w / 2, p.y + 10], [p.x + 12, p.y - h / 2], [p.x - w - 12, p.y - h / 2],
    [p.x + 8, p.y - h - 6], [p.x - w - 8, p.y - h - 6], [p.x + 8, p.y + 6], [p.x - w - 8, p.y + 6]];
  if (!above) [spots[0], spots[1]] = [spots[1], spots[0]];
  const fit = ([x, y]) => [constrain(x, b.x + 4, b.x + b.w - w - 4), constrain(y, b.y + 4, b.y + b.h - h - 4)];
  const onTags = ([x, y]) => placedTags.filter(r => !(x + w < r.x - 2 || x > r.x + r.w + 2 || y + h < r.y - 2 || y > r.y + r.h + 2)).length;
  const onMarks = ([x, y]) => {
    const r = { x: x - 3, y: y - 3, w: w + 6, h: h + 6 };
    return placedMarks.filter(m => (m.a ? segmentHitsRect(m.a, m.b, r)
      : dist(m.x, m.y, p.x, p.y) > 3 && m.x + m.r > r.x && m.x - m.r < r.x + r.w && m.y + m.r > r.y && m.y - m.r < r.y + r.h)).length;
  };
  const scored = spots.map(fit).map(sp => ({ sp, tags: onTags(sp), cost: 10 * onTags(sp) + onMarks(sp) }));
  const best = scored.reduce((m, c) => (c.cost < m.cost ? c : m), scored[0]);
  if (best.tags && !force) { pop(); return; }
  const spot = best.sp;
  const [x, y] = spot;
  placedTags.push({ x, y, w, h });
  stroke(INK);
  strokeWeight(1.5);
  fill(hex);
  rect(x, y, w, h, h / 2);
  pop();
  say(str, x + 8, y + h / 2 + 1, { size: s, title: true, valign: CENTER, max: w - 16 });
}

// ---------- how far every song is ----------

// The spread of similarities from the coin to every song, with marks: [{ value, n (a number on it), big }].
// t (0 to 1) grows the bars.
function drawHistogram(b, sims, skipIndex, marks, t = 1) {
  const u = U(), vals = [];
  sims.forEach((v, i) => { if (Number.isFinite(v) && i !== skipIndex) vals.push(v); });
  const lo = floor(min(...vals) * 10) / 10, hi = ceil(max(...vals) * 10) / 10, bins = 44;
  const counts = new Array(bins).fill(0);
  for (const v of vals) counts[min(bins - 1, floor((v - lo) / (hi - lo) * bins))]++;
  const top = max(...counts), base = b.y + b.h - px(22), bh = b.h - px(22) - px(40), bw = b.w / bins;
  const xOf = v => b.x + (v - lo) / (hi - lo) * b.w;
  push();
  noStroke();
  counts.forEach((c, i) => {
    const h = bh * sqrt(c / top) * easeOut(constrain(t * 1.6 - i / bins * 0.6, 0, 1));
    fill(lerpColor(color(MINUS), color(PLUS), i / (bins - 1)));
    rect(b.x + i * bw + 0.5, base - h, bw - 1, h, 2);
  });
  stroke(INK);
  strokeWeight(1.5);
  line(b.x, base, b.x + b.w, base);
  pop();
  for (const x of [lo, 0, hi]) say(x.toFixed(1), xOf(x), base + 4, { size: px(12), align: CENTER, color: '#6b6378' });
  say('먼 노래', b.x, base + px(16), { size: px(12), color: '#6b6378' });
  say('가까운 노래', b.x + b.w, base + px(16), { size: px(12), align: RIGHT, color: '#6b6378' });
  const k = easeBack(constrain(t * 1.4 - 0.3, 0, 1));
  for (const m of marks) {
    const x = xOf(m.value), y = base - bh - px(8);
    push();
    stroke(m.big ? PLUS : INK);
    strokeWeight(m.big ? 3 : 1.5);
    line(x, base, x, lerp(base, y + px(10), k));
    pop();
    if (k > 0.05) scaledAt(x, y, k, () => drawBadge({ x, y }, m.n, m.big ? TINT.pink : PAPER, m.big ? px(26, 18) : px(18, 13)));
  }
  return { lo, hi, xOf };
}

// The angle between two songs: two arrows from the middle of a circle. t sweeps the second arrow in.
function drawAngle(b, sim, t = 1, labels = ['내 노래', '뽑은 노래']) {
  const u = U(), r = min(b.w, b.h) / 2 - px(26), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 + r * 0.05 };
  const ang = acos(constrain(sim, -1, 1)), now = ang * easeOut(t);
  push();
  noFill();
  stroke('#cfc6d8');
  strokeWeight(1.5);
  circle(c.x, c.y, 2 * r);
  stroke(PLUS);
  strokeWeight(6 * u);
  strokeCap(ROUND);
  if (now > 0.01) arc(c.x, c.y, r * 0.7, r * 0.7, -now, 0);
  pop();
  drawArrowLine(c, { x: c.x + r, y: c.y }, INK, 3);
  drawArrowLine(c, { x: c.x + r * cos(now), y: c.y - r * sin(now) }, PLUS, 3);
  drawCoinDot({ x: c.x + r, y: c.y }, 12 * u);
  const deg = round(degrees(now));
  // the number inside the wedge, as far out as it needs to clear both arrows; on the other side when too narrow
  const tw = px(22) * 2.2, half = max(now / 2, 0.001), need = (tw / 2 + 6 * u) / sin(min(half, HALF_PI)) + tw * 0.3;
  const at = need < r * 0.85 ? { x: c.x + max(r * 0.42, need) * cos(half), y: c.y - max(r * 0.42, need) * sin(half) }
    : { x: c.x - r * 0.42 * cos(half), y: c.y + r * 0.42 * sin(half) };
  say(`${deg}°`, at.x, at.y, { size: px(22), title: true, align: CENTER, valign: CENTER, color: PLUS });
  say(labels[0], c.x + r + 4, c.y + 12 * u, { size: px(12), align: RIGHT, valign: TOP, color: '#6b6378' });
  const ex = c.x + r * cos(now), ey = c.y - r * sin(now);
  say(labels[1], ex, ey + (sin(now) > 0.2 ? -px(18) : 8), { size: px(12), align: CENTER, title: true });
  return deg;
}


// ---------- the hexagon ----------

// Six directions (HEX in screens/phone.js) as the corners of a hexagon; each song is a shape: how far
// along each direction it sits among all songs (0: the lowest of all, the corner: the highest).
// list: [{ x (song or coin), hex (colour), outline }]. t (0 to 1) grows the shapes.
function drawHexagon(b, list, t = 1) {
  const u = U(), n = HEX.length, c = { x: b.x + b.w / 2, y: b.y + b.h / 2 + px(4) }, r = min(b.w * 0.38, b.h / 2 - px(18, 14));
  const at = (i, k) => ({ x: c.x + r * k * cos(-HALF_PI + TWO_PI * i / n), y: c.y + r * k * sin(-HALF_PI + TWO_PI * i / n) });
  push();
  noFill();
  stroke('#d9d0e2');
  strokeWeight(1);
  for (const k of [0.25, 0.5, 0.75, 1]) {
    beginShape();
    for (let i = 0; i < n; i++) { const p = at(i, k); vertex(p.x, p.y); }
    endShape(CLOSE);
  }
  for (let i = 0; i < n; i++) { const p = at(i, 1); line(c.x, c.y, p.x, p.y); }
  pop();
  for (const item of list) {
    const vals = HEX.map(([name]) => music.rankAlong(item.x, name));
    push();
    const col = color(item.hex);
    if (item.outline) {
      noFill();
      stroke(col);
      strokeWeight(2.5);
      drawingContext.setLineDash([5, 4]);
    } else {
      col.setAlpha(150);
      fill(col);
      stroke(INK);
      strokeWeight(1.5);
    }
    beginShape();
    vals.forEach((v, i) => { const p = at(i, 0.08 + 0.92 * v * t); vertex(p.x, p.y); });
    endShape(CLOSE);
    drawingContext.setLineDash([]);
    pop();
  }
  HEX.forEach(([, label], i) => {
    const p = at(i, 1.18);
    say(label, p.x, p.y, { size: px(13, 10), title: true, align: CENTER, valign: CENTER });
  });
}
