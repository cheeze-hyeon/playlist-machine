// screens/story.js: how the machine reads a card (state 7), told slowly like a story, in three parts:
//  1. one scene: the words break into pieces (tokens, each with its number in bits), the pieces fly into the
//     network's first neurons, the signal runs through, and the last neurons light up, each one a feel of the
//     song (as bright as the feel is strong among all songs);
//  2. those feels as bars: the song's profile;
//  3. the song lands on the map of all the music, next to the songs that make its playlist; then the machine.
// The network drawing is a stand-in (the screen does not say so); the tokens, their numbers, the feels and the
// map are the real ones (music.reading, music.rankAlong, music.alongAll).
// Tap the right side for the next part, the left side for the one before, space to pause.

let storySubject = null;   // what is read: the song, or the sentence
let storyFound = null;     // for a sentence: the sentence (its closest song went into the reader)
let storyData = null;      // music.reading(): tokens, ids, tokenVectors, pooled, centred, vector
let storyStep = 0;
let storyAt = 0;
let storyCache = {};
let storyPausedAt = null;  // the spacebar pauses the story

// The first part's words change as its scene goes on (the picture does not stop).
const SCENE = [
  { at: 0, title: '글을 조각내요', words: '자판기는 소리 대신 글을 읽어요. 글을 조각내고, 조각마다 번호를 0과 1로 붙여요.' },
  { at: 4200, title: '신경망에 넣어요', words: '조각들이 신경망으로 들어가 노래의 뜻을 찾아요.' },
  { at: 8000, title: '마지막 뉴런이 켜져요', words: '마지막 뉴런 하나하나가 노래의 느낌 하나예요. 밝을수록 그 느낌이 강해요.' },
];
const STORY = [
  { len: 14000 },
  { len: 6500, title: '이 노래의 느낌', words: '9,000곡이 넘는 노래와 비교한 자리예요. 이 느낌들이 지도의 축이 돼요.' },
  { len: 9000, title: '전 세계 음악 지도에 놓아요', words: '가까운 점일수록 비슷한 노래예요. 가장 가까운 노래들로 플레이리스트가 만들어져요.' },
];
// The network's last neurons: the feels (directions through all the songs).
const NEURONS = [
  ['energy', '신남'], ['valence', '밝음'], ['tag:파티', '파티'], ['tag:새벽', '새벽감성'],
  ['tag:이별', '이별'], ['tag:위로', '위로'], ['tag:드라이브', '드라이브'], ['tag:회상', '추억'],
];
const LAYERS = [9, 11, 11, 9, NEURONS.length];

function startStory() {
  storySubject = storySubject || coin;
  storyData = null;
  storyCache = {};
  storyStep = 0;
  storyAt = millis();
  storyPausedAt = null;
  goTo(7);
  const subject = storySubject;
  music.reading(subject).then(d => { if (storySubject === subject) storyData = d; });
}

// Space: pause or go on (the time stands still while paused).
function toggleStoryPause() {
  if (storyPausedAt === null) storyPausedAt = millis();
  else { storyAt += millis() - storyPausedAt; storyPausedAt = null; }
}

function storyNext() {
  storyPausedAt = null;
  if (storyStep >= STORY.length - 1) return endStory();
  storyStep++;
  storyAt = millis();
}

function storyBack() {
  storyPausedAt = null;
  storyStep = max(0, storyStep - 1);
  storyAt = millis();
}

function endStory() {
  storySubject = null;
  stopPreview();
  goTo(8);   // the machine fades in (sketch.js)
}

// How strong each feel is for the song, 0 to 1 (its place among all songs).
function storyFeels() {
  if (!storyCache.feels) storyCache.feels = NEURONS.map(([name]) => music.rankAlong(storySubject, name));
  return storyCache.feels;
}

function drawStory() {
  drawDots();
  if (!storySubject) return goTo(coin ? 8 : 0);
  const u = U(), part = STORY[storyStep], t = (storyPausedAt === null ? millis() : storyPausedAt) - storyAt;
  if (t > part.len) { storyNext(); return; }
  const box = { x: 20 * u, y: 16 * u, w: width - 40 * u, h: height - 32 * u };
  drawPanel(box.x, box.y, box.w, box.h, 26 * u);
  // the bars along the top, one per part
  const gap = 6 * u, bw = (box.w - 60 * u - gap * (STORY.length - 1)) / STORY.length;
  STORY.forEach((p, i) => {
    const x = box.x + 30 * u + i * (bw + gap), k = i < storyStep ? 1 : i > storyStep ? 0 : t / part.len;
    push();
    noStroke();
    fill('#e4dcd0');
    rect(x, box.y + 16 * u, bw, 5 * u, 3 * u);
    fill(PLUS);
    rect(x, box.y + 16 * u, bw * k, 5 * u, 3 * u);
    pop();
  });
  addHitArea(0, 0, width * 0.3, height, storyBack);
  addHitArea(width * 0.3, 0, width * 0.7, height, storyNext);
  // the words: in the first part they change with the scene; each part fades in and out
  const phases = storyStep === 0 ? SCENE : [{ at: 0, title: part.title, words: part.words }];
  const pi = phases.reduce((k, p, i) => (t >= p.at ? i : k), 0), ph = phases[pi], next = phases[pi + 1];
  const textK = easeOut(constrain((t - ph.at) / 500, 0, 1)) * constrain(((next ? next.at : part.len) - t) / 400, 0, 1);
  const partK = easeOut(constrain(t / 600, 0, 1)) * constrain((part.len - t) / 450, 0, 1);
  push();
  drawingContext.globalAlpha = textK;
  translate(0, (1 - textK) * 10 * u);
  say(ph.title, box.x + box.w / 2, box.y + 40 * u, { size: px(36, 22), title: true, align: CENTER });
  push();
  textFont(BODY_FONT);
  textSize(px(17, 13));
  noStroke();
  fill('#6b6378');
  textAlign(CENTER, TOP);
  text(ph.words, box.x + box.w * 0.12, box.y + px(92, 70), box.w * 0.76);
  pop();
  pop();
  // the picture's area: under the longest words of the part, so it never moves
  push();
  textFont(BODY_FONT);
  textSize(px(17, 13));
  const wordsH = max(...phases.map(p => textHeight(p.words, box.w * 0.76, px(17, 13))));
  pop();
  const top = box.y + px(92, 70) + wordsH + px(18);
  const area = { x: box.x + 30 * u, y: top, w: box.w - 60 * u, h: box.y + box.h - top - px(70, 60) };
  push();
  drawingContext.globalAlpha = partK;
  if (!storyData && storyStep === 0) say('읽는 중…', width / 2, area.y + area.h / 2, { size: px(18), title: true, align: CENTER });
  else [storyScene, storyFeelBars, storyWorld][storyStep](area, t);
  pop();
  const sh = px(46, 38);
  addButton('건너뛰기 ▶▶', box.x + box.w - px(170, 130) - 20 * u, box.y + box.h - sh - 14 * u, px(170, 130), sh, endStory, { color: TINT.green, size: px(17, 13) });
  if (storyPausedAt !== null) say('❚❚ 멈춤', box.x + 30 * u, box.y + box.h - sh / 2 - 14 * u, { size: px(14, 11), title: true, valign: CENTER, color: PLUS });
}

function storyText() {
  return storySubject.sentence ? storySubject.title : music.textOf(storySubject);
}

// A token as the model writes it, for showing: ▁ (a word's start) becomes a little gap.
function tokenLabel(tok) {
  if (tok === '<s>') return '시작';
  if (tok === '</s>') return '끝';
  return tok === '▁' ? '␣' : String(tok).replace(/^▁/, '');
}

// Chips as big as fit.
function storyChipSize(a) {
  return constrain(a.w / 44, 11, 24 * U());
}

// Where each token chip (and its bits under it) sits: rows that wrap inside the area.
function tokenLayout(a) {
  if (storyCache.layout && storyCache.layout.w === a.w) return storyCache.layout.list;
  const size = storyChipSize(a), h = size + px(10, 7), bit = max(2.5, size * 0.2), bitsH = bit * 6 + 4, list = [];
  push();
  textFont(TITLE_FONT);
  textSize(size);
  let x = 0, y = 0;
  // the model's 'query:' prefix (e5 models are trained with it) is real but means nothing to a visitor: hidden
  const prefix = storyData.tokens.slice(0, 5).join('').replace(/▁/g, '').startsWith('<s>query:') ? 3 : 0;
  storyData.tokens.forEach((tok, i) => {
    if (i >= 1 && i <= prefix) return;
    const label = tokenLabel(tok), w = max(textWidth(label) + px(14, 9), bit * 3 + 6);
    const gapBefore = /^▁/.test(tok) ? px(9, 5) : 3;
    if (x + gapBefore + w > a.w && x > 0) { x = 0; y += h + bitsH + px(10, 6); }
    else x += x ? gapBefore : 0;
    list.push({ tok, id: storyData.ids ? storyData.ids[i] : i, label, x, y, w, h, bit, special: tok === '<s>' || tok === '</s>' });
    x += w;
  });
  pop();
  const rows = y + h + bitsH, rowW = new Map();
  for (const c of list) rowW.set(c.y, max(rowW.get(c.y) || 0, c.x + c.w));
  for (const c of list) { c.x += (a.w - rowW.get(c.y)) / 2; c.y += max(0, (a.h - rows) / 2); }   // centred
  storyCache.layout = { w: a.w, list };
  return list;
}

// The network's neurons: layer l, neuron i, on screen.
function netNode(a, l, i) {
  const wide = a.w > a.h, labelW = px(wide ? 150 : 90, 74), gapX = (a.w - labelW) / (LAYERS.length - 1 + 0.4);
  const n = LAYERS[l], step = min(a.h / n, px(54, 30));
  return { x: a.x + gapX * (l + 0.2), y: a.y + a.h / 2 + (i - (n - 1) / 2) * step };
}

// Stand-in activations for the hidden neurons, from the song's own numbers.
function netActivations() {
  if (!storyCache.act) {
    const v = storyData.centred, act = [];
    for (let l = 0; l < LAYERS.length - 1; l++) act.push(Array.from({ length: LAYERS[l] }, (_, i) => {
      let s = 0;
      for (let j = 0; j < 24; j++) s += v[(l * 97 + i * 31 + j * 7) % 384];
      return constrain(0.5 + s * 1.8, 0.1, 1);
    }));
    act.push(storyFeels());
    storyCache.act = act;
  }
  return storyCache.act;
}

// 1. One scene. 0-4.2 s: the words appear and break into chips with their bits. 4.2-6 s: the chips fly into
// the first neurons as the network appears. 6-8 s: the signal runs through. 8 s on: the last neurons light up.
function storyScene(a, t) {
  const u = U(), list = tokenLayout(a), n = list.length, size = storyChipSize(a);
  const netK = easeOut(constrain((t - 3900) / 900, 0, 1));
  if (netK > 0) drawNet(a, t, netK);
  // the words, before they break
  if (t < 1500) {
    push();
    drawingContext.globalAlpha *= 1 - constrain((t - 1000) / 500, 0, 1);
    textFont(BODY_FONT);
    textSize(px(22, 15));
    noStroke();
    fill(INK);
    textAlign(CENTER, CENTER);
    text(storyText(), a.x + a.w * 0.08, a.y, a.w * 0.84, a.h);
    pop();
  }
  // the chips: pop in, show their bits, then fly into the first neurons
  const per = min(70, 1600 / n);
  list.forEach((c, i) => {
    const kIn = easeBack(constrain((t - 900 - i * per) / 380, 0, 1));
    if (kIn <= 0) return;
    const fly = easeInOut(constrain((t - 4200 - (i / n) * 1100) / 750, 0, 1));
    if (fly >= 1) return;
    const target = netNode(a, 0, i % LAYERS[0]);
    const x0 = a.x + c.x + c.w / 2, y0 = a.y + c.y + c.h / 2;
    const x = lerp(x0, target.x, fly), y = lerp(y0, target.y, fly) - sin(fly * PI) * 40 * u;
    const k = kIn * (1 - fly * 0.85);
    scaledAt(x, y, k, () => {
      push();
      stroke(INK);
      strokeWeight(1.4);
      fill(c.special ? '#e4dcd0' : i % 2 ? TINT.lavender : TINT.pink);
      rect(x - c.w / 2, y - c.h / 2, c.w, c.h, c.h / 2);
      pop();
      say(c.label, x, y + 1, { size, title: true, align: CENTER, valign: CENTER, color: c.special ? '#6b6378' : INK });
      // the bits: the token's number in binary, three little columns of six under the chip
      const kb = constrain((t - 2400 - i * per * 0.5) / 400, 0, 1) * (1 - fly);
      if (kb > 0) {
        const bits = c.id.toString(2).padStart(18, '0').slice(-18), bx = x - c.bit * 1.5, by = y + c.h / 2 + 3;
        push();
        noStroke();
        for (let b = 0; b < floor(18 * kb); b++) {
          fill(bits[b] === '1' ? INK : '#e6dfd6');
          rect(bx + floor(b / 6) * c.bit, by + (b % 6) * c.bit, c.bit - 0.7, c.bit - 0.7, 1);
        }
        pop();
      }
    });
  });
  if (t > 2600 && t < 4200) {
    const ex = list.find(c => !c.special && c.label !== '␣' && /[가-힣a-z]/i.test(c.label)) || list[0];
    push();
    drawingContext.globalAlpha *= constrain((t - 2600) / 300, 0, 1) * constrain((4200 - t) / 300, 0, 1);
    say(`“${ex.label}” = ${ex.id}번 = ${ex.id.toString(2)}`, a.x + a.w / 2, a.y + a.h - px(4), { size: px(18, 13), title: true, align: CENTER, valign: BOTTOM, color: PLUS, max: a.w });
    pop();
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2;
}

// The network, appearing (k), the signal running through from 6 s, the last neurons lighting up from 8 s.
function drawNet(a, t, k) {
  const u = U(), L = LAYERS.length, act = netActivations(), feels = storyFeels();
  const wave = (t - 5600) / 550;   // how far the signal has run
  const now = millis() / 1000;
  push();
  drawingContext.globalAlpha *= k;
  strokeWeight(1);
  for (let l = 0; l < L - 1; l++) {
    const on = wave > l + 0.3;
    for (let i = 0; i < LAYERS[l]; i++) {
      for (let j = 0; j < LAYERS[l + 1]; j++) {
        const p = netNode(a, l, i), q = netNode(a, l + 1, j);
        stroke(185, 165, 238, on ? 40 + 70 * act[l][i] : 18);
        line(p.x, p.y, q.x, q.y);
      }
    }
  }
  noStroke();
  for (let l = 0; l < L - 1; l++) {   // signals running along some connections
    if (wave < l) continue;
    for (let i = 0; i < LAYERS[l]; i++) {
      const j = (i * 7 + floor(now * 1.3 + l)) % LAYERS[l + 1], f = (now * 0.9 + i * 0.17 + l * 0.3) % 1;
      const p = netNode(a, l, i), q = netNode(a, l + 1, j);
      fill(233, 122, 160, 200 * act[l][i]);
      circle(lerp(p.x, q.x, f), lerp(p.y, q.y, f), 5 * max(0.7, u));
    }
  }
  for (let l = 0; l < L; l++) {
    for (let i = 0; i < LAYERS[l]; i++) {
      const p = netNode(a, l, i), out = l === L - 1;
      // the first layer lights as the chips land in it; the rest as the signal reaches them
      let glow = l === 0 ? constrain((t - 4600) / 1200, 0, 1) * act[0][i] : wave > l - 0.2 ? act[l][i] : 0;
      let lit = 0;
      if (out) {
        lit = easeOut(constrain((t - 8000 - i * 550) / 650, 0, 1));
        glow = lerp(wave > l - 0.2 ? 0.25 : 0, feels[i], lit);
      }
      const r = (out ? 30 : 16) * max(0.6, u);
      push();
      if (glow > 0.05) { drawingContext.shadowColor = `rgba(233,122,160,${glow})`; drawingContext.shadowBlur = 18 * glow; }
      stroke(INK);
      strokeWeight(1.5);
      fill(lerpColor(color('#fbf6ee'), color(out ? PLUS : '#b9a5ee'), out ? glow : 0.15 + 0.85 * glow));
      circle(p.x, p.y, r);
      pop();
      if (out) {   // the feels: their names, and how strong
        say(NEURONS[i][1], p.x + r * 0.8, p.y - px(8, 6) * lit, { size: px(16, 11), title: true, valign: CENTER });
        if (lit > 0) {
          push();
          drawingContext.globalAlpha *= lit;
          say(feelWords(feels[i]), p.x + r * 0.8, p.y + px(11, 8), { size: px(12, 9), valign: CENTER, color: PLUS });
          pop();
        }
      }
    }
  }
  pop();
}

function feelWords(v) {
  const p = round(v * 100);
  return p >= 50 ? `상위 ${max(1, 100 - p)}%` : `하위 ${max(1, p)}%`;
}

// 2. The lit neurons become the song's profile: one bar per feel.
function storyFeelBars(a, t) {
  const feels = storyFeels(), n = NEURONS.length, rowH = min(a.h / n, px(54, 36));
  const lw = px(110, 70), vw = px(110, 70), bw = min(a.w - lw - vw, px(700)), x0 = a.x + (a.w - lw - bw - vw) / 2;
  NEURONS.forEach(([, label], i) => {
    const y = a.y + (a.h - rowH * n) / 2 + i * rowH, k = easeOut(constrain((t - 200 - i * 180) / 900, 0, 1));
    say(label, x0 + lw - 14, y + rowH / 2, { size: px(18, 13), title: true, align: RIGHT, valign: CENTER });
    push();
    noStroke();
    fill('#efe7dc');
    rect(x0 + lw, y + rowH * 0.2, bw, rowH * 0.6, rowH * 0.3);
    fill(lerpColor(color('#b9a5ee'), color(PLUS), feels[i]));
    rect(x0 + lw, y + rowH * 0.2, max(rowH * 0.6, bw * feels[i] * k), rowH * 0.6, rowH * 0.3);
    pop();
    if (k > 0.9) say(feelWords(feels[i]), x0 + lw + bw + 12, y + rowH / 2, { size: px(15, 11), title: true, valign: CENTER, color: PLUS });
  });
}

// 3. The map of all the music: the song drops in, and its closest songs join it as a playlist.
function storyWorld(a, t) {
  const u = U(), s = storySubject, wide = a.w > a.h * 1.2;
  const mapBox = wide ? { x: a.x, y: a.y, w: a.w * 0.68, h: a.h } : { x: a.x, y: a.y, w: a.w, h: a.h * 0.62 };
  const listBox = wide ? { x: a.x + a.w * 0.71, y: a.y, w: a.w * 0.29, h: a.h } : { x: a.x, y: a.y + a.h * 0.65, w: a.w, h: a.h * 0.35 };
  const sp = axisSpace('energy', 'valence'), pos = drawSpace(mapBox, sp), p = pos(s);
  const drop = easeBack(constrain((t - 400) / 700, 0, 1));
  if (!storyCache.near) {
    storyCache.near = music.recommend(s, { serendipity: 0, count: 5 }).map(r => r.song);
    storyCache.near.forEach(coverOf);
  }
  const near = storyCache.near, shown = constrain((t - 1500) / 3500, 0, 1) * near.length;
  let prev = p;
  near.forEach((song, i) => {
    if (i >= shown) return;
    const q = pos(song);
    drawArrowLine(prev, q, 'rgba(233,122,160,0.9)', 2.5);
    drawSongDot(q, song, 12 * u);
    drawBadge({ x: q.x + 10 * u, y: q.y - 10 * u }, i + 1, TINT.pink, px(18, 14));
    prev = q;
  });
  if (drop > 0) drawCoinDot({ x: p.x, y: p.y - (1 - drop) * 90 * u }, 20 * u);
  if (t > 900) drawTag(p, '♥ ' + (s.sentence ? '내 문장' : s.title), mapBox, TINT.pink, false, true);
  // the playlist forming
  drawPanel(listBox.x, listBox.y, listBox.w, listBox.h, 18 * u);
  say('플레이리스트', listBox.x + px(16), listBox.y + px(14), { size: px(20, 15), title: true });
  const rh = min(px(56, 40), (listBox.h - px(56)) / 5);
  near.forEach((song, i) => {
    if (i >= shown) return;
    const y = listBox.y + px(48, 40) + i * rh, k = easeOut(constrain(shown - i, 0, 1));
    push();
    drawingContext.globalAlpha *= k;
    drawBadge({ x: listBox.x + px(24), y: y + rh / 2 - 2 }, i + 1, TINT.pink, px(20, 14));
    drawCover(song, listBox.x + px(40), y, rh - 8);
    say(song.title, listBox.x + px(48) + rh, y + 4, { size: px(15, 12), title: true, max: listBox.w - rh - px(60) });
    say(song.artist, listBox.x + px(48) + rh, y + px(24, 18), { size: px(12, 10), color: '#6b6378', max: listBox.w - rh - px(60) });
    pop();
  });
}
