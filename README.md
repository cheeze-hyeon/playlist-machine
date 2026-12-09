# PLAYLIST MACHINE (플리 자판기)

A visitor puts in a song they love and a sentence about it. The song joins a map of everyone's songs, and the machine hands back a song for them to hear. Built with p5.js for the 12.18 exhibition.

## Run it

Open the folder in VS Code and start **Live Server** on `index.html` (right-click → Open with Live Server). Opening `index.html` directly does not work, because the browser then blocks `data/songs.csv`.

The machine knows about 9,100 songs (2,700 Korean, 6,400 international) and is ready about a second after it opens. The language model that reads visitors' sentences is downloaded the first time (about 120 MB); after that the browser keeps it. On the exhibition computer, open the page once beforehand in the same browser.

The demo costs nothing to run: the model runs in the browser, and song search (iTunes) needs no key.

## Who works where

Each person owns different files, so pulls rarely clash.

| Part | Files |
| --- | --- |
| Engine: songs, search, recommendations, the map | `engine/engine.js` |
| Screen flow (states 0–5 from the storyboard) | `sketch.js` |
| Screens | `screens/*.js`, `style.css`, `assets/` |
| Song data | `data/songs.csv`, `tools/` |

The screens use the engine only through `music`, and its functions are listed in [docs/ENGINE.md](docs/ENGINE.md). If you need something the engine does not do, ask its owner rather than editing `engine.js`. The song columns are in [docs/DATA.md](docs/DATA.md).

The screens follow the storyboard (#1–#7) in the designer's hand-drawn pastel style. The pictures are in `assets/ui/` (see its README); the shared look (colours, fonts, pill buttons, icons, the song card, the preview player) is in `screens/ui.js`, so a change there changes every screen.

## How the engine works

**Input.** A song is read from its words: its `description` in songs.csv, the sentences visitors wrote about it, and its `tags`. (A song with no description or comments is read from its title and genre.) A visitor gives a title, a genre and a sentence or two; the sentence is what places their song. `energy` and `valence` in songs.csv are added as numbers when they are there.

**Embedding.** The words go through multilingual-e5-small, a small multilingual sentence-embedding model (Xenova's 8-bit ONNX version, run in the browser by transformers.js 4.3.2, about 120 MB):

1. the text gets the prefix `query: ` that e5 models expect;
2. the model's token vectors are averaged (mean pooling) and scaled to length 1: 384 numbers;
3. the average vector of all songs is subtracted and the result scaled to length 1 again. Without this, every pair of songs looks alike (cosine 0.7–0.9) and a few songs come out as the best match for everything;
4. energy, valence, acoustic and tempo are appended, each mapped to −1…1 and weighted 0.175 (0 when missing), and the whole is scaled to length 1: 388 numbers, `song.vec`.

The model was picked in a small hand test of Korean mood sentences: it put 9 of 17 expected songs in the top four, against 5 for paraphrase-multilingual-MiniLM. Adding tags to the text raised a larger test to 16 of 25.

**Similarity.** Two songs are as similar as the cosine of their vectors (their dot product, as both have length 1): 1 is the same direction, 0 unrelated. A song is compared with every other song, which takes about 10 ms for 9,100.

**Recommendations.** For a song, the engine takes its similarity *s* to every other song and turns it into a score

    score = exp((s − s_best) / T),   T = 0.02 + 0.2 × serendipity

then multiplies the score by 1 + 2 × serendipity when the two songs share no genre, and by 0.4 when they have the same artist. With serendipity 0 this is plain nearest-neighbour search: the closest songs by cosine. The default serendipity is 0.3.

- `recommend()` returns the highest scores, best first.
- `pick()` (오늘의 곡 뽑기) draws one song from the top 3 + 20 × serendipity (9 at the default), each with a chance in proportion to its score, and never the same song twice in one visit.
- `search('비 오는 날 듣기 좋은 노래')` does the same for any sentence.
- The reason shown with each song: the tags the two share; otherwise 분위기가 가장 비슷한 곡 when the similarity is within 0.05 of the best, 비슷한 분위기의 곡 when it is at least half the best, and 다른 장르에서 골라 봤어요 when they share no genre.

**The map.** The map is 3D. Its axes are the three directions in which the songs' vectors differ most (principal components). With the current songs they turned out to be energy (correlation 0.81), brightness (0.70) and band against stage pop, so each end is labelled with its typical tags and, for the first two, 잔잔한 / 신나는 and 어두운 / 밝은. Each song starts at its place on those axes; then it is pulled toward its 6 most similar songs and pushed away from songs closer than 150 units, while a weak pull keeps it near its place (`axisPull`). 300 steps of this settle the map, so neighbours are similar songs and the directions still mean something. A visitor's new song lands near its 4 most similar songs and settles there; the rest of the map does not move.

**The playlist.** On the map, the playlist starts at the visitor's song. 다음 곡 moves to the closest song not yet visited (`recommend` with serendipity 0); tapping a dot moves there too. The bar under the map says why (shared tags, how close it is among all songs, energy and brightness of both songs), and the map draws the path.

**Done ahead of time.** Reading 2,700 songs and laying out the map takes about a minute and a half, so *Rebuild map* on `tools/index.html` saves it as `data/index.json`: each song's vector (one byte per number), place and most similar songs, and the average vector. The machine loads that in about a second and runs the model only on what is new: visitors' sentences, and songs added or changed since the map was built.

**Output.** The screens get song objects (title, artist, tags, description, cover, preview…), recommendations with similarity, score and reason, and the map, drawn by `drawMap()`. All functions are in [docs/ENGINE.md](docs/ENGINE.md).

**Without internet.** The model is downloaded the first time, and covers, previews and song suggestions come from iTunes, so the machine needs internet. If the model cannot load, the songs in index.json still work, but a visitor's sentence cannot be read, so their song lands at random and the draw is random too.

## Files

```
index.html            loads everything
sketch.js             which screen is showing; mouse and keys
screens/ui.js         the shared look: pictures, colours, fonts (Jua, Gowun Dodum), buttons, song card, player
screens/machine.js    #1 machine (노래 넣기, 지도 보기, albums to take out and play), #2 input panel with song suggestions
screens/map.js        #3 flying to the map, #4 the 3D map with the playlist bar and axis labels
screens/result.js     #6 ready to draw, #6-A the album drops out, #7 today's song
assets/ui/            the hand-drawn pictures
engine/engine.js      the music engine
data/songs.csv        every song: about 2,700 well-known Korean songs, 6,400 international ones and the team's picks
data/index.json       every song read and placed on the map ahead of time
data/visitors.json    visitors' songs saved from the exhibition computer
data/international-*  the 20,000 international tracks (MusicBrainz) the international songs were picked from
tools/index.html      the song data page: visitors, AI labels, rebuilding the map
tools/make_catalog.py adds more songs with AI (optional, needs Python)
libraries/p5.min.js   p5.js 1.10
```

## Git

1. `git pull` before you start.
2. Change your own files.
3. Commit small, one change at a time, with a short English message: `Add genre buttons to input panel`.
4. `git pull` again, then `git push`.
5. Never commit keys or passwords. Keep large audio and video out of git; songs play from their preview links.
