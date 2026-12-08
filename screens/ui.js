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
  return width >= height ? min(width / 1280, height / 800) : min(width / 800, height / 1280);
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
  image(img, x + dc, y, w - 2 * dc, h, sc, 0, sw - 2 * sc, sh);
  image(img, x + w - dc, y, dc, h, sw - sc, 0, sc, sh);
}

function over(x, y, w, h) {
  return mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
}

// A pill button. Screens call this while drawing; a click inside runs onClick.
// options: { color, size (text size), disabled, icon (name drawn before the label) }
function addButton(label, x, y, w, h, onClick, options = {}) {
  const hot = !options.disabled && over(x, y, w, h), lift = hot ? 2 : 0;
  push();
  if (options.disabled) drawingContext.globalAlpha = 0.45;
  drawPill(x, y - lift, w, h, options.color || TINT.cream);
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(options.size || h * 0.4);
  textAlign(CENTER, CENTER);
  text(label, x + w / 2, y + h / 2 - lift + 1);
  pop();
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
  push();
  stroke(INK);
  strokeWeight(2);
  fill(hot ? '#f3ecff' : fillHex);
  circle(cx, cy, size);
  pop();
  drawIcon(name, cx, cy, size * 0.5);
  if (hot) cursor('pointer');
  buttons.push({ x: cx - size / 2, y: cy - size / 2, w: size, h: size, onClick });
}

// Small tag pills in a row; returns the height used.
function drawTags(tags, x, y, maxW, h) {
  push();
  textFont(BODY_FONT);
  textSize(h * 0.48);
  let cx = x, cy = y;
  tags.forEach((t, i) => {
    const w = textWidth(t) + h * 0.9;
    if (cx + w > x + maxW && cx > x) { cx = x; cy += h + 6; }
    drawPill(cx, cy, w, h, i === 0 ? TINT.lavender : TINT.cream);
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

function playPreview(song) {
  stopPreview();
  if (!song.preview) {   // not looked up yet: look it up, then play
    music.details(song, s => { if (s.preview) playPreview(s); else if (s.youtube) window.open(s.youtube); });
    return;
  }
  previewAudio = new Audio(song.preview);
  previewSong = song;
  previewAudio.onended = stopPreview;
  previewAudio.play();
}

function stopPreview() {
  if (previewAudio) previewAudio.pause();
  previewAudio = null;
  previewSong = null;
}

function togglePreview(song) {
  if (previewSong === song) stopPreview();
  else playPreview(song);
}

function restartPreview(song) {
  if (previewSong === song && previewAudio) previewAudio.currentTime = 0;
  else playPreview(song);
}

function previewTime(song) {
  return previewSong === song && previewAudio ? [previewAudio.currentTime, previewAudio.duration || 30] : [0, 30];
}

// ---------- the song card (#5 on the map, #7 today's song) ----------

// Draws a song on the cream card. options: { why, onNext, onClose }
function drawSongCard(song, x, y, w, h, options = {}) {
  const u = w / 640, p = 40 * u;
  image(art.card_cream, x, y, w, h);
  const s = h * 0.5;
  drawCover(song, x + p, y + p, s);
  addHitArea(x + p, y + p, s, s, () => togglePreview(song));
  const playing = previewSong === song;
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
  ty += drawTags([...song.genres, ...song.tags].slice(0, 4).map(t => '#' + t), cx, ty, cw, 28 * u) + 12 * u;
  fill(INK);
  textSize(15 * u);
  const note = options.why || (song.comments.length ? song.comments[song.comments.length - 1].text : song.description);
  wrapText(note, cx, ty, cw, 3, 21 * u);
  pop();

  const [t, total] = previewTime(song), by = y + h - p - 70 * u;
  drawProgress(x + p, by, w - 2 * p, t, total);
  const my = by + 50 * u, mid = x + w / 2;
  addIconButton('prev', mid - 70 * u, my, 40 * u, () => restartPreview(song));
  addIconButton(playing ? 'pause' : 'play', mid, my, 52 * u, () => togglePreview(song), TINT.lavender);
  if (options.onNext) addIconButton('next', mid + 70 * u, my, 40 * u, options.onNext);
  if (options.onClose) addIconButton('close', x + w - p * 0.7, y + p * 0.7, 36 * u, options.onClose);
}
