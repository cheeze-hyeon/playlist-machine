// sketch.js: the flow between screens.
// 0 home: the machine and one blank card to tap; 1 the card panel: a song or a sentence, and a name;
// 7 how the machine reads the card, as a story; 8 the vending machine, with the phone beside it (why,
// mixer, song lab, playlist); 11 today's record: every saved playlist, replayed; 3 the 3D map (2 flying there).
// From the first storyboard, still drawable: 4 ready to draw, 6 the drop, 5 today's song.
// Each screen lives in screens/; the shared look is screens/ui.js. All use the engine through `music` (docs/ENGINE.md).

let music;              // the music engine: songs, recommendations, the map
let songsTable;         // data/songs.csv: every song
let visitorsData;       // data/visitors.json: earlier visitors' songs
let indexData;          // data/index.json: the songs read and placed ahead of time
let listeningData;      // data/listening.json: what people play together (from public playlists); optional
let listeningLoad;      // its download (a missing file must not stop the machine, so it is not a p5 preload)
let state = 0;
let mySong = null;      // the song this visitor put in
let todaysSong = null;  // the song they drew: { song, why, ... }
let buttons = [];       // clickable areas drawn this frame (see addButton in screens/ui.js)

function preload() {
  songsTable = loadTable('data/songs.csv', 'csv', 'header');
  visitorsData = loadJSON('data/visitors.json');
  indexData = loadJSON('data/index.json');
  listeningLoad = fetch('data/listening.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  preloadArt();
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  watchFonts();
  listeningLoad.then(data => {
    listeningData = data;
    music = new MusicEngine(songsTable, {
      visitors: visitorsData, index: indexData, listening: listeningData, colors: GENRE_COLORS,
    });
  });
}

function draw() {
  if (!music) return drawDots();   // the listening file is still on its way (a moment)
  restoreVisit();
  keepVisit();
  buttons = [];
  placedTags = [];
  placedMarks = [];
  phoneRect = null;
  resetDrags();
  cursor('default');
  if (state === 0) drawMachine();
  if (state === 1) drawInput();
  if (state === 2) drawFlying();
  if (state === 3) drawMapScreen();
  if (state === 4) drawReady();
  if (state === 6) drawDispense();
  if (state === 5) drawResult();
  if (state === 7) drawStory();
  if (state === 8) drawVend();
  if (state === 11) drawRecord();
  // a quick fade into screens that have no entrance of their own
  if ([0, 3, 4, 7, 8, 11].includes(state) && millis() - screenAt < 260) {
    push();
    noStroke();
    fill(255, 250, 241, 255 * (1 - easeOut(since(screenAt, 260))));
    rect(0, 0, width, height);
    pop();
  }
  if (state === 8) drawTrash();
  drawDragging();
  showMixInput();
  showFindInput();
}

function goTo(next) {
  state = next;
  screenAt = millis();
  showInputForm(state === 1);
  showMapSearch(false);
}

// Back to the first screen for the next visitor.
function startOver() {
  stopPreview();
  music.newVisitor();
  mySong = null;
  todaysSong = null;
  coin = null;
  coinFrom = null;
  vended = [];
  kept = [];
  trayCards = [];
  products = [];
  vendAnim = null;
  phoneItem = null;
  storySubject = null;
  playlistSaved = null;
  storyDone = false;
  forgetVisit();
  visitorName = '';
  if (form) form.name.value('');
  resetMixer();
  trail = [];
  trailCmp = [];
  clearPlayer();
  goTo(0);
}

// Only presses on the canvas count; text boxes and the suggestion list handle their own.
function onCanvas(event) {
  return !event || !event.target || event.target.tagName === 'CANVAS';
}

function mousePressed(event) {
  unlockAudio();
  if (!onCanvas(event)) return;
  if (dragPressed()) return;   // a card or a slider
  if (phonePressed()) return;  // the phone's screen: a scroll or a tap, decided when the finger lifts
  for (let i = buttons.length - 1; i >= 0; i--) {   // the last drawn is on top
    const b = buttons[i];
    if (mouseX > b.x && mouseX < b.x + b.w && mouseY > b.y && mouseY < b.y + b.h) {
      b.onClick();
      return;
    }
  }
  if (state === 3) mapPressed();
}

function mouseDragged(event) {
  if (dragMoved()) return;
  if (phoneDragged()) return;
  if (onCanvas(event) && state === 3) mapDragged();
  if (state === 11) recordDragged();
}

function mouseReleased(event) {
  if (dragReleased()) return;
  if (phoneReleased()) return;
  if (onCanvas(event) && state === 3) mapReleased();
  evDragging = false;
}

// Phones: a tap is handled once (returning false stops the browser's extra mouse click after it).
function touchStarted(event) {
  lastTouch = millis();
  if (!onCanvas(event)) return;
  mousePressed(event);
  return false;
}

function touchMoved(event) {
  if (!onCanvas(event)) return;
  mouseDragged(event);
  return false;
}

function touchEnded(event) {
  if (!onCanvas(event)) return;
  mouseReleased(event);
  return false;
}

function mouseWheel(event) {
  if (phoneWheel(event.delta)) return false;
  if (state !== 3) return;
  lastMove = millis();
  music.zoomAt(mouseX, mouseY, Math.exp(-event.delta * 0.002));
  return false;
}

// Space: pause (the story, or the song playing). Not while typing in a text box.
function keyPressed(event) {
  const typing = document.activeElement && /input|textarea/i.test(document.activeElement.tagName);
  if (key !== ' ' || typing) return;
  if (state === 7) toggleStoryPause();
  else if (previewSong && previewAudio) previewAudio.paused ? previewAudio.play() : previewAudio.pause();
  else if (state === 8 && phoneItem && phoneItem.song && !phoneItem.song.sentence) playPreview(phoneItem.song);
  return false;   // no page scroll
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
