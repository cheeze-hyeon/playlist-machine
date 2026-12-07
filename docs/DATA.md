# Song data

`data/songs.csv` has one row per song. Keep the first row (the column names) as it is.

| Column | |
| --- | --- |
| `title` | required |
| `artist` | |
| `genre` | one of 댄스/POP, 발라드, 힙합/R&B, 밴드/록, 인디/포크 (several: separate with commas) |
| `tags` | mood or situation, e.g. `#청량 #여름` (separate with `#` or commas) |
| `description` | one or two sentences on how the song feels and when to listen. The engine reads this most, so write it the way a visitor would. |
| `energy` | 0 (calm) to 1 (intense), optional |
| `valence` | 0 (sad) to 1 (bright), optional |
| `youtube` | a link, optional |
| `cover`, `preview` | album cover and 30-second preview, filled by the script |
| `itunes`, `itunes_name` | the song on iTunes, filled by the script |
| `by` | who picked it |

The 32 rows marked `by = sample` are placeholders. Replace them with the team's list.

From Google Sheets: use the same column names in row 1, then File → Download → CSV, and save the file as `data/songs.csv`.

## Filling it in

```
python3 tools/label_songs.py
```

1. **iTunes (free).** It finds each song's cover and preview.
2. **OpenAI (gpt-5.4-mini).** It fills any empty genre, tags, description, energy and valence, and checks that each iTunes match is the right song. About 100 songs cost a few cents.

It never overwrites what is already there (`--overwrite` does). `--no-ai` runs step 1 only, and `--dry-run` shows the result without saving. The key goes in `secrets.env` next to the repo folder (`OPENAI_API_KEY=sk-...`), never inside the repo.

The AI does not know every song well, especially smaller indie songs. Read its descriptions and fix the ones that are wrong.

`data/visitors.json` is written by the machine (`music.download()`), not by hand.
