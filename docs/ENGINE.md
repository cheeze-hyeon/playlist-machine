# Engine

`engine/engine.js` adds one thing to the page: `MusicEngine`. `sketch.js` makes one and keeps it in `music`:

```js
function preload() {
  songsTable = loadTable('data/songs.csv', 'csv', 'header');
  visitorsData = loadJSON('data/visitors.json');
  indexData = loadJSON('data/index.json');
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  music = new MusicEngine(songsTable, { visitors: visitorsData, index: indexData });
}
```

Every song in `index.json` can be used at once. Visitors' sentences need the language model: `music.ready` turns `true` when it has loaded, and `music.status` says what is happening (`loading language model 40%`, `ready`). `music.onReady(callback)` runs `callback` when it is ready.

## How it works

Every song becomes a vector (a list of 384 numbers) made from its description, visitors' comments and tags. A small multilingual language model running in the browser (multilingual-e5-small) does this, so a visitor's sentence is placed in 20–70 ms. Songs whose vectors point the same way are similar. Recommendations are the most similar songs. The map is 3D and puts similar songs near each other. The engine makes no paid calls.

The map's three axes are the three main directions of all the songs' vectors (principal components): the directions in which songs differ most. With the current songs the first follows energy (correlation 0.81 with songs.csv's energy), the second brightness (0.70 with valence), and the third runs from band songs (#반항 #라이브) to stage pop (#자신감 #무대). Each song starts at its place on these axes, then is pulled toward its 6 most similar songs, so neighbours on the map are similar songs while the axes keep their meaning. `music.axes` gives each axis's typical tags at both ends and how it goes with energy and valence; the map screen names the ends 잔잔한 / 신나는 or 어두운 / 밝은 when that is above 0.5.

Reading thousands of songs and laying out the map takes a minute and a half, so it is done ahead of time: a build step saves the vectors, places and neighbours of every song as `data/index.json` (the *Rebuild map* button on `tools/index.html`). The machine reads only what is new (visitors, and songs added or changed since the index was built) and places those next to their closest songs. Rebuild the index after changing songs.csv.

Without an index, the machine reads and lays out every song itself, which is fine for a few hundred songs.

## A song

| Field | What it is |
| --- | --- |
| `id` | `title\|artist`, lower case, no spaces. Stable. |
| `title`, `artist` | |
| `genre`, `genres` | the first genre, and all of them |
| `tags` | `['청량', '여름']`, without `#` |
| `description` | from songs.csv |
| `comments` | visitors' sentences: `[{ text, by, time }]` |
| `stats` | `{ energy, valence }`, 0 to 1, when songs.csv has them |
| `cover` | album cover image URL (`loadImage(song.cover)`); see `details()` |
| `preview` | 30-second preview audio URL (`new Audio(song.preview).play()`); see `details()` |
| `year`, `alt_name` | release year; other title, e.g. `Through the Night · IU` |
| `youtube`, `by` | from songs.csv |
| `visitor` | `true` if a visitor added it |
| `x`, `y` | place on the map. Use `music.screenPos(song)` for the screen. |

Read songs, but do not change them.

## Adding music

**`music.suggest(text, callback)`** gives song suggestions while someone types a title. `callback(list)` runs at once with songs already in the machine, and again a moment later with songs found online (iTunes, with covers and previews). Call it on every keystroke; it waits until typing pauses. Each item:

```js
{ title, artist, genre, cover, preview, itunes, song }   // song: set when it is already in the machine
```

iTunes often gives English titles (`Through the Night · IU` for 밤편지). Songs in songs.csv keep their Korean titles and come first. iTunes allows about 20 searches a minute from one computer; past that, only the machine's own songs show for a minute.

**`music.addSong(entry, callback)`** adds a visitor's song.

```js
music.addSong({
  ...chosenSuggestion,                 // optional: brings cover, preview, iTunes id
  title: 'Blue Hour', artist: 'TXT',
  genre: ['댄스/POP'],                  // a string or a list
  comment: '여름 저녁 노을처럼 설레는 노래',   // the visitor's sentence: this is what places the song
}, song => {
  mySong = song;
});
```

If the song is already in the machine, the comment joins that song, so there are no duplicates. It takes about 50 ms. Visitors are saved in the browser, so they stay after a reload.

## Pulling music

| | |
| --- | --- |
| `music.songs` | all songs |
| `music.getSong(id)` | one song by id |
| `music.findSong(title, artist)` | one song; ignores spaces and case; artist optional |
| `music.getSongs({ genre, tag, visitor })` | a filtered list |
| `music.randomSongs(n, filter)` | `n` random songs, e.g. for the machine window (`{ withCover: true }`) |
| `music.details(song, callback)` | most songs have no cover or preview yet; this looks them up on iTunes when a song is shown (about 0.3 s) and remembers them |
| `music.genres` | genre names, in map order |
| `music.links` | guestbook lines `[{ from, to, time }]` (song ids) |

## Recommendations

**`music.recommend(song, options)`**: the best matches, best first: `[{ song, similarity, score, why, sharedTags, sameGenre }]`.

**`music.pick(song, options)`**: one match drawn at random (better matches are likelier), never the same one twice in a visit. It also draws a guestbook line on the map from `song` to the pick; drawing again replaces that line. Use it for 오늘의 곡 뽑기 and 다른 곡 다시 뽑기.

**`await music.search('비 오는 날 듣기 좋은 노래', options)`**: like `recommend`, from a sentence.

**`music.newVisitor()`**: starts a fresh visit (`addSong` does this too).

Options: `count` (5), `serendipity` (0 to 1, default 0.3: 0 = only the closest songs, 1 = a wider draw that favours other genres), `genre` (only this genre), `exclude` (songs or ids), `record: false` (`pick` only: no guestbook line).

`why` is a short Korean reason, such as `#청량 태그가 같아요`, `분위기가 가장 비슷한 곡이에요`, or `다른 장르에서 골라 봤어요`. Use `similarity`, `sharedTags` and `sameGenre` to write your own.

**`music.compare(a, b)`**: how two songs relate, for showing the numbers between them: `{ similarity, rank, of, closeness, why, sharedTags, sameGenre, energy: [a, b], valence: [a, b] }`. `b` is `a`'s `rank`-th closest song of `of`; `closeness` is the same from 0 to 1 (1: the closest). Songs without energy or valence in songs.csv (visitors') get the average of their closest songs'.

## The map

**`music.drawMap(options)`** draws every song in 3D: far songs smaller and fainter, gold guestbook lines, and (zoomed far in) lines to each song's closest songs. Call it in `draw()`. It does not draw a background.

| Option | |
| --- | --- |
| `area` | `{ x, y, w, h }`: draw in part of the canvas (default: all of it) |
| `target` | a `createGraphics()` to draw into |
| `highlight` | a song or a list: a pulsing ring and its name |
| `hide` | a song or a list (e.g. while it flies in) |
| `labels` | `'auto'` (names when zoomed in), `true`, `false` |
| `unnamed` | a song or a list whose names the screen shows itself (e.g. in a bubble) |
| `lineColor`, `linkColor`, `highlightColor`, `textColor`, `nodeStroke` | any p5 color |

Camera and mouse:

| | |
| --- | --- |
| `music.songAt(mouseX, mouseY, slack)` | the song under the mouse, or `null`; `slack`: how many pixels off a dot still count (5; more for fingers) |
| `music.screenPos(song)` | `{ x, y, depth, f }` on screen (`f`: how much nearness enlarges it), for popups and fly-in animations; `null` behind the eye |
| `music.rotateBy(dx, dy)` | turns the map (pixels dragged): `dx` around the up axis, `dy` tilting |
| `music.zoomAt(x, y, factor)`, `music.panBy(dx, dy)` | zoom; move in the plane of the screen |
| `music.fit()`, `music.focus(song, zoom)` | show everything, or glide to a song; `music.home` is the whole-map view, `music.view` the current one `{ x, y, z, zoom, yaw, pitch }` |
| `music.regions()` | where each genre sits on screen: `[{ genre, x, y, count }]` |
| `music.axes` | `[{ low, high, energy, valence }]` for x, y, z: the tags typical of each end, and the correlation with energy and valence |
| `music.axisEnds()` | both ends of each axis on screen, drawn through the point the camera looks at, for labels |
| `music.genreColor(genre)` | the genre's color |

## Saving visitors

| | |
| --- | --- |
| `music.download()` | saves all visitors and guestbook lines as `visitors.json` (the song data page does this with a button) |
| `music.reset()` | forgets this browser's visitors (`data/visitors.json` stays) |

## Options

```js
new MusicEngine(data, {
  index: null,         // data/index.json
  visitors: null,      // earlier visitors (data/visitors.json)
  mapSize: 700,        // the map's spread along each axis
  axisPull: 0.005,     // how strongly songs keep to their place on the axes, against similar songs' pull
  lines: 3,            // lines from each song to its closest songs, zoomed far in (0: none)
  colors: { '발라드': '#5fbf8f' },   // or a list, in genre order
  genres: ['댄스/POP', '발라드', '힙합/R&B', '밴드/록', '인디/포크'],   // order of colors
  float: true,         // songs drift gently
  online: true,        // suggest() searches iTunes
  model: 'Xenova/multilingual-e5-small',   // false: no download, word matching only
  storageKey: 'playlist-machine',
});
```

`data` can be a p5.Table, CSV text, a list of row objects, or a list of those (earlier ones win when a song is in both).
