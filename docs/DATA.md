# Song data

`data/songs.csv` holds every song, one row each: about 2,700 well-known Korean songs (so the map has enough songs for neighbourhoods to form), about 6,400 international songs, and the team's own picks. Keep the first row (the column names) as it is.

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
| `cover`, `preview` | album cover and 30-second preview (iTunes); the machine looks them up when empty |
| `itunes`, `itunes_name`, `alt_name` | the song on iTunes, and other names for it, so a search for `Through the Night` finds 밤편지 |
| `by` | who added it: a team member's name, or `wikidata`, `ai-list` or `starter` for the songs that came with the machine |

To add the team's picks, add rows with your name under `by`. Leave the labels empty if you like: the song data page fills them in. A song that is already there only needs its description or tags improved.

## The song data page

Everything below is done with buttons on `tools/index.html`: open the machine with Live Server and go to its address with `/tools/` at the end, in Chrome or Edge.

1. **Choose data folder**: pick the repo's `data` folder once, and the page saves files straight into it. (Without it, files download and you move them into `data/`.)
2. **Visitors**: *Add them to visitors.json* copies the visitors this computer's machine has kept into `data/visitors.json`. *Forget them on this computer* clears them (after asking).
3. **Label songs with AI**: paste an OpenAI key and press *Label empty songs*. It fills any empty genre, tags, description, energy and valence with gpt-5.4-mini (150 songs per request, about 4 cents per 100 songs), never overwrites what is there, and lists the songs the AI does not know so you can describe them yourself. The key stays in that browser (only if you tick *remember*) and is never saved in the repo.
4. **Rebuild the map**: reads every song with the language model and saves `index.json` (about a minute and a half for 2,700 songs).
5. Commit the changed files in `data/` (GitHub Desktop, VS Code, or github.com → Add file → Upload files).

You don't have to rebuild the map for a few new songs: the machine reads new and changed songs itself when it starts, at about 20 ms a song.

The AI does not know every song well, especially smaller indie songs. Read the descriptions of the songs you care about and fix the wrong ones.

`data/visitors.json` is written by the song data page, not by hand.

## Adding many songs at once (optional)

`python3 tools/make_catalog.py` asks gpt-5.4-mini for lists of hits (each year from 1990 to 2025, and the best-known songs of each genre), skips songs already in songs.csv, labels the new ones and adds only those the model knows. It never changes existing rows. Your own list request works too: `--ask "한국 크리스마스 노래 50곡"`. A CSV of titles and artists (`title,artist` or `제목,가수`) works with `--file`: the model labels the songs it knows and leaves out the rest. Check with `--dry-run` first: lists can bring in songs that are not Korean. It needs Python 3 and an OpenAI key in `secrets.env` next to the repo folder (`OPENAI_API_KEY=sk-...`). Then press *Rebuild map*.

The first 2,700 songs (2026-12-07) came from Wikidata (Korean songs and singles found in at least two Wikipedia languages) and gpt-5.4-mini lists, labelled the same way; 628 songs the model did not know were left out. It cost about $1.25.

6,425 international songs (2026-12-09) came from `data/international-tracks-20000.csv` (20,000 tracks from MusicBrainz, with their sources in `international-tracks-sources.csv`): `python3 tools/make_catalog.py --file data/international-tracks-20000.csv --by musicbrainz`. Version notes such as (live) or - Remastered were dropped from titles, and the 13,323 tracks the model did not know were left out. It cost about $4.30.
