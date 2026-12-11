// screens/vend.js: the vending machine (state 8). The visitor's card (a song, or a sentence) sits in the
// card reader. The window shows nine songs, one per button: each is what that button finds from the card
// (music.vend), with its closeness on the price tag. Pressing one drops it out of the opening at the bottom
// as a card; cards can be dragged into the playlist box on the phone, onto the reader (the next songs are
// found from that card), or into the song lab. The phone beside the machine (screens/phone.js) shows the
// card in front, why it was chosen, the mixer, the song lab and the playlist, without covering the machine.

let coin = null;        // the card in the reader: a song, or a sentence coin (music.describe)
let visitorName = '';   // asked when the first card is made
let vended = [];        // every song the machine gave this visit: music.vend() results + { slot, base, cmp }
let kept = [];          // the visitor's playlist: items they dropped in the box
let products = [];      // the nine songs in the window, one per button
let trayCards = [];     // cards waiting in the opening
let vendAnim = null;    // the press being shown: { slot, at, item }
let readerAt = -9999;   // when a card went into the reader (it glows)
let coinFrom = null;    // the sentence the card in the reader was found from, if any
let storyDone = false;  // the reading story has been shown for this visit (it shows once)
let alike = { coin: null, list: [] };   // for a card the machine knows little about: Deezer's songs for it

// The nine buttons, three rows: songs close by, songs a step one way, songs far away. Each is a product in
// the window with a funny name (drawn in screens/goods.js), not the song: the song shows only when it drops out.
const MODES = [
  { key: 'twin', name: '도플갱어', row: 0 },
  { key: 'like', name: '좋아할 노래', row: 0 },
  { key: 'jump', name: '장르 탈출', row: 0 },
  { key: 'up', name: '텐션 업', row: 1 },
  { key: 'down', name: '진정제', row: 1 },
  { key: 'flip', name: '기분 뒤집개', row: 1 },
  { key: 'hate', name: '싫어할 노래', row: 2 },
  { key: 'far', name: '평행우주', row: 2 },
  { key: 'random', name: '운명 뽑기', row: 2 },
];
const ROWS = [
  { name: '가까이', tint: TINT.green },
  { name: '비틀기', tint: TINT.yellow },
  { name: '멀리', tint: TINT.lavender },
  { name: '실험', tint: TINT.blue },
];
// Songs that come from elsewhere than a button: the mixer, the song lab, another visitor.
const MODE_BY_KEY = Object.fromEntries([
  ...MODES.map((m, i) => [m.key, { ...m, slot: i }]),
  ['mix', { key: 'mix', name: '믹서', row: 3 }],
  ['lab', { key: 'lab', name: '송 랩', row: 3 }],
  ['echo', { key: 'echo', name: '다른 사람', row: 3 }],
  ['said', { key: 'said', name: '문장 검색', row: 3 }],
  ['list', { key: 'list', name: '플리 통째로', row: 0 }],
]);

// Parts of the machine picture (its pixels): the green screen (the engine), the coin slot (an LED strip
// now), the keypad (the card reader now), and the small button under it (반환).
const PARTS = { lcd: [744, 468, 126, 118], led: [745, 642, 125, 35], reader: [736, 708, 144, 154], back: [770, 904, 77, 45] };

function partRect(m, [x, y, w, h]) {
  return { x: m.x + x * m.k, y: m.y + y * m.k, w: w * m.k, h: h * m.k };
}

function coinName() {
  return coin && coin.sentence ? '내 문장' : '내 노래';
}

function coinLabel(c = coin) {
  return !c ? '' : c.sentence ? `“${c.title}”` : `${c.title} · ${c.artist}`;
}

// Where things go: the machine, and the phone beside it (under it when the screen stands up).
function stage() {
  const u = U(), wide = width > height * 1.1;
  if (wide) {
    const ph = height - 32 * u, pw = min(ph * 0.53, width * 0.36);
    const phone = { x: width - pw - 26 * u, y: 16 * u, w: pw, h: ph, bezel: true };
    return { wide, m: machineBox(0.93, phone.x / 2 + 10 * u), phone };
  }
  const share = height < 760 ? 0.41 : 0.5;   // short phones (browser bars): more room for the phone panel
  const m = machineBox(share, width / 2, height * share * 0.51);
  const top = m.y + m.h + 4 * u;
  return { wide, m, phone: { x: 8, y: top, w: width - 16, h: height - top - 8, bezel: false } };
}

// A card from the card panel: read it (state 7), then the machine. A sentence goes straight to the songs
// closest to it: the closest goes into the reader, the next two come out of the opening. The playlist so
// far stays (it belongs to the visitor, not the card).
function insertCoin(c) {
  trayCards = [];
  vendAnim = null;
  playlistSaved = null;
  storySubject = c;
  storyFound = null;
  if (c.sentence) {
    music.noteSentence(c, visitorName);
    const found = music.recommend(c, { serendipity: 0, count: 3 });
    storyFound = c;
    setCoin(found[0].song, c);
    const items = found.map(f => ({ song: f.song, mode: 'said', base: c, similarity: f.similarity, cmp: music.compare(c, f.song), landed: 0 }));
    vended.push(...items);
    trayCards = items.slice(1);
    showOnPhone(items[0]);
    stopPreview();
  } else setCoin(c);
  storyDone = true;
  startStory();
}

// A card made on the home screen by dropping an album on it: it stays there until the visitor goes in.
function cardFromHome(song) {
  setCoin(song);
  stopPreview();
}

// The home screen's card into the machine: the reading story the first time, straight in after that.
function enterMachine() {
  if (!coin) return openInput('song');
  if (!storyDone) {
    storyDone = true;
    storySubject = coin;
    storyFound = null;
    return startStory();
  }
  stopPreview();
  goTo(8);
}

function goHome() {
  stopPreview();
  goTo(0);
}

// Puts a card in the reader: the window fills with what each button finds from it.
function setCoin(c, from = null) {
  coin = c;
  coinFrom = from;
  mySong = c && !c.sentence ? c : null;
  readerAt = millis();
  products = [];
  restock();
  showOnPhone({ song: c, isBase: true });
  loadEchoes(from || c);
  alike = { coin: c, list: [] };
  if (c && !c.sentence && c.listening !== 'known') {   // not in the playlists data: ask Deezer what goes with it
    music.listenAlike(c).then(list => {
      if (coin !== c || !list.length) return;
      alike = { coin: c, list };
      restock(0);
      restock(1);
    });
  }
}

// The card in the reader thrown away (dragged to the trash): the reader waits for another card.
function ejectCoin() {
  coin = null;
  coinFrom = null;
  mySong = null;
  products = [];
  readerAt = millis();
  if (phoneItem && phoneItem.isBase) phoneItem = null;
  stopPreview();
}

// Fills the window: one song per button, none repeated, none given before.
function restock(only = null) {
  if (!coin) return;
  for (let i = 0; i < 9; i++) {
    if (only !== null && i !== only) continue;
    const skip = [...vended.map(v => v.song), ...products.filter((p, j) => p && j !== i).map(p => p.song)];
    let r = music.vend(coin, MODES[i].key, { exclude: skip });
    if (i <= 1 && alike.coin === coin && alike.list.length) {   // 도플갱어, 좋아할 노래: what people play with it
      const next = alike.list.find(s => !skip.includes(s) && (i === 0 || s.artist !== coin.artist));
      if (next) {
        const cmp = music.compare(coin, next);
        r = { song: next, mode: MODES[i].key, similarity: cmp.similarity, why: cmp.why, sharedTags: cmp.sharedTags, sameGenre: cmp.sameGenre, alike: true };
      }
    }
    products[i] = r && { ...r, slot: i, base: coin, cmp: music.compare(coin, r.song), shownAt: millis() };
    if (products[i]) coverOf(products[i].song);
  }
}

function busy() {
  return vendAnim && millis() - vendAnim.at < 1600;
}

// A button: the song in its slot drops out, and the slot gets the next one.
function vendPress(i) {
  if (busy() || !coin || !products[i]) return;
  const item = products[i];
  vended.push(item);
  vendAnim = { slot: i, at: millis(), item };
  products[i] = null;
}

function drawVend() {
  drawDots();
  const u = U(), st = stage(), m = st.m;
  image(art.cloud_1, m.x - m.w * 0.36, m.y + m.h * 0.14, m.w * 0.42, m.w * 0.26);
  image(art.vending_machine, m.x, m.y, m.w, m.h);
  for (let i = 0; i < 9; i++) drawProduct(m, i);
  drawLcd(partRect(m, PARTS.lcd));
  drawLed(partRect(m, PARTS.led));
  drawReader(partRect(m, PARTS.reader));
  const back = partRect(m, PARTS.back);
  say('반환', back.x + back.w / 2, back.y + back.h / 2, { size: max(9, back.h * 0.42), title: true, align: CENTER, valign: CENTER });
  addHitArea(back.x, back.y, back.w, back.h, () => openInput());
  addIconButton('home', 34 * u, 34 * u, px(46, 38), goHome);   // back to the home screen (the card stays)
  if (vendAnim) drawFalling(m);
  drawTray(m);
  drawPhone(st.phone);
}

// A slot in the window: the song, and under it a price tag with the button's name, its closeness, and a lamp.
function drawProduct(m, i) {
  const r = slotRect(m, i), item = products[i], mode = MODES[i], u = U(), row = ROWS[mode.row];
  const hot = over(r.x, r.y, r.w, r.h) && !busy() && !dragging;
  const pressed = vendAnim && vendAnim.slot === i && millis() - vendAnim.at < 600;
  const tagH = r.h * 0.27, s = min(r.w * 0.8, r.h - tagH - r.h * 0.12);
  const shown = item || (pressed && vendAnim.item);
  {   // the product: a can, wobbling a little under the mouse (faded while the reader has no card)
    const k = (item ? easeBack(since(item.shownAt || 0, 420)) : coin ? 0 : 1) * (pressed ? 0.94 : 1);
    const cx = r.x + r.w / 2, cy = r.y + r.h * 0.07 + s / 2, wob = hot ? 0.08 * sin(millis() / 90) : 0;
    if (k > 0) {
      push();
      translate(cx, cy);
      rotate(wob);
      scale(k * (hot ? 1.06 : 1));
      if (!coin) drawingContext.globalAlpha = 0.4;
      drawProductArt(mode.key, s);
      pop();
    }
  }
  // the price tag
  const ty = r.y + r.h - tagH - r.h * 0.04;
  push();
  stroke(INK);
  strokeWeight(1.2);
  fill(row.tint);
  rect(r.x + r.w * 0.06, ty, r.w * 0.88, tagH, 4);
  pop();
  say(mode.name, r.x + r.w * 0.1, ty + tagH * 0.3, { size: max(8, tagH * 0.34), title: true, valign: CENTER, max: r.w * 0.66 });
  if (shown) say(`${round(shown.similarity * 100)}%`, r.x + r.w * 0.1, ty + tagH * 0.72, { size: max(7, tagH * 0.3), valign: CENTER, color: '#6b6378' });
  const lamp = { x: r.x + r.w * 0.82, y: ty + tagH * 0.5 }, on = item && !busy();   // lit: ready to press
  push();
  stroke(INK);
  strokeWeight(1);
  if (on) { drawingContext.shadowColor = 'rgba(120,220,90,0.9)'; drawingContext.shadowBlur = 8; }
  fill(on ? (hot ? '#c6ff9a' : '#8fdc62') : '#b9b0bd');
  circle(lamp.x, lamp.y, max(7, tagH * 0.42));
  pop();
  if (pressed || hot) {
    push();
    noFill();
    stroke(PLUS);
    strokeWeight(3 * u);
    if (pressed) drawingContext.globalAlpha = 0.5 + 0.5 * sin(millis() / 40);
    rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4, 9 * u);
    pop();
  }
  addHitArea(r.x, r.y, r.w, r.h, () => vendPress(i));
}

// The engine: every song as a dot, the card in pink, the nine songs in the window in yellow.
// The green screen is the machine's big button: the whole playlist at once (fillPlaylist in screens/phone.js).
// It says what it does, glows when there is a card to make one from, and counts the songs as they fly out.
function drawLcd(r) {
  const u = U(), hot = coin && over(r.x, r.y, r.w, r.h), now = millis();
  const flying = kept.filter(k => k.flyFrom && now < k.keptAt + 600);
  const glow = coin ? 0.55 + 0.45 * (hot ? 1 : kept.length ? 0.4 : 0.5 + 0.5 * sin(now / 300)) : 0.15;
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill(hot && mouseIsPressed ? '#2c4228' : '#22301f');
  rect(r.x, r.y, r.w, r.h, 6);
  noStroke();   // the LCD's dots
  fill(255, 255, 255, 10);
  for (let y = r.y + 5; y < r.y + r.h - 3; y += 4) for (let x = r.x + 5; x < r.x + r.w - 3; x += 4) rect(x, y, 2, 2);
  pop();
  const green = color(184, 242, 138), cx = r.x + r.w / 2;
  const lit = (str, y, size) => {
    push();
    textFont(TITLE_FONT);
    textSize(size);
    textAlign(CENTER, CENTER);
    noStroke();
    green.setAlpha(255 * glow);
    fill(green);
    drawingContext.shadowColor = `rgba(150,240,110,${0.8 * glow})`;
    drawingContext.shadowBlur = 8;
    text(str, cx, y);
    pop();
  };
  if (!coin) {
    lit('카드를 넣으면', r.y + r.h * 0.4, r.h * 0.12);
    lit('플리를 만들어요', r.y + r.h * 0.58, r.h * 0.12);
    return;
  }
  if (flying.length) {   // counting the songs out
    const done = kept.filter(k => k.flyFrom && now >= k.keptAt + 600 && now < k.keptAt + 2600).length;
    lit('뽑는 중', r.y + r.h * 0.26, r.h * 0.13);
    lit(`${done + kept.filter(k => k.flyFrom && now >= k.keptAt && now < k.keptAt + 600).length}곡`, r.y + r.h * 0.56, r.h * 0.3);
    return;
  }
  lit('플리 통째로', r.y + r.h * 0.24, r.h * 0.14);
  lit(kept.length >= 10 ? '+5곡' : `${10 - kept.length}곡`, r.y + r.h * 0.52, r.h * 0.3);
  lit('▶ 누르기', r.y + r.h * 0.8, r.h * 0.12);
  addHitArea(r.x, r.y, r.w, r.h, fillPlaylist);
}

function drawLed(r) {
  push();
  stroke(INK);
  strokeWeight(1.2);
  fill('#2b1b1e');
  rect(r.x, r.y, r.w, r.h, 4);
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  drawingContext.clip();
  const busyNow = vendAnim && millis() - vendAnim.at < 700;
  const msg = !coin ? '카드를 리더에 올려 주세요  ·  ' : busyNow ? `검색 중${'.'.repeat(1 + floor(millis() / 150) % 3)}`
    : vendAnim && millis() - vendAnim.at < 1800 ? `${MODES[vendAnim.slot] ? MODES[vendAnim.slot].name : ''}!`
      : previewSong && previewPlaying(previewSong) ? `♪ ${previewSong.title} — ${previewSong.artist}  재생 중  ·  `
      : `♥ ${coin.sentence ? '내 문장' : coin.title} 카드로 추천 중  ·  버튼을 누르세요  ·  `;
  textFont(TITLE_FONT);
  textSize(r.h * 0.5);
  noStroke();
  fill('#ff8a5c');
  drawingContext.shadowColor = '#ff6a3c';
  drawingContext.shadowBlur = 6;
  textAlign(LEFT, CENTER);
  const scroll = !(vendAnim && millis() - vendAnim.at < 1800), w = textWidth(msg) + r.w * 0.3, x = scroll ? r.x + r.w - ((millis() * 0.04) % w) : r.x + 6;
  text(msg, x, r.y + r.h / 2 + 1);
  if (scroll) text(msg, x + w, r.y + r.h / 2 + 1);
  drawingContext.restore();
  pop();
}

// The card reader over the keypad: the card in it, or a pad to drop one on.
function drawReader(r) {
  const hot = dragOver(r.x - 10, r.y - 10, r.w + 20, r.h + 20) && dragging.item.song !== coin;
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill(hot ? '#7a6a86' : '#4a4250');
  rect(r.x, r.y, r.w, r.h, 8);
  noFill();
  stroke(255, 255, 255, 90);
  strokeWeight(2);
  for (let k = 1; k <= 3; k++) arc(r.x + r.w / 2, r.y + r.h * 0.55, r.w * 0.18 * k, r.w * 0.18 * k, -PI * 0.8, -PI * 0.2);
  pop();
  const glow = since(readerAt, 1200) < 1;
  if (coin && !(dragging && dragging.moved && dragging.item && dragging.item.song === coin && dragging.item.isBase)) {
    const cw = r.w * 0.74, ch = r.h * 0.86;
    push();
    translate(r.x + r.w / 2, r.y + r.h / 2);
    rotate(-0.08);
    drawMiniCard({ song: coin, isBase: true }, -cw / 2, -ch / 2, cw, ch, { glow });
    pop();
  }
  if (coin) addDraggable(r.x, r.y, r.w, r.h, { song: coin, isBase: true, base: coin }, () => showOnPhone({ song: coin, isBase: true }), ejectCoin);
  else {   // empty: drop a card here, or tap to make a new one
    say('카드를\n올려요', r.x + r.w / 2, r.y + r.h / 2, { size: max(9, r.w * 0.16), title: true, align: CENTER, valign: CENTER, color: '#fff' });
    addHitArea(r.x, r.y, r.w, r.h, () => openInput('song'));
  }
  if (hot) say('여기 놓으면 이 노래로 다시 뽑아요', r.x + r.w / 2, r.y - 10, { size: px(13), title: true, align: CENTER, valign: BOTTOM });
  addDropTarget(r.x - 10, r.y - 10, r.w + 20, r.h + 20, item => setCoin(item.song), item => item.song && item.song !== coin);
}

// The song falls from its slot into the opening, then rises out of it as a card.
function drawFalling(m) {
  const t = (millis() - vendAnim.at) / 1000, item = vendAnim.item;
  if (t >= 1.3) {
    trayCards.push(item);
    if (trayCards.length > 3) trayCards.shift();
    item.landed = millis();
    vendAnim = null;
    restock(item.slot);
    showOnPhone(item);
    return;
  }
  if (t < 0.6) return;
  const r = slotRect(m, vendAnim.slot), s0 = min(r.w, r.h) * 0.7, [dx, dy, dw, dh] = machineLayout.dispense;
  const k = sq((t - 0.6) / 0.7);
  const x = lerp(r.x + r.w / 2, m.x + (dx + dw / 2) * m.k, k), y = lerp(r.y + r.h / 2, m.y + (dy + dh / 2) * m.k, k);
  push();
  translate(x, y);
  rotate(0.3 * sin(k * PI) + k * 1.2);
  scale(1 - 0.25 * k);
  drawProductArt(MODES[vendAnim.slot].key, s0);
  pop();
}

// A product: its picture (assets/ui/product_*.png), or the same drawn in code (screens/goods.js). Centred on (0, 0).
function drawProductArt(key, s) {
  const img = art['product_' + key];
  if (img && img.width > 1) image(img, -s / 2, -s / 2, s, s);
  else drawGoods(key, s);
}

// The opening: the cards that came out, sticking up from it, ready to be picked up.
function drawTray(m) {
  const [dx, dy, dw, dh] = machineLayout.dispense;
  const o = { x: m.x + dx * m.k, y: m.y + dy * m.k, w: dw * m.k, h: dh * m.k };
  if (!trayCards.length && !vendAnim) {
    say('버튼을 누르면 여기로 나와요', o.x + o.w / 2, o.y + o.h / 2, { size: max(9, o.h * 0.26), align: CENTER, valign: CENTER, color: '#9a7f86' });
    return;
  }
  const cw = min(o.w / 3.4, o.h * 2.1), ch = cw * 1.3, n = trayCards.length;
  trayCards.forEach((item, i) => {
    const x = o.x + o.w / 2 + (i - (n - 1) / 2) * cw * 1.05 - cw / 2;
    const rise = easeBack(since(item.landed || 0, 500)), y = o.y + o.h * 0.75 - ch * 0.78 * rise;
    if (!(dragging && dragging.item === item && dragging.moved)) {
      push();
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(o.x - cw, 0, o.w + 2 * cw, o.y + o.h * 0.8);   // the bottom stays inside the opening
      drawingContext.clip();
      translate(x + cw / 2, y + ch / 2);
      rotate((i - (n - 1) / 2) * 0.08);
      drawMiniCard(item, -cw / 2, -ch / 2, cw, ch, { glow: i === n - 1 && since(item.landed, 2500) < 1 });
      drawingContext.restore();
      pop();
    }
    addDraggable(x, y, cw, o.y + o.h * 0.8 - y, item, () => showOnPhone(item), () => { trayCards = trayCards.filter(c2 => c2 !== item); });
  });
}

// ---------- the visit, kept in this browser until 처음부터 ----------

const VISIT_KEY = 'playlist-machine:visit';
let visitSaved = '';
let visitRestored = false;

// Saves the card, the name and the playlist when they change (sketch.js calls this every frame; cheap).
function keepVisit() {
  if (!music || !music.ready || frameCount % 30) return;
  const v = JSON.stringify({
    card: coin ? (coin.sentence ? { text: coin.title } : { id: coin.id }) : null,
    from: coinFrom ? coinFrom.title : null, name: visitorName, story: storyDone,
    kept: kept.map(k => ({ id: k.song.id, mode: k.mode || '' })),
  });
  if (v === visitSaved) return;
  visitSaved = v;
  try { localStorage.setItem(VISIT_KEY, v); } catch (e) { /* storage full: fine */ }
}

// Brings back a visit after a reload.
async function restoreVisit() {
  if (visitRestored || !music || !music.ready) return;
  visitRestored = true;
  let v = null;
  try { v = JSON.parse(localStorage.getItem(VISIT_KEY)); } catch (e) { /* none */ }
  if (!v) return;
  visitorName = v.name || '';
  storyDone = !!v.story;
  kept = (v.kept || []).map(k => ({ song: music.getSong(k.id), mode: k.mode, keptAt: 0 })).filter(k => k.song);
  const from = v.from ? await music.describe(v.from) : null;
  const card = v.card && (v.card.id ? music.getSong(v.card.id) : await music.describe(v.card.text));
  if (card) setCoin(card, from);
  stopPreview();
}

function forgetVisit() {
  visitSaved = '';
  try { localStorage.removeItem(VISIT_KEY); } catch (e) { /* none */ }
}
