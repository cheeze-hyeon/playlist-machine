// screens/result.js: #6 ready to draw (state 4) and #7 today's song (state 5).
// Plain placeholders: replace the drawing with the real design.

function drawReady() {
  background(250, 236, 242);
  fill(40);
  textAlign(CENTER, CENTER);
  textSize(24);
  text('오늘의 곡을 뽑으시겠습니까?', width / 2, height / 2 - 70);
  addButton('오늘의 곡 뽑기 ♫', width / 2 - 120, height / 2, 240, 56, pickTodaysSong);
}

let player = null;   // the 30-second preview that is playing
let cover = null;    // the album cover of today's song

function pickTodaysSong() {
  stopListening();
  todaysSong = music.pick(mySong);
  cover = null;
  // most catalog songs get their cover and preview from iTunes only when shown
  music.details(todaysSong.song, song => {
    if (song.cover) loadImage(song.cover, img => { if (todaysSong && todaysSong.song === song) cover = img; });
  });
  goTo(5);
}

function listen(song) {
  if (player) return stopListening();
  if (song.preview) {
    player = new Audio(song.preview);
    player.onended = stopListening;
    player.play();
  } else if (song.youtube) {
    window.open(song.youtube);
  }
}

function stopListening() {
  if (player) player.pause();
  player = null;
}

function drawResult() {
  background(250, 236, 242);
  if (!todaysSong) return goTo(0);
  const s = todaysSong.song, w = min(420, width - 40), x = (width - w) / 2, y = height / 2 - 170;
  noStroke();
  fill(255, 248, 240);
  rect(x, y, w, 220, 16);
  if (cover) image(cover, width / 2 - 60, y - 140, 120, 120);
  textAlign(CENTER, TOP);
  fill(120);
  textSize(14);
  text('오늘의 추천곡', width / 2, y + 18);
  fill(30);
  textSize(26);
  text(s.title, x + 20, y + 46, w - 40);
  fill(90);
  textSize(15);
  text(s.artist, width / 2, y + 86);
  text(s.tags.map(t => '#' + t).join(' '), x + 20, y + 116, w - 40);
  fill(60);
  text(todaysSong.why, x + 20, y + 160, w - 40);

  const bw = (w - 20) / 3, by = y + 250;
  addButton(player ? '■ 멈추기' : '헤드셋 청음하기', x, by, bw, 50, () => listen(s));
  addButton('다른 곡 다시 뽑기', x + bw + 10, by, bw, 50, pickTodaysSong);
  addButton('처음으로', x + 2 * (bw + 10), by, bw, 50, () => {
    stopListening();
    music.newVisitor();
    mySong = null;
    todaysSong = null;
    goTo(0);
  });
}
