// screens/map.js: #3 flying to the map (state 2), #4 the map (state 3), #5 song details.
// Plain placeholders: replace the drawing with the real design.

let flightStart = 0;
let openSong = null;   // the song whose details are showing (#5)
let dragged = false;

function startFlying() {
  flightStart = millis();
  openSong = null;
  music.fit();
}

function drawFlying() {
  background(36, 30, 60);
  music.drawMap({ hide: mySong, textColor: 230 });
  const t = min(1, (millis() - flightStart) / 1600), e = t * t * (3 - 2 * t);
  const to = music.screenPos(mySong);
  const x = lerp(width / 2, to.x, e), y = lerp(height + 20, to.y, e) - sin(e * PI) * 160;
  noStroke();
  fill(music.genreColor(mySong.genre));
  circle(x, y, 18);
  fill(230);
  textAlign(CENTER, CENTER);
  textSize(16);
  text('음악 네트워크로 이동 중...', width / 2, height - 50);
  if (t === 1) {
    music.focus(mySong, 2);
    goTo(3);
  }
}

// 지도 보기: the map without putting a song in first (from #1), or with today's song (from #7).
function openMap() {
  openSong = null;
  goTo(3);
  if (todaysSong) music.focus(todaysSong.song, 2);
  else music.fit();
}

function drawMapScreen() {
  background(36, 30, 60);
  music.drawMap({ highlight: [mySong, todaysSong && todaysSong.song].filter(Boolean), textColor: 230 });
  if (openSong) drawSongCard(openSong);
  addButton('처음으로', 20, height - 76, 140, 52, startOver);
  if (mySong) addButton('오늘의 곡 뽑으러 가기 ▶', width - 270, height - 76, 250, 52, () => goTo(4));
}

function drawSongCard(song) {
  const p = music.screenPos(song);
  const x = constrain(p.x + 20, 10, width - 310), y = constrain(p.y - 70, 10, height - 190);
  const note = song.comments.length ? song.comments[song.comments.length - 1].text : song.description;
  noStroke();
  fill(255, 248, 240);
  rect(x, y, 300, 170, 12);
  textAlign(LEFT, TOP);
  fill(30);
  textSize(18);
  text(song.title, x + 16, y + 14, 270);
  fill(100);
  textSize(13);
  text(song.artist, x + 16, y + 42);
  text([...song.genres, ...song.tags].map(t => '#' + t).join(' '), x + 16, y + 64, 270);
  fill(50);
  text(note, x + 16, y + 100, 270, 60);
}

function mapPressed() {
  dragged = false;
}

function mapDragged() {
  dragged = true;
  music.panBy(mouseX - pmouseX, mouseY - pmouseY);
}

function mapReleased() {
  if (!dragged) openSong = music.songAt(mouseX, mouseY);
}
