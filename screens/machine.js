// screens/machine.js: #1 the machine (state 0) with the album player, and #2 the input panel (state 1),
// where the visitor puts in a song or a sentence: the coin for the vending machine (screens/vend.js).

let shelf = [];            // the nine songs in the machine window
let shelfChangedAt = 0;
let shelfSwapAt = Array(9).fill(-9999);   // when each slot got its album (it pops in)
let flyingAlbum = null;    // an album on its way from a slot to the player: { song, x, y, s, at }
const player = { queue: [], index: -1, missing: new Set(), at: 0, spin: 0 };   // albums taken out of the machine
let toggledAt = {};        // genre pills on #2 bounce when tapped
let inputOpenedAt = 0;
let form = null;           // the text boxes of #2; everything else on #2 is drawn on the canvas
let chosenGenres = [];
let submitting = false;
let inputMode = 'song';    // 'song' or 'sentence'
let inputError = '';
let knownTyped = null;     // the song typed in the panel, if the machine has it (asked once per change)

// Where the machine is drawn: { x, y, w, h, k }, k = screen pixels per picture pixel.
function machineBox(heightShare, cx, cy = height / 2) {
  const img = art.vending_machine;
  const h = min(height * heightShare, width * 0.9 * img.height / img.width);
  const w = h * img.width / img.height;
  return { x: cx - w / 2, y: cy - h / 2, w, h, k: h / img.height };
}

// The machine on #1, also where #2 zooms in from and #6-A drops the album.
function homeMachine() {
  return width > height * 1.1 ? machineBox(0.86, width * 0.38) : machineBox(0.6, width / 2, height * 0.34);
}

function slotRect(m, i) {
  const [x, y, w, h] = machineLayout.slots[i];
  return { x: m.x + x * m.k, y: m.y + y * m.k, w: w * m.k, h: h * m.k };
}

function updateShelf() {
  if (shelf.length < 9) {
    shelf = music.randomSongs(9, { withCover: true });
    shelf = shelf.concat(music.randomSongs(9 - shelf.length));
  }
  if (millis() - shelfChangedAt > 4000) {   // one album changes every 4 seconds
    shelfChangedAt = millis();
    const i = floor(random(9));
    shelf[i] = newAlbum();
    shelfSwapAt[i] = millis();
  }
}

function newAlbum() {
  return music.randomSongs(30, { withCover: true }).find(s => !shelf.includes(s) && !player.queue.includes(s)) || music.randomSongs(1)[0];
}

// The covers in the nine slots. swap: { slot: song } shows another song in a slot.
function drawShelf(m, swap = {}) {
  for (let i = 0; i < 9; i++) {
    const r = slotRect(m, i), song = swap[i] || shelf[i];
    if (!song || song === 'empty') continue;
    const s = min(r.w, r.h) * 0.86, k = easeBack(since(shelfSwapAt[i], 380));
    if (k <= 0) continue;
    scaledAt(r.x + r.w / 2, r.y + r.h / 2, k, () => drawCover(song, r.x + (r.w - s) / 2, r.y + (r.h - s) / 2, s));
  }
}

function drawMachine() {
  drawDots();
  updateShelf();
  const u = U(), landscape = width > height * 1.1, m = homeMachine(), now = millis();
  const home = { ...m };
  m.y += 4 * u * sin(now / 900);   // the machine floats a little
  const drift = 10 * u * sin(now / 2600);
  image(art.cloud_1, m.x - m.w * 0.5 + drift, home.y + m.h * 0.12, m.w * 0.5, m.w * 0.31);
  image(art.vending_machine, m.x, m.y, m.w, m.h);
  drawShelf(m);
  for (let i = 0; i < 9; i++) {   // an album in the window: drag it onto the card, or tap to make a card from it
    const r = slotRect(m, i);
    if (over(r.x, r.y, r.w, r.h) && !dragging) {
      push();
      noFill();
      stroke('#e97aa0');
      strokeWeight(4 * u);
      rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4, 10 * u);
      pop();
    }
    if (shelf[i]) addDraggable(r.x, r.y, r.w, r.h, { song: shelf[i] }, () => openInput('song', shelf[i]));
  }
  // the card: blank (tap to make one, or drop an album on it), or the visitor's card (tap to go to the machine)
  const cw = landscape ? min(width - m.x - m.w - 120 * u, 330 * u) : min(width * 0.6, 260 * u), ch = cw * 1.32;
  const cx = landscape ? m.x + m.w + (width - m.x - m.w) / 2 : width / 2;
  const cy = landscape ? height * 0.45 : home.y + m.h + ch * 0.42 + 10 * u;
  const dropHot = dragOver(cx - cw / 2 - 20, cy - ch / 2 - 20, cw + 40, ch + 40);
  const hot = (over(cx - cw / 2, cy - ch / 2, cw, ch) && !dragging) || dropHot, bob = 6 * u * sin(now / 700);
  push();
  translate(cx, cy + bob);
  rotate(0.04 * sin(now / 1300));
  scale(hot ? 1.05 : 1);
  noStroke();
  fill(233, 122, 160, (dropHot ? 140 : 50) + 40 * sin(now / 300));
  rect(-cw / 2 - 14 * u, -ch / 2 - 14 * u, cw + 28 * u, ch + 28 * u, 30 * u);   // the glow
  stroke(INK);
  strokeWeight(2.5);
  fill(coin ? '#ffe3ec' : PAPER);
  rect(-cw / 2, -ch / 2, cw, ch, 22 * u);
  const side = cw - 32 * u, top = -ch / 2 + 16 * u;
  if (coin && !coin.sentence) {
    drawCover(coin, -side / 2, top, side);
  } else if (coin) {
    noStroke();
    fill('#fff');
    rect(-side / 2, top, side, side, 14 * u);
    textAlign(CENTER, CENTER);
    textFont(TITLE_FONT);
    textSize(side * 0.3);
    fill(PLUS);
    text('“ ”', 0, top + side / 2);
  } else {
    stroke('#e2b6c6');
    strokeWeight(2);
    drawingContext.setLineDash([8, 7]);
    noFill();
    rect(-side / 2, top, side, side, 14 * u);
    drawingContext.setLineDash([]);
    noStroke();
    fill(TINT.pink);
    circle(0, top + side / 2, cw * 0.34);
    stroke(INK);
    strokeWeight(5 * u);
    line(-cw * 0.08, top + side / 2, cw * 0.08, top + side / 2);
    line(0, top + side / 2 - cw * 0.08, 0, top + side / 2 + cw * 0.08);
  }
  pop();
  const label = coin ? (coin.sentence ? `“${coin.title}”` : coin.title) : '내 노래 카드';
  const sub = dropHot ? '놓으면 이 노래가 내 카드가 돼요' : coin ? (coin.sentence ? '내 문장' : coin.artist) : '눌러서 만들거나, 자판기의 앨범을 끌어 놓아요';
  say(label, cx, cy + bob + ch / 2 - ch * 0.17, { size: cw * 0.09, title: true, align: CENTER, valign: CENTER, max: cw - 24 * u });
  say(sub, cx, cy + bob + ch / 2 - ch * 0.08, { size: cw * 0.05, align: CENTER, valign: CENTER, color: dropHot ? PLUS : '#6b6378', max: cw - 20 * u });
  if (coin) say('♥', cx + cw / 2 - 26 * u, cy + bob - ch / 2 + 26 * u, { size: cw * 0.1, color: PLUS, align: CENTER, valign: CENTER });
  if (hot && !dragging) cursor('pointer');
  buttons.push({ x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch, onClick: () => (coin ? enterMachine() : openInput('song')) });
  addDropTarget(cx - cw / 2 - 20, cy - ch / 2 - 20, cw + 40, ch + 40, item => cardFromHome(item.song), it => !!it.song);
  // a little hand-drawn arrow pointing at it, until there is a card; then the way in
  if (!coin) {
    const ay = cy - ch / 2 - 30 * u - 6 * u * abs(sin(now / 400));
    say(landscape ? '여기서 시작해요' : '', cx, ay - 26 * u, { size: px(18, 13), title: true, align: CENTER, valign: BOTTOM });
    drawArrowLine({ x: cx, y: ay - 22 * u }, { x: cx, y: ay + 6 * u }, INK, 3);
  } else {
    const bw = min(cw, px(240)), bh = px(52, 42);
    addButton('자판기로 ▶', cx - bw / 2, cy + ch / 2 + 18 * u, bw, bh, enterMachine, { color: TINT.green, size: px(20, 15), scale: 1 + 0.03 * sin(now / 260) });
  }
  // the rest, small
  const links = coin ? [['다른 카드 만들기', () => openInput('song')], ['오늘의 기록', openRecord], ['처음부터', startOver]]
    : [['문장으로 찾기', () => openInput('sentence')], ['오늘의 기록', openRecord], ['3D 지도', openMap]];
  const ly = coin ? min(height - 24 * u, cy + ch / 2 + 18 * u + px(52, 42) + 30 * u)
    : landscape ? cy + ch / 2 + 46 * u : min(height - 30 * u, cy + ch / 2 + 40 * u);
  push();
  textFont(TITLE_FONT);
  textSize(px(16, 13));
  const widths = links.map(([t]) => textWidth(t) + 24 * u), total = widths.reduce((a, b) => a + b, 0);
  pop();
  let lx = cx - total / 2;
  links.forEach(([t, f], i) => {
    const w = widths[i], hot2 = over(lx, ly - 14 * u, w, 28 * u);
    say(t, lx + w / 2, ly, { size: px(16, 13), title: true, align: CENTER, valign: CENTER, color: hot2 ? PLUS : '#55606b' });
    if (hot2) cursor('pointer');
    buttons.push({ x: lx, y: ly - 14 * u, w, h: 28 * u, onClick: f });
    if (i < links.length - 1) say('·', lx + w, ly, { size: px(16, 13), align: CENTER, valign: CENTER, color: '#9aa39a' });
    lx += w;
  });
  if (!music.ready) say(music.status, cx, ly + 30 * u, { size: px(12), align: CENTER, color: '#55606b' });
}

// ---------- the album player ----------

// Takes the album out of slot i: it flies to the player and plays (a 30-second preview).
function takeAlbum(i, m) {
  const song = shelf[i];
  if (!song || flyingAlbum) return;
  const r = slotRect(m, i);
  flyingAlbum = { song, x: r.x + r.w / 2, y: r.y + r.h / 2, s: min(r.w, r.h) * 0.86, at: millis() };
  music.details(song);   // look up its preview while it flies
  shelf[i] = newAlbum();
  shelfSwapAt[i] = millis() + 500;
}

function drawFlyingAlbum(box) {
  const f = flyingAlbum, t = since(f.at, 650), e = easeOut(t), to = playerCover(box);
  const x = lerp(f.x, to.x, e), y = lerp(f.y, to.y, e) - sin(PI * e) * 120 * U(), s = lerp(f.s * 1.15, to.s, e);
  push();
  translate(x, y);
  rotate(sin(PI * e) * 0.5);
  drawCover(f.song, -s / 2, -s / 2, s);
  pop();
  if (t >= 1) {
    flyingAlbum = null;
    player.queue.push(f.song);
    player.at = millis();
    playAt(player.queue.length - 1);
  }
}

function playerCover(b) {
  const pad = b.h * 0.093, s = min(b.h - 2 * pad, b.w * 0.28);
  return { x: b.x + pad + s / 2, y: b.y + b.h / 2, s };
}

function playAt(i) {
  player.index = i;
  const song = player.queue[i];
  playPreview(song, { quiet: true, onEnd: playerNext, onMissing: () => player.missing.add(song.id) });
}

function playerNext() {
  if (player.index < player.queue.length - 1) playAt(player.index + 1);
  else stopPreview();
}

function playerPrev() {
  const song = player.queue[player.index];
  if (previewSong === song && previewTime(song)[0] > 3) restartPreview(song);
  else playAt(max(0, player.index - 1));
}

function playerToggle() {
  const song = player.queue[player.index];
  if (previewSong === song && previewAudio) previewAudio.paused ? previewAudio.play() : previewAudio.pause();
  else playAt(player.index);
}

function clearPlayer() {
  stopPreview();
  player.queue = [];
  player.index = -1;
  flyingAlbum = null;
}

// The player: a record spinning out from under the cover, the song, a progress bar and buttons.
function drawPlayer(b) {
  const q = b.h / 150, pad = 14 * q;
  push();
  noStroke();
  fill(58, 51, 70, 30);
  rect(b.x + 5, b.y + 7, b.w, b.h, 22 * q);
  stroke(INK);
  strokeWeight(2.5);
  fill(PAPER);
  rect(b.x, b.y, b.w, b.h, 22 * q);
  pop();
  if (!player.queue.length) {
    push();
    noStroke();
    fill(INK);
    textAlign(CENTER, CENTER);
    textFont(TITLE_FONT);
    textSize(19 * q);
    text('♪ 자판기 속 앨범을 눌러 보세요', b.x + b.w / 2, b.y + b.h * 0.4);
    textFont(BODY_FONT);
    textSize(14 * q);
    fill('#6b6378');
    text('앨범을 꺼내 30초 미리듣기로 들어요', b.x + b.w / 2, b.y + b.h * 0.62);
    pop();
    return;
  }
  const song = player.queue[player.index], c = playerCover(b), s = c.s;
  if (!song) return;
  const playing = previewSong === song && previewAudio && !previewAudio.paused;
  if (playing) player.spin += deltaTime * 0.004;
  const out = s * (0.12 + 0.18 * easeOut(since(player.at, 600)));   // the record slides out
  push();   // the record
  translate(c.x + out, c.y);
  rotate(player.spin);
  noStroke();
  fill('#2d2833');
  circle(0, 0, s * 0.96);
  noFill();
  stroke(255, 255, 255, 28);
  strokeWeight(1);
  for (let r = 0.5; r < 0.94; r += 0.09) circle(0, 0, s * r);
  stroke(255, 255, 255, 80);
  strokeWeight(2);
  arc(0, 0, s * 0.8, s * 0.8, -0.6, 0.1);
  noStroke();
  fill(music.genreColor(song.genre));
  circle(0, 0, s * 0.32);
  fill(PAPER);
  circle(0, 0, s * 0.05);
  pop();
  scaledAt(c.x, c.y, easeBack(since(player.at, 420)), () => drawCover(song, c.x - s / 2, c.y - s / 2, s));

  const tx = c.x + out + s * 0.48 + 12 * q, tw = b.x + b.w - pad - tx;   // past the record
  push();
  noStroke();
  textAlign(LEFT, TOP);
  textFont(TITLE_FONT);
  textSize(19 * q);
  fill(INK);
  text(ellipsize(song.title, tw - 40 * q), tx, b.y + pad);
  textAlign(RIGHT, TOP);
  textFont(BODY_FONT);
  textSize(13 * q);
  fill('#6b6378');
  text(`${player.index + 1}/${player.queue.length}`, b.x + b.w - pad, b.y + pad + 3 * q);
  textAlign(LEFT, TOP);
  const status = player.missing.has(song.id) ? '미리듣기가 없는 곡이에요' : previewLoading(song) ? '불러오는 중…' : song.artist;
  text(ellipsize(status, tw), tx, b.y + pad + 26 * q);
  pop();
  const [t, total] = previewTime(song);
  drawProgress(tx, b.y + pad + 52 * q, tw, t, total);
  const my = b.y + b.h - pad - 19 * q, mid = tx + tw / 2;
  addIconButton('prev', mid - 50 * q, my, 36 * q, playerPrev);
  addIconButton(playing ? 'pause' : 'play', mid, my, 44 * q, playerToggle, TINT.lavender);
  addIconButton('next', mid + 50 * q, my, 36 * q, playerNext);
}

// The card panel. song: an album tapped in the machine, filled in already.
function openInput(mode = inputMode, song = null) {
  stopPreview();
  inputOpenedAt = millis();
  inputMode = mode;
  inputError = '';
  chosenGenres = song ? song.genres.slice(0, 5) : [];
  goTo(1);
  if (song && form) {
    form.chosen = { title: song.title, artist: song.artist, genre: song.genre, cover: song.cover, preview: song.preview, song };
    form.title.value(song.title);
    form.artist.value(song.artist);
  }
  if (form && visitorName) form.name.value(visitorName);
}

// ---------- #2 ----------

function panelBox() {
  const img = art.panel_pink, landscape = width > height * 1.1;
  const h = min(height * 0.94, (landscape ? width * 0.5 : width * 0.96) * img.height / img.width);
  const w = h * img.width / img.height;
  return { x: (landscape ? width * 0.6 : width / 2) - w / 2, y: (height - h) / 2, w, h };
}

function drawInput() {
  drawDots();
  updateShelf();
  const t = constrain((millis() - inputOpenedAt) / 500, 0, 1), e = 1 - pow(1 - t, 3);
  // the machine zooms in toward its window, behind the panel
  const a = homeMachine(), b = machineBox(2.1, width * 0.2, height * 0.75);
  const m = { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), w: lerp(a.w, b.w, e), h: lerp(a.h, b.h, e) };
  m.k = m.h / art.vending_machine.height;
  image(art.vending_machine, m.x, m.y, m.w, m.h);
  drawShelf(m);

  const p = panelBox(), s = p.w / 520, pad = 50 * s;
  push();
  drawingContext.globalAlpha = e;
  image(art.panel_pink, p.x, p.y + (1 - e) * 40 * s, p.w, p.h);
  pop();
  if (t < 1) { placeForm(null); return; }

  const x = p.x + pad, w = p.w - 2 * pad;
  let y = p.y + pad * 1.1;
  addIconButton('close', p.x + p.w - pad * 0.75, p.y + pad * 0.75, 40 * s, () => goTo(0));
  const tw = (w - 60 * s) / 2;   // a song or a sentence
  [['song', '노래로 넣기'], ['sentence', '문장으로 넣기']].forEach(([mode, name], i) => addButton(name, x + i * (tw + 8 * s), y, tw, 44 * s,
    () => { inputMode = mode; inputError = ''; }, { color: inputMode === mode ? TINT.yellow : TINT.cream, size: 18 * s }));
  y += 58 * s;
  const label = (str, yy) => {
    push();
    noStroke();
    fill(INK);
    textFont(TITLE_FONT);
    textSize(23 * s);
    textAlign(LEFT, TOP);
    text(str, x, yy);
    pop();
  };
  // the visitor's name: later visitors see it next to their songs and sentences
  push();
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(21 * s);
  textAlign(LEFT, CENTER);
  text('닉네임', x, y + 23 * s);
  pop();
  const nameBox = { x: x + 88 * s, y, w: w - 88 * s, h: 46 * s };
  drawPill(nameBox.x, y, nameBox.w, 46 * s, TINT.cream);
  y += 60 * s;
  if (inputMode === 'sentence') return drawSentenceInput(p, x, y, w, s, pad, label, nameBox);
  label('좋아하는 노래 제목', y);
  y += 36 * s;
  const titleBox = { x, y, w, h: 58 * s };
  drawPill(x, y, w, 58 * s, TINT.cream);
  y += 70 * s;
  const artistBox = { x, y, w, h: 50 * s };
  drawPill(x, y, w, 50 * s, TINT.cream);
  y += 72 * s;
  label('이 노래가 좋은 이유 (다른 사람에게 보여요)', y);
  y += 36 * s;
  const commentBox = { x, y, w, h: 80 * s };
  push();
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(x, y, w, 80 * s, 22 * s);
  pop();
  y += 96 * s;
  // the genre: asked only for a song the machine does not know yet
  const typed = form ? form.title.value() + '|' + form.artist.value() : '';
  if (!knownTyped || knownTyped.key !== typed) knownTyped = { key: typed, song: form && form.title.value().trim() ? music.findSong(form.title.value(), form.artist.value()) : null };
  const known = form && ((form.chosen && form.chosen.song) || knownTyped.song);
  if (!known) {
    label('장르를 골라 주세요', y);
    y += 38 * s;
    push();
    textFont(TITLE_FONT);
    textSize(19 * s);
    let gx = x;
    for (const g of music.genres.slice(0, 5)) {
      const gw = textWidth(g) + 44 * s, on = chosenGenres.includes(g);
      if (gx + gw > x + w) { gx = x; y += 56 * s; }
      const b = since(toggledAt[g] || -9999, 300);
      addButton(g, gx, y, gw, 46 * s, () => toggleGenre(g), {
        color: on ? GENRE_COLORS[g] || TINT.pink : TINT.cream, size: 19 * s, scale: 1 + 0.18 * sin(PI * b) * (1 - b),
      });
      gx += gw + 10 * s;
    }
    pop();
  }
  const ready = form && form.title.value().trim() && !submitting;
  addButton(submitting ? '만드는 중…' : '카드 만들기 ▶', x, p.y + p.h - pad - 66 * s, w, 66 * s, submitSong,
    { color: TINT.green, size: 26 * s, disabled: !ready });
  placeForm({ nameBox, titleBox, artistBox, commentBox, s });
}

// 문장으로 넣기: one sentence is the coin. The machine finds the songs whose words mean the same.
function drawSentenceInput(p, x, y, w, s, pad, label, nameBox) {
  label('듣고 싶은 노래를 문장으로 설명해 주세요', y);
  y += 36 * s;
  const commentBox = { x, y, w, h: 150 * s };
  push();
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(x, y, w, 150 * s, 22 * s);
  pop();
  y += 168 * s;
  const examples = ['비 오는 날 창밖을 보며 듣는 노래', '운동할 때 심장이 뛰는 노래', '새벽에 혼자 걷고 싶은 노래'];
  label('예시', y);
  y += 36 * s;
  for (const ex of examples) {
    push();
    textFont(BODY_FONT);
    textSize(17 * s);
    const ew = min(w, textWidth(ex) + 36 * s);
    pop();
    addButton(ex, x, y, ew, 42 * s, () => { form.comment.value(ex); inputError = ''; }, { color: '#fff', size: 17 * s });
    y += 52 * s;
  }
  const note = inputError || (!music.ready ? '언어 모델을 불러오는 중이에요… ' + music.status : '');
  if (note) say(note, x + w / 2, p.y + p.h - pad - 96 * s, { size: 15 * s, align: CENTER, color: inputError ? '#c0407a' : '#6b6378', max: w });
  const ready = form && form.comment.value().trim() && !submitting && music.ready;
  addButton(submitting ? '읽는 중…' : '노래 찾기 ▶', x, p.y + p.h - pad - 66 * s, w, 66 * s, submitSong,
    { color: TINT.green, size: 26 * s, disabled: !ready });
  placeForm({ nameBox, commentBox, s });
}

function toggleGenre(g) {
  toggledAt[g] = millis();
  if (chosenGenres.includes(g)) chosenGenres = chosenGenres.filter(x => x !== g);
  else if (chosenGenres.length < 5) chosenGenres.push(g);
}

// ---------- the text boxes (HTML on top of the canvas) ----------

function makeForm() {
  form = {
    name: createInput('').attribute('placeholder', '다른 방문자에게 보일 이름 (예: 노래요정)').class('field'),
    title: createInput('').attribute('placeholder', '노래 제목').class('field'),
    artist: createInput('').attribute('placeholder', '가수').class('field'),
    comment: createElement('textarea').attribute('placeholder', '예) 비 오는 날 혼자 걷고 싶어지는 잔잔한 노래').class('field area'),
    list: createDiv().class('suggestions'),
  };
  form.title.input(() => {
    form.chosen = null;
    music.suggest(form.title.value(), showSuggestions);
  });
}

function showInputForm(show) {
  if (show && !form) makeForm();
  if (!form) return;
  form.comment.attribute('placeholder', inputMode === 'sentence' ? '예) 비 오는 날 혼자 걷고 싶어지는 노래' : '예) 비 오는 날 혼자 걷고 싶어지는 잔잔한 노래');
  for (const el of [form.name, form.title, form.artist, form.comment, form.list]) show ? el.show() : el.hide();
  if (show) placeForm(null);
}

// Puts the text boxes over the boxes drawn on the canvas (null: hide them while the panel animates).
function placeForm(boxes) {
  if (!form) return;
  const els = [[form.name, boxes && boxes.nameBox], [form.title, boxes && boxes.titleBox], [form.artist, boxes && boxes.artistBox], [form.comment, boxes && boxes.commentBox]];
  for (const [el, b] of els) {
    if (!b) { el.style('visibility', 'hidden'); continue; }
    const area = el === form.comment, inset = (area ? 14 : 26) * boxes.s;
    el.style('visibility', 'visible');
    el.position(b.x + inset, b.y + (area ? 10 * boxes.s : 0));
    el.size(b.w - 2 * inset, b.h - (area ? 20 * boxes.s : 0));
    el.style('font-size', `${max(16, round((area ? 16 : 19) * boxes.s))}px`);   // under 16px, iPhones zoom in
  }
  form.comment.attribute('placeholder', inputMode === 'sentence' ? '예) 비 오는 날 혼자 걷고 싶어지는 노래' : '예) 비 오는 날 혼자 걷고 싶어지는 잔잔한 노래');
  if (boxes && boxes.titleBox) {
    form.list.position(boxes.titleBox.x + 10 * boxes.s, boxes.titleBox.y + boxes.titleBox.h + 4);
    form.list.style('width', `${boxes.titleBox.w - 20 * boxes.s}px`);
  }
  form.list.style('visibility', boxes && boxes.titleBox && form.list.elt.children.length ? 'visible' : 'hidden');
}

// The list under the title box: songs in the machine first, then songs found online.
function showSuggestions(list) {
  form.list.html('');
  for (const item of list.slice(0, 6)) {
    const row = createDiv().class('suggestion').parent(form.list);
    if (item.cover) createImg(item.cover, '').parent(row);
    const name = createSpan('').parent(row);
    name.elt.textContent = `${item.title} · ${item.artist}`;
    if (item.song) createSpan('이미 있는 곡').class('known').parent(row);
    row.mousePressed(() => chooseSuggestion(item));
  }
}

function chooseSuggestion(item) {
  form.chosen = item;
  form.title.value(item.title);
  form.artist.value(item.artist);
  form.list.html('');
  if (item.genre && !chosenGenres.length) chosenGenres = [item.genre];
  else if (item.song && !chosenGenres.length) chosenGenres = item.song.genres.slice(0, 5);
}

function submitSong() {
  if (submitting) return;
  if (inputMode === 'sentence') return submitSentence();
  if (!form.title.value().trim()) return;
  visitorName = form.name.value().trim();
  submitting = true;
  music.addSong({
    ...(form.chosen || {}),   // cover, preview and iTunes id when they picked a suggestion
    title: form.title.value(),
    artist: form.artist.value(),
    comment: form.comment.value(),
    genre: chosenGenres,
    by: visitorName,
  }, song => {
    submitting = false;
    form.chosen = null;
    form.list.html('');
    for (const field of [form.title, form.artist, form.comment]) field.value('');
    insertCoin(song);
  });
}

function submitSentence() {
  const sentence = form.comment.value().trim();
  if (!sentence) return;
  visitorName = form.name.value().trim();
  submitting = true;
  music.describe(sentence).then(c => {
    submitting = false;
    if (!c) { inputError = '언어 모델이 없어서 문장을 읽을 수 없어요'; return; }
    form.comment.value('');
    insertCoin(c);
  });
}
