// screens/result.js: #6 ready to draw (state 4), #6-A the album drops out of the machine (state 6),
// #7 today's song (state 5).

const DROP_SECONDS = 2.5;
let dropStart = 0;
let dropSlot = 0;

function drawReady() {
  drawDots();
  const area = drawWindow(), u = U();
  music.drawMap({ area, highlight: mySong, ...MAP_STYLE, labels: false });
  push();
  noStroke();
  fill(255, 250, 241, 175);   // the map fades back
  rect(area.x, area.y, area.w, area.h);
  pop();
  const bw = min(area.w * 0.86, 640 * u), bh = bw * art.speech_bubble.height / art.speech_bubble.width;
  const bx = width / 2 - bw / 2, by = area.y + area.h * 0.14;
  scaledAt(width / 2, by + bh, easeBack(since(screenAt, 450)), () => {
    image(art.speech_bubble, bx, by, bw, bh);
    noStroke();
    fill(INK);
    textFont(TITLE_FONT);
    textSize(bw * 0.058);
    textAlign(CENTER, CENTER);
    text('오늘의 곡을 뽑으시겠습니까?', width / 2, by + bh * 0.42);
  });
  addButton('오늘의 곡 뽑기 ♫', width / 2 - 180 * u, by + bh + 36 * u, 360 * u, 84 * u, pickTodaysSong,
    { color: TINT.green, size: 32 * u, scale: 1 + 0.03 * sin(millis() / 260) });
  bottomButtons('← 지도로 돌아가기', () => goTo(3));
}

function pickTodaysSong() {
  stopPreview();
  todaysSong = music.pick(mySong);
  if (!todaysSong) return;
  coverOf(todaysSong.song);   // start fetching its cover and preview during the drop
  dropStart = millis();
  dropSlot = floor(random(9));
  goTo(6);
}

// #6-A: the album lights up in its slot (0-0.5 s), drops to the opening (0.5-1.2 s),
// pops out (1.2-1.8 s) and grows into the card (1.8-2.5 s). A click skips it.
function drawDispense() {
  drawDots();
  updateShelf();
  const u = U(), t = (millis() - dropStart) / 1000, song = todaysSong.song;
  const m = machineBox(0.9, width / 2);
  image(art.cloud_1, m.x - m.w * 0.42, m.y + m.h * 0.15, m.w * 0.45, m.w * 0.28);
  image(art.cloud_2, m.x + m.w * 0.98, m.y + m.h * 0.3, m.w * 0.42, m.w * 0.27);
  image(art.vending_machine, m.x, m.y, m.w, m.h);
  drawShelf(m, { [dropSlot]: t < 0.5 ? song : 'empty' });
  addHitArea(0, 0, width, height, () => goTo(5));

  const r = slotRect(m, dropSlot), s0 = min(r.w, r.h) * 0.86;
  const [dx, dy, dw, dh] = machineLayout.dispense;
  const slot = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  const opening = { x: m.x + (dx + dw / 2) * m.k, y: m.y + (dy + dh / 2) * m.k };
  if (t < 0.5) {   // the chosen album glows
    push();
    noFill();
    stroke('#e97aa0');
    strokeWeight(5 * u);
    drawingContext.globalAlpha = 0.5 + 0.5 * sin(t * 25);
    rect(r.x - 4 * u, r.y - 4 * u, r.w + 8 * u, r.h + 8 * u, 10 * u);
    pop();
    return;
  }
  let x, y, s, angle = 0, fade = 0;
  if (t < 1.2) {
    const k = sq((t - 0.5) / 0.7);   // falls faster and faster
    x = lerp(slot.x, opening.x, k);
    y = lerp(slot.y, opening.y, k);
    s = lerp(s0, s0 * 0.8, k);
    angle = 0.25 * sin(k * PI);
  } else if (t < 1.8) {
    const k = 1 - sq(1 - (t - 1.2) / 0.6);   // rises out, slowing down
    x = opening.x;
    y = opening.y - k * s0 * 0.7;
    s = lerp(s0 * 0.8, s0 * 1.2, k);
    angle = -0.08 * k;
  } else {
    const k = constrain((t - 1.8) / (DROP_SECONDS - 1.8), 0, 1), e = k * k * (3 - 2 * k);
    x = lerp(opening.x, width / 2, e);
    y = lerp(opening.y - s0 * 0.7, height / 2, e);
    s = lerp(s0 * 1.2, min(width, height) * 0.5, e);
    angle = lerp(-0.08, 0, e);
    fade = e;
  }
  push();
  translate(x, y);
  rotate(angle);
  drawCover(song, -s / 2, -s / 2, s);
  pop();
  if (fade > 0) {
    push();
    noStroke();
    fill(255, 250, 241, 255 * fade * fade);
    rect(0, 0, width, height);
    pop();
  }
  if (t >= DROP_SECONDS) goTo(5);
}

function drawResult() {
  drawDots();
  if (!todaysSong) return goTo(0);
  const song = todaysSong.song, u = U();
  const cw = narrow() ? width * 0.9 : min(width * 0.92, 720 * u), ch = cw * (narrow() ? 1.45 : 0.64);
  const cx = (width - cw) / 2, cy = narrow() ? 70 * u : max(96 * u, (height - ch) / 2 - 70 * u);
  if (!todaysSong.cmp && mySong) todaysSong.cmp = music.compare(mySong, song);
  drawSongCard(song, cx, cy, cw, ch, {
    why: todaysSong.why, onNext: pickTodaysSong, link: todaysSong.cmp && { from: mySong, cmp: todaysSong.cmp },
  });
  const rw = cw * 0.6, rh = rw * art.ribbon.height / art.ribbon.width, drop = easeBack(since(screenAt + 120, 520));
  const ry = cy - rh * 0.66 - (1 - drop) * 60 * u;
  push();
  drawingContext.globalAlpha = constrain(drop, 0, 1);
  image(art.ribbon, width / 2 - rw / 2, ry, rw, rh);
  noStroke();
  fill(INK);
  textFont(TITLE_FONT);
  textSize(rh * 0.24);
  textAlign(CENTER, CENTER);
  text('오늘의 추천곡 ♫', width / 2, ry + rh * 0.42);
  pop();

  const playing = previewPlaying(song), toMap = () => { stopPreview(); openMap(); };
  if (narrow()) {   // two by two under the card
    const gap = 10 * u, bw = (cw - gap) / 2, bh = 62 * u, by = cy + ch + 18 * u;
    addButton(playing ? '■ 멈추기' : '헤드셋 청음하기', cx, by, bw, bh, () => togglePreview(song), { color: TINT.lavender, size: 21 * u });
    addButton('다른 곡 다시 뽑기', cx + bw + gap, by, bw, bh, pickTodaysSong, { color: TINT.green, size: 21 * u });
    addButton('처음으로', cx, by + bh + gap, bw, bh, startOver, { color: TINT.pink, size: 21 * u });
    addButton('지도에서 보기', cx + bw + gap, by + bh + gap, bw, bh, toMap, { size: 21 * u });
  } else {
    const gap = 14 * u, bw = (cw - 2 * gap) / 3, bh = 66 * u, by = cy + ch + 26 * u;
    addButton(playing ? '■ 멈추기' : '헤드셋 청음하기', cx, by, bw, bh, () => togglePreview(song), { color: TINT.lavender, size: 22 * u });
    addButton('다른 곡 다시 뽑기', cx + bw + gap, by, bw, bh, pickTodaysSong, { color: TINT.green, size: 22 * u });
    addButton('처음으로', cx + 2 * (bw + gap), by, bw, bh, startOver, { color: TINT.pink, size: 22 * u });
    addButton('지도에서 보기', width / 2 - 110 * u, by + bh + 16 * u, 220 * u, 48 * u, toMap, { size: 18 * u });
  }

  const shown = (millis() - dropStart) / 1000 - DROP_SECONDS;   // fade in after the drop
  if (shown >= 0 && shown < 0.4) {
    push();
    noStroke();
    fill(255, 250, 241, 255 * (1 - shown / 0.4));
    rect(0, 0, width, height);
    pop();
  }
}
