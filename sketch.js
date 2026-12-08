// sketch.js: the flow between screens.
// States follow the storyboard: 0 machine (#1), 1 input (#2), 2 flying to the map (#3), 3 map (#4, #5),
// 4 ready to draw (#6), 6 the album drops out of the machine (#6-A), 5 today's song (#7).
// Each screen lives in screens/; the shared look is screens/ui.js. All use the engine through `music` (docs/ENGINE.md).

let music;              // the music engine: songs, recommendations, the map
let songsTable;         // data/songs.csv: every song
let visitorsData;       // data/visitors.json: earlier visitors' songs
let indexData;          // data/index.json: the songs read and placed ahead of time
let state = 0;
let mySong = null;      // the song this visitor put in
let todaysSong = null;  // the song they drew: { song, why, ... }
let buttons = [];       // clickable areas drawn this frame (see addButton in screens/ui.js)

function preload() {
  songsTable = loadTable('data/songs.csv', 'csv', 'header');
  visitorsData = loadJSON('data/visitors.json');
  indexData = loadJSON('data/index.json');
  preloadArt();
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  watchFonts();
  music = new MusicEngine(songsTable, {
    visitors: visitorsData, index: indexData, colors: GENRE_COLORS,
  });
}

function draw() {
  buttons = [];
  cursor('default');
  if (state === 0) drawMachine();
  if (state === 1) drawInput();
  if (state === 2) drawFlying();
  if (state === 3) drawMapScreen();
  if (state === 4) drawReady();
  if (state === 6) drawDispense();
  if (state === 5) drawResult();
}

function goTo(next) {
  state = next;
  showInputForm(state === 1);
  showMapSearch(false);
}

// Back to the first screen for the next visitor.
function startOver() {
  stopPreview();
  music.newVisitor();
  mySong = null;
  todaysSong = null;
  goTo(0);
}

function mousePressed() {
  for (let i = buttons.length - 1; i >= 0; i--) {   // the last drawn is on top
    const b = buttons[i];
    if (mouseX > b.x && mouseX < b.x + b.w && mouseY > b.y && mouseY < b.y + b.h) {
      b.onClick();
      return;
    }
  }
  if (state === 3) mapPressed();
}

function mouseDragged() {
  if (state === 3) mapDragged();
}

function mouseReleased() {
  if (state === 3) mapReleased();
}

function mouseWheel(event) {
  if (state !== 3) return;
  music.zoomAt(mouseX, mouseY, Math.exp(-event.delta * 0.002));
  return false;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
