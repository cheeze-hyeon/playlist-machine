// screens/map.js: #3 flying to the map (state 2), #4 the 3D map with the playlist (state 3).
// The playlist starts at the visitor's song; 다음 곡 moves to the closest song not yet visited and
// says why, in the bar under the map. Tapping a dot moves there too. Dragging turns the map.

const MAP_STYLE = {
  textColor: INK, lineColor: 'rgba(58, 51, 70, 0.16)', linkColor: 'rgba(233, 122, 160, 0.9)',
  highlightColor: '#e97aa0', nodeStroke: 'rgba(58, 51, 70, 0.5)',
};

let flightStart = 0;
let landedAt = 0;         // when the visitor's song landed (its bubble pops up)
let trail = [];           // the playlist: the songs visited, in order, from the visitor's song
let trailCmp = [];        // trailCmp[i]: how trail[i] relates to trail[i - 1] (music.compare), with its why
let trailAt = 0;          // when the last move started
const noPreview = new Set();   // songs iTunes has no preview for
let dragged = false;
let pressedOnMap = false;
let pressX = 0, pressY = 0;
let lastTouch = -9999;    // fingers get a wider reach around dots
let lastMove = -9999;     // when the map was last turned or zoomed (it turns by itself when left alone)
let searchBox = null;

// The hand-drawn browser window the map sits in. Returns the map area inside it.
function drawWindow() {
  const u = U(), landscape = width > height * 1.1;
  const x = 30 * u, y = 24 * u, w = width - 60 * u, h = height - (landscape ? 116 : 140) * u;
  const bar = 44 * u, title = 56 * u;
  push();
  noStroke();
  fill(58, 51, 70, 30);
  rect(x + 6, y + 8, w, h, 24 * u);
  stroke(INK);
  strokeWeight(2.5);
  fill(PAPER);
  rect(x, y, w, h, 24 * u);
  line(x, y + bar, x + w, y + bar);
  strokeWeight(1.8);
  ['#f3a6b8', '#f5d27a', '#a9d68f'].forEach((c, i) => { fill(c); circle(x + 26 * u + i * 22 * u, y + bar / 2, 13 * u); });
  fill('#f4ecdf');
  strokeWeight(1.5);
  rect(x + 110 * u, y + 11 * u, w - 160 * u, bar - 22 * u, 12 * u);
  line(x, y + bar + title, x + w, y + bar + title);
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(22 * u);
  textAlign(LEFT, CENTER);
  text('PLAYLIST MACHINE', x + 26 * u, y + bar + title / 2);
  stroke(INK);
  strokeWeight(2.5);
  for (let i = 0; i < 3; i++) line(x + w - 48 * u, y + bar + title / 2 - 8 * u + i * 8 * u, x + w - 24 * u, y + bar + title / 2 - 8 * u + i * 8 * u);
  pop();
  return { x: x + 2, y: y + bar + title + 1, w: w - 4, h: h - bar - title - 3 };
}

// Buttons under the window: 처음으로 on the left, the next step on the right.
function bottomButtons(rightLabel, rightAction) {
  const u = U(), h = 58 * u, y = height - h - 22 * u;
  addButton('처음으로', 30 * u, y, 170 * u, h, startOver, { color: TINT.pink });
  if (rightLabel) addButton(rightLabel, width - 30 * u - 300 * u, y, 300 * u, h, rightAction, { color: TINT.green });
}

// ---------- #3 ----------

function startFlying() {
  flightStart = millis();
  trail = [];
  music.fit();
}

function drawFlying() {
  drawDots();
  const area = drawWindow(), u = U();
  music.drawMap({ area, hide: mySong, ...MAP_STYLE, labels: false });
  const t = min(1, (millis() - flightStart) / 2200), e = t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2;
  const mw = 110 * u, mh = mw * art.vending_machine.height / art.vending_machine.width;
  const mx = area.x + 36 * u, my = area.y + area.h - mh - 24 * u;
  push();
  translate(mx + mw / 2, my + mh / 2);
  rotate(-0.15);
  image(art.vending_machine, -mw / 2, -mh / 2, mw, mh);
  pop();
  const a = { x: mx + mw * 0.55, y: my + mh * 0.3 }, b = music.screenPos(mySong);
  const c = { x: (a.x + b.x) / 2, y: min(a.y, b.y) - 160 * u };
  const at = k => ({ x: sq(1 - k) * a.x + 2 * (1 - k) * k * c.x + k * k * b.x, y: sq(1 - k) * a.y + 2 * (1 - k) * k * c.y + k * k * b.y });
  push();
  noStroke();
  fill(INK);
  for (let k = 0; k < e; k += 0.025) { const p = at(k); circle(p.x, p.y, 3.5 * u); }
  const p = at(e);
  fill(255, 240, 200, 120);
  circle(p.x, p.y, (34 + 8 * sin(millis() / 120)) * u);
  stroke(INK);
  strokeWeight(2);
  fill(music.genreColor(mySong.genre));
  circle(p.x, p.y, 20 * u);
  pop();
  // the caption and progress bar below the window
  push();
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(22 * u);
  textAlign(CENTER, CENTER);
  text('음악 네트워크로 이동 중...', width / 2, height - 64 * u);
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(width / 2 - 150 * u, height - 40 * u, 300 * u, 14 * u, 7 * u);
  noStroke();
  fill('#b9a5ee');
  rect(width / 2 - 148 * u, height - 38 * u, 296 * u * e, 10 * u, 5 * u);
  pop();
  if (t === 1) {
    goTo(3);
    landedAt = millis();
    startPlaylist(mySong);
  }
}

// ---------- #4: the map and the playlist ----------

// 지도 보기: the map without putting a song in first (from #1), or with today's song (from #7).
function openMap() {
  goTo(3);
  const picked = typeof kept !== 'undefined' ? kept.map(it => it.song) : [];
  if (picked.length) {   // my playlist from the vending machine, from my song when there is one
    trail = mySong ? [mySong, ...picked] : picked;
    trailCmp = trail.map((s, i) => (i ? music.compare(trail[i - 1], s) : null));
    trailAt = millis();
    music.focus(current(), playZoom());
  } else if (todaysSong && mySong) {   // the draw is the first step from the visitor's song
    trail = [mySong, todaysSong.song];
    trailCmp = [null, { ...music.compare(mySong, todaysSong.song), why: todaysSong.why }];
    trailAt = millis();
    music.focus(todaysSong.song, playZoom());
  } else if (mySong) startPlaylist(mySong);
  else {
    trail = [];
    music.fit();
  }
}

function current() {
  return trail[trail.length - 1] || null;
}

function playZoom() {
  return (music.home ? music.home.zoom : 0.2) * 3;
}

function startPlaylist(song) {
  trail = [song];
  trailCmp = [null];
  trailAt = millis();
  music.focus(song, playZoom());
}

// Moves the playlist to a song: the camera glides there and the bar says why.
function moveTo(song, why) {
  const from = current();
  if (!from) return startPlaylist(song);
  if (song === from) return;
  const wasPlaying = previewPlaying(from);
  trail.push(song);
  trailCmp.push({ ...music.compare(from, song), ...(why ? { why } : {}) });
  trailAt = millis();
  music.focus(song, max(music.view.zoom, playZoom()));
  if (wasPlaying) playInPlaylist(song);
  else stopPreview();
}

function nextSong() {   // the closest song not yet in the playlist
  const from = current();
  if (!from) return;
  const next = music.recommend(from, { serendipity: 0, count: 1, exclude: trail })[0];
  if (next) moveTo(next.song, next.why);
}

function previousSong() {
  if (trail.length < 2) return;
  const wasPlaying = previewPlaying(current());
  trail.pop();
  trailCmp.pop();
  trailAt = millis();
  music.focus(current(), max(music.view.zoom, playZoom()));
  if (wasPlaying) playInPlaylist(current());
  else stopPreview();
}

// Plays the song's preview; when it ends, the playlist moves on and plays the next one.
function playInPlaylist(song) {
  playPreview(song, {
    quiet: true,
    onEnd: () => { nextSong(); if (current() !== song) playInPlaylist(current()); else stopPreview(); },
    onMissing: () => noPreview.add(song.id),
  });
}

function togglePlaylistPlay() {
  const song = current();
  if (!song) return;
  if (previewSong === song && previewAudio) previewAudio.paused ? previewAudio.play() : previewAudio.pause();
  else if (previewSong === song) stopPreview();
  else playInPlaylist(song);
}

function drawMapScreen() {
  drawDots();
  const area = drawWindow(), u = U(), song = current();
  const dockH = song ? (narrow() ? 190 * dockUnit(area) : 138 * u) : 0;
  const mapArea = { x: area.x, y: area.y, w: area.w, h: area.h - dockH };
  if (millis() - lastMove > 5000 && !pressedOnMap) music.rotateBy(0.2, 0);   // left alone, it turns slowly
  const today = todaysSong && todaysSong.song;
  music.drawMap({
    area: mapArea, highlight: [mySong, today, song].filter(Boolean), unnamed: [mySong, song].filter(Boolean), ...MAP_STYLE,
  });
  drawLegend(mapArea);
  drawAxes(mapArea, [whyBox(mapArea), song && song !== mySong && songBubbleBox(mapArea, song)].filter(Boolean));
  if (song) drawNeighbours(mapArea, song);
  drawTrail(mapArea);
  if (mySong) drawMyPin(mapArea, song && song !== mySong);
  if (song && song !== mySong) drawCurrentPin(mapArea, song);
  drawWhy(mapArea);
  drawZoomControls(mapArea);
  if (song) drawDock({ x: area.x, y: area.y + area.h - dockH, w: area.w, h: dockH });
  else drawHint(mapArea, '점을 누르면 그 곡에서 플레이리스트가 시작돼요');
  bottomButtons(coin ? '자판기로 돌아가기 ▶' : null, () => { stopPreview(); goTo(8); });
}

// Inside the map area, with `draw` clipped to it.
function clipped(area, draw) {
  push();
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(area.x, area.y, area.w, area.h);
  drawingContext.clip();
  draw();
  drawingContext.restore();
  pop();
}

function drawHint(area, words) {
  const u = U();
  push();
  textFont(TITLE_FONT);
  textSize(max(13, 16 * u));
  const w = textWidth(words) + 36 * u, h = 40 * u, x = area.x + 12 * u, y = area.y + 14 * u + 5 * 22 * u + 10 * u;   // under the legend
  drawPill(x, y, w, h, TINT.yellow);
  noStroke();
  fill(INK);
  textAlign(CENTER, CENTER);
  text(words, x + w / 2, y + h / 2 + 1);
  pop();
}

// Which colour is which genre, in the top left corner of the map.
function drawLegend(area) {
  const u = U(), h = 22 * u, x = area.x + 14 * u;
  push();
  textFont(TITLE_FONT);
  textSize(max(11, 14 * u));
  textAlign(LEFT, CENTER);
  let y = area.y + 14 * u;
  for (const g of music.genres.slice(0, 5)) {
    stroke(INK);
    strokeWeight(1.5);
    fill(music.genreColor(g));
    circle(x + 7 * u, y + h / 2, 12 * u);
    noStroke();
    fill(INK);
    text(g, x + 20 * u, y + h / 2 + 1);
    y += h;
  }
  pop();
}

const AXIS_COLORS = ['#e97aa0', '#5fae7a', '#6b9be0'];

// The three directions of the map, each end labelled: 잔잔한 / 신나는 when the direction follows
// energy, 어두운 / 밝은 when it follows brightness, and the tags most typical of that end.
// keepOff: boxes the labels step aside from (the song's bubble and its why).
function drawAxes(area, keepOff = []) {
  const axes = music.axes;
  if (!axes) return;
  const u = U(), ends = music.axisEnds(), n = narrow() ? 2 : 3;
  const names = a => Math.abs(a.energy) >= 0.5 ? ['잔잔한', '신나는'] : Math.abs(a.valence) >= 0.5 ? ['어두운', '밝은'] : ['', ''];
  clipped(area, () => {
    for (let i = 0; i < 3; i++) {
      const e = ends[i];
      if (!e.low || !e.high) continue;
      const c = color(AXIS_COLORS[i]);
      c.setAlpha(110);
      stroke(c);
      strokeWeight(2);
      drawingContext.setLineDash([2, 6]);
      line(e.low.x, e.low.y, e.high.x, e.high.y);
      drawingContext.setLineDash([]);
    }
  });
  push();
  textFont(TITLE_FONT);
  textSize(max(11, 14 * u));
  const h = 28 * u, m = 10 * u;
  // the far ends first, so the near labels sit on top
  const labels = [];
  axes.forEach((a, i) => {
    const [lowName, highName] = names(a);
    for (const [end, name, tags] of [[ends[i].low, lowName, a.low], [ends[i].high, highName, a.high]]) {
      if (!end) continue;
      labels.push({ end, i, words: [name, ...tags.slice(0, n).map(t => '#' + t)].filter(Boolean).join(' ') });
    }
  });
  labels.sort((p, q) => q.end.depth - p.end.depth);
  const placed = keepOff.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h })), mid = ends.middle || { x: area.x + area.w / 2, y: area.y + area.h / 2 };
  const right = area.x + area.w - m - 60 * u;   // keeps clear of the zoom buttons
  for (const { end, i, words } of labels) {
    const w = textWidth(words) + 22 * u;
    let cx = end.x, cy = end.y;
    const inside = cx - w / 2 > area.x + m && cx + w / 2 < right && cy - h / 2 > area.y + m && cy + h / 2 < area.y + area.h - m;
    if (!inside) {   // off the map: on its edge, in the direction of that end from the middle
      const dx = cx - mid.x, dy = cy - mid.y;
      const tx = dx > 0 ? (right - w / 2 - mid.x) / dx : dx < 0 ? (area.x + m + w / 2 - mid.x) / dx : Infinity;
      const ty = dy > 0 ? (area.y + area.h - m - h / 2 - mid.y) / dy : dy < 0 ? (area.y + m + h / 2 - mid.y) / dy : Infinity;
      const t = max(0, min(tx, ty));
      cx = mid.x + dx * t;
      cy = mid.y + dy * t;
    }
    const x = constrain(cx - w / 2, area.x + m, right - w);
    let y = constrain(cy - h / 2, area.y + m, area.y + area.h - h - m);
    const down = y < area.y + area.h / 2 ? 1 : -1;   // labels pushed to an edge step aside from each other
    for (let tries = 0; tries < 6 && placed.some(r => x < r.x + r.w && r.x < x + w && y < r.y + (r.h || h) + 4 && r.y < y + h + 4); tries++) {
      y += down * (h + 6 * u);
    }
    placed.push({ x, y, w });
    drawingContext.globalAlpha = constrain(0.55 + 0.45 * (end.f - 0.8) / 0.5, 0.55, 1);
    stroke(AXIS_COLORS[i]);
    strokeWeight(2);
    fill(PAPER);
    rect(x, y, w, h, h / 2);
    noStroke();
    fill(INK);
    textAlign(CENTER, CENTER);
    text(words, x + w / 2, y + h / 2 + 1);
  }
  pop();
}

// Faint lines from the song the playlist is on to its closest songs (where 다음 곡 can go).
function drawNeighbours(area, song) {
  const p = music.screenPos(song);
  if (!p) return;
  clipped(area, () => {
    stroke(233, 122, 160, 90);
    strokeWeight(1.5);
    for (const n of song.near || []) {
      if (trail.includes(n.song)) continue;
      const q = music.screenPos(n.song);
      if (q) line(p.x, p.y, q.x, q.y);
    }
  });
}

// The playlist's path on the map; the newest step draws itself, with its reason beside it.
function drawTrail(area) {
  if (trail.length < 2) return;
  const u = U(), pts = trail.map(s => music.screenPos(s)), grow = easeOut(since(trailAt, 600));
  clipped(area, () => {
    stroke('#e97aa0');
    strokeWeight(3);
    drawingContext.setLineDash([8, 6]);
    noFill();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], k = i === pts.length - 1 ? grow : 1;
      if (a && b) line(a.x, a.y, lerp(a.x, b.x, k), lerp(a.y, b.y, k));
    }
    drawingContext.setLineDash([]);
    noStroke();
    fill('#e97aa0');
    for (const q of pts) if (q) circle(q.x, q.y, 9);
  });
}

// Why the playlist came here, just under the song (its bubble is above it).
function whyWords() {
  const cmp = trailCmp[trailCmp.length - 1];
  if (!cmp || trail.length < 2) return '';
  const tags = cmp.sharedTags.length ? cmp.sharedTags.slice(0, 2).map(t => '#' + t).join(' ') + ' 같아요' : '분위기가 비슷해요';
  return narrow() ? tags : `${tags} · 가까운 순 ${cmp.rank.toLocaleString()}위`;
}

function whyBox(area) {
  const u = U(), b = music.screenPos(current()), words = whyWords();
  if (!b || !words) return null;
  push();
  textFont(TITLE_FONT);
  textSize(max(12, 14 * u));
  const w = textWidth(words) + 22 * u, h = 28 * u;
  pop();
  return {
    x: constrain(b.x - w / 2, area.x + 6, area.x + area.w - w - 6), y: constrain(b.y + 20 * u, area.y + 6, area.y + area.h - h - 6), w, h, words,
  };
}

function drawWhy(area) {
  const u = U(), box = whyBox(area);
  if (!box) return;
  const { x, y, w, h, words } = box;
  push();
  textFont(TITLE_FONT);
  textSize(max(12, 14 * u));
  scaledAt(x + w / 2, y + h / 2, easeBack(since(trailAt + 500, 300)), () => {
    stroke('#e97aa0');
    strokeWeight(2);
    fill('#fff4f7');
    rect(x, y, w, h, h / 2);
    noStroke();
    fill('#c4507a');
    textAlign(CENTER, CENTER);
    text(words, x + w / 2, y + h / 2 + 1);
  });
  pop();
}

// The visitor's song: rings around its dot and a bubble with its cover, at any zoom (a small tag
// while the playlist is on another song). Off the screen, a marker at the edge points to it.
function drawMyPin(area, small = false) {
  const u = U(), p = music.screenPos(mySong);
  if (!p) return;
  if (p.x < area.x || p.x > area.x + area.w || p.y < area.y || p.y > area.y + area.h) {
    // off the screen: a pink tag at the edge, its point toward the song; a tap goes there
    const inset = 70 * u, ex = constrain(p.x, area.x + inset, area.x + area.w - inset);
    const ey = constrain(p.y, area.y + inset, area.y + area.h - inset), a = atan2(p.y - ey, p.x - ex);
    const tw = 96 * u, th = 34 * u;
    push();
    translate(ex, ey);
    const edge = min(abs(tw / 2 / (cos(a) || 1e-6)), abs(th / 2 / (sin(a) || 1e-6)));   // where the point leaves the tag
    push();
    rotate(a);
    stroke(INK);
    strokeWeight(2);
    fill('#e97aa0');
    triangle(edge + 16 * u, 0, edge - 6 * u, -10 * u, edge - 6 * u, 10 * u);
    pop();
    stroke(INK);
    strokeWeight(2);
    fill('#fff4f7');
    rect(-tw / 2, -th / 2, tw, th, th / 2);
    noStroke();
    fill('#e97aa0');
    textFont(TITLE_FONT);
    textSize(15 * u);
    textAlign(CENTER, CENTER);
    text('♥ 내 노래', 0, 1);
    pop();
    addHitArea(ex - tw / 2, ey - th / 2, tw, th, () => { lastMove = millis(); moveTo(mySong); });
    return;
  }
  push();
  noFill();
  strokeWeight(2.5 * u);
  for (const offset of [0, 1000]) {   // two rings spreading out in turn
    const t = ((millis() + offset) % 2000) / 2000;
    stroke(233, 122, 160, 220 * (1 - t));
    circle(p.x, p.y, (16 + 56 * t) * u);
  }
  stroke(INK);
  strokeWeight(2.5);
  fill(music.genreColor(mySong.genre));
  circle(p.x, p.y, 18 * u);
  pop();
  if (small) {
    const b = bubbleBox(p.x, p.y, 92 * u, 30 * u, area, 14 * u);
    drawBubble(b, 1, '#fff4f7');
    push();
    noStroke();
    fill('#e97aa0');
    textFont(TITLE_FONT);
    textSize(14 * u);
    textAlign(CENTER, CENTER);
    text('♥ 내 노래', b.x + b.w / 2, b.y + b.h / 2 + 1);
    pop();
    addHitArea(b.x, b.y, b.w, b.h, () => moveTo(mySong));
    return;
  }
  songBubble(area, mySong, p, '♥ 내 노래', '#fff4f7', easeBack(since(landedAt, 450)));
}

// The song the playlist is on: a ring and a bubble with its cover.
function drawCurrentPin(area, song) {
  const u = U(), p = music.screenPos(song);
  if (!p || p.x < area.x || p.x > area.x + area.w || p.y < area.y || p.y > area.y + area.h) return;
  push();
  noFill();
  stroke('#e97aa0');
  strokeWeight(3);
  circle(p.x, p.y, (26 + 4 * sin(millis() / 200)) * u);
  pop();
  songBubble(area, song, p, `${trail.length}번째 곡`, PAPER, easeBack(since(trailAt + 350, 400)));
}

function songBubbleBox(area, song, p = music.screenPos(song)) {
  if (!p) return null;
  const u = U(), s = 52 * u, pad = 10 * u;
  push();
  textFont(TITLE_FONT);
  textSize(17 * u);
  const words = max(textWidth(song.title), 80 * u);
  pop();
  return bubbleBox(p.x, p.y, s + pad * 3 + min(words, 190 * u), s + pad * 2, area, 16 * u);
}

function songBubble(area, song, p, label, tint, k) {
  const u = U(), s = 52 * u, pad = 10 * u, b = songBubbleBox(area, song, p);
  drawBubble(b, k, tint);
  scaledAt(p.x, p.y, k, () => {
    drawCover(song, b.x + pad, b.y + pad, s);
    const tx = b.x + pad * 2 + s, tw = b.w - s - pad * 3;
    noStroke();
    textAlign(LEFT, TOP);
    textFont(TITLE_FONT);
    fill('#e97aa0');
    textSize(13 * u);
    text(label, tx, b.y + pad + 1 * u);
    fill(INK);
    textSize(17 * u);
    text(ellipsize(song.title, tw), tx, b.y + pad + 18 * u);
    textFont(BODY_FONT);
    textSize(13 * u);
    fill('#6b6378');
    text(ellipsize(song.artist, tw), tx, b.y + pad + 39 * u);
  });
}

// ---------- the playlist bar under the map ----------

function dockUnit(area) {   // phones: sized by the width of the window
  return max(U(), area.w / 400);
}

// The song the playlist is on: cover (tap to listen), title, how it relates to the song before
// (or how to start), and ◀ ▶ ▶▶: back, listen, next song.
function drawDock(b) {
  const song = current(), cmp = trailCmp[trailCmp.length - 1], from = trail[trail.length - 2];
  addHitArea(b.x, b.y, b.w, b.h, () => {});   // presses on the bar stay on the bar
  push();
  stroke(INK);
  strokeWeight(2);
  fill('#fdf3e3');
  rect(b.x, b.y, b.w, b.h, 0, 0, 22 * U(), 22 * U());
  pop();
  const slide = easeOut(since(trailAt, 300));
  push();
  drawingContext.globalAlpha = slide;
  if (narrow()) drawDockTall(b, song, cmp, from);
  else drawDockWide(b, song, cmp, from);
  pop();
}

function dockTitle(song, x, y, w, k, label) {
  noStroke();
  textAlign(LEFT, TOP);
  textFont(TITLE_FONT);
  textSize(14 * k);
  fill('#e97aa0');
  text(label, x, y);
  fill(INK);
  textSize(21 * k);
  text(ellipsize(song.title, w), x, y + 20 * k);
  textFont(BODY_FONT);
  textSize(14 * k);
  fill('#6b6378');
  const status = noPreview.has(song.id) ? '미리듣기가 없는 곡이에요' : previewLoading(song) ? '불러오는 중…' : song.artist;
  text(ellipsize(status, w), x, y + 48 * k);
}

function dockLabel(song) {
  return song === mySong ? '♥ 내 노래' : `플레이리스트 ${trail.length}번째 곡`;
}

function startWords() {
  return trail.length === 1 ? '▶▶ 다음 곡: 가장 가까운 곡으로 이동해요. 점을 눌러도 이동해요.' : '';
}

function dockControls(song, cx, cy, k) {
  const playing = previewPlaying(song);
  addIconButton('prev', cx - 58 * k, cy, 42 * k, previousSong);
  addIconButton(playing ? 'pause' : 'play', cx, cy, 54 * k, togglePlaylistPlay, TINT.lavender);
  addIconButton('next', cx + 58 * k, cy, 42 * k, nextSong);
}

function drawDockWide(b, song, cmp, from) {
  const u = U(), pad = 14 * u, s = b.h - 2 * pad;
  drawCover(song, b.x + pad, b.y + pad, s);
  addHitArea(b.x + pad, b.y + pad, s, s, togglePlaylistPlay);
  const ctrlW = 190 * u, tx = b.x + pad * 2 + s, tw = min(280 * u, (b.w - s - ctrlW - pad * 5) * 0.42);
  push();
  dockTitle(song, tx, b.y + pad, tw, u, dockLabel(song));
  pop();
  drawTags([...song.genres, ...song.tags].slice(0, 3).map(t => '#' + t), tx, b.y + pad + 76 * u, tw, 26 * u, cmp && cmp.sharedTags);
  const sx = tx + tw + pad * 1.5, sw = b.x + b.w - ctrlW - pad - sx;
  push();
  if (cmp && from) drawLinkStats(from, cmp, sx, b.y + pad + 6 * u, sw, u, cmp.why);
  else {
    noStroke();
    fill('#6b6378');
    textFont(BODY_FONT);
    textSize(15 * u);
    textAlign(LEFT, TOP);
    text(startWords(), sx, b.y + pad + 10 * u, sw, b.h - 2 * pad);
  }
  pop();
  const cx = b.x + b.w - ctrlW / 2 - pad / 2, cy = b.y + b.h * 0.38;
  dockControls(song, cx, cy, u);
  const [t, total] = previewTime(song);
  drawProgress(cx - 80 * u, cy + 40 * u, 160 * u, t, total);
}

function drawDockTall(b, song, cmp, from) {
  const k = dockUnit(b), pad = 12 * k, s = 66 * k;
  drawCover(song, b.x + pad, b.y + pad, s);
  addHitArea(b.x + pad, b.y + pad, s, s, togglePlaylistPlay);
  const ctrlW = 170 * k, tx = b.x + pad * 2 + s, tw = b.w - s - ctrlW - pad * 3;
  push();
  dockTitle(song, tx, b.y + pad - 2 * k, tw, k * 0.9, dockLabel(song));
  pop();
  dockControls(song, b.x + b.w - ctrlW / 2 - pad / 2, b.y + pad + s / 2, k * 0.85);
  const sy = b.y + pad * 2 + s, sw = b.w - 2 * pad;
  push();
  if (cmp && from) drawLinkStats(from, cmp, b.x + pad, sy, sw, k * 0.92, cmp.why);
  else {
    noStroke();
    fill('#6b6378');
    textFont(BODY_FONT);
    textSize(15 * k);
    textAlign(LEFT, TOP);
    text(startWords(), b.x + pad, sy, sw, b.h - (sy - b.y) - pad);
  }
  pop();
}

function drawZoomControls(area) {
  const u = U(), size = 44 * u, x = area.x + area.w - 40 * u, y0 = area.y + 36 * u;
  push();
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(x - size / 2 - 8 * u, y0 - size / 2 - 8 * u, size + 16 * u, 4 * (size + 8 * u) + 8 * u, 26 * u);
  pop();
  const step = size + 8 * u, zoom = f => { lastMove = millis(); music.zoomAt(0, 0, f); };
  addIconButton('search', x, y0, size, () => showMapSearch(!(searchBox && searchBox.elt.style.display !== 'none')));
  addIconButton('plus', x, y0 + step, size, () => zoom(1.5));
  addIconButton('minus', x, y0 + 2 * step, size, () => zoom(1 / 1.5));
  addIconButton('home', x, y0 + 3 * step, size, () => { lastMove = millis(); music.fit(); });
  if (searchBox && searchBox.elt.style.display !== 'none') {
    const sw = min(290 * u, area.w - size - 60 * u);
    searchBox.position(x - size / 2 - 16 * u - sw - 10 * u, y0 - 22 * u);
    searchBox.size(sw, 44 * u);
  }
}

// The search field next to the zoom buttons: type a title, press Enter, and the playlist goes there.
function showMapSearch(show) {
  if (!searchBox && show) {
    searchBox = createInput('').attribute('placeholder', '노래 찾기 (제목, 가수)').class('field map-search');
    searchBox.elt.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      let first = true;
      music.suggest(searchBox.value(), list => {
        if (!first) return;   // only the machine's own songs
        first = false;
        const hit = list.find(x => x.song);
        if (!hit) return;
        moveTo(hit.song);
        searchBox.elt.blur();
      });
    });
  }
  if (!searchBox) return;
  if (show) { searchBox.show(); searchBox.elt.focus(); } else searchBox.hide();
}

function mapPressed() {
  pressedOnMap = true;
  dragged = false;
  pressX = mouseX;
  pressY = mouseY;
}

function mapDragged() {
  if (!pressedOnMap) return;
  if (dist(mouseX, mouseY, pressX, pressY) > 6) dragged = true;   // a shaky tap is still a tap
  if (!dragged) return;
  lastMove = millis();
  music.rotateBy(mouseX - pmouseX, mouseY - pmouseY);
}

function mapReleased() {
  if (pressedOnMap && !dragged) {
    const hit = music.songAt(mouseX, mouseY, millis() - lastTouch < 1500 ? 16 * U() : 6);
    if (hit) { lastMove = millis(); moveTo(hit); }
  }
  pressedOnMap = false;
}
