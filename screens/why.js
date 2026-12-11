// screens/why.js: the phone's 왜? tab: why a song came out. The reasons in words; how far it is (the
// angle between the two songs, and where it falls among every song); and flat pictures of the space (the
// slice that holds both songs, where the angle is true, and slices along mood or tags).

let whySub = 0;       // 이유, 거리, 2D
let whyAt = 0;        // when the current part appeared (its animation)
let whyView = 0;      // which flat picture
let whyCache = null;  // { item, sims, self, views, reasons }

function baseName(it) {
  const b = it.base;
  return !b ? '' : b.sentence ? '내 문장' : `「${b.title}」`;
}

function whyData(it) {
  if (!whyCache || whyCache.item !== it) {
    const base = it.base, sims = music.similarities(base), self = music.songs.indexOf(base);
    const tagOf = (s, not) => (s.tags.length ? s.tags : (s.near || []).flatMap(n => n.song.tags)).find(t => t !== not) || music.topTags(1)[0][0];
    const tx = tagOf(base), ty = tagOf(it.song, tx);
    whyCache = {
      item: it, sims, self,
      views: [
        { name: '두 곡', space: planeSpace(base, it.song) },
        { name: '신남×밝음', space: axisSpace('energy', 'valence') },
        { name: `#${tx}×#${ty}`, space: axisSpace('tag:' + tx, 'tag:' + ty) },
        { name: '지도 축', space: axisSpace('axis:0', 'axis:2') },
      ],
      reasons: reasonsOf(it),
    };
  }
  return whyCache;
}

// The reasons, in words: what the button (or mixer, lab, visitor) did, then closeness, tags, genre.
function reasonsOf(it) {
  const s = it.song, c = it.cmp, me = baseName(it), lines = [], b = it.base;
  const stat = (name, [x, y]) => (x == null || y == null ? '' : ` ${name} ${x.toFixed(1)} → ${y.toFixed(1)}`);
  const recipe = (it.recipe || []).map(([n, v]) => `${axisName(n).replace('#', '')} ${v > 0 ? '+' : '−'}${abs(round(v * 100))}%`).join(', ');
  const head = {
    twin: `${me}에 가장 가까운 노래예요 (아직 안 뽑은 곡 중).`,
    like: '가까운 노래 열두 곡 중에서 다른 가수·다른 장르에 점수를 더 줘서 뽑았어요.',
    jump: `다른 장르(${s.genre}) 노래 중에서 ${me}에 가장 가까워요.`,
    up: `신나는 쪽으로 한 걸음 간 자리에서 가장 가까운 노래예요.${stat('에너지', c.energy)}`,
    down: `잔잔한 쪽으로 한 걸음 간 자리에서 가장 가까운 노래예요.${stat('에너지', c.energy)}`,
    flip: `${it.sign > 0 ? '밝은' : '어두운'} 쪽으로 한 걸음 간 자리에서 가장 가까운 노래예요.${stat('밝기', c.valence)}`,
    hate: `같은 ${(b.genres[0] || s.genre)} 노래 중에서 ${me}${josa(me, '과', '와')} 가장 멀어요. 장르는 같아도 결이 반대예요.`,
    far: `${c.of.toLocaleString()}곡 중 ${me}${josa(me, '과', '와')} 방향이 가장 반대인 노래예요.`,
    random: '아무 노래나 하나 골랐어요. 보통 두 노래는 이 정도로 떨어져 있어요.',
    mix: `믹서: ${me}에 ${recipe || '아무것도'} 섞은 자리에서 가장 가까운 노래예요.`,
    lab: `송 랩: ${(it.terms || []).map((t, i) => `${i ? (t.sign > 0 ? '+ ' : '− ') : ''}${t.song.title}`).join(' ')} 의 답이에요.`,
    echo: `${it.by || '누군가'}님이 ${ago(it.time || Date.now())} “${it.said || ''}”라고 하고 담은 노래예요.`,
    said: `“${b.title}”${josa(b.title, '과', '와')} 뜻이 가장 가까운 노래 중 하나예요.`,
    list: `${me}${josa(me, '과', '와')} 가까운 노래로 플리를 통째로 만들었어요. 한 가수는 두 곡까지, 비슷한 곡끼리 몰리지 않게 골라서 앞 곡과 가장 가까운 곡이 다음에 오도록 놓았어요.`,
  }[it.mode] || '';
  if (it.alike) lines.push(`${b.artist}${josa(b.artist, '을', '를')} 듣는 사람들이 함께 듣는 노래예요 (Deezer가 추천).`);
  else if (head) lines.push(head);
  const pct = max(1, round(100 * c.rank / c.of));
  lines.push(`가까운 순서로 ${c.rank.toLocaleString()}번째 (${c.of.toLocaleString()}곡 중 ${c.rank <= c.of / 2 ? '상위 ' + pct : '하위 ' + max(1, 100 - pct)}%)`);
  const shared = s.tags.filter(t => b.tags.includes(t));
  lines.push(shared.length ? `같은 태그: ${shared.slice(0, 4).map(t => '#' + t).join(' ')}` : `같은 태그는 없어요 (이 노래: ${s.tags.slice(0, 3).map(t => '#' + t).join(' ')})`);
  if (b.genres.length) lines.push(s.genres.some(g => b.genres.includes(g)) ? `둘 다 ${s.genre}` : `장르: ${b.genres[0]} → ${s.genre}`);
  return lines;
}

function drawWhyTab(c, it) {
  const u = U();
  if (!it || it.isBase || !it.base || !it.cmp || it.base === it.song) {
    say('왜?', c.x, c.y, { size: px(20, 15), title: true });
    say('자판기에서 노래를 뽑으면 여기서 왜 그 노래인지 보여 줘요', c.x, c.y + px(32), { size: px(14, 12), color: '#6b6378', max: c.w });
    return;
  }
  const d = whyData(it);
  say(`${it.song.title}`, c.x, c.y, { size: px(18, 14), title: true, max: c.w * 0.62 });
  say(`${baseName(it)}에서 · 유사도 ${it.similarity.toFixed(2)}`, c.x + c.w, c.y + 3, { size: px(12, 10), color: PLUS, align: RIGHT, max: c.w * 0.38 });
  const ty = c.y + px(28, 22), th = drawTabs(['이유', '거리', '2D'], whySub, c.x, ty, c.w, i => { whySub = i; whyAt = millis(); }, px(32, 26));
  const b = { x: c.x, y: ty + th + 8 * u, w: c.w, h: c.y + c.h - ty - th - 8 * u };
  if (whySub === 0) drawReasons(b, d.reasons, it);
  if (whySub === 1) drawDistance(b, it, d);
  if (whySub === 2) drawViews(b, it, d);
}

function drawReasons(b, lines, it) {
  let y = b.y;
  push();
  textFont(BODY_FONT);
  const size = px(15, 12);
  textSize(size);
  lines.forEach((line, i) => {
    const k = easeOut(since(whyAt + 160 * i, 400));
    if (k <= 0) return;
    push();
    drawingContext.globalAlpha = k;
    noStroke();
    fill(i === 0 ? PLUS : INK);
    circle(b.x + 5, y + size * 0.6, 7);
    fill(INK);
    textAlign(LEFT, TOP);
    textLeading(size * 1.45);
    text(line, b.x + 18 + (1 - k) * 12, y, b.w - 18);
    pop();
    y += textHeight(line, b.w - 18, size) + size * 0.7;
  });
  pop();
  const c = it.cmp;
  if (c && y + px(30) < b.y + b.h) {
    slider('에너지', c.energy, b.x, y + 6, b.w / 2 - 8, max(0.7, U()));
    slider('밝기', c.valence, b.x + b.w / 2 + 8, y + 6, b.w / 2 - 8, max(0.7, U()));
    y += px(40);
  }
  if (y + px(140) < b.y + b.h) {   // the two songs' moods side by side
    const hb = { x: b.x, y: y + 4, w: b.w, h: min(b.y + b.h - y - 8, b.w * 0.75) };
    drawHexagon(hb, [{ x: it.base, hex: PLUS, outline: true }, { x: it.song, hex: music.genreColor(it.song.genre) }], easeOut(since(whyAt, 700)));
  }
}

// How tall wrapped text is (the current font).
function textHeight(str, w, size) {
  const words = String(str).split(/\s+/);
  let line = '', n = 1;
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (textWidth(next) > w && line) { n++; line = word; } else line = next;
  }
  return n * size * 1.45;
}

// The angle between the songs, and where this song falls among every song (with the other songs drawn
// this visit from the same card as numbered pins).
function drawDistance(b, it, d) {
  const t = constrain((millis() - whyAt) / 1400, 0, 1), p = px(4);
  const ab = { x: b.x, y: b.y + px(24), w: b.w, h: b.h * 0.36 };
  say('두 화살표 사이의 각도', b.x + b.w / 2, b.y, { size: px(15, 12), title: true, align: CENTER });
  drawAngle(ab, it.similarity, t, [baseName(it), it.song.title]);
  push();
  textFont(BODY_FONT);
  textSize(px(12, 10));
  noStroke();
  fill('#6b6378');
  textAlign(LEFT, TOP);
  const note = `노래는 384차원 공간의 화살표예요. 0°면 같은 방향, 90°면 상관없음, 180°면 정반대. 유사도 ${it.similarity.toFixed(2)}는 이 각도의 코사인이에요.`;
  text(note, b.x, ab.y + ab.h + p, b.w);
  const nh = textHeight(note, b.w, px(12, 10));
  pop();
  const hy = ab.y + ab.h + p + nh + px(40);
  const hb = { x: b.x, y: hy, w: b.w, h: b.y + b.h - hy };
  say(`${baseName(it)}${josa(baseName(it), '과', '와')} ${music.songs.length.toLocaleString()}곡의 유사도`, b.x + b.w / 2, hy - px(30), { size: px(15, 12), title: true, align: CENTER });
  const marks = vended.filter(v => v.base === it.base).map(v => ({ value: v.similarity, n: v.slot !== undefined ? v.slot + 1 : '·', big: v === it }));
  marks.sort((a, x) => a.big - x.big);
  if (hb.h > 60) drawHistogram(hb, d.sims, d.self, marks, t);
}

// The flat pictures: pick one; the card, this song, the button's aim, and how much of the distance shows.
function drawViews(b, it, d) {
  const u = U(), names = d.views.map(v => v.name);
  const ch = px(28, 24), gap = 5 * u, cw = (b.w - gap * (names.length - 1)) / names.length;
  names.forEach((n, i) => addButton(n, b.x + i * (cw + gap), b.y, cw, ch, () => { whyView = i; whyAt = millis(); },
    { color: i === whyView ? TINT.yellow : '#fff', size: px(12, 10) }));
  const view = d.views[whyView], sp = view.space, cap = px(48, 42);
  const box = { x: b.x, y: b.y + ch + 6 * u, w: b.w, h: b.h - ch - 6 * u - cap };
  const pos = drawSpace(box, sp), a = pos(it.base), s = pos(it.song), k = easeOut(constrain((millis() - whyAt) / 900, 0, 1));
  for (const v of vended) if (v !== it && v.base === it.base && v.slot !== undefined) drawBadge(pos(v.song), v.slot + 1, PAPER, px(16, 12));
  if (it.target) {   // where the button (or the mixer) aimed
    const g = pos(it.target);
    drawArrowLine(a, g, '#9a8fb0', 2, true, k);
    push();
    noFill();
    stroke(INK);
    strokeWeight(1.5);
    drawingContext.setLineDash([3, 3]);
    circle(g.x, g.y, 16 * u);
    pop();
    if (k > 0.9) drawTag(g, '노린 자리', box, '#fff', false);
  }
  drawArrowLine(a, s, PLUS, 3, false, k);
  if (sp.plane) {
    const o = pos([0, 0]);
    drawArrowLine(o, a, INK, 1.5);
    drawArrowLine(o, s, INK, 1.5);
  }
  drawSongDot(s, it.song, 14 * u);
  drawCoinDot(a, 14 * u);
  drawTag(a, '♥ ' + baseName(it), box, TINT.pink, false, true);
  drawTag(s, it.song.title, box, MODE_BY_KEY[it.mode] ? ROWS[MODE_BY_KEY[it.mode].row].tint : PAPER, true, true);
  const share = sp.plane ? 1 : music.shownShare(it.base, it.song, sp.x, sp.y);
  const words = sp.plane
    ? `두 노래를 모두 담은 평면이에요. 여기 보이는 각도 ${round(degrees(acos(constrain(it.similarity, -1, 1))))}°가 384차원에서 잰 진짜 각도예요.`
    : `${axisName(sp.x)}${josa(axisName(sp.x), '과', '와')} ${axisName(sp.y)} 두 방향만 남긴 그림이에요. 두 노래 사이 거리 중 ${round(share * 100)}%만 보여요.`;
  push();
  textFont(BODY_FONT);
  textSize(px(12, 10));
  noStroke();
  fill('#6b6378');
  textAlign(LEFT, TOP);
  text(words, b.x + 2, box.y + box.h + 4 * u, b.w - 4);
  pop();
}
