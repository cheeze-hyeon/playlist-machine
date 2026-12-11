// screens/ui.js: the shared look of every screen: pictures, colours, fonts, buttons, covers, the preview player.
// The pictures are in assets/ui (hand-drawn style, made with an image model; see assets/ui/README.md).

const INK = '#3a3346';
const PAPER = '#fffaf1';
const TINT = { cream: '#ffffff', pink: '#f7cfdb', green: '#d6e8b8', lavender: '#e0d6fa', yellow: '#fbe3a0', blue: '#d3e6f8' };
const GENRE_COLORS = { '댄스/POP': '#b9a5ee', '발라드': '#93d3b1', '힙합/R&B': '#f2a3b9', '밴드/록': '#f1c75f', '인디/포크': '#93c2ec' };
const TITLE_FONT = 'Jua';
const BODY_FONT = 'Gowun Dodum';
const ICONS = ['play', 'pause', 'prev', 'next', 'shuffle', 'repeat', 'close', 'heart', 'search', 'plus', 'minus', 'home'];

let art = {};
let machineLayout;   // where the nine album slots and the dispense opening are on the machine picture

function preloadArt() {
  for (const n of ['vending_machine', 'panel_pink', 'card_cream', 'ribbon', 'speech_bubble', 'pill', 'cloud_1', 'cloud_2']) {
    art[n] = loadImage(`assets/ui/${n}.webp`);
  }
  for (const n of ICONS) art['icon_' + n] = loadImage(`assets/ui/icon_${n}.png`);
  for (let i = 1; i <= 4; i++) art['cover_' + i] = loadImage(`assets/ui/cover_${i}.jpg`);
  art.paper = loadImage('assets/ui/paper.jpg');
  for (const k of ['twin', 'like', 'jump', 'up', 'down', 'flip', 'hate', 'far', 'random']) art['product_' + k] = loadImage(`assets/ui/product_${k}.png`);
  machineLayout = loadJSON('assets/ui/vending_machine.json');
}

// The fonts come from Google Fonts in small slices, fetched only for characters a page uses. Text drawn
// on a canvas does not ask for them, so every character the screens draw is asked for here once.
let glyphsWanted = '';
const glyphsAsked = new Set();

function watchFonts() {
  const draw = window.text;
  window.text = (str, ...rest) => {
    for (const ch of String(str)) if (!glyphsAsked.has(ch)) { glyphsAsked.add(ch); glyphsWanted += ch; }
    return draw(str, ...rest);
  };
  setInterval(() => {
    if (!glyphsWanted) return;
    for (const family of [TITLE_FONT, BODY_FONT]) document.fonts.load(`20px "${family}"`, glyphsWanted);
    glyphsWanted = '';
  }, 200);
}

// One design unit: 1 at 1280 x 800 (or 800 x 1280 standing up), smaller or larger with the window.
function U() {
  const u = width >= height ? min(width / 1280, height / 800) : min(width / 800, height / 1280);
  return width < 500 ? max(u, 0.6) : u;   // phones: big enough to read and tap
}

// Narrow screens (phones held upright) stack things instead of putting them side by side.
function narrow() {
  return width < 600 && height > width;
}

// ---------- motion ----------

let screenAt = 0;   // when the current screen appeared (set by goTo in sketch.js)

// 0 to 1 over `ms` milliseconds after `start`.
function since(start, ms) {
  return constrain((millis() - start) / ms, 0, 1);
}

function easeOut(t) {
  return 1 - pow(1 - t, 3);
}

function easeBack(t) {   // overshoots a little, then settles: things pop in
  const c = 1.7;
  return 1 + (c + 1) * pow(t - 1, 3) + c * pow(t - 1, 2);
}

// Draws what `draw` draws, scaled by k around (cx, cy).
function scaledAt(cx, cy, k, draw) {
  push();
  translate(cx, cy);
  scale(max(k, 0.001));
  translate(-cx, -cy);
  draw();
  pop();
}

// ---------- backgrounds ----------

let dotsLayer = null;

function drawDots() {
  if (!dotsLayer || dotsLayer.width !== width || dotsLayer.height !== height) {
    if (dotsLayer) dotsLayer.remove();
    dotsLayer = createGraphics(width, height);
    dotsLayer.background('#cfdcb2');
    dotsLayer.noStroke();
    dotsLayer.fill(255, 251, 240, 215);
    const s = 56 * max(0.6, U());
    for (let y = s / 2, row = 0; y < height + s; y += s * 0.87, row++) {
      for (let x = (row % 2) * s / 2; x < width + s; x += s) dotsLayer.circle(x, y, s * 0.3);
    }
  }
  image(dotsLayer, 0, 0);
}

function drawPaper() {
  image(art.paper, 0, 0, width, height);
}

// ---------- buttons ----------

const pillCache = new Map();

function pillImage(hex) {   // the pill picture coloured once per colour (tinting every frame is slow)
  if (!pillCache.has(hex)) {
    const src = art.pill, img = createImage(src.width, src.height);
    img.copy(src, 0, 0, src.width, src.height, 0, 0, src.width, src.height);
    const c = color(hex);
    img.loadPixels();
    for (let i = 0; i < img.pixels.length; i += 4) {
      img.pixels[i] *= red(c) / 255;
      img.pixels[i + 1] *= green(c) / 255;
      img.pixels[i + 2] *= blue(c) / 255;
    }
    img.updatePixels();
    pillCache.set(hex, img);
  }
  return pillCache.get(hex);
}

// A hand-drawn pill of any width: the two round ends and a stretched middle.
function drawPill(x, y, w, h, hex = TINT.cream) {
  const img = pillImage(hex), sw = img.width, sh = img.height, sc = sh * 0.5, dc = min(h * 0.5, w / 2);
  image(img, x, y, dc, h, 0, 0, sc, sh);
  if (w - 2 * dc >= 0.5) image(img, x + dc, y, w - 2 * dc, h, sc, 0, sw - 2 * sc, sh);   // (a width of 0 would draw it whole)
  image(img, x + w - dc, y, dc, h, sw - sc, 0, sc, sh);
}

function over(x, y, w, h) {
  return mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
}

// How big a button is as its screen appears: each pops in a little after the one before.
function popIn() {
  return easeBack(since(screenAt + 40 * min(buttons.length, 8), 320));
}

// A pill button. Screens call this while drawing; a click inside runs onClick.
// options: { color, size (text size), disabled, scale (1: normal) }
function addButton(label, x, y, w, h, onClick, options = {}) {
  const hot = !options.disabled && over(x, y, w, h), lift = hot ? 2 : 0;
  scaledAt(x + w / 2, y + h / 2, popIn() * (options.scale || 1) * (hot ? 1.03 : 1), () => {
    if (options.disabled) drawingContext.globalAlpha = 0.45;
    drawPill(x, y - lift, w, h, options.color || TINT.cream);
    noStroke();
    fill(INK);
    textFont(TITLE_FONT);
    textSize(options.size || h * 0.4);
    textAlign(CENTER, CENTER);
    text(label, x + w / 2, y + h / 2 - lift + 1);
  });
  if (hot) cursor('pointer');
  if (!options.disabled) buttons.push({ x, y, w, h, onClick });
}

// A click area with nothing drawn (e.g. the machine itself).
function addHitArea(x, y, w, h, onClick) {
  if (over(x, y, w, h)) cursor('pointer');
  buttons.push({ x, y, w, h, onClick });
}

function drawIcon(name, cx, cy, size, alpha = 255) {
  const img = art['icon_' + name], s = size / max(img.width, img.height);
  push();
  tint(255, alpha);
  image(img, cx - (img.width * s) / 2, cy - (img.height * s) / 2, img.width * s, img.height * s);
  pop();
}

// A round icon button: a soft circle with the icon in it.
function addIconButton(name, cx, cy, size, onClick, fillHex = PAPER) {
  const hot = over(cx - size / 2, cy - size / 2, size, size);
  scaledAt(cx, cy, popIn() * (hot ? 1.08 : 1), () => {
    stroke(INK);
    strokeWeight(2);
    fill(hot ? '#f3ecff' : fillHex);
    circle(cx, cy, size);
    drawIcon(name, cx, cy, size * 0.5);
  });
  if (hot) cursor('pointer');
  buttons.push({ x: cx - size / 2, y: cy - size / 2, w: size, h: size, onClick });
}

// Small tag pills in a row; returns the height used. lit: tags drawn in lavender (the rest cream).
function drawTags(tags, x, y, maxW, h, lit = null) {
  push();
  textFont(BODY_FONT);
  textSize(h * 0.48);
  let cx = x, cy = y;
  tags.forEach((t, i) => {
    const w = textWidth(t) + h * 0.9;
    if (cx + w > x + maxW && cx > x) { cx = x; cy += h + 6; }
    drawPill(cx, cy, w, h, (lit ? lit.includes(t.replace(/^#/, '')) : i === 0) ? TINT.lavender : TINT.cream);
    noStroke();
    fill(INK);
    textAlign(CENTER, CENTER);
    text(t, cx + w / 2, cy + h / 2 + 1);
    cx += w + 8;
  });
  pop();
  return cy + h - y;
}

function drawProgress(x, y, w, t, total) {
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill('#f1eadf');
  rect(x, y, w, 8, 4);
  noStroke();
  fill('#b9a5ee');
  rect(x + 1, y + 1, (w - 2) * constrain(t / (total || 30), 0, 1), 6, 3);
  fill(INK);
  textFont(BODY_FONT);
  textSize(13 * max(0.8, U()));
  textAlign(LEFT, TOP);
  text(clock(t), x, y + 14);
  textAlign(RIGHT, TOP);
  text(clock(total || 30), x + w, y + 14);
  pop();
}

function clock(s) {
  s = Math.floor(s || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// The string, cut with … to fit in width w (in the current font).
function ellipsize(str, w) {
  str = String(str || '');
  if (textWidth(str) <= w) return str;
  let lo = 0, hi = str.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(str.slice(0, mid) + '…') <= w) lo = mid; else hi = mid - 1;
  }
  return str.slice(0, lo) + '…';
}

// Text that wraps inside a width, at most `lines` lines.
function wrapText(str, x, y, w, lines, leading) {
  const words = String(str || '').split(/\s+/);
  let line = '', n = 0;
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (textWidth(next) > w && line) {
      text(n === lines - 1 ? line + '…' : line, x, y + n * leading);
      if (++n >= lines) return;
      line = word;
    } else line = next;
  }
  if (line) text(line, x, y + n * leading);
}

// ---------- album covers ----------

const covers = new Map();   // song id -> p5.Image, null (none found) or 'loading'

function coverOf(song) {
  if (!song) return art.cover_1;
  const c = covers.get(song.id);
  if (c && c !== 'loading') return c;
  if (c === undefined) {
    covers.set(song.id, 'loading');
    const load = s => {
      if (s && s.cover) loadImage(s.cover, img => covers.set(song.id, img), () => covers.set(song.id, null));
      else covers.set(song.id, null);
    };
    if (song.cover) load(song);
    else music.details(song, load);   // most songs get their cover from iTunes only when shown
  }
  return placeholderCover(song);
}

function placeholderCover(song) {
  let h = 0;
  for (const ch of song.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return art['cover_' + (1 + (h % 4))];
}

function drawCover(song, x, y, s) {
  push();
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.roundRect(x, y, s, s, s * 0.06);
  drawingContext.clip();
  image(coverOf(song), x, y, s, s);
  drawingContext.restore();
  noFill();
  stroke(INK);
  strokeWeight(2);
  rect(x, y, s, s, s * 0.06);
  pop();
}

// ---------- 30-second previews ----------

let previewAudio = null;
let previewSong = null;
let lastPlayed = null;            // the song in the now-playing bar: what is playing, or the last one played
let previewMissing = new Set();   // songs no store has a preview for (ids)
let audioEl = null;               // one audio element for every preview, unlocked by the first tap
const SILENCE = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// Phones only let sound start from a tap; sound that starts later (when a card drops out) needs an audio
// element that a tap has played once. sketch.js calls this on every press.
function unlockAudio() {
  if (audioEl) return;
  audioEl = new Audio();
  audioEl.preload = 'auto';
  audioEl.src = SILENCE;
  audioEl.play().then(() => audioEl.pause()).catch(() => {});
}

// options: { onEnd (instead of stopping), quiet (no YouTube when there is no preview) }
function playPreview(song, options = {}) {
  stopPreview();
  previewSong = song;
  if (lastPlayed !== song) {
    lastPlayed = song;
    if (typeof onNowPlaying === 'function') onNowPlaying(song);   // the phone follows what you hear (phone.js)
  }
  const ends = /exp=(\d+)/.exec(song.preview || ''), stale = ends && Number(ends[1]) * 1000 < Date.now() + 60000;
  if (!song.preview || stale) {   // not looked up yet, or its link has run out: look it up, then play
    music.details(song, s => {
      if (previewSong !== song) return;   // something else was played meanwhile
      if (s.preview) playPreview(s, options);
      else {
        previewSong = null;
        previewMissing.add(song.id);
        if (options.onMissing) options.onMissing(song);
        else if (s.youtube && !options.quiet) window.open(s.youtube);
      }
    });
    return;
  }
  previewMissing.delete(song.id);
  previewAudio = audioEl || new Audio();
  previewAudio.onended = null;
  previewAudio.onerror = null;
  previewAudio.src = song.preview;
  previewAudio.onended = () => (options.onEnd ? options.onEnd() : stopPreview());
  previewAudio.onerror = () => {   // a link that stopped working: look it up again once
    if (previewSong !== song || options.retried) return;
    previewAudio = null;
    music.details(song, s => previewSong === song && playPreview(s, { ...options, retried: true }), { fresh: true });
  };
  previewAudio.play().catch(() => {});   // not allowed yet (no tap): it shows as paused, a tap plays it
}

function stopPreview() {
  if (previewAudio) { previewAudio.onended = null; previewAudio.onerror = null; previewAudio.pause(); }
  previewAudio = null;
  previewSong = null;
}

// Play / pause, like a phone: pausing keeps the song in the now-playing bar.
function togglePreview(song) {
  if (previewSong === song && previewAudio) previewAudio.paused ? previewAudio.play() : previewAudio.pause();
  else if (previewSong !== song) playPreview(song);
}

// Playing, or being looked up to play (not paused).
function previewPlaying(song) {
  return previewSong === song && !(previewAudio && previewAudio.paused);
}

function restartPreview(song) {
  if (previewSong === song && previewAudio) previewAudio.currentTime = 0;
  else playPreview(song);
}

function previewLoading(song) {
  return previewSong === song && !previewAudio;
}

function previewTime(song) {
  return previewSong === song && previewAudio ? [previewAudio.currentTime, previewAudio.duration || 30] : [0, 30];
}

// ---------- the song card (#5 on the map, #7 today's song) ----------

// Draws a song on the cream card. options: { why, onNext, onClose, link: { from, cmp } (how it relates
// to the song before: drawn in place of the note) }
function drawSongCard(song, x, y, w, h, options = {}) {
  if (h > w * 0.9) return drawSongCardTall(song, x, y, w, h, options);
  const u = w / 640, p = 40 * u;
  image(art.card_cream, x, y, w, h);
  const s = h * 0.5;
  drawCover(song, x + p, y + p, s);
  addHitArea(x + p, y + p, s, s, () => togglePreview(song));
  const playing = previewPlaying(song);
  push();
  noStroke();
  fill(255, 255, 255, 200);
  circle(x + p + s / 2, y + p + s / 2, s * 0.32);
  pop();
  drawIcon(playing ? 'pause' : 'play', x + p + s / 2 + (playing ? 0 : 3 * u), y + p + s / 2, s * 0.16);

  const cx = x + p + s + 26 * u, cw = x + w - p - cx;
  push();
  noStroke();
  fill(INK);
  textAlign(LEFT, TOP);
  textFont(TITLE_FONT);
  textSize(30 * u);
  wrapText(song.title, cx, y + p, cw, 2, 34 * u);
  const titleLines = textWidth(song.title) > cw ? 2 : 1;
  textFont(BODY_FONT);
  textSize(17 * u);
  fill('#6b6378');
  text(song.artist, cx, y + p + titleLines * 34 * u + 6 * u);
  let ty = y + p + titleLines * 34 * u + 36 * u;
  const link = options.link && options.link.cmp;
  ty += drawTags([...song.genres, ...song.tags].slice(0, 4).map(t => '#' + t), cx, ty, cw, 28 * u, link && link.sharedTags) + 12 * u;
  fill(INK);
  textSize(15 * u);
  if (link) drawLinkStats(options.link.from, link, cx, ty, cw, u, options.why);
  else wrapText(options.why || noteOf(song), cx, ty, cw, 3, 21 * u);
  pop();

  const [t, total] = previewTime(song), by = y + h - p - 70 * u;
  drawProgress(x + p, by, w - 2 * p, t, total);
  const my = by + 50 * u, mid = x + w / 2;
  addIconButton('prev', mid - 70 * u, my, 40 * u, () => restartPreview(song));
  addIconButton(playing ? 'pause' : 'play', mid, my, 52 * u, () => togglePreview(song), TINT.lavender);
  if (options.onNext) addIconButton('next', mid + 70 * u, my, 40 * u, options.onNext);
  if (options.onClose) addIconButton('close', x + w - p * 0.7, y + p * 0.7, 36 * u, options.onClose);
}

// The same card for phones: cover on top, words under it, player at the bottom.
function drawSongCardTall(song, x, y, w, h, options) {
  const u = w / 400, p = 30 * u, s = w * 0.5, playing = previewPlaying(song);
  image(art.card_cream, x, y, w, h);
  const cx = x + (w - s) / 2;
  drawCover(song, cx, y + p, s);
  addHitArea(cx, y + p, s, s, () => togglePreview(song));
  push();
  noStroke();
  fill(255, 255, 255, 200);
  circle(cx + s / 2, y + p + s / 2, s * 0.3);
  pop();
  drawIcon(playing ? 'pause' : 'play', cx + s / 2 + (playing ? 0 : 3 * u), y + p + s / 2, s * 0.15);
  let ty = y + p + s + 18 * u;
  push();
  noStroke();
  fill(INK);
  textAlign(LEFT, TOP);
  textFont(TITLE_FONT);
  textSize(26 * u);
  wrapText(song.title, x + p, ty, w - 2 * p, 2, 30 * u);
  ty += (textWidth(song.title) > w - 2 * p ? 2 : 1) * 30 * u + 4 * u;
  textFont(BODY_FONT);
  textSize(16 * u);
  fill('#6b6378');
  text(song.artist, x + p, ty);
  ty += 28 * u;
  const link = options.link && options.link.cmp;
  ty += drawTags([...song.genres, ...song.tags].slice(0, 4).map(t => '#' + t), x + p, ty, w - 2 * p, 28 * u, link && link.sharedTags) + 12 * u;
  fill(INK);
  textSize(15 * u);
  if (link) drawLinkStats(options.link.from, link, x + p, ty, w - 2 * p, u, options.why);
  else wrapText(options.why || noteOf(song), x + p, ty, w - 2 * p, 3, 21 * u);
  pop();
  const [t, total] = previewTime(song), by = y + h - p - 76 * u;
  drawProgress(x + p, by, w - 2 * p, t, total);
  const my = by + 54 * u, mid = x + w / 2;
  addIconButton('prev', mid - 64 * u, my, 42 * u, () => restartPreview(song));
  addIconButton(playing ? 'pause' : 'play', mid, my, 54 * u, () => togglePreview(song), TINT.lavender);
  if (options.onNext) addIconButton('next', mid + 64 * u, my, 42 * u, options.onNext);
  if (options.onClose) addIconButton('close', x + w - p * 0.8, y + p * 0.8, 38 * u, options.onClose);
}

function noteOf(song) {
  return song.comments.length ? song.comments[song.comments.length - 1].text : song.description;
}

// ---------- between two songs ----------

// How a song relates to the one before it (cmp from music.compare): where it came from and why,
// how close it is among all songs, and its energy and brightness next to the other song's.
// About 84 units high.
function drawLinkStats(from, cmp, x, y, w, u, why) {
  push();
  noStroke();
  fill(INK);
  textAlign(LEFT, TOP);
  textFont(TITLE_FONT);
  textSize(16 * u);
  const name = from === mySong ? '내 노래' : `「${from.title}」`;
  text(ellipsize(`${name}에서 · ${why || cmp.why}`, w), x, y);

  // closeness: a bar, and the rank among all songs
  const by = y + 28 * u;
  textFont(BODY_FONT);
  textSize(14 * u);
  const rank = `${cmp.of.toLocaleString()}곡 중 ${cmp.rank.toLocaleString()}번째`;
  const lw = textWidth('가까운 정도') + 10 * u, bw = max(40 * u, w - lw - textWidth(rank) - 12 * u);
  fill('#6b6378');
  text('가까운 정도', x, by);
  stroke(INK);
  strokeWeight(1.5);
  fill('#f1eadf');
  rect(x + lw, by + 2 * u, bw, 14 * u, 7 * u);
  noStroke();
  fill('#e97aa0');
  rect(x + lw + 1, by + 3 * u, (bw - 2) * cmp.closeness, 12 * u, 6 * u);
  fill(INK);
  text(rank, x + lw + bw + 10 * u, by);

  // energy and brightness: where each song sits, an arrow from the song before to this one
  const sy = by + 30 * u, half = (w - 14 * u) / 2;
  slider('에너지', cmp.energy, x, sy, half, u);
  slider('밝기', cmp.valence, x + half + 14 * u, sy, half, u);
  pop();
}

function slider(label, [a, b], x, y, w, u) {
  noStroke();
  fill('#6b6378');
  textFont(BODY_FONT);
  textSize(14 * u);
  textAlign(LEFT, TOP);
  text(label, x, y);
  const lx = x + textWidth(label) + 10 * u, lw = w - (lx - x) - 8 * u, my = y + 10 * u;
  stroke('#cfc6d8');
  strokeWeight(3 * u);
  line(lx, my, lx + lw, my);
  if (a == null || b == null) return;
  const ax = lx + lw * a, bx = lx + lw * b;
  stroke('#e97aa0');
  strokeWeight(2 * u);
  if (abs(bx - ax) > 8 * u) {
    line(ax, my, bx, my);
    const d = bx > ax ? 1 : -1;
    line(bx - d * 6 * u, my - 4 * u, bx - d * 1 * u, my);
    line(bx - d * 6 * u, my + 4 * u, bx - d * 1 * u, my);
  }
  stroke(INK);
  strokeWeight(1.5);
  fill(PAPER);
  circle(ax, my, 9 * u);
  fill('#e97aa0');
  circle(bx, my, 11 * u);
}

// ---------- speech bubbles on the map ----------

// A rounded box with a tail pointing at (px, py), placed above the point (or below near the top),
// kept inside `area`. Returns the box { x, y, w, h }. k: pop-in scale.
function bubbleBox(px, py, w, h, area, gap) {
  const below = py - gap - h < area.y + 6;
  const x = constrain(px - w / 2, area.x + 8, area.x + area.w - w - 8);
  const y = below ? py + gap : py - gap - h;
  return { x, y, w, h, below, px, py };
}

function drawBubble(b, k = 1, fillHex = PAPER) {
  scaledAt(b.px, b.py, k, () => {
    const r = 16 * U(), tw = 11 * U(), tx = constrain(b.px, b.x + r + tw, b.x + b.w - r - tw);
    const ty = b.below ? b.y : b.y + b.h, tip = b.below ? b.py + 6 : b.py - 6;
    noStroke();
    fill(58, 51, 70, 28);
    rect(b.x + 4, b.y + 6, b.w, b.h, r);
    stroke(INK);
    strokeWeight(2.2);
    fill(fillHex);
    rect(b.x, b.y, b.w, b.h, r);
    triangle(tx - tw, ty, tx + tw, ty, b.px, tip);
    noStroke();
    rect(tx - tw + 2, ty - (b.below ? -2 : 3), 2 * tw - 4, 4);   // hides the box edge inside the tail
  });
}
