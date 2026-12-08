// screens/machine.js: #1 the machine (state 0) and #2 the input panel (state 1).

let shelf = [];            // the nine songs in the machine window
let shelfChangedAt = 0;
let inputOpenedAt = 0;
let form = null;           // the text boxes of #2; everything else on #2 is drawn on the canvas
let chosenGenres = [];
let submitting = false;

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
    const next = music.randomSongs(30, { withCover: true }).find(s => !shelf.includes(s)) || music.randomSongs(1)[0];
    shelf[floor(random(9))] = next;
  }
}

// The covers in the nine slots. swap: { slot: song } shows another song in a slot.
function drawShelf(m, swap = {}) {
  for (let i = 0; i < 9; i++) {
    const r = slotRect(m, i), song = swap[i] || shelf[i];
    if (!song || song === 'empty') continue;
    const s = min(r.w, r.h) * 0.86;
    drawCover(song, r.x + (r.w - s) / 2, r.y + (r.h - s) / 2, s);
  }
}

function drawMachine() {
  drawDots();
  updateShelf();
  const u = U(), landscape = width > height * 1.1, m = homeMachine();
  image(art.cloud_1, m.x - m.w * 0.5, m.y + m.h * 0.12, m.w * 0.5, m.w * 0.31);
  image(art.vending_machine, m.x, m.y, m.w, m.h);
  drawShelf(m);
  addHitArea(m.x + m.w * 0.15, m.y + m.h * 0.25, m.w * 0.7, m.h * 0.6, openInput);

  // the speech bubble with the instructions, and the two buttons under it
  const bw = landscape ? min(width - m.x - m.w - 80 * u, 520 * u) : width * 0.88;
  const bh = bw * art.speech_bubble.height / art.speech_bubble.width;
  const bx = landscape ? m.x + m.w + (width - m.x - m.w - bw) / 2 : (width - bw) / 2;
  const by = landscape ? height / 2 - bh * 0.9 : m.y + m.h + 20 * u;
  image(art.speech_bubble, bx, by, bw, bh);
  push();
  noStroke();
  fill(INK);
  textAlign(CENTER, CENTER);
  textFont(TITLE_FONT);
  textSize(bw * 0.062);
  text('노래를 입력하세요', bx + bw / 2, by + bh * 0.32);
  textFont(BODY_FONT);
  textSize(bw * 0.04);
  text('음악을 입력한 후 새로운 곡을 뽑으세요', bx + bw / 2, by + bh * 0.53);
  pop();

  const gap = bw * 0.04, w = (bw - gap) / 2, h = bw * 0.13, y = by + bh + 24 * u;
  addButton('노래 넣기', bx, y, w, h, openInput, { color: TINT.pink });
  addButton('지도 보기', bx + w + gap, y, w, h, openMap, { color: TINT.lavender });
  if (!music.ready) {
    push();
    noStroke();
    fill(INK);
    textFont(BODY_FONT);
    textSize(14 * max(0.8, u));
    textAlign(CENTER, TOP);
    text(music.status, bx + bw / 2, y + h + 16 * u);
    pop();
  }
}

function openInput() {
  inputOpenedAt = millis();
  chosenGenres = [];
  goTo(1);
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
  label('노래 제목을 입력하세요', y);
  y += 36 * s;
  const titleBox = { x, y, w, h: 58 * s };
  drawPill(x, y, w, 58 * s, TINT.cream);
  y += 70 * s;
  const artistBox = { x, y, w, h: 50 * s };
  drawPill(x, y, w, 50 * s, TINT.cream);
  y += 72 * s;
  label('이 노래를 한두 문장으로 소개해 주세요', y);
  y += 36 * s;
  const commentBox = { x, y, w, h: 108 * s };
  push();
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(x, y, w, 108 * s, 22 * s);
  pop();
  y += 128 * s;
  label('장르를 선택하세요 (최대 5개)', y);
  y += 38 * s;
  push();
  textFont(TITLE_FONT);
  textSize(19 * s);
  let gx = x;
  for (const g of music.genres.slice(0, 5)) {
    const gw = textWidth(g) + 44 * s, on = chosenGenres.includes(g);
    if (gx + gw > x + w) { gx = x; y += 56 * s; }
    addButton(g, gx, y, gw, 46 * s, () => toggleGenre(g), { color: on ? GENRE_COLORS[g] || TINT.pink : TINT.cream, size: 19 * s });
    gx += gw + 10 * s;
  }
  pop();
  const ready = form && form.title.value().trim() && !submitting;
  addButton(submitting ? '넣는 중…' : '투입하기 ▶', x, p.y + p.h - pad - 66 * s, w, 66 * s, submitSong,
    { color: TINT.green, size: 26 * s, disabled: !ready });
  placeForm({ titleBox, artistBox, commentBox, s });
}

function toggleGenre(g) {
  if (chosenGenres.includes(g)) chosenGenres = chosenGenres.filter(x => x !== g);
  else if (chosenGenres.length < 5) chosenGenres.push(g);
}

// ---------- the text boxes (HTML on top of the canvas) ----------

function makeForm() {
  form = {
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
  for (const el of [form.title, form.artist, form.comment, form.list]) show ? el.show() : el.hide();
  if (show) placeForm(null);
}

// Puts the text boxes over the boxes drawn on the canvas (null: hide them while the panel animates).
function placeForm(boxes) {
  if (!form) return;
  const els = [[form.title, boxes && boxes.titleBox], [form.artist, boxes && boxes.artistBox], [form.comment, boxes && boxes.commentBox]];
  for (const [el, b] of els) {
    if (!b) { el.style('visibility', 'hidden'); continue; }
    const area = el === form.comment, inset = (area ? 14 : 26) * boxes.s;
    el.style('visibility', 'visible');
    el.position(b.x + inset, b.y + (area ? 10 * boxes.s : 0));
    el.size(b.w - 2 * inset, b.h - (area ? 20 * boxes.s : 0));
    el.style('font-size', `${round((area ? 16 : 19) * boxes.s)}px`);
  }
  if (boxes) {
    form.list.position(boxes.titleBox.x + 10 * boxes.s, boxes.titleBox.y + boxes.titleBox.h + 4);
    form.list.style('width', `${boxes.titleBox.w - 20 * boxes.s}px`);
  }
  form.list.style('visibility', boxes && form.list.elt.children.length ? 'visible' : 'hidden');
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
  if (!form.title.value().trim() || submitting) return;
  submitting = true;
  music.addSong({
    ...(form.chosen || {}),   // cover, preview and iTunes id when they picked a suggestion
    title: form.title.value(),
    artist: form.artist.value(),
    comment: form.comment.value(),
    genre: chosenGenres,
  }, song => {
    mySong = song;
    submitting = false;
    form.chosen = null;
    form.list.html('');
    for (const field of [form.title, form.artist, form.comment]) field.value('');
    startFlying();
    goTo(2);
  });
}
