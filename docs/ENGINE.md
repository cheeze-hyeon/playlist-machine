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

### What people play together

Words alone match songs by theme (two break-up songs in different languages look alike). So each song also has a *listening vector*: from Spotify's Million Playlist Dataset (200 of its 1,000 slices, about 200,000 public playlists), word2vec was trained over the playlists, so songs that people put in the same playlists get similar vectors. `data/listening.json` holds one per song (built by `~/teamgame_git/mpd_local/mpd_build.py`, outside the repo):

- songs found in the playlists: their own vector;
- songs whose artist is there but not the song: the artist's songs blended with a guess;
- the rest (most Korean songs): the average of their closest songs by words that are in the playlists, among songs in the same language;
- visitors' new songs: the same, worked out in the browser (or a learned *bridge* from the 384 word numbers while too few songs are ready);
- sentences: none; they are matched by meaning, and the closest song then goes into the card reader.

`song.vec` is then the word part followed by the listening part, scaled so that a similarity is `(1 - share) × words + share × listening` (`listening.json`'s `share`, or the `listeningShare` option; sentences use `sentenceShare`, 0: they are matched by meaning only). Without `listening.json` the engine works as before.

## A song

| Field | What it is |
| --- | --- |
| `id` | `title\|artist`, lower case, no spaces. Stable. |
| `title`, `artist` | |
| `genre`, `genres` | the first genre, and all of them |
| `tags` | `['청량', '여름']`, without `#` |
| `description` | from songs.csv |
| `comments` | visitors' sentences: `[{ text, by, time }]` |
| `stats` | `{ energy, valence, acoustic, tempo }`, 0 to 1, when songs.csv has them |
| `popularity` | 0 to 1 from songs.csv's `popularity` (0-100), or `null`. Among close songs a popular one wins a near tie (option `popularity`, 0.8). |
| `language` | from songs.csv (`ko`, `en`, `ja`…), else guessed from the letters; songs not in the playlists data get their listening vector from songs of the same language |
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

## The vending machine

The visitor's song, or a sentence, is the coin; the machine's nine buttons each find a song from it in a different way.

**`await music.describe('비 오는 날 창밖을 보며 듣는 노래')`** turns a sentence into a coin: an object like a song (`title` is the sentence, `sentence: true`, `genre` the commonest among its closest songs) that `vend()`, `compare()`, `recommend()`, `similarities()` and the views below accept. It needs the language model (`null` without it).

**`music.playlist(coin, { count, exclude, variety, after })`**: a whole playlist for the coin (the machine's green "플리 통째로" screen): `count` (10) songs close to it, at most two by one artist, spread out a little (`variety`, 0.35: each pick also pays for how close it is to the songs already picked), in playing order (each song leads to the closest of the rest, starting from `after` or the coin). Items look like `recommend()`'s, with `mode: 'list'`.

**`music.vend(coin, mode, { exclude })`**: one song, `{ song, mode, similarity, target, stat, sign, why, sharedTags, sameGenre }`. `exclude`: songs already given.

| mode | |
| --- | --- |
| `twin` | the closest song |
| `like` | a close song, other artists and genres favoured (like `pick`) |
| `jump` | the closest song of another genre |
| `up`, `down` | the closest song to a step toward more / less energy, among songs that really have more / less |
| `flip` | the same toward the other brightness (darker if the coin is bright) |
| `hate` | the furthest song of the coin's genre |
| `far` | the furthest song of all |
| `random` | any song, to compare with |

`target` (for `up`, `down`, `flip`) is the point the button aimed at, a vector; `stat` is `'energy'` or `'valence'`, `sign` +1 more or −1 less.

| | |
| --- | --- |
| `music.similarities(coin)` | similarity to every song, in the order of `music.songs` (a `Float32Array`) |
| `music.vectorOf(x)` | the 388 numbers of a song or coin: 384 from its words, then energy, valence, acoustic, tempo |
| `music.textOf(x)` | the words it was read from |
| `music.direction(name)` | a direction through the songs, as a unit vector: `'energy'`, `'valence'` (high songs' average minus low songs'), `'tag:여름'` (songs with the tag minus all songs), `'axis:0'`–`'axis:2'` (the map's axes) |
| `music.along(x, name)`, `music.alongAll(name)` | where a song, coin or vector sits along a direction; the same for every song |
| `music.plane(a, b)` | the flat slice that holds both a and b: `{ at(x) -> [x, y], all }`. The angle between them there is their real angle. |
| `music.shownShare(a, b, nameX, nameY)` | how much of the real distance between a and b a picture along two directions shows (0 to 1) |
| `music.topTags(n)` | the commonest tags, `[[tag, count], ...]` |
| `music.savePlaylist({ coin, songs: [{ song, mode }], by })` | keeps a visitor's playlist for the day's record |
| `music.playlists` | every saved playlist, oldest first: `{ time, by, coin: { id } or { text }, songs: [{ id, mode }] }`; `download()` saves them in visitors.json too |

### Reading, song arithmetic, and other visitors

| | |
| --- | --- |
| `await music.reading(x)` | how the language model reads a song or coin, for showing it: `{ text, tokens, tokenVectors, pooled, centred, vector }`. `tokens` are the model's real pieces (`▁que`, `ry`, `▁가`, …) with `<s>` and `</s>`; each has 384 numbers in `tokenVectors`; `pooled` is their average, `centred` the same minus the average song (`music.averageSong()`), which is the song's 384. |
| `music.combine([{ x, sign }], count)` | song arithmetic, like word vectors (A − B + C): the sum made length 1, and the closest songs to it, leaving out the terms. `x` may be a vector, e.g. a song plus some of `direction('energy')` (the mixer). |
| `music.rankAlong(x, name)` | where x sits along a direction among all songs, 0 to 1 (the hexagon) |
| `music.noteSentence(coin, by)`, `music.sentences` | sentences visitors used, with their names and times (saved in visitors.json) |
| `await music.echoes(x, count)` | what earlier visitors said that means much the same as x: `[{ text, by, time, similarity, song, kept }]`, closest first; `kept` are the songs they kept from it |

Song search (`suggest`, `details`) uses Deezer (free, no key, about 10 searches a second, through JSONP) with iTunes as the fallback (`search: 'itunes'` to use only iTunes). Deezer's preview links expire after a while; `details(song, callback, { fresh: true })` looks one up again, and the preview player does that by itself when a link has run out.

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
  listening: null,     // data/listening.json (what people play together)
  listeningShare: null, sentenceShare: 0,
  popularity: 0.8,     // how much popularity breaks near ties among close songs (0: not at all)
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
