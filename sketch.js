// sketch.js: the flow between screens.
// States follow the storyboard: 0 machine, 1 input, 2 flying to the map, 3 map, 4 ready to draw, 5 today's song.
// Each screen lives in screens/. They all use the engine through `music` (see docs/ENGINE.md).

let music;              // the music engine: songs, recommendations, the map
let songsTable;         // data/songs.csv: every song
let visitorsData;       // data/visitors.json: earlier visitors' songs
let indexData;          // data/index.json: the songs read and placed ahead of time
let state = 0;
let mySong = null;      // the song this visitor put in
let todaysSong = null;  // the song they drew: { song, why, ... }
let buttons = [];       // clickable areas drawn this frame (see addButton)

function preload() {
  songsTable = loadTable('data/songs.csv', 'csv', 'header');
  visitorsData = loadJSON('data/visitors.json');
  indexData = loadJSON('data/index.json');
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  music = new MusicEngine(songsTable, { visitors: visitorsData, index: indexData });
}

function draw() {
  buttons = [];
  if (state === 0) drawMachine();
  if (state === 1) drawInput();
  if (state === 2) drawFlying();
  if (state === 3) drawMapScreen();
  if (state === 4) drawReady();
  if (state === 5) drawResult();
}

function goTo(next) {
  state = next;
  showInputForm(state === 1);
}

// Back to the first screen for the next visitor.
function startOver() {
  stopListening();
  music.newVisitor();
  mySong = null;
  todaysSong = null;
  goTo(0);
}

// Screens call this while drawing. A click inside the box runs onClick.
function addButton(label, x, y, w, h, onClick) {
  const over = mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
  push();
  stroke(60);
  fill(over ? 235 : 255);
  rect(x, y, w, h, 10);
  noStroke();
  fill(30);
  textAlign(CENTER, CENTER);
  textSize(16);
  text(label, x + w / 2, y + h / 2);
  pop();
  buttons.push({ x, y, w, h, onClick });
}

function mousePressed() {
  for (const b of buttons) {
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
