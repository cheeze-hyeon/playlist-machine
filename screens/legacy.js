// screens/legacy.js: today's record (state 11): every playlist saved during the event, replayed in time
// order, so the day's songs pile up on a picture of the space. Also the axis chips the pictures share.

let pickX = 'energy', pickY = 'valence';   // the two directions of the picture (the chips cycle them)
let playlistSaved = null;   // the playlist this visitor saved (highlighted on today's record)
let evCursor = 0;           // the time today's record shows up to
let evPlaying = false;
let evDragging = false;
let evLastFrame = 0;
const sentenceCoins = new Map();   // saved sentence -> its coin (read again by the language model)

function openRecord() {
  stopPreview();
  evCursor = recordRange()[0];   // it replays from the start of the day
  evPlaying = true;
  goTo(11);
}

// Two chips above a picture: tapping one moves it to the next direction.
function drawAxisChips(x, y, w) {
  const u = U(), h = px(34, 28), gap = 8 * u, cw = (w - gap) / 2, list = axisChoices();
  const next = cur => { const i = list.indexOf(cur); return list[(i + 1) % list.length]; };
  addButton(`가로: ${axisName(pickX)} ▸`, x, y, cw, h, () => { pickX = next(pickX); if (pickX === pickY) pickX = next(pickX); }, { color: '#fff', size: px(14, 11) });
  addButton(`세로: ${axisName(pickY)} ▸`, x + cw + gap, y, cw, h, () => { pickY = next(pickY); if (pickY === pickX) pickY = next(pickY); }, { color: '#fff', size: px(14, 11) });
  return h;
}

function savePlaylistAndShow() {
  if (!playlistSaved) {
    playlistSaved = music.savePlaylist({ coin: coinFrom || coin, by: visitorName, songs: kept.map(it => ({ song: it.song, mode: it.mode })) });
  }
  openRecord();
}

function star(x, y, r1, r2, n) {
  beginShape();
  for (let a = -HALF_PI, i = 0; i < 2 * n; a += PI / n, i++) {
    const r = i % 2 ? r1 : r2;
    vertex(x + cos(a) * r, y + sin(a) * r);
  }
  endShape(CLOSE);
}

// ---------- state 11: today's record ----------

// Each saved playlist with its coin and songs looked up: [{ time, coin, songs: [{ song, mode }], mine }]
function recordItems() {
  const out = [];
  for (const p of music.playlists) {
    let c = null;
    if (p.coin.id) c = music.getSong(p.coin.id);
    else if (p.coin.text) {
      if (!sentenceCoins.has(p.coin.text)) {
        sentenceCoins.set(p.coin.text, null);
        music.describe(p.coin.text).then(x => sentenceCoins.set(p.coin.text, x));
      }
      c = sentenceCoins.get(p.coin.text);
    }
    const songs = p.songs.map(x => ({ song: music.getSong(x.id), mode: x.mode })).filter(x => x.song);
    if (c) out.push({ time: p.time, coin: c, songs, by: p.by, mine: p === playlistSaved });
  }
  return out;
}

function recordRange() {
  const ps = music.playlists;
  if (!ps.length) return [Date.now() - 1, Date.now()];
  const a = ps[0].time, b = ps[ps.length - 1].time;
  return [a - 1, max(b, a + 60000)];
}

function drawRecord() {
  drawDots();
  const u = U(), wide = width > height * 1.1, pad = 26 * u, items = recordItems(), [t0, t1] = recordRange();
  if (evPlaying) {
    evCursor += (t1 - t0) * deltaTime / 9000;   // the whole day in nine seconds
    if (evCursor >= t1) { evCursor = t1; evPlaying = false; }
  }
  const bh = px(54, 42), by = height - bh - 18 * u, sh = px(56, 50);
  const chart = wide ? { x: pad, y: pad, w: width * 0.62, h: by - pad * 1.6 - sh } : { x: pad * 0.6, y: pad * 0.6, w: width - pad * 1.2, h: (by - pad - sh) * 0.58 };
  const side = wide ? { x: chart.x + chart.w + pad, y: pad, w: width - chart.w - 3 * pad, h: by - pad * 1.6 }
    : { x: chart.x, y: chart.y + chart.h + sh + 10 * u, w: chart.w, h: by - chart.y - chart.h - sh - 22 * u };
  const ch = drawAxisChips(chart.x, chart.y, chart.w);
  const box = { x: chart.x, y: chart.y + ch + 8 * u, w: chart.w, h: chart.h - ch - 8 * u };
  const sp = axisSpace(pickX, pickY), pos = drawSpace(box, sp);
  const shown = items.filter(it => it.time <= evCursor), span = t1 - t0;
  for (const it of shown) {   // every playlist: lines from its coin to its songs
    const c = pos(it.coin), fresh = 1 - constrain((evCursor - it.time) / (span * 0.12), 0, 1);
    for (const x of it.songs) {
      const q = pos(x.song);
      push();
      stroke(233, 122, 160, it.mine ? 230 : 18 + 170 * fresh);
      strokeWeight(it.mine ? 2.5 : 1 + fresh);
      line(c.x, c.y, q.x, q.y);
      pop();
      drawSongDot(q, x.song, (8 + 6 * fresh) * u, it.mine ? INK : 'rgba(58,51,70,0.5)');
    }
  }
  for (const it of shown) {
    const c = pos(it.coin), fresh = 1 - constrain((evCursor - it.time) / (span * 0.12), 0, 1);
    push();
    stroke(255);
    strokeWeight(2);
    fill(PLUS);
    circle(c.x, c.y, (10 + 10 * fresh) * u);
    pop();
    if (it.mine) drawTag(c, '♥ 내 플리', box, TINT.pink, true, true);
    else if (it.by && fresh > 0.3) drawTag(c, it.by, box, PAPER, true);
  }
  // the middle of everyone's coins, as it moved through the day
  if (shown.length) {
    const trail = [];
    let sx = 0, sy = 0;
    shown.forEach((it, i) => {
      const [x, y] = sp.at(it.coin);
      sx += x;
      sy += y;
      trail.push(pos([sx / (i + 1), sy / (i + 1)]));
    });
    push();
    noFill();
    stroke('#d9a400');
    strokeWeight(2.5);
    beginShape();
    for (const p of trail) vertex(p.x, p.y);
    endShape();
    const m = trail[trail.length - 1];
    stroke(INK);
    strokeWeight(1.5);
    fill('#f5d27a');
    star(m.x, m.y, 7 * u, 15 * u, 5);
    pop();
    drawTag(m, '오늘의 취향 중심', box, '#fff6ea', false);
  }
  if (!items.length) say('아직 저장된 플리가 없어요. 첫 번째 플리를 만들어 보세요!', box.x + box.w / 2, box.y + box.h / 2, { size: px(20, 15), title: true, align: CENTER });
  drawTimeline({ x: chart.x, y: chart.y + chart.h + 10 * u, w: chart.w, h: sh - 14 * u }, t0, t1, items);
  drawRecordStats(side, items.filter(it => it.time <= evCursor), wide);
  const gap = 10 * u, bw = (width - 2 * pad - 2 * gap) / 3;
  addButton('처음으로', pad, by, bw, bh, startOver, { color: TINT.pink, size: px(19, 13) });
  addButton(evPlaying ? '❚❚ 멈춤' : '▶ 다시 보기', pad + bw + gap, by, bw, bh, () => {
    if (!evPlaying && evCursor >= t1) evCursor = t0;
    evPlaying = !evPlaying;
  }, { color: TINT.green, size: px(19, 13) });
  addButton(coin ? '← 자판기로' : '기록 내려받기', pad + 2 * (bw + gap), by, bw, bh, () => (coin ? goTo(8) : music.download()), { size: px(19, 13) });
}

// The day as a bar: one tick per playlist, the cursor where the replay is. Drag or tap to move it.
function drawTimeline(b, t0, t1, items) {
  const u = U(), y = b.y + b.h * 0.45, xOf = t => b.x + (t - t0) / (t1 - t0) * b.w;
  push();
  stroke(INK);
  strokeWeight(2);
  fill(PAPER);
  rect(b.x, y - 6 * u, b.w, 12 * u, 6 * u);
  noStroke();
  fill('#b9a5ee');
  rect(b.x + 1, y - 5 * u, max(0, xOf(min(evCursor, t1)) - b.x - 2), 10 * u, 5 * u);
  for (const it of items) {
    stroke(it.mine ? PLUS : INK);
    strokeWeight(it.mine ? 3 : 1.5);
    const x = xOf(it.time);
    line(x, y - 11 * u, x, y + 11 * u);
  }
  pop();
  const cx = xOf(constrain(evCursor, t0, t1));
  drawCoinDot({ x: cx, y }, 14 * u);
  const clockOf = t => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  say(clockOf(t0), b.x, y + 12 * u, { size: px(12), color: '#6b6378' });
  say(clockOf(t1), b.x + b.w, y + 12 * u, { size: px(12), color: '#6b6378', align: RIGHT });
  say(clockOf(constrain(evCursor, t0, t1)), cx, y - 30 * u, { size: px(14, 12), title: true, align: CENTER });
  addHitArea(b.x - 10, b.y - 6, b.w + 20, b.h + 12, () => { evDragging = true; evPlaying = false; recordDragged(b, t0, t1); });
  timelineBox = { b, t0, t1 };
}

let timelineBox = null;

function recordDragged() {
  if (!evDragging || !timelineBox) return;
  const { b, t0, t1 } = timelineBox;
  evCursor = t0 + constrain((mouseX - b.x) / b.w, 0, 1) * (t1 - t0);
}

// Counts for the record: playlists, songs, how often each button was pressed, and the favourites.
function drawRecordStats(b, items, wide) {
  const u = U();
  drawPanel(b.x, b.y, b.w, b.h, 18 * u);
  const x = b.x + px(16), w = b.w - px(32);
  let y = b.y + px(14);
  const songs = items.reduce((t, it) => t + it.songs.length, 0);
  say('오늘의 플리 자판기', x, y, { size: px(22, 16), title: true });
  y += px(34, 26);
  say(`플리 ${items.length}개 · 노래 ${songs}곡`, x, y, { size: px(16, 13), color: '#6b6378' });
  y += px(32, 24);
  const counts = MODES.map(m => items.reduce((t, it) => t + it.songs.filter(s => s.mode === m.key).length, 0));
  const top = max(1, ...counts), rh = wide ? px(24) : px(15, 13);
  if (wide || b.h > px(260)) {
    say('가장 많이 누른 버튼', x, y, { size: px(15, 12), title: true });
    y += px(24, 18);
    MODES.forEach((m, i) => {
      if (y + rh > b.y + b.h - px(90)) return;
      say(`${i + 1}. ${m.name}`, x, y, { size: px(13, 11), max: w * 0.4 });
      push();
      noStroke();
      fill(ROWS[floor(i / 3)].tint);
      rect(x + w * 0.42, y + 2, (w * 0.48) * counts[i] / top, rh - 6, 4);
      pop();
      say(counts[i], x + w, y, { size: px(13, 11), align: RIGHT });
      y += rh;
    });
    y += px(10);
  }
  const tally = list => {
    const m = new Map();
    for (const s of list) m.set(s, (m.get(s) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 3);
  };
  const coins = tally(items.map(it => it.coin.sentence ? `“${it.coin.title}”` : it.coin.title));
  const picks = tally(items.flatMap(it => it.songs.map(s => s.song.title)));
  for (const [title, list] of [['많이 들어온 동전', coins], ['많이 뽑힌 노래', picks]]) {
    if (!list.length || y + px(50) > b.y + b.h) continue;
    say(title, x, y, { size: px(15, 12), title: true });
    y += px(22, 18);
    for (const [name, n] of list) {
      if (y + px(18) > b.y + b.h) break;
      say(`${name}`, x, y, { size: px(13, 11), max: w - px(40) });
      say(`${n}`, x + w, y, { size: px(13, 11), align: RIGHT, color: '#6b6378' });
      y += px(20, 16);
    }
    y += px(8);
  }
}
