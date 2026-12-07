# Song data

Two song lists, with the same columns:

- `data/songs.csv`: the team's own picks. Edit it by hand (or export it from Google Sheets).
- `data/catalog.csv`: about 2,700 well-known Korean songs, made and labelled by the scripts below, so the map has enough songs for neighbourhoods to form. When a song is in both, songs.csv wins.

| Column | |
| --- | --- |
| `title` | required |
| `artist` | |
| `genre` | one of 댄스/POP, 발라드, 힙합/R&B, 밴드/록, 인디/포크 (several: separate with commas) |
| `tags` | mood or situation, e.g. `#청량 #여름` (separate with `#` or commas) |
| `description` | one or two sentences on how the song feels and when to listen. The engine reads this most, so write it the way a visitor would. |
| `energy` | 0 (calm) to 1 (intense), optional |
| `valence` | 0 (sad) to 1 (bright), optional |
| `year` | release year, optional |
| `youtube` | a link, optional |
| `cover`, `preview` | album cover and 30-second preview (iTunes) |
| `itunes`, `itunes_name`, `alt_name` | the song on iTunes, and other names for it, so a search for `Through the Night` finds 밤편지 |
| `by` | who picked it (`wikidata` and `ai-list` in catalog.csv) |

The 32 rows of songs.csv marked `by = sample` are placeholders. Replace them with the team's list.

From Google Sheets: use the same column names in row 1, then File → Download → CSV, and save the file as `data/songs.csv`.

## The song data page

Everything below is done with buttons on `tools/index.html`: open the machine with Live Server and go to its address with `/tools/` at the end, in Chrome or Edge.

1. **Choose data folder**: pick the repo's `data` folder once, and the page saves files straight into it. (Without it, files download and you move them into `data/`.)
2. **Visitors**: *Add them to visitors.json* copies the visitors this computer's machine has kept into `data/visitors.json`. *Forget them on this computer* clears them (after asking).
3. **Label songs with AI**: paste an OpenAI key and press *Label empty songs*. It fills any empty genre, tags, description, energy and valence in songs.csv and catalog.csv with gpt-5.4-mini (150 songs per request, about 4 cents per 100 songs), never overwrites what is there, and lists the songs the AI does not know so you can describe them yourself. The key stays in that browser (only if you tick *remember*) and is never saved in the repo.
4. **Rebuild the map**: reads every song with the language model and saves `index.json` (about a minute and a half for 2,700 songs).
5. Commit the changed files in `data/` (GitHub Desktop, VS Code, or github.com → Add file → Upload files).

You don't have to rebuild the map for a few new songs: the machine reads new and changed songs itself when it starts, at about 20 ms a song. Covers and previews for songs without them are looked up on iTunes by the machine when a song is shown.

Scripts, optional: `tools/label_songs.py` does the same labelling from the terminal and can fill covers and previews in bulk; `tools/make_catalog.py` made catalog.csv. Both need Python 3 and an OpenAI key in `secrets.env` next to the repo folder.

The AI does not know every song well, especially smaller indie songs. Read the descriptions of the songs you care about and fix the wrong ones.

## How catalog.csv was made (2026-12-07)

`python3 tools/make_catalog.py --wikidata wikidata_songs.json` merged two sources and removed duplicates:

- Wikidata: Korean songs and singles found in at least two Wikipedia languages, with Korean and English titles.
- gpt-5.4-mini lists: each year's big hits from 1990 to 2025, and the best-known songs of each genre. `--more` added extra indie, folk, band, hip-hop and R&B lists for balance.

Then `label_songs.py --csv data/catalog.csv --itunes 0` labelled them (2,673 songs kept, 628 dropped as unknown). Everything together cost about $1.25.

`data/visitors.json` is written by the machine (`music.download()`), not by hand.
