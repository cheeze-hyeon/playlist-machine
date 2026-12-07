// screens/machine.js: #1 the machine (state 0) and #2 the input panel (state 1).
// Plain placeholders: replace the drawing with the real design.

let shelf = [];   // songs shown in the machine window
let form;         // the inputs on #2

function drawMachine() {
  background(250, 236, 242);
  if (frameCount % 300 === 1) {
    shelf = music.randomSongs(9, { withCover: true });
    shelf = shelf.concat(music.randomSongs(9 - shelf.length));
  }
  const w = min(420, width * 0.8), h = min(520, height * 0.75);
  const x = (width - w) / 2, y = (height - h) / 2;
  noStroke();
  fill(242, 182, 205);
  rect(x, y, w, h, 24);
  fill(60);
  textAlign(CENTER, CENTER);
  textSize(28);
  text('PLAYLIST MACHINE', width / 2, y - 40);

  const cell = min((w - 80) / 3, (h - 150) / 3), left = x + (w - 3 * cell - 20) / 2;
  shelf.forEach((song, i) => {
    const cx = left + (i % 3) * (cell + 10), cy = y + 30 + floor(i / 3) * (cell + 10);
    fill(music.genreColor(song.genre));
    rect(cx, cy, cell, cell, 6);
    fill(255);
    textSize(12);
    text(song.title, cx + 4, cy + 4, cell - 8, cell - 8);
  });

  fill(60);
  textSize(14);
  text(music.ready ? '노래를 입력하세요 — 음악을 입력한 후 새로운 곡을 뽑으세요' : music.status, width / 2, y + h + 30);
  addButton('노래 넣기', width / 2 - 170, y + h - 72, 160, 48, () => goTo(1));
  addButton('지도 보기', width / 2 + 10, y + h - 72, 160, 48, openMap);
}

function drawInput() {
  background(250, 236, 242);
}

function makeForm() {
  form = { genres: [] };
  form.box = createDiv().class('form');
  createElement('h3', '노래 제목을 입력하세요').parent(form.box);
  form.title = createInput('').attribute('placeholder', '노래 제목').parent(form.box);
  form.list = createDiv().class('suggestions').parent(form.box);
  form.title.input(() => {
    form.chosen = null;
    music.suggest(form.title.value(), showSuggestions);
  });
  form.artist = createInput('').attribute('placeholder', '가수').parent(form.box);
  form.comment = createElement('textarea').attribute('placeholder', '이 노래를 한두 문장으로 소개해 주세요').parent(form.box);
  createElement('h3', '장르를 선택하세요').parent(form.box);
  const row = createDiv().class('genres').parent(form.box);
  for (const genre of music.genres) {
    const b = createButton(genre).parent(row);
    b.mousePressed(() => b.toggleClass('on'));
    form.genres.push({ button: b, genre });
  }
  form.submit = createButton('투입하기 ▶').class('submit').parent(form.box);
  form.submit.mousePressed(submitSong);
}

// The list under the title box: songs in the machine first, then songs found online.
function showSuggestions(list) {
  form.list.html('');
  for (const item of list.slice(0, 6)) {
    const row = createDiv().class('suggestion').parent(form.list);
    if (item.cover) createImg(item.cover, '').parent(row);
    const label = createSpan('').parent(row);
    label.elt.textContent = `${item.title} · ${item.artist}`;
    if (item.song) createSpan('이미 있는 곡').class('known').parent(row);
    row.mousePressed(() => chooseSuggestion(item));
  }
}

function chooseSuggestion(item) {
  form.chosen = item;
  form.title.value(item.title);
  form.artist.value(item.artist);
  form.list.html('');
  if (item.genre && !form.genres.some(g => g.button.hasClass('on'))) {
    for (const g of form.genres) if (g.genre === item.genre) g.button.addClass('on');
  }
}

function showInputForm(show) {
  if (show && !form) makeForm();
  if (form) show ? form.box.show() : form.box.hide();
}

function submitSong() {
  if (!form.title.value().trim()) return;
  form.submit.attribute('disabled', '');
  music.addSong({
    ...(form.chosen || {}),   // cover, preview and iTunes id when they picked a suggestion
    title: form.title.value(),
    artist: form.artist.value(),
    comment: form.comment.value(),
    genre: form.genres.filter(g => g.button.hasClass('on')).map(g => g.genre),
  }, song => {
    mySong = song;
    form.chosen = null;
    form.list.html('');
    form.submit.removeAttribute('disabled');
    for (const field of [form.title, form.artist, form.comment]) field.value('');
    for (const g of form.genres) g.button.removeClass('on');
    startFlying();
    goTo(2);
  });
}
