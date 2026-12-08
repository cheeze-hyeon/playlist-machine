// screens/map.js: #3 flying to the map (state 2), #4 the map (state 3), #5 a song's card on the map.

const MAP_STYLE = {
  textColor: INK, lineColor: 'rgba(58, 51, 70, 0.16)', linkColor: 'rgba(233, 122, 160, 0.9)',
  highlightColor: '#e97aa0', nodeStroke: 'rgba(58, 51, 70, 0.5)',
};

let flightStart = 0;
let openSong = null;      // the song whose card is showing (#5)
let cardTrail = [];       // songs already opened with "next", so it keeps finding new ones
let dragged = false;
let pressedOnMap = false;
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
  }
}

// ---------- #4 and #5 ----------

// 지도 보기: the map without putting a song in first (from #1), or with today's song (from #7).
function openMap() {
  openSong = null;
  goTo(3);
  if (todaysSong) music.focus(todaysSong.song, 2.2);
  else music.fit();
}

function drawMapScreen() {
  drawDots();
  const area = drawWindow(), u = U();
  music.drawMap({ area, highlight: [mySong, todaysSong && todaysSong.song].filter(Boolean), ...MAP_STYLE });
  drawZoomControls(area);
  if (openSong) {
    const cw = min(area.w * 0.94, 660 * u), ch = cw * 0.64;
    const cx = area.x + (area.w - cw) / 2, cy = area.y + (area.h - ch) / 2;
    addHitArea(cx, cy, cw, ch, () => {});   // clicks on the card stay on the card
    drawSongCard(openSong, cx, cy, cw, ch, { onClose: closeCard, onNext: nextSong });
  }
  bottomButtons(mySong ? '오늘의 곡 뽑으러 가기 ▶' : null, () => { closeCard(); goTo(4); });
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
    searchBox.position(x - size / 2 - 16 * u - 300 * u, y0 - 22 * u);
    searchBox.size(290 * u, 44 * u);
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
        if (hit) { openCard(hit.song); music.focus(hit.song, 2.5); }
      });
    });
  }
  if (!searchBox) return;
  if (show) { searchBox.show(); searchBox.elt.focus(); } else searchBox.hide();
}

function openCard(song) {
  if (openSong !== song) stopPreview();
  openSong = song;
  cardTrail = [song];
}

function closeCard() {
  stopPreview();
  openSong = null;
}

function nextSong() {   // the most similar song not yet opened
  const next = music.recommend(openSong, { serendipity: 0, count: 1, exclude: cardTrail })[0];
  if (!next) return;
  stopPreview();
  openSong = next.song;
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
    const hit = music.songAt(mouseX, mouseY);
    if (hit) openCard(hit);
    else closeCard();
  }
  pressedOnMap = false;
}
