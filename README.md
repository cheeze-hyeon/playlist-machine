# PLAYLIST MACHINE (플리 자판기)

A visitor puts in a song they love and a sentence about it. The song joins a map of everyone's songs, and the machine hands back a song for them to hear. Built with p5.js for the 12.18 exhibition.

## Run it

Open the folder in VS Code and start **Live Server** on `index.html` (right-click → Open with Live Server). Opening `index.html` directly does not work, because the browser then blocks `data/songs.csv`.

The machine knows about 2,700 Korean songs and is ready about a second after it opens. The language model that reads visitors' sentences is downloaded the first time (about 120 MB); after that the browser keeps it. On the exhibition computer, open the page once beforehand in the same browser.

The demo costs nothing to run: the model runs in the browser, and song search (iTunes) needs no key.

## Who works where

Each person owns different files, so pulls rarely clash.

| Part | Files |
| --- | --- |
| Engine: songs, search, recommendations, the map | `engine/engine.js` |
| Screen flow (states 0–5 from the storyboard) | `sketch.js` |
| Screens | `screens/*.js`, `style.css`, `assets/` |
| Song data | `data/songs.csv`, `data/catalog.csv`, `tools/` |

The screens use the engine only through `music`, and its functions are listed in [docs/ENGINE.md](docs/ENGINE.md). If you need something the engine does not do, ask its owner rather than editing `engine.js`. The song columns are in [docs/DATA.md](docs/DATA.md).

The screens in `screens/` are plain placeholders that already run the whole flow. Replace their drawing with the real design one screen at a time.

## Files

```
index.html            loads everything
sketch.js             which screen is showing; mouse and keys
screens/machine.js    #1 machine, #2 input panel with song suggestions
screens/map.js        #3 flying to the map, #4 map, #5 song details
screens/result.js     #6 ready to draw, #7 today's song
engine/engine.js      the music engine
data/songs.csv        the team's own songs
data/catalog.csv      about 2,700 well-known Korean songs, labelled by AI
data/index.json       every song read and placed on the map ahead of time
data/visitors.json    visitors' songs saved from the exhibition computer
tools/index.html      the song data page: visitors, AI labels, rebuilding the map
tools/*.py            scripts that made catalog.csv (not needed day to day)
libraries/p5.min.js   p5.js 1.10
```

## Git

1. `git pull` before you start.
2. Change your own files.
3. Commit small, one change at a time, with a short English message: `Add genre buttons to input panel`.
4. `git pull` again, then `git push`.
5. Never commit keys or passwords. Keep large audio and video out of git; songs play from their preview links.

## On the day

Nothing needs to be run. Open the machine with Live Server; visitors' songs are read and placed as they come in, and kept in that browser.

At the end of the day, open the song data page (the machine's address with `/tools/` at the end) in the same browser and press **Add them to visitors.json**, then commit `data/visitors.json`. The same page labels new songs with AI and rebuilds the map, all with buttons; see [docs/DATA.md](docs/DATA.md).
