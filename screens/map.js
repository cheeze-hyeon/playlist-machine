// screens/map.js: #3 flying to the map (state 2), #4 the map (state 3), #5 a song's card on the map.

const MAP_STYLE = {
  textColor: INK, lineColor: 'rgba(58, 51, 70, 0.16)', linkColor: 'rgba(233, 122, 160, 0.9)',
  highlightColor: '#e97aa0', nodeStroke: 'rgba(58, 51, 70, 0.5)',
};

let flightStart = 0;
let landedAt = 0;         // when the visitor's song landed (its bubble pops up)
let popSong = null;       // the song whose bubble shows after a tap on its dot
let popCmp = null;        // how it relates to the visitor's song (music.compare)
let popAt = 0;
let openSong = null;      // the song whose card is showing (#5)
let cardFrom = null;      // the song before it: the card shows how the two relate
let cardCmp = null;
let cardAt = 0;
let cardTrail = [];       // songs opened one after another with "next", drawn as a line on the map
let trailAt = 0;
let dragged = false;
let pressedOnMap = false;
let lastTouch = -9999;    // fingers get a wider reach around dots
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
  openSong = null;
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
    music.focus(mySong, 2.2);
    goTo(3);
    landedAt = millis();
  }
}

// ---------- #4 and #5 ----------

// 지도 보기: the map without putting a song in first (from #1), or with today's song (from #7).
function openMap() {
  openSong = null;
  popSong = null;
  cardTrail = [];
  goTo(3);
  if (todaysSong) {
    music.focus(todaysSong.song, 2.2);
    showPop(todaysSong.song);
  } else music.fit();
}

function drawMapScreen() {
  drawDots();
  const area = drawWindow();
  const today = todaysSong && todaysSong.song;
  music.drawMap({
    area, highlight: [mySong, today].filter(Boolean), unnamed: [mySong, popSong].filter(Boolean), ...MAP_STYLE,
  });
  drawRegions(area);
  drawTrail();
  drawAxes(area);
  const popping = popSong && popSong !== mySong;
  if (mySong) drawMyPin(area, popping);
  if (popping) drawPop(area);
  drawZoomControls(area);
  if (openSong) drawMapCard(area);
  bottomButtons(mySong ? '오늘의 곡 뽑으러 가기 ▶' : null, () => { closeCard(); goTo(4); });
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

// Genre names over their part of the map, fading out as you zoom in.
function drawRegions(area) {
  if (!music.home) return;
  const fade = constrain(map(music.view.zoom / music.home.zoom, 1.4, 3.5, 1, 0), 0, 1);
  if (fade <= 0) return;
  const u = U();
  clipped(area, () => {
    textFont(TITLE_FONT);
    textSize(28 * u);
    textAlign(CENTER, CENTER);
    strokeJoin(ROUND);
    drawingContext.globalAlpha = fade;
    for (const r of music.regions()) {
      stroke(PAPER);
      strokeWeight(7 * u);
      fill(lerpColor(color(music.genreColor(r.genre)), color(INK), 0.45));
      text(r.genre, r.x, r.y);
    }
  });
}

// What the two directions of the map mean: the tags most typical of each edge (music.axes), and
// 잔잔한 / 신나는 when left to right really follows energy (the map is turned that way as far as it goes).
function drawAxes(area) {
  const axes = music.axes;
  if (!axes) return;
  const u = U(), n = narrow() ? 2 : 3, tags = list => list.slice(0, n).map(t => '#' + t).join(' ');
  const h = 30 * u, y = area.y + area.h - h - 12 * u;
  push();
  textFont(TITLE_FONT);
  textSize(max(12, 14 * u));
  const pill = (label, x, yy, alignRight) => {
    const w = textWidth(label) + 26 * u, px = alignRight ? x - w : x;
    drawingContext.globalAlpha = 0.93;
    drawPill(px, yy, w, h, TINT.cream);
    drawingContext.globalAlpha = 1;
    noStroke();
    fill(INK);
    textAlign(CENTER, CENTER);
    text(label, px + w / 2, yy + h / 2 + 1);
  };
  const energy = axes.x.fit >= 0.4;
  pill(`← ${energy ? '잔잔한 ' : ''}${tags(axes.x.left)}`, area.x + 12 * u, y, false);
  pill(`${tags(axes.x.right)}${energy ? ' 신나는' : ''} →`, area.x + area.w - 12 * u, y, true);
  if (axes.y.top.length) pill(`↑ ${tags(axes.y.top)}`, area.x + 12 * u, area.y + 12 * u, false);
  if (axes.y.bottom.length) pill(`↓ ${tags(axes.y.bottom)}`, area.x + 12 * u, y - h - 8 * u, false);
  pop();
}

// The visitor's song: rings around its dot and a bubble with its cover, at any zoom (a small tag
// while another song's bubble is open). Off the screen, a marker at the edge points to it.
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
    addHitArea(ex - tw / 2, ey - th / 2, tw, th, () => music.focus(mySong, max(music.view.zoom, 1.2)));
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
    return;
  }
  const k = easeBack(since(landedAt, 450)), s = 52 * u, pad = 10 * u;
  push();
  textFont(TITLE_FONT);
  textSize(17 * u);
  const words = max(textWidth(mySong.title), 80 * u);
  pop();
  const b = bubbleBox(p.x, p.y, s + pad * 3 + min(words, 190 * u), s + pad * 2, area, 16 * u);
  drawBubble(b, k, '#fff4f7');
  scaledAt(p.x, p.y, k, () => {
    drawCover(mySong, b.x + pad, b.y + pad, s);
    const tx = b.x + pad * 2 + s, tw = b.w - s - pad * 3;
    noStroke();
    textAlign(LEFT, TOP);
    textFont(TITLE_FONT);
    fill('#e97aa0');
    textSize(13 * u);
    text('♥ 내 노래', tx, b.y + pad + 1 * u);
    fill(INK);
    textSize(17 * u);
    text(ellipsize(mySong.title, tw), tx, b.y + pad + 18 * u);
    textFont(BODY_FONT);
    textSize(13 * u);
    fill('#6b6378');
    text(ellipsize(mySong.artist, tw), tx, b.y + pad + 39 * u);
  });
  if (k > 0.9) addHitArea(b.x, b.y, b.w, b.h, () => openCard(mySong));
}

function showPop(song) {
  if (popSong === song) return;
  popSong = song;
  popAt = millis();
  popCmp = mySong && song !== mySong ? music.compare(mySong, song) : null;
  coverOf(song);   // start looking up its cover
}

// The bubble over a tapped dot: cover (tap to listen), title, artist, how close it is to the
// visitor's song, and 자세히 for the full card.
function drawPop(area) {
  const u = U(), p = music.screenPos(popSong);
  if (!p) return;
  push();
  noFill();
  stroke('#e97aa0');
  strokeWeight(3);
  circle(p.x, p.y, 30 * u);
  pop();
  const k = easeBack(since(popAt, 350)), s = 66 * u, pad = 12 * u, rowH = popCmp ? 22 * u : 0;
  const w = narrow() ? area.w * 0.9 : 340 * u, h = s + pad * 2 + rowH;
  const b = bubbleBox(p.x, p.y, w, h, area, 18 * u);
  drawBubble(b, k);
  const playing = previewPlaying(popSong);
  scaledAt(p.x, p.y, k, () => {
    drawCover(popSong, b.x + pad, b.y + pad, s);
    noStroke();
    fill(255, 255, 255, 200);
    circle(b.x + pad + s / 2, b.y + pad + s / 2, s * 0.44);
    drawIcon(playing ? 'pause' : 'play', b.x + pad + s / 2 + (playing ? 0 : 2 * u), b.y + pad + s / 2, s * 0.22, previewLoading(popSong) ? 110 : 255);
    const tx = b.x + pad * 2 + s, tw = b.w - s - pad * 3;
    noStroke();
    textAlign(LEFT, TOP);
    textFont(TITLE_FONT);
    fill(INK);
    textSize(18 * u);
    text(ellipsize(popSong.title, tw), tx, b.y + pad);
    textFont(BODY_FONT);
    textSize(13 * u);
    fill('#6b6378');
    text(ellipsize(popSong.artist, tw), tx, b.y + pad + 24 * u);
    text(ellipsize([popSong.genre, ...popSong.tags.slice(0, 2)].filter(Boolean).map(t => '#' + t).join(' '), tw - 80 * u), tx, b.y + pad + 46 * u);
    if (popCmp) {
      textFont(TITLE_FONT);
      fill('#e97aa0');
      textSize(14 * u);
      text(ellipsize(`내 노래와 ${popCmp.of.toLocaleString()}곡 중 ${popCmp.rank.toLocaleString()}번째로 가까워요`, b.w - pad * 2), b.x + pad, b.y + pad + s + 6 * u);
    }
  });
  if (k < 0.9) return;
  addHitArea(b.x, b.y, b.w, b.h, () => openCard(popSong));
  addHitArea(b.x + pad, b.y + pad, s, s, () => togglePreview(popSong));
  addButton('자세히 ▸', b.x + b.w - pad - 84 * u, b.y + pad + s - 30 * u, 84 * u, 30 * u, () => openCard(popSong),
    { color: TINT.lavender, size: 14 * u });
}

// The line through the songs opened one after another with "next"; the newest part draws itself.
function drawTrail() {
  if (cardTrail.length < 2) return;
  const pts = cardTrail.map(s => music.screenPos(s)).filter(Boolean), grow = easeOut(since(trailAt, 450));
  push();
  stroke('#e97aa0');
  strokeWeight(3);
  drawingContext.setLineDash([7, 6]);
  noFill();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], k = i === pts.length - 1 ? grow : 1;
    line(a.x, a.y, lerp(a.x, b.x, k), lerp(a.y, b.y, k));
  }
  drawingContext.setLineDash([]);
  noStroke();
  fill('#e97aa0');
  for (const q of pts) circle(q.x, q.y, 9);
  pop();
}

function drawMapCard(area) {
  const u = U(), k = easeOut(since(cardAt, 280));
  const cw = narrow() ? area.w * 0.92 : min(area.w * 0.94, 660 * u), ch = cw * (narrow() ? 1.45 : 0.64);
  const cx = area.x + (area.w - cw) / 2, cy = area.y + (area.h - ch) / 2 + (1 - k) * 36 * u;
  addHitArea(cx, cy, cw, ch, () => {});   // clicks on the card stay on the card
  push();
  drawingContext.globalAlpha = k;
  drawSongCard(openSong, cx, cy, cw, ch, {
    onClose: closeCard, onNext: nextSong, link: cardCmp && { from: cardFrom, cmp: cardCmp },
  });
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
  const step = size + 8 * u;
  addIconButton('search', x, y0, size, () => showMapSearch(!(searchBox && searchBox.elt.style.display !== 'none')));
  addIconButton('plus', x, y0 + step, size, () => music.zoomAt(area.x + area.w / 2, area.y + area.h / 2, 1.5));
  addIconButton('minus', x, y0 + 2 * step, size, () => music.zoomAt(area.x + area.w / 2, area.y + area.h / 2, 1 / 1.5));
  addIconButton('home', x, y0 + 3 * step, size, () => music.fit());
  if (searchBox && searchBox.elt.style.display !== 'none') {
    const sw = min(290 * u, area.w - size - 60 * u);
    searchBox.position(x - size / 2 - 16 * u - sw - 10 * u, y0 - 22 * u);
    searchBox.size(sw, 44 * u);
  }
}

// The search field next to the zoom buttons: type a title, press Enter, and the map goes there.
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
        closeCard();
        showPop(hit.song);
        music.focus(hit.song, 2.5);
        searchBox.elt.blur();
      });
    });
  }
  if (!searchBox) return;
  if (show) { searchBox.show(); searchBox.elt.focus(); } else searchBox.hide();
}

// The full card. from: the song shown next to it (the visitor's, when there is one).
function openCard(song, from = mySong && song !== mySong ? mySong : null) {
  if (openSong !== song) stopPreview();
  openSong = song;
  cardFrom = from;
  cardCmp = from ? music.compare(from, song) : null;
  cardAt = millis();
  cardTrail = [song];
  popSong = null;
}

function closeCard() {
  stopPreview();
  openSong = null;
}

function nextSong() {   // the most similar song not yet opened
  const next = music.recommend(openSong, { serendipity: 0, count: 1, exclude: cardTrail })[0];
  if (!next) return;
  stopPreview();
  cardFrom = openSong;
  openSong = next.song;
  cardCmp = music.compare(cardFrom, openSong);
  cardAt = trailAt = millis();
  cardTrail.push(next.song);
  music.focus(next.song, max(music.view.zoom, 1.5));
}

function mapPressed() {
  pressedOnMap = true;
  dragged = false;
}

function mapDragged() {
  if (!pressedOnMap) return;
  dragged = true;
  music.panBy(mouseX - pmouseX, mouseY - pmouseY);
}

function mapReleased() {
  if (pressedOnMap && !dragged) {
    const hit = music.songAt(mouseX, mouseY, millis() - lastTouch < 1500 ? 16 * U() : 6);
    if (hit === mySong) openCard(mySong);
    else if (hit) { closeCard(); showPop(hit); }
    else { closeCard(); popSong = null; }
  }
  pressedOnMap = false;
}
