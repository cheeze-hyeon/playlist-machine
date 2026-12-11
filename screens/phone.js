// screens/phone.js: the phone beside the machine. It holds what would otherwise cover the machine:
// the card in front (with its hexagon of moods and what other visitors said), why it came out,
// the mixer (ingredients that move a song around, screens/mixer.js) and the playlist.
// Under the tabs is the playlist box: drop cards on it.

const PHONE_TABS = [['card', '카드'], ['why', '왜?'], ['mix', '튜닝'], ['find', '찾기'], ['list', '플리']];
let phoneTab = 'card';
let phoneItem = null;     // the card shown: { song, base, mode, isBase, ... }
let phoneAt = 0;          // when it was shown (entrances)
let echoes = { coin: null, list: [] };   // what earlier visitors said close to the card in the reader

// The corners of the hexagon: directions through all the songs.
const HEX = [['energy', '신남'], ['valence', '밝음'], ['tag:파티', '파티'], ['tag:새벽', '새벽감성'], ['tag:이별', '이별'], ['tag:위로', '위로']];

function showOnPhone(item) {
  phoneItem = item;
  phoneTab = phoneTab === 'list' || phoneTab === 'mix' || phoneTab === 'find' ? phoneTab : 'card';
  if (!item.isBase) phoneTab = 'card';
  phoneAt = millis();
  whyAt = millis();
  if (!item.isBase) playPreview(item.song, { quiet: true });
}

function loadEchoes(c) {
  echoes = { coin: c, list: [] };
  music.echoes(c, 3).then(list => { if (echoes.coin === c) echoes.list = list; });
}

function keep(item) {
  if (!item || !item.song || kept.some(k => k.song === item.song)) return;
  kept.push({ ...item, keptAt: millis() });
}

// The whole playlist at once (the story promises one): songs for the card in the reader, added to the box
// until it holds ten (five more when it already does), continuing from its last song. They fly out of the
// machine's opening into the box one after another, and the phone turns to the playlist.
function fillPlaylist() {
  const base = coin;
  if (!base) return;
  const want = kept.length >= 10 ? 5 : 10 - kept.length;
  const list = music.playlist(base, { count: want, exclude: [...kept.map(k => k.song), base], after: kept.length ? kept[kept.length - 1].song : null });
  const st = stage(), m = st.m, [dx, dy, dw, dh] = machineLayout.dispense;
  const from = { x: m.x + (dx + dw / 2) * m.k, y: m.y + (dy + dh / 2) * m.k };
  const now = millis();
  list.forEach((r, i) => {
    const item = { ...r, base, cmp: music.compare(base, r.song), flyFrom: from };
    coverOf(r.song);
    vended.push(item);
    kept.push({ ...item, keptAt: now + 110 * i });
  });
  phoneTab = 'list';
  phoneAt = now + 110 * list.length;
}

// Gives a song from the mixer, the lab or another visitor as a card in the opening.
function giveCard(song, mode, extra = {}) {
  const base = coin || song, item = { song, mode, base, similarity: music.compare(base, song).similarity, cmp: music.compare(base, song), ...extra };
  vended.push(item);
  trayCards.push(item);
  if (trayCards.length > 3) trayCards.shift();
  item.landed = millis();
  coverOf(song);
  showOnPhone(item);
}

function ago(t) {
  const m = (Date.now() - t) / 60000;
  return m < 1 ? '방금' : m < 60 ? `${floor(m)}분 전` : m < 1440 ? `${floor(m / 60)}시간 전` : `${floor(m / 1440)}일 전`;
}

// ---------- the phone ----------

function drawPhone(b) {
  const u = U();
  let s = b;   // the screen
  if (b.bezel) {
    push();
    noStroke();
    fill(58, 51, 70, 40);
    rect(b.x + 8, b.y + 10, b.w, b.h, 42 * u);
    stroke(INK);
    strokeWeight(2.5);
    fill('#2d2833');
    rect(b.x, b.y, b.w, b.h, 42 * u);
    pop();
    s = { x: b.x + 11 * u, y: b.y + 11 * u, w: b.w - 22 * u, h: b.h - 22 * u };
    push();
    noStroke();
    fill(PAPER);
    rect(s.x, s.y, s.w, s.h, 32 * u);
    fill('#2d2833');
    rect(s.x + s.w / 2 - 46 * u, s.y + 8 * u, 92 * u, 22 * u, 11 * u);   // the camera
    pop();
    const now = new Date();
    say(`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, s.x + 30 * u, s.y + 12 * u, { size: px(13), title: true });
    say('●●● ▮', s.x + s.w - 26 * u, s.y + 12 * u, { size: px(11), align: RIGHT });
    s = { x: s.x + 14 * u, y: s.y + 38 * u, w: s.w - 28 * u, h: s.h - 44 * u };
  } else {
    drawPanel(b.x, b.y, b.w, b.h, 20 * u);
    s = { x: b.x + 10, y: b.y + 8, w: b.w - 20, h: b.h - 12 };
  }
  // tabs at the bottom, the playlist box above them, the now-playing bar above that; the rest scrolls
  const tabH = px(42, 34), boxH = px(70, 50), barH = (previewSong || lastPlayed) ? px(54, 46) : 0;
  const tabs = { x: s.x, y: s.y + s.h - tabH, w: s.w, h: tabH };
  const box = { x: s.x, y: tabs.y - boxH - 6 * u, w: s.w, h: boxH };
  const bar = { x: s.x, y: box.y - barH - (barH ? 6 * u : 0), w: s.w, h: barH };
  const c = { x: s.x, y: s.y, w: s.w, h: bar.y - s.y - 8 * u };
  scrollingIn(c, () => {
    if (phoneTab === 'card') return drawCardTab(c, phoneItem || (coin && { song: coin, isBase: true }));
    if (phoneTab === 'why') return drawWhyTab(c, phoneItem && !phoneItem.isBase ? phoneItem : vended[vended.length - 1]);
    if (phoneTab === 'mix') return drawMixTab(c);
    if (phoneTab === 'find') return drawFindTab(c);
    if (phoneTab === 'list') return drawListTab(c);
  });
  if (barH) drawNowPlaying(bar);
  drawBox(box);
  const tw = tabs.w / PHONE_TABS.length;
  PHONE_TABS.forEach(([key, name], i) => {
    const x = tabs.x + i * tw, on = phoneTab === key;
    if (over(x, tabs.y, tw, tabs.h)) cursor('pointer');
    push();
    noStroke();
    fill(on ? TINT.lavender : 'rgba(0,0,0,0)');
    rect(x + 3, tabs.y + 3, tw - 6, tabs.h - 6, tabs.h / 2);
    pop();
    say(name, x + tw / 2, tabs.y + tabs.h / 2 + 1, { size: px(15, 12), title: true, align: CENTER, valign: CENTER, color: on ? INK : '#6b6378' });
    buttons.push({ x, y: tabs.y, w: tw, h: tabs.h, onClick: () => { phoneTab = key; phoneAt = millis(); whyAt = millis(); } });
  });
}

// ---------- scrolling, like a phone ----------
// The screen above the now-playing bar scrolls: the wheel, or a finger (or the mouse) dragged on it, with a
// little momentum and a soft stop at the ends. A tap there still presses what is under it (decided when the
// finger lifts). On touch, a quick vertical swipe that starts on a card scrolls too; a sideways drag or a short
// hold picks the card up (screens/cards.js). Each tab keeps its own place.

let phoneScroll = {};     // tab -> { y, v, max, at (last moved) }
let phoneDrag = null;     // a finger scrolling the screen: { x, y, s0, lastY, lastT, v, moved }
let phoneView = null;     // while a tab draws: its visible box and how far it is scrolled (for the HTML inputs)
let phoneRect = null;     // the scrolling box on screen this frame (input handlers ask it)
let phoneShown = '';      // what the card / why tabs showed last (a new song starts them at the top)

function phoneScrollOf(tab = phoneTab) {
  return phoneScroll[tab] || (phoneScroll[tab] = { y: 0, v: 0, max: 0, at: -9999 });
}

// Draws `draw` (which returns how far down its content reaches) scrolled and clipped to the box c, and moves
// the buttons, cards and drop spots it made to where they are on screen, cut to the box.
function scrollingIn(c, draw) {
  const sc = phoneScrollOf(), shown = phoneTab + ':' + (phoneItem && phoneItem.song ? phoneItem.song.id : '');
  if ((phoneTab === 'card' || phoneTab === 'why') && shown !== phoneShown) { sc.y = 0; sc.v = 0; }
  phoneShown = shown;
  if (!phoneDrag) {   // momentum, then back inside the ends
    sc.y += sc.v;
    sc.v *= 0.93;
    if (abs(sc.v) < 0.05) sc.v = 0;
    if (sc.y < 0) { sc.y = lerp(sc.y, 0, 0.25); sc.v = 0; }
    if (sc.y > sc.max) { sc.y = lerp(sc.y, sc.max, 0.25); sc.v = 0; }
  }
  const b0 = buttons.length, d0 = draggables.length, t0 = dropTargets.length, my = mouseY;
  const inside = over(c.x, c.y, c.w, c.h);
  mouseY = inside ? my + sc.y : -1e6;   // hovering works in the tab's own coordinates; nothing hovers outside
  phoneView = { ...c, dy: sc.y };
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(c.x - 6, c.y - 2, c.w + 12, c.h + 4);
  drawingContext.clip();
  push();
  translate(0, -sc.y);
  let bottom;
  try { bottom = draw(); } finally {
    pop();
    drawingContext.restore();
    mouseY = my;
    phoneView = null;
  }
  sc.max = max(0, (Number.isFinite(bottom) ? bottom : c.y + c.h) + px(12) - (c.y + c.h));
  for (const [list, from] of [[buttons, b0], [draggables, d0], [dropTargets, t0]]) {
    const keep = list.slice(from).map(r => {
      const top = max(r.y - sc.y, c.y), end = min(r.y - sc.y + r.h, c.y + c.h);
      return end - top > 2 ? { ...r, y: top, h: end - top, top: r.y - sc.y } : null;
    }).filter(Boolean);
    list.splice(from, list.length - from, ...keep);
  }
  phoneRect = c;
  // the scroll bar, while it moves
  const fade = constrain(1 - (millis() - sc.at - 700) / 400, 0, 1);
  if (sc.max > 0 && fade > 0) {
    const h = max(px(30), c.h * c.h / (c.h + sc.max)), y = c.y + (c.h - h) * constrain(sc.y / sc.max, 0, 1);
    push();
    noStroke();
    fill(58, 51, 70, 110 * fade);
    rect(c.x + c.w + 2, y, 4, h, 2);
    pop();
  }
}

function inPhoneView(x, y) {
  return phoneRect && x > phoneRect.x && x < phoneRect.x + phoneRect.w && y > phoneRect.y && y < phoneRect.y + phoneRect.h;
}

function startPhoneScroll(x, y) {
  const sc = phoneScrollOf();
  sc.v = 0;
  phoneDrag = { x, y, s0: sc.y, lastY: y, lastT: millis(), v: 0, moved: false };
}

// mousePressed: a press on the scrolling screen (not on a card or a slider) starts a scroll or a tap
function phonePressed() {
  if (state !== 8 || !inPhoneView(mouseX, mouseY)) return false;
  startPhoneScroll(mouseX, mouseY);
  return true;
}

function phoneDragged() {
  if (!phoneDrag) return false;
  const sc = phoneScrollOf(), dy = mouseY - phoneDrag.y;
  if (!phoneDrag.moved && abs(dy) > 8 * U()) phoneDrag.moved = true;
  if (phoneDrag.moved) {
    let y = phoneDrag.s0 - dy;
    if (y < 0) y *= 0.4;                                   // past the ends it gives a little
    if (y > sc.max) y = sc.max + (y - sc.max) * 0.4;
    sc.y = y;
    sc.at = millis();
    const dt = max(1, millis() - phoneDrag.lastT);
    phoneDrag.v = lerp(phoneDrag.v, ((phoneDrag.lastY - mouseY) / dt) * 16.7, 0.5);
    phoneDrag.lastY = mouseY;
    phoneDrag.lastT = millis();
  }
  return true;
}

function phoneReleased() {
  if (!phoneDrag) return false;
  const d = phoneDrag;
  phoneDrag = null;
  if (d.moved) {
    phoneScrollOf().v = millis() - d.lastT < 120 ? d.v : 0;   // a flick keeps going
    return true;
  }
  for (let i = buttons.length - 1; i >= 0; i--) {   // a tap: what is under the finger
    const b = buttons[i];
    if (d.x > b.x && d.x < b.x + b.w && d.y > b.y && d.y < b.y + b.h) { b.onClick(); break; }
  }
  return true;
}

// The wheel or a trackpad over the screen
function phoneWheel(delta) {
  if (state !== 8 || !inPhoneView(mouseX, mouseY)) return false;
  const sc = phoneScrollOf();
  sc.v = 0;
  sc.y = constrain(sc.y + delta, 0, sc.max);
  sc.at = millis();
  return true;
}

// ---------- now playing ----------
// What you hear is always at the bottom of the phone, and the card and why tabs follow it: playing a song
// from anywhere (the list, other visitors, the search, a card) shows that song there.

// The item for a song: the card it came out as, if it did; else a card for it next to the one in the reader.
function itemFor(song) {
  const found = [...vended].reverse().find(it => it.song === song) || kept.find(it => it.song === song);
  if (found) return found;
  if (song === coin) return { song, isBase: true };
  const base = coin || song, cmp = coin ? music.compare(coin, song) : null;
  return { song, mode: 'heard', base, similarity: cmp ? cmp.similarity : 1, cmp };
}

function onNowPlaying(song) {
  if (!song || song.sentence || state !== 8) return;
  if (phoneItem && phoneItem.song === song) return;
  phoneItem = itemFor(song);
  phoneAt = millis();
  whyAt = millis();
}

// Three little bars that dance while a song plays.
function drawEq(x, y, h, color, playing) {
  push();
  noStroke();
  fill(color);
  for (let i = 0; i < 3; i++) {
    const k = playing ? 0.35 + 0.65 * abs(sin(millis() / (170 + 60 * i) + i * 1.7)) : 0.3;
    rect(x + i * h * 0.38, y + h * (1 - k), h * 0.26, h * k, 1);
  }
  pop();
}

function drawNowPlaying(b) {
  const u = U(), song = previewSong || lastPlayed;
  if (!song) return;
  const playing = previewPlaying(song), loading = previewLoading(song), [t, total] = previewTime(song);
  const isKept = kept.some(k => k.song === song);
  push();
  noStroke();
  fill('#3a3346');
  rect(b.x, b.y, b.w, b.h, 14 * u);
  fill(233, 122, 160);   // how far into the clip
  rect(b.x + 12 * u, b.y + b.h - 4 * u, (b.w - 24 * u) * constrain(t / (total || 30), 0, 1), 2.5 * u, 2);
  pop();
  addHitArea(b.x, b.y, b.w, b.h, () => { phoneItem = itemFor(song); phoneTab = 'card'; phoneAt = millis(); });
  const cs = b.h - 14 * u;
  drawCover(song, b.x + 7 * u, b.y + 6 * u, cs);
  const bs = b.h * 0.62, px2 = b.x + b.w - bs / 2 - 8 * u, hx = px2 - bs - 2 * u;
  const tx = b.x + cs + 16 * u, tw = hx - bs / 2 - tx - 6 * u;
  drawEq(tx, b.y + b.h * 0.2, b.h * 0.24, '#f5b3c8', playing);
  say(song.title, tx + b.h * 0.3, b.y + b.h * 0.15, { size: px(14, 12), title: true, color: '#fff', max: tw - b.h * 0.3 });
  say(loading ? '불러오는 중…' : `${song.artist}${playing ? ' · 재생 중' : ' · 일시정지'}`, tx, b.y + b.h * 0.52,
    { size: px(11, 10), color: '#cfc4dc', max: tw });
  addIconButton('heart', hx, b.y + b.h / 2, bs, () => (isKept ? (kept = kept.filter(k => k.song !== song)) : keep(itemFor(song))), isKept ? TINT.pink : '#f6efe4');
  addIconButton(playing ? 'pause' : 'play', px2, b.y + b.h / 2, bs, () => togglePreview(song), '#fff');
}

// The playlist box: drop cards here. Its covers can be picked up again (into the lab, the reader).
function drawBox(b) {
  const u = U(), hot = dragOver(b.x, b.y, b.w, b.h) && dragging.item.song;
  push();
  stroke(INK);
  strokeWeight(hot ? 2.5 : 1.5);
  drawingContext.setLineDash(kept.length ? [] : [6, 5]);
  fill(hot ? '#ffe3ec' : '#f6efe4');
  rect(b.x, b.y, b.w, b.h, 14 * u);
  drawingContext.setLineDash([]);
  pop();
  addDropTarget(b.x, b.y - 10, b.w, b.h + 20, item => keep(item), item => item.song && !item.song.sentence);
  const cs = b.h - px(26, 20), label = hot ? '놓으면 플리에 담겨요' : `${visitorName ? visitorName + '님의 ' : '내 '}플리 상자 · ${kept.length}곡`;
  say(label, b.x + 12 * u, b.y + 6 * u, { size: px(12, 10), title: true, color: hot ? PLUS : '#6b6378' });
  // the fill tile at the right end: the whole playlist at once
  const tile = { x: b.x + b.w - 12 * u - cs * 1.5, y: b.y + px(20, 16), w: cs * 1.5, h: cs };
  if (coin && !hot) {
    addButton('채우기', tile.x, tile.y, tile.w, tile.h, fillPlaylist, { color: TINT.yellow, size: px(13, 11) });
  }
  const fit = max(0, floor((tile.x - 6 - b.x - 12 * u) / (cs + 6)));
  const flying = [];
  kept.slice(-fit || kept.length).slice(0, fit).forEach((it, i) => {
    const x = b.x + 12 * u + i * (cs + 6), y = b.y + px(20, 16);
    const t = it.flyFrom ? (millis() - it.keptAt) / 600 : 1;
    if (t < 0) return;                       // still waiting its turn in the machine
    if (t < 1) { flying.push({ it, t, x, y }); return; }
    const k = it.flyFrom ? 1 : easeBack(since(it.keptAt || 0, 400));
    scaledAt(x + cs / 2, y + cs / 2, k, () => drawCover(it.song, x, y, cs));
    addDraggable(x, y, cs, cs, it, () => showOnPhone(it), () => { kept = kept.filter(k2 => k2 !== it); });
  });
  if (!kept.length && !hot) say(coin ? '카드를 끌어 오거나 채우기를 눌러요' : '카드를 여기로 끌어 오세요', (b.x + (coin ? tile.x : b.x + b.w)) / 2, b.y + b.h / 2 + 6 * u, { size: px(13, 11), align: CENTER, valign: CENTER, color: '#9a8fa6' });
  for (const f of flying) {   // out of the machine, over everything, into its place
    const e = easeOut(f.t), from = f.it.flyFrom, size = lerp(cs * 1.6, cs, e);
    const x = lerp(from.x, f.x + cs / 2, e), y = lerp(from.y, f.y + cs / 2, e) - sin(PI * e) * 120 * u;
    push();
    translate(x, y);
    rotate((1 - e) * 0.5);
    drawCover(f.it.song, -size / 2, -size / 2, size);
    pop();
  }
}

// ---------- 카드: the song, its hexagon, other visitors ----------

function drawCardTab(c, it) {
  if (!it || !it.song) {
    say('카드가 없어요', c.x + c.w / 2, c.y + c.h * 0.35, { size: px(20, 15), title: true, align: CENTER });
    say('뽑은 카드나 플리 상자의 노래를 자판기의 카드 리더에 올리거나,\n리더를 눌러 새 카드를 만들어요', c.x + c.w / 2, c.y + c.h * 0.35 + px(34, 26), { size: px(13, 11), align: CENTER, color: '#6b6378', max: c.w });
    return;
  }
  const u = U(), song = it.song, small = c.h < 440, k = easeOut(since(phoneAt, 400));
  let y = c.y;
  const head = it.isBase ? (song === coin ? (coinFrom ? `♥ “${coinFrom.title}”에서 찾은 노래` : '♥ 리더에 꽂힌 카드') : '♥ 카드') : `${MODE_BY_KEY[it.mode] ? MODE_BY_KEY[it.mode].name : ''} · ${it.base && it.base.sentence ? '내 문장' : '「' + (it.base ? it.base.title : '') + '」'}에서`;
  say(head, c.x, y, { size: px(13, 11), title: true, color: it.isBase ? PLUS : '#6b6378', max: c.w });
  y += px(22, 18);
  const cs = small ? min(c.h * 0.32, c.w * 0.3) : min(c.w * 0.5, c.h * 0.3);
  const cx = small ? c.x : c.x + (c.w - cs) / 2;
  push();
  drawingContext.globalAlpha = k;
  if (song.sentence) {
    push();
    stroke(INK);
    strokeWeight(1.5);
    fill('#ffe3ec');
    rect(cx, y, cs, cs, 10);
    pop();
    say('“ ”', cx + cs / 2, y + cs / 2, { size: cs * 0.4, title: true, align: CENTER, valign: CENTER, color: PLUS });
  } else {
    drawCover(song, cx, y + (1 - k) * 12, cs);
    addHitArea(cx, y, cs, cs, () => togglePreview(song));
  }
  pop();
  // title, artist, the player
  const tx = small ? c.x + cs + 12 * u : c.x, tw = small ? c.w - cs - 12 * u : c.w;
  let ty = small ? y : y + cs + 10 * u;
  const align = small ? LEFT : CENTER, ax = small ? tx : c.x + c.w / 2;
  say(song.sentence ? `“${song.title}”` : song.title, ax, ty, { size: px(22, 16), title: true, align, max: tw });
  ty += px(30, 22);
  if (!song.sentence) {
    say(song.artist + (song.year ? ` · ${song.year}` : ''), ax, ty, { size: px(14, 11), color: '#6b6378', align, max: tw });
    ty += px(24, 18);
    const playing = previewPlaying(song), [t, total] = previewTime(song);
    const pb = px(34, 28);
    addIconButton(playing ? 'pause' : 'play', small ? tx + pb / 2 : c.x + c.w / 2 - px(70), ty + pb / 2, pb, () => togglePreview(song), TINT.lavender);
    const bx = small ? tx + pb + 8 * u : c.x + c.w / 2 - px(46), bw = small ? tw - pb - 8 * u : px(116);
    push();
    noStroke();
    fill('#e4dcd0');
    rect(bx, ty + pb / 2 - 3, bw, 6, 3);
    fill('#b9a5ee');
    rect(bx, ty + pb / 2 - 3, bw * constrain(t / (total || 30), 0, 1), 6, 3);
    pop();
    if (previewLoading(song)) say('불러오는 중…', bx, ty + pb / 2 + 6, { size: px(11), color: '#6b6378' });
    ty += pb + 6 * u;
  }
  if (!it.isBase && it.cmp) {
    say(`유사도 ${it.similarity.toFixed(2)} · ${it.cmp.of.toLocaleString()}곡 중 ${it.cmp.rank.toLocaleString()}번째로 가까워요`, ax, ty, { size: px(13, 11), title: true, color: PLUS, align, max: tw });
    ty += px(22, 18);
  }
  y = max(ty, y + cs + 8 * u) + 4 * u;
  // the hexagon: this song against the card in the reader
  const hexH = small ? c.w * 0.5 : min(270 * u, c.w * 0.8);   // its own size: the screen scrolls
  const hb = small ? { x: c.x, y, w: c.w * 0.55, h: hexH } : { x: c.x, y, w: c.w, h: hexH };
  const list = [{ x: song, hex: it.isBase ? PLUS : music.genreColor(song.genre) }];
  if (!it.isBase && it.base) list.unshift({ x: it.base, hex: PLUS, outline: true });
  drawHexagon(hb, list, easeOut(since(phoneAt, 700)));
  const pb = small ? { x: c.x + c.w * 0.57, y, w: c.w * 0.43, h: hexH } : { x: c.x, y: y + hexH + 6 * u, w: c.w, h: px(130, 110) };
  drawPeople(pb, it);
  y = pb.y + pb.h + 10 * u;
  // buttons: after everything, at the bottom of the screen when it all fits
  const bh = px(36, 30), by = max(y, c.y + c.h - bh), gap = 8 * u, bw = (c.w - gap) / 2;
  const isKept = kept.some(x => x.song === song);
  if (!song.sentence) addButton(isKept ? '♥ 담았어요' : '♡ 플리에 담기', c.x, by, bw, bh, () => (isKept ? (kept = kept.filter(x => x.song !== song)) : keep(it)), { color: isKept ? TINT.pink : '#fff', size: px(15, 12) });
  if (song !== coin) addButton('이 노래로 뽑기', c.x + bw + gap, by, bw, bh, () => setCoin(song), { color: TINT.green, size: px(15, 12) });
  else if (song.sentence) addButton('이 문장으로 플리 만들기', c.x, by, c.w, bh, fillPlaylist, { color: TINT.yellow, size: px(15, 12) });
  else addButton('플리 통째로 만들기', c.x + bw + gap, by, bw, bh, fillPlaylist, { color: TINT.yellow, size: px(15, 12) });
  return by + bh;
}

// Other visitors: what they said close to this card, who put this song in, who kept it.
function drawPeople(b, it) {
  const u = U(), lines = [], song = it.song;
  if ((it.isBase && song === coin) || it.mode === 'said') {
    for (const e of echoes.list.filter(e => e.similarity > 0.45).slice(0, 2)) {
      lines.push({ text: `${ago(e.time)} ${e.by || '누군가'}님도 “${e.text}”${e.song ? ` (${e.song.title})` : ''}라고 했어요`, songs: e.kept.slice(0, 3), echo: e });
    }
    if (!lines.length) lines.push({ text: echoes.list.length ? '아직 비슷한 말을 한 사람이 없어요' : '오늘 첫 손님이에요!' });
  } else {
    for (const m of song.comments.slice(-2)) lines.push({ text: `${m.by || '누군가'}님 (${ago(m.time)}): “${m.text}”` });
    const who = music.playlists.filter(p => p.songs.some(s => s.id === song.id));
    if (who.length) lines.push({ text: `오늘 ${who.length}명이 플리에 담았어요${who[0].by ? ` (${who.map(p => p.by).filter(Boolean).slice(0, 3).join(', ')})` : ''}` });
    if (!lines.length) lines.push({ text: '아직 아무도 담지 않은 노래예요' });
  }
  let y = b.y;
  say('사람들', b.x, y, { size: px(14, 11), title: true });
  y += px(22, 17);
  push();
  textFont(BODY_FONT);
  const size = px(13, 11);
  textSize(size);
  for (const l of lines) {
    if (y > b.y + b.h - size * 2) break;
    fill(INK);
    noStroke();
    textAlign(LEFT, TOP);
    textLeading(size * 1.35);
    const h = min(textHeight(l.text, b.w, size) * 0.95, size * 1.35 * 3);
    text(l.text, b.x, y, b.w, h + 2);
    y += h + 4;
    if (l.songs && l.songs.length) {   // the songs they kept: tap for a card
      const cs = px(30, 24);
      l.songs.forEach((s2, i) => {
        drawCover(s2, b.x + i * (cs + 6), y, cs);
        addHitArea(b.x + i * (cs + 6), y, cs, cs, () => giveCard(s2, 'echo', { by: l.echo.by, said: l.echo.text, time: l.echo.time }));
      });
      y += cs + 6;
    }
  }
  pop();
}

// ---------- 플리: the playlist on a picture of the space ----------

function drawListTab(c) {
  const u = U();
  say(`${visitorName ? visitorName + '님의' : '내'} 플리 ${kept.length}곡`, c.x, c.y, { size: px(20, 15), title: true });
  const chipY = c.y + px(30, 24), ch = drawAxisChips(c.x, chipY, c.w);
  const chartH = min(c.h * 0.48, c.w * 0.9), box = { x: c.x, y: chipY + ch + 6 * u, w: c.w, h: chartH };
  const sp = axisSpace(pickX, pickY), pos = drawSpace(box, sp), cpos = coin ? pos(coin) : null;
  let prev = cpos;
  kept.forEach((it, i) => {
    const q = pos(it.song);
    if (prev) drawArrowLine(prev, q, 'rgba(233,122,160,0.85)', 2, false, easeOut(since(phoneAt + 120 * i, 500)));
    prev = q;
  });
  kept.forEach((it, i) => drawBadge(pos(it.song), i + 1, MODE_BY_KEY[it.mode] ? ROWS[MODE_BY_KEY[it.mode].row].tint : PAPER, px(20, 15)));
  if (cpos) drawCoinDot(cpos, 14 * u);
  let y = box.y + box.h + 8 * u;
  const rh = px(38, 32);
  kept.forEach((it, i) => {
    const now = previewSong === it.song || (!previewSong && lastPlayed === it.song);
    if (now) {
      push();
      noStroke();
      fill(TINT.lavender);
      rect(c.x - 4, y - 3, c.w + 8, rh - 2, 8);
      pop();
      drawEq(c.x + 3, y + rh * 0.22, rh * 0.42, PLUS, previewPlaying(it.song));
    } else drawBadge({ x: c.x + 10, y: y + rh / 2 - 2 }, i + 1, PAPER, px(18, 14));
    drawCover(it.song, c.x + 22, y, rh - 6);
    say(`${it.song.title} · ${it.song.artist}`, c.x + 28 + rh, y + 3, { size: px(13, 11), title: true, max: c.w - rh - 70 });
    addHitArea(c.x, y, c.w - 40, rh - 4, () => togglePreview(it.song));   // play here, like a playlist; the bar and the card follow
    addIconButton('close', c.x + c.w - 14, y + rh / 2 - 3, px(22, 18), () => { kept = kept.filter(x => x !== it); });
    y += rh;
  });
  if (!kept.length && coin) {
    const w = min(c.w, px(300)), h = px(52, 42);
    addButton(`${coin.sentence ? '이 문장으로' : '「' + coin.title + '」' + josa(coin.title, '으로', '로')} 플리 통째로 만들기`, c.x + (c.w - w) / 2, box.y + box.h + 18 * u, w, h, fillPlaylist, { color: TINT.yellow, size: px(15, 12) });
  }
  const bh = px(34, 28), gap = 8 * u, bw = (c.w - 2 * gap) / 3, by = max(y + (kept.length ? 8 * u : px(80, 64)), c.y + c.h - bh);
  addButton(kept.length >= 10 ? '5곡 더' : '채우기', c.x, by, bw, bh, fillPlaylist, { color: TINT.yellow, size: px(14, 11), disabled: !coin });
  addButton(playlistSaved ? '기록 보기 →' : '저장하기', c.x + bw + gap, by, bw, bh, savePlaylistAndShow, { color: TINT.green, size: px(14, 11), disabled: !kept.length });
  addButton('3D 지도', c.x + 2 * (bw + gap), by, bw, bh, openMap, { color: TINT.lavender, size: px(14, 11) });
  return by + bh;
}

// ---------- 찾기: any song, in the machine or online ----------

let findInput = null;     // the search box (HTML over the canvas)
let findWanted = false;
let findResults = [];     // music.suggest() items: { title, artist, cover, song (when the machine has it) }
let findBusy = new Set(); // online songs being added to the machine

function placeFindInput(x, y, w, h) {
  if (!findInput) {
    findInput = createInput('').attribute('placeholder', '🔍 노래나 가수 검색').class('field');
    findInput.input(() => music.suggest(findInput.value(), list => { findResults = list; list.forEach(it => it.song && coverOf(it.song)); }));
  }
  if (phoneView) {   // inside the scrolling screen: where it is now, and only while it is all in view
    y -= phoneView.dy;
    if (y < phoneView.y - 1 || y + h > phoneView.y + phoneView.h + 1) return;
  }
  findWanted = true;
  findInput.position(x + 14, y);
  findInput.size(w - 28, h);
  findInput.style('font-size', `${max(16, round(h * 0.45))}px`);
}

function showFindInput() {
  if (findInput) findInput.style('visibility', findWanted ? 'visible' : 'hidden');
  findWanted = false;
}

// A song found online is put in the machine first (the language model reads its name), then used.
function foundSong(it, then) {
  if (it.song) return then(it.song);
  const key = it.title + '|' + it.artist;
  if (findBusy.has(key)) return;
  findBusy.add(key);
  music.addSong({ ...it, by: visitorName, comment: '' }, song => {
    findBusy.delete(key);
    it.song = song;
    then(song);
  });
}

function drawFindTab(c) {
  const u = U(), fh = px(36, 30);
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill('#fff');
  rect(c.x, c.y, c.w, fh, fh / 2);
  pop();
  placeFindInput(c.x, c.y, c.w, fh);
  let y = c.y + fh + px(10, 8);
  if (!findResults.length) {
    say('찾은 노래를 플리에 담거나 빼고, 눌러서 카드로 볼 수 있어요.\n카드를 리더에 올리면 그 노래로 다시 뽑아요.', c.x + c.w / 2, y + px(20), { size: px(13, 11), align: CENTER, color: '#6b6378', max: c.w });
    return;
  }
  const rh = px(46, 40), bw = px(60, 50);
  for (const it of findResults) {
    const inBox = it.song && kept.some(k => k.song === it.song), key = it.title + '|' + it.artist;
    if (it.song) drawCover(it.song, c.x, y + 3, rh - 6);
    else if (it.cover) {
      push();
      stroke(INK);
      fill('#eee');
      rect(c.x, y + 3, rh - 6, rh - 6, 4);
      pop();
      say('♪', c.x + (rh - 6) / 2, y + rh / 2, { size: px(16), align: CENTER, valign: CENTER, color: '#9a8fa6' });
    }
    const tx = c.x + rh + 2, tw = c.w - rh - bw - 10;
    say(it.title, tx, y + 4, { size: px(14, 12), title: true, max: tw });
    say(it.song ? it.artist : `${it.artist} · 온라인`, tx, y + px(22, 19), { size: px(11, 10), color: '#6b6378', max: tw });
    const item = it.song ? { song: it.song } : null;
    if (item) addDraggable(c.x, y, c.w - bw - 8, rh, item, () => showOnPhone({ song: it.song, isBase: false, base: coin || it.song, similarity: coin ? music.compare(coin, it.song).similarity : 1, cmp: coin && music.compare(coin, it.song), mode: '' }));
    else addHitArea(c.x, y, c.w - bw - 8, rh, () => foundSong(it, s => showOnPhone({ song: s, isBase: false, base: coin || s, similarity: coin ? music.compare(coin, s).similarity : 1, cmp: coin && music.compare(coin, s), mode: '' })));
    addButton(findBusy.has(key) ? '…' : inBox ? '빼기' : '+ 담기', c.x + c.w - bw, y + (rh - px(30, 26)) / 2, bw, px(30, 26),
      () => (inBox ? (kept = kept.filter(k => k.song !== it.song)) : foundSong(it, s => keep({ song: s, mode: '' }))),
      { color: inBox ? TINT.pink : TINT.green, size: px(13, 11) });
    if (it.song && previewSong === it.song) drawEq(c.x + rh - 16, y + 6, 12, PLUS, previewPlaying(it.song));
    y += rh;
  }
  return y;
}
