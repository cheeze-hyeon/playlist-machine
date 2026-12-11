// screens/goods.js: the nine products in the vending machine's window, drawn in code: pastel shapes with the
// machine's dark outline and small faces. One per button: twin milk cartons (도플갱어), a jar of heart candies
// (좋아할 노래), a hopping juice box (장르 탈출), a soda can with a lightning bolt (텐션 업), a sleepy tea bottle
// in a nightcap (진정제), a half-sun half-moon biscuit (기분 뒤집개), a grumpy pickle in a jar (싫어할 노래),
// a gumball machine with a planet inside (평행우주) and a gacha capsule (운명 뽑기).

const GOODS_INK = '#4a3f4f';

// Draws product `key` centred on (0, 0), fitting in a box s wide and s tall.
function drawGoods(key, s) {
  push();
  strokeJoin(ROUND);
  strokeCap(ROUND);
  stroke(GOODS_INK);
  strokeWeight(max(1.2, s * 0.028));
  ({ twin: goodsTwin, like: goodsLike, jump: goodsJump, up: goodsUp, down: goodsDown, flip: goodsFlip,
    hate: goodsHate, far: goodsFar, random: goodsRandom })[key](s);
  pop();
}

// A small face: eyes, mouth and blush. mood: 'happy', 'excited', 'sleepy', 'grumpy'.
function goodsFace(x, y, r, mood = 'happy') {
  push();
  const e = r * 0.42, eye = r * 0.16;
  noStroke();
  fill(244, 160, 180, 150);   // blush
  ellipse(x - e * 1.35, y + r * 0.28, r * 0.32, r * 0.2);
  ellipse(x + e * 1.35, y + r * 0.28, r * 0.32, r * 0.2);
  stroke(GOODS_INK);
  strokeWeight(max(1, r * 0.11));
  if (mood === 'sleepy') {
    noFill();
    arc(x - e, y, eye * 1.6, eye * 1.2, 0, PI);
    arc(x + e, y, eye * 1.6, eye * 1.2, 0, PI);
  } else {
    fill(GOODS_INK);
    noStroke();
    circle(x - e, y, eye);
    circle(x + e, y, eye);
    stroke(GOODS_INK);
  }
  noFill();
  if (mood === 'happy') arc(x, y + r * 0.18, r * 0.4, r * 0.32, 0.15, PI - 0.15);
  if (mood === 'excited') { fill('#e97aa0'); ellipse(x, y + r * 0.3, r * 0.34, r * 0.3); }
  if (mood === 'sleepy') arc(x, y + r * 0.3, r * 0.22, r * 0.14, 0.2, PI - 0.2);
  if (mood === 'grumpy') {
    arc(x, y + r * 0.42, r * 0.36, r * 0.26, PI + 0.3, TWO_PI - 0.3);
    line(x - e - eye, y - eye * 1.2, x - e + eye, y - eye * 0.6);
    line(x + e + eye, y - eye * 1.2, x + e - eye, y - eye * 0.6);
  }
  pop();
}

function shine(x, y, w, h) {
  push();
  noStroke();
  fill(255, 255, 255, 140);
  rect(x, y, w, h, w / 2);
  pop();
}

// 도플갱어: two identical milk cartons, side by side.
function goodsTwin(s) {
  for (const dx of [-s * 0.19, s * 0.19]) {
    const w = s * 0.32, h = s * 0.46, x = dx - w / 2, y = -h / 2 + s * 0.08;
    fill('#cfe8c4');
    beginShape();
    vertex(x, y);
    vertex(x + w / 2, y - h * 0.32);
    vertex(x + w, y);
    vertex(x + w, y + h);
    vertex(x, y + h);
    endShape(CLOSE);
    fill('#fff');
    rect(x + w * 0.12, y + h * 0.22, w * 0.76, h * 0.5, w * 0.12);
    goodsFace(dx, y + h * 0.44, w * 0.34, 'happy');
  }
  noFill();
  arc(0, s * 0.18, s * 0.12, s * 0.08, 0, PI);   // holding hands
}

// 좋아할 노래: a pink jar full of heart candies.
function goodsLike(s) {
  const w = s * 0.56, h = s * 0.58;
  fill('#f7cfdb');
  rect(-w / 2, -h / 2 + s * 0.08, w, h, w * 0.22);
  fill('#e0d6fa');
  rect(-w * 0.42, -h / 2 - s * 0.02, w * 0.84, s * 0.12, s * 0.04);
  for (const [x, y, k] of [[-0.12, 0.02, 1], [0.13, -0.04, 0.9], [0.0, 0.2, 1.1], [0.16, 0.2, 0.8], [-0.17, 0.22, 0.8]]) heart(x * s, y * s, s * 0.13 * k);
  shine(-w * 0.38, -h * 0.25, w * 0.09, h * 0.5);
}

function heart(x, y, r) {
  push();
  fill('#e97aa0');
  strokeWeight(max(1, r * 0.12));
  beginShape();
  vertex(x, y + r * 0.45);
  bezierVertex(x - r * 0.9, y - r * 0.05, x - r * 0.45, y - r * 0.75, x, y - r * 0.25);
  bezierVertex(x + r * 0.45, y - r * 0.75, x + r * 0.9, y - r * 0.05, x, y + r * 0.45);
  endShape(CLOSE);
  pop();
}

// 장르 탈출: a juice box hopping, with motion lines under it.
function goodsJump(s) {
  push();
  translate(0, -s * 0.06 - s * 0.04 * abs(sin(millis() / 260)));
  rotate(-0.18);
  const w = s * 0.4, h = s * 0.48;
  fill('#cfe8c4');
  rect(-w / 2, -h / 2, w, h, s * 0.05);
  noFill();
  line(w * 0.18, -h / 2, w * 0.26, -h / 2 - s * 0.16);
  line(w * 0.26, -h / 2 - s * 0.16, w * 0.4, -h / 2 - s * 0.2);
  fill('#fff');
  rect(-w * 0.36, -h * 0.12, w * 0.72, h * 0.42, s * 0.04);
  goodsFace(0, h * 0.06, w * 0.3, 'excited');
  pop();
  push();
  strokeWeight(max(1, s * 0.022));
  for (const dx of [-0.14, 0, 0.14]) line(dx * s, s * 0.3, dx * s - s * 0.04, s * 0.38);
  pop();
}

// 텐션 업: a soda can with a lightning bolt.
function goodsUp(s) {
  const w = s * 0.42, h = s * 0.62;
  fill('#fbe3a0');
  rect(-w / 2, -h / 2, w, h, w * 0.2);
  fill('#e9e2ea');
  rect(-w * 0.36, -h / 2 - s * 0.035, w * 0.72, s * 0.07, s * 0.03);
  fill('#f5a35c');
  beginShape();
  vertex(w * 0.05, -h * 0.4);
  vertex(-w * 0.22, -h * 0.02);
  vertex(-w * 0.02, -h * 0.02);
  vertex(-w * 0.12, h * 0.18);
  vertex(w * 0.24, -h * 0.14);
  vertex(w * 0.04, -h * 0.14);
  endShape(CLOSE);
  goodsFace(0, h * 0.28, w * 0.3, 'excited');
  shine(-w * 0.36, -h * 0.34, w * 0.1, h * 0.55);
}

// 진정제: a sleepy tea bottle in a nightcap.
function goodsDown(s) {
  const w = s * 0.4, h = s * 0.5;
  fill('#fff1c9');
  rect(-w / 2, -h / 2 + s * 0.1, w, h, w * 0.28);
  rect(-w * 0.2, -h / 2 - s * 0.02, w * 0.4, s * 0.13, s * 0.03);
  fill('#e0d6fa');   // the nightcap
  beginShape();
  vertex(-w * 0.32, -h / 2 + s * 0.0);
  vertex(w * 0.32, -h / 2 + s * 0.0);
  vertex(w * 0.5, -h / 2 - s * 0.2);
  endShape(CLOSE);
  fill('#fff');
  circle(w * 0.52, -h / 2 - s * 0.21, s * 0.08);
  goodsFace(0, s * 0.14, w * 0.32, 'sleepy');
  push();
  noStroke();
  fill(GOODS_INK);
  textFont(TITLE_FONT);
  textSize(s * 0.14);
  textAlign(CENTER, CENTER);
  text('z', -w * 0.62, -h * 0.25);
  textSize(s * 0.1);
  text('z', -w * 0.82, -h * 0.5);
  pop();
}

// 기분 뒤집개: a biscuit, half sun and half moon.
function goodsFlip(s) {
  const r = s * 0.27;
  push();
  rotate(0.25 * sin(millis() / 700));
  fill('#fbe3a0');
  arc(0, 0, r * 2, r * 2, HALF_PI, PI + HALF_PI, CHORD);
  fill('#c9bcf2');
  arc(0, 0, r * 2, r * 2, -HALF_PI, HALF_PI, CHORD);
  for (let k = 0; k < 5; k++) {   // the sun's rays
    const a = HALF_PI + PI * (k + 0.5) / 5;
    line(cos(a) * r * 1.12, sin(a) * r * 1.12, cos(a) * r * 1.32, sin(a) * r * 1.32);
  }
  push();
  noStroke();
  fill(255, 255, 255, 140);
  circle(r * 0.45, -r * 0.35, r * 0.18);   // a star on the moon side
  circle(r * 0.6, r * 0.25, r * 0.12);
  pop();
  goodsFace(0, r * 0.1, r * 0.55, 'happy');
  pop();
}

// 싫어할 노래: a grumpy pickle in a jar.
function goodsHate(s) {
  const w = s * 0.56, h = s * 0.6;
  fill(224, 214, 250, 120);
  rect(-w / 2, -h / 2 + s * 0.06, w, h, w * 0.2);
  fill('#e0d6fa');
  rect(-w * 0.42, -h / 2 - s * 0.04, w * 0.84, s * 0.12, s * 0.04);
  push();
  rotate(0.12);
  fill('#a8cf8a');
  rect(-w * 0.2, -h * 0.25, w * 0.4, h * 0.72, w * 0.2);
  noStroke();
  fill('#7fae63');
  for (const [x, y] of [[-0.1, -0.1], [0.1, 0.05], [-0.08, 0.3], [0.12, 0.32]]) circle(x * w, y * h, s * 0.03);
  pop();
  goodsFace(s * 0.01, -h * 0.02, w * 0.2, 'grumpy');
  shine(-w * 0.4, -h * 0.25, w * 0.08, h * 0.5);
}

// 평행우주: a gumball machine with a ringed planet in its globe.
function goodsFar(s) {
  const r = s * 0.24;
  fill('#c9bcf2');
  rect(-s * 0.2, s * 0.12, s * 0.4, s * 0.24, s * 0.05);
  fill('#fff');
  rect(-s * 0.06, s * 0.2, s * 0.12, s * 0.06, s * 0.02);
  fill(240, 246, 255);
  circle(0, -s * 0.08, r * 2);
  push();   // the planet, its ring slowly turning
  translate(0, -s * 0.08);
  rotate(-0.4);
  fill('#f7b6a0');
  circle(0, 0, r * 0.9);
  noFill();
  ellipse(0, 0, r * 1.6, r * 0.45);
  pop();
  push();
  noStroke();
  fill(GOODS_INK);
  for (const [x, y] of [[-0.6, -0.5], [0.55, -0.6], [0.6, 0.45]]) circle(x * r, -s * 0.08 + y * r, s * 0.025);
  pop();
  shine(-r * 0.75, -s * 0.08 - r * 0.6, r * 0.18, r * 0.8);
}

// 운명 뽑기: a gacha capsule with a star.
function goodsRandom(s) {
  const r = s * 0.3;
  push();
  rotate(0.12 * sin(millis() / 500));
  fill('#fffaf1');
  arc(0, 0, r * 2, r * 2, 0, PI, CHORD);
  fill('#c9bcf2');
  arc(0, 0, r * 2, r * 2, PI, TWO_PI, CHORD);
  fill('#fbe3a0');
  star(0, -r * 0.48, r * 0.16, r * 0.34, 5);
  goodsFace(0, r * 0.42, r * 0.45, 'happy');
  shine(-r * 0.7, -r * 0.6, r * 0.14, r * 0.5);
  pop();
}
