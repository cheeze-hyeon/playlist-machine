// screens/cards.js: song cards that can be picked up and dropped (on the card reader, the playlist box,
// the song lab), and sliders. Screens register what can be dragged and where it can land each frame,
// like buttons; sketch.js passes the mouse and touches here first.

let draggables = [];   // { x, y, w, h, item, onTap, onMove (sliders) } drawn this frame
let dropTargets = [];  // { x, y, w, h, onDrop(item), accepts(item) }
let dragging = null;   // { item, from, x0, y0, offX, offY, moved, onTap, onMove, w, h }

function resetDrags() {
  draggables = [];
  dropTargets = [];
}

// Something that can be picked up: item is { song, ... } (a card) or anything a drop target accepts.
// onTrash: what dropping it in the trash can does (takes it out of wherever it was).
function addDraggable(x, y, w, h, item, onTap, onTrash = null) {
  if (over(x, y, w, h) && !dragging) cursor('grab');
  draggables.push({ x, y, w, h, item, onTap, onTrash });
}

function addDropTarget(x, y, w, h, onDrop, accepts = () => true) {
  dropTargets.push({ x, y, w, h, onDrop, accepts });
}

// The drop target under the dragged card, if it would take it.
function targetUnder() {
  if (!dragging || !dragging.moved || !dragging.item) return null;
  for (let i = dropTargets.length - 1; i >= 0; i--) {
    const t = dropTargets[i];
    if (mouseX > t.x && mouseX < t.x + t.w && mouseY > t.y && mouseY < t.y + t.h && t.accepts(dragging.item)) return t;
  }
  return null;
}

// Is a card being dragged over this box (to light it up)?
function dragOver(x, y, w, h) {
  return dragging && dragging.moved && dragging.item && mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
}

// sketch.js calls these before buttons: true when a draggable took the press.
function dragPressed() {
  for (let i = draggables.length - 1; i >= 0; i--) {
    const d = draggables[i];
    if (mouseX > d.x && mouseX < d.x + d.w && mouseY > d.y && mouseY < d.y + d.h) {
      // on the phone's scrolling screen, by touch: wait to see whether this is a swipe (scroll) or a drag
      const touch = millis() - lastTouch < 800, pending = touch && typeof inPhoneView === 'function' && inPhoneView(mouseX, mouseY);
      dragging = { ...d, x0: mouseX, y0: mouseY, offX: mouseX - d.x, offY: mouseY - (d.top ?? d.y), moved: false, pending: pending ? millis() : 0 };
      if (d.onMove && !pending) d.onMove(mouseX, mouseY);
      return true;
    }
  }
  return false;
}

function dragMoved() {
  if (!dragging) return false;
  if (dragging.pending) {
    const dx = mouseX - dragging.x0, dy = mouseY - dragging.y0, quick = millis() - dragging.pending < 300;
    if (dist(0, 0, dx, dy) < 8 * U() && quick) return true;           // not decided yet
    if (quick && abs(dy) > abs(dx)) {                                  // a vertical swipe: scroll the screen
      const d = dragging;
      dragging = null;
      startPhoneScroll(d.x0, d.y0);
      phoneDragged();
      return true;
    }
    dragging.pending = 0;                                              // sideways, or held: pick it up
  }
  if (dist(mouseX, mouseY, dragging.x0, dragging.y0) > 6) dragging.moved = true;
  if (dragging.onMove) dragging.onMove(mouseX, mouseY);
  return true;
}

function dragReleased() {
  if (!dragging) return false;
  const d = dragging, t = targetUnder();
  if (d.onMove) { if (d.pending) d.onMove(mouseX, mouseY); dragging = null; return true; }   // a tap on a slider sets it
  if (t) t.onDrop(d.item);
  else if (!d.moved && d.onTap) d.onTap();
  dragging = null;
  return true;
}

// The trash can: it comes up while a card that can be thrown away is dragged. Drop the card on it.
function drawTrash() {
  const show = dragging && dragging.moved && dragging.item && dragging.onTrash;
  trashShown = show ? min(1, trashShown + 0.15) : max(0, trashShown - 0.15);
  if (trashShown <= 0) { trashAt = null; return; }
  const u = max(0.8, U()), w = 64 * u, h = 76 * u;
  if (!trashAt && show) trashAt = trashSpot(w, h, u);
  if (!trashAt) return;
  const k = easeBack(min(1, trashShown)), x = trashAt.x, y = trashAt.y;
  push();
  translate(x + w / 2, y + h);
  scale(max(0.001, k));
  translate(-(x + w / 2), -(y + h));
  const hot = show && dragOver(x - 10, y - 20, w + 20, h + 30);
  push();
  stroke(INK);
  strokeWeight(2.2);
  fill(hot ? '#ffd0dc' : '#f3ece2');
  rect(x + w * 0.08, y + h * 0.18, w * 0.84, h * 0.82, 6 * u);
  for (let i = 1; i <= 3; i++) line(x + w * (0.08 + 0.21 * i), y + h * 0.32, x + w * (0.08 + 0.21 * i), y + h * 0.9);
  translate(x + w * 0.1, y + h * 0.14);
  rotate(hot ? -0.45 : 0);   // the lid opens
  rect(-w * 0.04, -h * 0.06, w * 0.88, h * 0.1, 3 * u);
  rect(w * 0.3, -h * 0.13, w * 0.2, h * 0.07, 2 * u);
  pop();
  say(hot ? '놓으면 버려요' : '버리기', x + w / 2, y - 8 * u, { size: px(13, 11), title: true, align: CENTER, valign: BOTTOM, color: hot ? PLUS : INK });
  pop();
  if (show) {
    addDropTarget(x - 10, y - 20, w + 20, h + 30, () => dragging && dragging.onTrash && dragging.onTrash(), () => true);
    dropTargets[dropTargets.length - 1].trash = true;
  }
}
let trashShown = 0;
let trashAt = null;   // where the can stands for this drag: next to where the card was picked up

// A spot for the trash can close to where the drag started (about a card's width away, so the card does not
// cover it), on the screen and clear of the places a card can be dropped. Falls back to the bottom-left.
function trashSpot(w, h, u) {
  const x0 = dragging.x0, y0 = dragging.y0, d = 150 * u;
  const spots = [[-d, -h / 2], [d, -h / 2], [-w / 2, d * 0.8], [-w / 2, -d - h], [-d, d * 0.6], [d, d * 0.6], [-d, -d], [d, -d]]
    .map(([dx, dy]) => ({ x: x0 + dx - (dx < 0 ? w / 2 : dx > 0 ? -w / 2 : 0) - w / 2, y: y0 + dy }));
  const free = r => r.x > 8 && r.y > 30 * u && r.x + w < width - 8 && r.y + h < height - 8 &&
    dropTargets.every(t => t.trash || r.x + w < t.x - 12 || r.x > t.x + t.w + 12 || r.y + h < t.y - 12 || r.y > t.y + t.h + 12);
  return spots.find(free) || { x: 22 * u, y: height - h - 22 * u };
}

// The card being dragged, drawn last (on top of everything).
function drawDragging() {
  if (!dragging || !dragging.moved || !dragging.item || !dragging.item.song) return;
  const w = min(dragging.w, 110 * max(0.7, U())), h = w * 1.3, t = targetUnder();
  push();
  translate(mouseX - dragging.offX + w / 2, mouseY - dragging.offY + h / 2);
  rotate(0.06 * sin(millis() / 160));
  scale(t && t.trash ? 0.45 : t ? 1.08 : 1.04);   // over the trash can: small, so the can shows
  drawingContext.shadowColor = 'rgba(58,51,70,0.35)';
  drawingContext.shadowBlur = 18;
  drawingContext.shadowOffsetY = 8;
  drawMiniCard(dragging.item, -w / 2, -h / 2, w, h);
  pop();
}

// ---------- the song card ----------

// A small card: cover on top, the title and artist under it. item: { song, base (♥ card), mode }.
function drawMiniCard(item, x, y, w, h, o = {}) {
  const song = item.song, u = U(), r = 10 * max(0.7, u);
  push();
  stroke(INK);
  strokeWeight(2);
  fill(item.isBase ? '#ffe3ec' : PAPER);
  rect(x, y, w, h, r);
  pop();
  const pad = w * 0.08, s = w - 2 * pad;
  drawCover(song, x + pad, y + pad, min(s, h * 0.62));
  const ty = y + pad + min(s, h * 0.62) + h * 0.04;
  say(song.sentence ? `“${song.title}”` : song.title, x + w / 2, ty, { size: max(10, w * 0.12), title: true, align: CENTER, max: w - 2 * pad });
  if (!song.sentence) say(song.artist, x + w / 2, ty + max(12, w * 0.14), { size: max(9, w * 0.095), align: CENTER, color: '#6b6378', max: w - 2 * pad });
  if (item.mode && MODE_BY_KEY[item.mode]) {
    const m = MODE_BY_KEY[item.mode];
    push();
    textFont(TITLE_FONT);
    textSize(max(9, w * 0.095));
    const tw = textWidth(m.name) + 12;
    pop();
    drawPill(x + w / 2 - tw / 2, y - max(10, w * 0.09), tw, max(18, w * 0.17), ROWS[m.row].tint);
    say(m.name, x + w / 2, y - max(10, w * 0.09) + max(9, w * 0.085), { size: max(9, w * 0.095), title: true, align: CENTER, valign: CENTER });
  }
  if (item.isBase) say('♥', x + w - pad - 2, y + pad + 2, { size: max(12, w * 0.16), color: PLUS, align: RIGHT });
  if (o.glow) {
    push();
    noFill();
    stroke(PLUS);
    strokeWeight(3);
    drawingContext.globalAlpha = 0.5 + 0.5 * sin(millis() / 200);
    rect(x - 3, y - 3, w + 6, h + 6, r + 2);
    pop();
  }
}

// ---------- sliders ----------

// A slider from -1 to 1 (0 in the middle). value: the current value; onChange(v).
function drawSlider(x, y, w, h, value, onChange, hex = PLUS) {
  const u = U(), mid = x + w / 2, kx = mid + value * w / 2;
  push();
  stroke('#cfc6d8');
  strokeWeight(max(4, h * 0.22));
  strokeCap(ROUND);
  line(x, y + h / 2, x + w, y + h / 2);
  stroke(hex);
  line(mid, y + h / 2, kx, y + h / 2);
  stroke(INK);
  strokeWeight(1.5);
  line(mid, y + h * 0.15, mid, y + h * 0.85);
  fill(value ? hex : PAPER);
  circle(kx, y + h / 2, h * 0.85);
  pop();
  draggables.push({
    x: x - h / 2, y, w: w + h, h, item: null,
    onMove: mx => onChange(constrain(round(((mx - mid) / (w / 2)) * 10) / 10, -1, 1)),
  });
  if (over(x - h / 2, y, w + h, h)) cursor('pointer');
}
