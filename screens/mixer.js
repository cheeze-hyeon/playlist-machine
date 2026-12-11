// screens/mixer.js: the phone's 튜닝 tab: tune your own song. A song (the card in the reader, or any card
// dropped on it) and sliders, one per feel (신남, 이별, ...). Each knob starts where the song really is among all
// songs (a tick keeps that place); drag it to where you want the song, and the three songs closest to the
// tuned song show at once. Five sliders to start; remove any with ×, add your own words (애니, 비 오는 날, ...),
// which the language model turns into a slider. Drag the songs into the playlist box, onto the reader, or tap
// one to see it.

let mixLoaded = null;   // a card dropped on the bowl (null: the card in the reader)
let mixer = {};         // feel -> the level wanted, 0 (lowest of all songs) to 1 (highest); absent: as it is
let mixCache = null;    // { key, results }
let mixRows = null;     // the sliders shown: [[direction name, label]] (null: the five to start with)
let mixInput = null;    // the text box for them (HTML over the canvas)
let mixInputWanted = false;
const MIX_STRENGTH = 1.5;   // how far the song moves toward a knob (times the gap between its level and the knob's)
const MIX_LEVEL = 0.6;      // how much a song's own level near the knob counts, next to its closeness

// The sliders to start with: directions through all the songs.
const START_ROWS = [['energy', '신남'], ['valence', '밝음'], ['tag:이별', '이별'], ['tag:파티', '파티'], ['tag:새벽', '새벽감성']];

function resetMixer() {
  mixLoaded = null;
  mixer = {};
  mixCache = null;
  mixRows = null;
}

// A typed ingredient: the words become a direction (the language model reads them) and a slider, at +50%.
async function addIngredient() {
  const text = mixInput.value().trim();
  if (!text) return;
  mixInput.value('');
  const name = await music.wordDirection(text);
  if (!name) return;
  if (!mixRows) mixRows = START_ROWS.slice();
  if (!mixRows.some(([n]) => n === name)) mixRows.push([name, text]);
}

// A slider from 0 (the lowest of all songs) to 1 (the highest): the knob where the song is wanted, a tick where
// it really is, and the stretch between them coloured.
function drawLevelSlider(x, y, w, h, value, origin, onChange) {
  const kx = x + value * w, ox = x + origin * w;
  push();
  stroke('#cfc6d8');
  strokeWeight(max(4, h * 0.22));
  strokeCap(ROUND);
  line(x, y + h / 2, x + w, y + h / 2);
  stroke(PLUS);
  if (abs(kx - ox) > 1) line(ox, y + h / 2, kx, y + h / 2);
  stroke(INK);
  strokeWeight(1.5);
  line(ox, y + h * 0.1, ox, y + h * 0.9);   // where the song really is
  fill(abs(kx - ox) > 1 ? PLUS : PAPER);
  circle(kx, y + h / 2, h * 0.85);
  pop();
  draggables.push({ x: x - h / 2, y, w: w + h, h, item: null, onMove: mx => onChange(constrain(round(((mx - x) / w) * 100) / 100, 0, 1)) });
  if (over(x - h / 2, y, w + h, h)) cursor('pointer');
}

function removeRow(name) {
  mixRows = (mixRows || START_ROWS).filter(([n]) => n !== name);
  delete mixer[name];
}

// The text box over the canvas, shown only while the mixer is drawn (sketch.js calls showMixInput).
function placeMixInput(x, y, w, h) {
  if (!mixInput) {
    mixInput = createInput('').attribute('placeholder', '+ 내 재료 (예: 애니, 비 오는 날)').class('field');
    mixInput.elt.addEventListener('keydown', e => { if (e.key === 'Enter') addIngredient(); });
  }
  if (phoneView) {   // inside the phone's scrolling screen
    y -= phoneView.dy;
    if (y < phoneView.y - 1 || y + h > phoneView.y + phoneView.h + 1) return;
  }
  mixInputWanted = true;
  mixInput.position(x + 14, y);
  mixInput.size(w - 28, h);
  mixInput.style('font-size', `${max(16, round(h * 0.42))}px`);
}

function showMixInput() {
  if (mixInput) mixInput.style('visibility', mixInputWanted ? 'visible' : 'hidden');
  mixInputWanted = false;
}

// The three songs closest to the song plus its ingredients (worked out again only when something changed).
function mixResults(base) {
  const recipe = Object.entries(mixer).filter(([, v]) => v !== undefined);
  const key = base.id + '|' + recipe.map(([n, v]) => n + v).join(',') + '|' + kept.length;
  if (mixCache && mixCache.key === key) return mixCache.results;
  const target = Float32Array.from(music.vectorOf(base));
  for (const [name, want] of recipe) {   // from where the song is to where the knob is, along that feel
    const d = music.direction(name), gap = music.alongAt(name, want) - music.along(base, name);
    if (d) for (let j = 0; j < target.length; j++) target[j] += MIX_STRENGTH * gap * d[j];
  }
  const avoid = [base, coin, ...kept.map(k => k.song)].filter(Boolean);
  const skip = new Set(avoid.map(s => s.id)), names = new Set(avoid.map(s => s.title.replace(/\s/g, '').toLowerCase()));
  const r = music.combine([{ x: target, sign: 1 }], recipe.length ? 120 : 12);
  // close to the tuned song, and really at the levels the knobs ask for
  const score = x => x.similarity - MIX_LEVEL * recipe.reduce((t, [name, want]) => t + abs(music.rankAlong(x.song, name) - want), 0) / max(1, recipe.length);
  const results = (r ? r.results : []).filter(x => !skip.has(x.song.id) && !names.has(x.song.title.replace(/\s/g, '').toLowerCase()))
    .sort((a, b) => score(b) - score(a)).slice(0, 3).map(x => ({
    song: x.song, mode: 'mix', base, target, recipe, similarity: music.compare(base, x.song).similarity, cmp: music.compare(base, x.song),
  }));
  results.forEach(it => coverOf(it.song));
  mixCache = { key, results };
  return results;
}

function drawMixTab(c) {
  const u = U(), base = (mixLoaded && mixLoaded.song) || coin, small = c.h < 380;
  if (!base) {   // nothing to mix: drop a card on the bowl
    const bw = min(c.w * 0.3, px(96)), bh = bw * 1.3, hot = dragOver(c.x, c.y, bw, bh);
    push();
    stroke(hot ? PLUS : '#9a8fa6');
    strokeWeight(hot ? 2.5 : 1.5);
    drawingContext.setLineDash([6, 5]);
    fill(hot ? '#ffe3ec' : '#fbf6ee');
    rect(c.x, c.y, bw, bh, 12);
    pop();
    say('카드를 여기에 끌어다 놓으면 섞을 수 있어요', c.x + bw + px(12), c.y + px(8), { size: px(13, 11), color: '#6b6378', max: c.w - bw - px(12) });
    addDropTarget(c.x, c.y, bw, bh, item => { mixLoaded = { song: item.song }; }, it => !!it.song && !it.song.sentence);
    return;
  }
  // the bowl: the song being mixed (drop another card on it to change it)
  const bw = min(c.w * 0.26, small ? px(64, 52) : px(96)), bh = bw * 1.3;
  const hot = dragOver(c.x, c.y, bw, bh);
  drawMiniCard({ song: base, isBase: !mixLoaded }, c.x, c.y, bw, bh, { glow: hot });
  addDropTarget(c.x, c.y, bw, bh, item => { mixLoaded = { song: item.song }; }, it => !!it.song && !it.song.sentence);
  const tx = c.x + bw + px(12);
  say('내 노래 튜닝', tx, c.y, { size: px(18, 14), title: true });
  say(hot ? '놓으면 이 노래를 튜닝해요' : '막대를 움직이면 노래가 바뀌어요.\n다른 카드를 끌어 놓아도 돼요.', tx, c.y + px(26, 20), { size: px(12, 10), color: hot ? PLUS : '#6b6378' });
  if (mixLoaded) addButton('내 카드로', tx, c.y + bh - px(26, 22), px(84, 70), px(26, 22), () => { mixLoaded = null; }, { size: px(12, 10) });
  // a box to type an ingredient of your own, then the ingredients (yours first)
  const cw = min((c.w - 16) / 3, px(92, 70)), ch = cw * 1.3, resultsH = ch + px(28, 22);
  const fh = px(32, 28), fy = c.y + bh + px(8, 6), addW = px(52, 44);
  push();
  stroke(INK);
  strokeWeight(1.5);
  fill('#fff');
  rect(c.x, fy, c.w - addW - 6, fh, fh / 2);
  pop();
  placeMixInput(c.x, fy, c.w - addW - 6, fh);
  addButton('+ 추가', c.x + c.w - addW, fy, addW, fh, addIngredient, { color: TINT.yellow, size: px(13, 11) });
  const rowH = px(26, 21), top = fy + fh + px(6, 4), all = mixRows || START_ROWS;
  const fit = all.length;   // every ingredient: the screen scrolls
  const lw = px(64, 54), vw = px(58, 48), xw = px(22, 18);
  all.slice(-fit).forEach(([name, label], i) => {   // the newest show when they do not all fit
    const real = music.rankAlong(base, name), v = mixer[name] ?? real, moved = mixer[name] !== undefined && abs(v - real) > 0.005;
    const y = top + i * rowH;
    say(label, c.x, y + rowH / 2, { size: px(13, 11), title: true, valign: CENTER, max: lw - 4, color: moved ? PLUS : INK });
    drawLevelSlider(c.x + lw, y + rowH * 0.15, c.w - lw - vw - xw - 10, rowH * 0.7, v, real, nv => { mixer[name] = nv; });
    say(feelWords(v), c.x + c.w - xw - 4, y + rowH / 2, { size: px(11, 9), align: RIGHT, valign: CENTER, color: moved ? PLUS : '#9a8fa6' });
    addIconButton('close', c.x + c.w - xw / 2, y + rowH / 2, xw, () => removeRow(name));
  });
  // the three songs, live
  const ry = max(top + fit * rowH + px(10, 8), c.y + c.h - ch - px(16, 14));
  const results = mixResults(base);
  results.forEach((it, i) => {
    const x = c.x + (c.w - 3 * cw - 16) / 2 + i * (cw + 8);
    if (dragging && dragging.item === it && dragging.moved) return;
    drawMiniCard({ song: it.song }, x, ry, cw, ch);
    say(`${round(it.similarity * 100)}%`, x + cw / 2, ry + ch + 2, { size: px(11, 9), title: true, align: CENTER, color: PLUS });
    addDraggable(x, ry, cw, ch, it, () => { vended.push(it); showOnPhone(it); });
  });
  if (Object.keys(mixer).length) addButton('원래대로', c.x + c.w - px(80, 66), c.y, px(80, 66), px(26, 22), () => { mixer = {}; }, { size: px(12, 10) });
  return ry + ch + px(18, 16);
}
