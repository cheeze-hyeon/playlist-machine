// engine.js: the music engine for PLAYLIST MACHINE.
//
// The rest of the app talks to it only through the MusicEngine API (docs/ENGINE.md),
// so this file can change inside without breaking the screens. It adds one global: MusicEngine.
//
// How it works
//   Every song becomes a vector (a list of numbers) made from its words: description,
//   visitors' comments and tags. A small multilingual language model (multilingual-e5-small,
//   about 120 MB, cached by the browser) does this, so a visitor's sentence is placed in real
//   time (20-30 ms). The average song vector is subtracted so that songs differ more clearly.
//   Number columns in songs.csv (energy, valence, acoustic, tempo) are added on when present.
//   Similar songs have vectors that point the same way (cosine similarity).
//   recommend() ranks songs by similarity; serendipity widens the draw and favours other genres.
//   The map is 3D, from the same vectors: each song starts at its place along the three main
//   directions of all the vectors (principal components: with the current songs energy, brightness,
//   and pop against band), then is pulled toward its most similar songs. `axes` says which tags sit
//   at each end of the three directions.
//   Until the model has loaded, or with no internet, a simple word matcher stands in.
//   suggest() finds songs while someone types, in the machine and online (iTunes Search, no key).

(function () {
  'use strict';

  const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  const DEFAULTS = {
    model: 'Xenova/multilingual-e5-small',   // false: never download, use the word matcher
    stats: ['energy', 'valence', 'acoustic', 'tempo'],      // number columns used when present
    statsWeight: 0.35,     // how much those numbers count next to the words
    listening: null,       // data/listening.json: what people play together (Spotify's Million Playlist Dataset,
                           // word2vec over playlists), one vector per song, and a bridge from words to it
    listeningShare: null,  // how much it counts in a song's similarity (0 to 1; default: the file's own share)
    popularity: 0.8,       // how much a song's popularity (songs.csv 'popularity', 0-100) helps it among close
                           // songs: a tie-breaker, so a well-known song wins over an obscure one as near
    sentenceShare: 0,      // the same for sentences: they are matched by meaning (a guessed listening vector for
                           // a sentence pulled Korean sentences toward unrelated Western songs)
    genres: ['댄스/POP', '발라드', '힙합/R&B', '밴드/록', '인디/포크'],   // order around the map and of colors;
                           // other genres in the data follow
    colors: ['#9b8cf2', '#5fbf8f', '#f28fb3', '#f2b84b', '#6fb2f2', '#c08cf2', '#f29a6f'],
    lines: 3,              // lines drawn from each song to its closest songs (0: none)
    mapSize: 700,          // the map's spread along each axis, in map units
    axisPull: 0.005,       // how strongly songs keep to their place on the axes (against similar songs' pull)
    float: true,           // songs drift gently on the map
    visitors: null,        // earlier visitors to show, as saved by download() (data/visitors.json)
    online: true,          // suggest() also searches iTunes
    search: 'deezer',      // where suggest() and details() look songs up: 'deezer' (free, no key, about 10 searches
                           // a second) with iTunes as the fallback, or 'itunes' (about 20 a minute)
    country: 'US',         // iTunes store to search; the US store has most Korean songs
    genreMap: {            // iTunes genre -> our genre, for suggestions; K-Pop is left to the visitor
      'Pop': '댄스/POP', 'Dance': '댄스/POP', 'Electronic': '댄스/POP',
      'Hip-Hop/Rap': '힙합/R&B', 'R&B/Soul': '힙합/R&B',
      'Rock': '밴드/록', 'Alternative': '밴드/록', 'Hard Rock': '밴드/록', 'Metal': '밴드/록', 'Punk': '밴드/록',
      'Singer/Songwriter': '인디/포크', 'Folk': '인디/포크', 'Indie Pop': '인디/포크', 'Acoustic': '인디/포크',
      'Ballad': '발라드',
    },
    storageKey: 'playlist-machine',
  };
  const SPRINGS = 6;       // on the map, each song is pulled toward this many similar songs
  const REACH = 150;       // songs further apart than this do not push each other
  const STEP = 0.6;        // how far the 더 신나게 / 더 잔잔하게 / 기분 반전 buttons step (a unit vector plus STEP x the direction)
  const WORD_DIM = 512;

  class MusicEngine {
    constructor(data, options = {}) {
      this.options = { ...DEFAULTS, ...options };
      this.ready = false;
      this.status = 'starting';
      this.view = { x: 0, y: 0, z: 0, zoom: 1, yaw: -0.55, pitch: 0.3 };
      this._rows = rowsOf(data);
      this._model = null;
      this._listen = readListening(this.options.listening);
      this._goal = null;
      this._area = null;
      this._fitted = false;
      this._picked = new Set();
      this._lastLink = null;
      this._waiting = [];
      this._suggestTicket = 0;
      this._build();
      this._whenReady = this._start();
    }

    // ---------- loading ----------

    onReady(callback) {
      if (this.ready) callback(this);
      else this._waiting.push(callback);
    }

    // Songs from songs.csv, then earlier visitors (data/visitors.json), then this browser's visitors.
    _build() {
      this.songs = [];
      this._byId = new Map();
      for (const row of this._rows) this._merge(row, false);
      const archive = this.options.visitors || {};
      this._local = this._load();
      this._entries = dedupe([...(archive.entries || []), ...this._local.entries], e => e.time + '|' + e.title);
      for (const entry of this._entries) this._merge(entry, true);
      this.links = dedupe([...(archive.links || []), ...this._local.links], l => l.time + '|' + l.from)
        .filter(l => this._byId.has(l.from) && this._byId.has(l.to));
      this.playlists = dedupe([...(archive.playlists || []), ...this._local.playlists], p => p.time + '|' + p.songs.length)
        .sort((a, b) => a.time - b.time);
      this.sentences = dedupe([...(archive.sentences || []), ...this._local.sentences], e => e.time + '|' + e.text);
      this._findGenres();
    }

    // With data/index.json (the Rebuild map button on tools/index.html) the songs, their places and neighbours
    // are there at once and the model only reads what is new (visitors). Without it, every song is
    // read and the map laid out here, which is fine for a few hundred songs.
    async _start() {
      const indexed = this._useIndex(this.options.index);
      if (!indexed) {   // the word matcher first, so the map shows at once
        this._setVectors(this.songs, this.songs.map(s => wordVector(songText(s))), true);
        this.layout();
      }
      if (this.options.model) await this._loadModel();
      const todo = indexed ? this.songs.filter(s => !s.indexed) : this.songs;
      if (this._model && todo.length) {
        try {
          this._setVectors(todo, await this._embed(todo.map(songText)), !indexed);
          if (indexed) todo.forEach(s => this._meet(s, !s.placed));
          else this.layout();
        } catch (err) {
          console.warn('MusicEngine: the language model failed, using simple word matching.', err);
          this._model = null;
        }
      }
      for (const s of this.songs) {   // offline with an index: new songs wait in the middle
        if (!s.vec && !s.placed) Object.assign(s, { x: 0, y: 0, z: 0, _t: [0, 0, 0], placed: true });
      }
      this.ready = true;
      this.status = this._model ? 'ready' : 'ready (simple word matching)';
      this._waiting.forEach(f => f(this));
      this._waiting = [];
    }

    async _loadModel() {
      try {
        this.status = 'loading language model';
        const lib = await import(LIBRARY);
        lib.env.allowLocalModels = false;
        this._model = await lib.pipeline('feature-extraction', this.options.model, {
          dtype: 'q8',
          progress_callback: e => {
            if (e.status === 'progress' && /\.onnx$/.test(e.file || '')) {
              this.status = `loading language model ${Math.round(e.progress)}%`;
            }
          },
        });
      } catch (err) {
        console.warn('MusicEngine: could not load the language model, using simple word matching.', err);
        this._model = null;
      }
    }

    // Turns texts into unit vectors with the model; remembers them in the browser.
    async _embed(texts) {
      const prefix = /e5/i.test(this.options.model) ? 'query: ' : '';   // e5 models expect this
      texts = texts.map(t => prefix + t);
      const store = `${this.options.storageKey}:vectors:${this.options.model}`;
      let cache = {};
      try { cache = JSON.parse(localStorage.getItem(store)) || {}; } catch (e) { /* none yet */ }
      const out = texts.map(t => (cache[textKey(t)] ? decode(cache[textKey(t)]) : null));
      const todo = texts.map((t, i) => i).filter(i => !out[i]);
      for (let k = 0; k < todo.length; k += 16) {
        const batch = todo.slice(k, k + 16);
        if (todo.length > 16) this.status = `reading songs ${k}/${todo.length}`;
        const result = await this._model(batch.map(i => texts[i]), { pooling: 'mean', normalize: true });
        const rows = result.tolist();
        batch.forEach((i, j) => {
          out[i] = Float32Array.from(rows[j]);
          cache[textKey(texts[i])] = encode(out[i]);
        });
      }
      if (todo.length) {
        try { localStorage.setItem(store, JSON.stringify(cache)); } catch (e) { /* storage full: fine */ }
      }
      return out;
    }

    _textVectors(texts) {
      return this._model ? this._embed(texts) : Promise.resolve(texts.map(wordVector));
    }

    // song.tvec = the text vector minus the average song, length 1.
    // recenter: work out the average again (when every song is read at once).
    _setVectors(list, textVectors, recenter = false) {
      if (!list.length) return;
      if (recenter) this._mean = average(textVectors);
      list.forEach((song, i) => {
        song.tvec = this._centered(textVectors[i]);
        this._finish(song);
      });
    }

    _centered(v) {
      const mean = this._mean && this._mean.length === v.length ? this._mean : null;
      return unit(Float32Array.from(v, (x, j) => x - (mean ? mean[j] : 0)));
    }

    // song.vec = song.tvec with the number columns added on, length 1
    // With listening vectors, song.vec = (the above, scaled) followed by (the song's listening vector, scaled):
    // similarity is then (1 - share) x the words' similarity + share x the listening similarity.
    _finish(song) {
      this._finishWords(song);
      const L = this._listen;
      if (!L) return;
      const known = !song.sentence && L.byId.get(song.id);
      // how much the listening part counts: by how much is known (song in the playlists 't', artist only 'a',
      // guessed 'n'), and less for Korean songs ('k…': in American playlists they mostly sit together whatever they
      // sound like), unless listeningShare says one share for all
      const lv = (langOf(song) === 'ko' ? 'k' : '') + (known ? L.level.get(song.id) : 'n');
      const share = song.sentence ? this.options.sentenceShare
        : this.options.listeningShare ?? (L.shares ? L.shares[lv] ?? L.shares[lv.slice(-1)] ?? L.share : L.share);
      const m = known || (share ? this._guessListening(song) : new Float32Array(L.dim));
      const a = Math.sqrt(1 - share), b = Math.sqrt(share), words = song.vec, out = new Float32Array(words.length + m.length);
      for (let j = 0; j < words.length; j++) out[j] = a * words[j];
      for (let j = 0; j < m.length; j++) out[words.length + j] = b * m[j];
      song.vec = out;
      song.lvec = m;
      song.listening = known ? 'known' : 'guessed';
    }

    // A listening vector for a song that has none (a visitor's new song): the average of its closest songs by
    // words, among songs in the same language (Korean or not), so a Korean song is not pulled toward Western
    // songs that merely share its theme. The bridge stands in while too few songs are ready.
    _guessListening(song) {
      const L = this._listen, lang = langOf(song);
      const pool = this.songs.filter(o => o !== song && o.lvec && o.tvec && langOf(o) === lang);
      if (pool.length < 50) return unit(bridge(L, song.tvec));
      const scored = pool.map(o => ({ o, d: dot(song.tvec, o.tvec) })).sort((x, y) => y.d - x.d).slice(0, 15);
      const out = new Float32Array(L.dim);
      for (const { o, d } of scored) { const w = Math.max(d, 0) + 1e-6; for (let j = 0; j < L.dim; j++) out[j] += w * o.lvec[j]; }
      return unit(out);
    }

    _finishWords(song) {
      const v = song.tvec, names = this.options.stats, w = this.options.statsWeight / Math.sqrt(names.length || 1);
      const out = new Float32Array(v.length + names.length);
      out.set(v);
      names.forEach((name, j) => {
        const x = song.stats[name];
        out[v.length + j] = x === undefined ? 0 : (x - 0.5) * 2 * w;
      });
      song.vec = unit(out);
    }

    // Vectors, places and neighbours from data/index.json, for songs whose words have not changed.
    _useIndex(index) {
      if (!index || !Array.isArray(index.songs) || index.model !== (this.options.model || 'words')) return false;
      this._mean = decodeF32(index.mean);
      const at = index.songs.map(e => this._byId.get(e.id) || null);
      index.songs.forEach((e, i) => {
        const s = at[i];
        if (!s) return;
        s.x = e.x;
        s.y = e.y;
        s.z = e.z || 0;
        s.placed = true;
        if (e.h !== textKey(songText(s))) return;   // its words changed since: read it again
        s.tvec = unit(decodeQ8(e.v, e.s));
        s.indexed = true;
        this._finish(s);
      });
      index.songs.forEach((e, i) => {
        const s = at[i];
        if (s && s.indexed) {
          s.near = e.n.map(j => at[j]).filter(o => o && o.indexed).map(o => ({ song: o, similarity: dot(s.vec, o.vec) }));
        }
      });
      const indexed = at.some(s => s && s.indexed);
      if (indexed && index.axes) {   // the axes the map was built on, for placing new songs
        this._frame = { w: index.axes.w.map(decodeF32), c: index.axes.c };
        for (const s of this.songs) if (s.vec) this._target(s);
        this._describeAxes();
      } else if (indexed) this._arrange();   // a flat index from before the 3D map: lay it out again here
      this._fitted = false;
      return indexed;
    }

    // What the Rebuild map button on tools/index.html saves as data/index.json.
    exportIndex() {
      const list = this.songs.filter(s => s.tvec), at = new Map(list.map((s, i) => [s, i]));
      const round = x => Math.round(x * 10) / 10;
      return {
        version: 1, model: this.options.model || 'words', built: new Date().toISOString(),
        mean: encode(this._mean), axes: this._frame && { w: this._frame.w.map(encode), c: this._frame.c },
        songs: list.map(s => {
          const q = quantize(s.tvec);
          return {
            id: s.id, h: textKey(songText(s)), x: round(s.x), y: round(s.y), z: round(s.z), s: q.scale, v: q.data,
            n: s.near.map(n => at.get(n.song)).filter(i => i !== undefined),
          };
        }),
      };
    }

    // ---------- adding music ----------

    // entry: { title, artist, genre, tags, comment, by } and, from a suggestion, { cover, preview, itunes }.
    // genre and tags: a string or a list. You can pass a suggestion from suggest() with a comment added.
    // Resolves to the song (an existing one when it is already in the machine).
    addSong(entry, callback) {
      const job = this._whenReady.then(async () => {
        const e = {
          title: clean(entry.title), artist: clean(entry.artist),
          genre: listOf(entry.genre ?? entry.genres), tags: listOf(entry.tags),
          comment: clean(entry.comment ?? entry.description), by: clean(entry.by), time: Date.now(),
        };
        for (const k of ['cover', 'preview', 'itunes', 'deezer', 'youtube']) if (clean(entry[k])) e[k] = clean(entry[k]);
        if (!e.title) throw new Error('addSong needs a title');
        const known = (entry.song && this._song(entry.song)) || this._byItunes(e.itunes, `${e.title} · ${e.artist}`)
          || this.findSong(e.title, e.artist);
        if (known) { e.title = known.title; e.artist = known.artist; }
        const song = this._merge(e, true);
        this._entries.push(e);
        this._local.entries.push(e);
        this._save();
        this._findGenres();
        this._setVectors([song], await this._textVectors([songText(song)]));
        this._meet(song, !known);
        this.newVisitor();
        return song;
      });
      if (callback) job.then(callback, err => console.error(err));
      return job;
    }

    _merge(row, visitor) {
      row = lowerKeys(row);
      const title = clean(row.title);
      if (!title) return null;
      const artist = clean(row.artist);
      let song = this.findSong(title, artist);
      if (!song) {
        song = {
          id: squash(title) + '|' + squash(artist), title, artist, genre: '', genres: [], tags: [],
          description: '', comments: [], stats: readStats(row, this.options.stats),
          youtube: '', cover: '', preview: '', itunes: '', itunes_name: '', alt_name: '', year: '', by: clean(row.by), visitor,
          popularity: Number.isFinite(parseFloat(row.popularity)) ? clamp(parseFloat(row.popularity) / 100, 0, 1) : null,
          language: clean(row.language),
          x: 0, y: 0, vec: null, near: [],
        };
        const r = rand(song.id);
        song._phase = [r() * 6.28, r() * 6.28];
        song._i = this.songs.length;
        this.songs.push(song);
        this._byId.set(song.id, song);
      }
      if (!song.artist && artist) song.artist = artist;
      for (const k of ['description', 'youtube', 'cover', 'preview', 'itunes', 'itunes_name', 'alt_name', 'year']) {
        if (!song[k]) song[k] = clean(row[k]);
      }
      song.genres = unique([...song.genres, ...listOf(row.genre ?? row.genres)]);
      song.genre = song.genres[0] || '';
      song.tags = unique([...song.tags, ...listOf(row.tags)]);
      const comment = clean(row.comment);
      if (comment) song.comments.push({ text: comment, by: clean(row.by), time: row.time || null });
      return song;
    }

    _findGenres() {
      const found = unique(this.songs.flatMap(s => s.genres));
      this.genres = this.options.genres ? unique([...this.options.genres, ...found]) : found;
    }

    // ---------- pulling music ----------

    getSong(id) {
      return this._byId.get(id) || null;
    }

    findSong(title, artist = '') {
      const t = squash(title), a = squash(artist);
      const same = this.songs.filter(s => squash(s.title) === t);
      const exact = same.find(s => squash(s.artist) === a);
      if (exact) return exact;
      return same.length === 1 && (!a || !same[0].artist) ? same[0] : null;
    }

    // filter: { genre, tag, visitor: true/false, withCover: true }
    getSongs(filter = {}) {
      const tag = clean(filter.tag).replace(/^#/, '');
      return this.songs.filter(s =>
        (!filter.genre || s.genres.includes(filter.genre)) &&
        (!tag || s.tags.includes(tag)) &&
        (filter.visitor === undefined || s.visitor === filter.visitor) &&
        (!filter.withCover || s.cover));
    }

    // Suggestions while someone types a title: songs already in the machine first, then songs found
    // online (iTunes Search: cover art and a 30-second preview, but often English titles).
    // callback(list) runs at once with the machine's songs, and again when the online results arrive.
    // Each item: { title, artist, genre, cover, preview, itunes, itunesGenre, song }; song is set when
    // it is already in the machine. Pass the item to addSong (with a comment) to add it.
    suggest(text, callback, options = {}) {
      const q = squash(text), count = options.count || 8;
      clearTimeout(this._suggestTimer);
      const ticket = ++this._suggestTicket;
      if (!q) return callback([]);
      const fromSong = s => ({
        title: s.title, artist: s.artist, genre: s.genre, cover: s.cover, preview: s.preview,
        itunes: s.itunes, itunesGenre: '', song: s,
      });
      const local = this.songs
        .filter(s => [s.title, s.artist + s.title, s.alt_name, s.itunes_name].some(x => squash(x).includes(q)))
        .sort((a, b) => squash(b.title).startsWith(q) - squash(a.title).startsWith(q))
        .slice(0, count).map(fromSong);
      callback(local);
      if (!this.options.online) return;
      this._suggestTimer = setTimeout(async () => {
        try {
          const results = await this._lookup(text, 15);
          if (ticket !== this._suggestTicket) return;   // they kept typing
          const list = [...local], seen = new Set(local.map(x => x.song.id));
          for (const r of results) {
            const known = this._byItunes(r.itunes, `${r.title} · ${r.artist}`) || this.findSong(r.title, r.artist);
            const key = known ? known.id : squash(r.title) + '|' + squash(r.artist);
            if (seen.has(key)) continue;
            seen.add(key);
            list.push(known ? fromSong(known) : { ...r, song: null });
          }
          callback(list.slice(0, count));
        } catch (err) { /* offline: the machine's own songs are all we have */ }
      }, options.wait ?? 250);
    }

    // A song in the machine by its iTunes id, or by its other 'title · artist' (itunes_name, alt_name)
    _byItunes(id, name) {
      const n = squash(name);
      return this.songs.find(s => (id && s.itunes === String(id)) ||
        (n && (squash(s.itunes_name) === n || squash(s.alt_name) === n))) || null;
    }

    _mapGenre(itunesGenre) {
      const g = this.options.genreMap[itunesGenre] || '';
      return this.genres.includes(g) ? g : '';
    }

    // A cover and 30-second preview for a song that has none yet (most of songs.csv): looked up
    // (Deezer, else iTunes) when the song is shown, and remembered in this browser. Resolves to the song.
    // Deezer's preview links expire after a while; they are looked up again then, or with { fresh: true }
    // (e.g. when a preview fails to play).
    details(song, callback, options = {}) {
      const s = this._song(song);
      const job = (async () => {
        if (!s) return s;
        const store = this.options.storageKey + ':details';
        let cache = {};
        try { cache = JSON.parse(localStorage.getItem(store)) || {}; } catch (e) { /* none yet */ }
        const old = cache[s.id];
        // looked up again: when asked, when the link has run out, and (every few hours) when none was found
        const stale = old && (options.fresh || expired(old.preview) || (!old.preview && Date.now() - (old.at || 0) > 3 * 3600e3));
        if (s.cover && s.preview && !stale && !expired(s.preview)) return s;
        if ((!old || stale) && this.options.online) {
          const r = await this._findPreview(s);
          cache[s.id] = r ? { cover: r.cover, preview: r.preview, itunes: r.itunes, deezer: r.deezer, itunes_name: `${r.title} · ${r.artist}`, at: Date.now() } : { at: Date.now() };
          try { localStorage.setItem(store, JSON.stringify(cache)); } catch (e) { /* storage full: fine */ }
        }
        const fresh = !old || stale;
        for (const [k, v] of Object.entries(cache[s.id] || {})) if (v && (!s[k] || (fresh && k === 'preview'))) s[k] = v;
        return s;
      })().catch(() => s);
      if (callback) job.then(callback);
      return job;
    }

    // The song online, with a preview if any store has one: Deezer with the names we have; else iTunes, which
    // knows Korean artists by their Korean names; else Deezer again with the names iTunes uses (ZICO, not 지코).
    async _findPreview(s) {
      const [altTitle, altArtist] = (s.alt_name || s.itunes_name || '').split(' · ');
      const names = [s.artist, altArtist].filter(Boolean).map(squash);
      const sameArtist = x => names.some(n => n && (squash(x.artist) === n || squash(x.artist).includes(n) || n.includes(squash(x.artist))));
      const titles = [s.title, altTitle].filter(Boolean).map(squash);
      const choose = list => list.find(x => x.preview && sameArtist(x)) || list.find(x => x.preview) || list[0] || null;
      // Deezer is trusted only for the same artist, or the same title in Korean (unique enough); else iTunes decides
      const trusted = list => list.find(x => x.preview && sameArtist(x))
        || list.find(x => x.preview && titles.includes(squash(x.title)) && /[가-힣]/.test(x.title)) || null;
      const safe = p => p.catch(() => []);
      let best = null;
      if (this.options.search === 'deezer') {
        const first = await safe(this._lookup(`${s.title} ${s.artist}`, 10, 'deezer'));
        best = trusted(first);
        if (best) return best;
        if (altTitle) {
          const r = trusted(await safe(this._lookup(`${altTitle} ${altArtist || ''}`, 10, 'deezer')));
          if (r) return r;
        }
      }
      const it = choose(await safe(this._lookup(`${s.title} ${s.artist}`, 10, 'itunes')));
      if (it && it.preview) return it;
      if (it && this.options.search === 'deezer') {
        const list = await safe(this._lookup(`${it.title} ${it.artist}`, 10, 'deezer'));
        const r = list.find(x => x.preview && squash(x.artist) === squash(it.artist)) || null;
        if (r) return { ...r, itunes: it.itunes };
      }
      return best || it;
    }

    // Songs found online for a search: [{ title, artist, genre, cover, preview, itunes, deezer, itunesGenre }].
    // source: 'deezer' or 'itunes'; by default the search option, with iTunes when Deezer cannot be reached.
    async _lookup(term, limit, source = null) {
      if (source === 'deezer' || (!source && this.options.search === 'deezer')) {
        try {
          const data = await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=${limit}`);
          if (data && Array.isArray(data.data)) {
            return data.data.filter(r => r.preview && !/karaoke|instrumental|inst\.|\bmr\b|piano ver|커버|cover\)/i.test(r.title)).map(r => ({
              title: r.title, artist: r.artist.name, genre: '', cover: r.album.cover_big || r.album.cover_medium || '',
              preview: r.preview, itunes: '', deezer: String(r.id), itunesGenre: '',
            }));
          }
        } catch (err) { /* Deezer unreachable: try iTunes */ }
        if (source === 'deezer') return [];
      }
      const data = await (await fetch(itunesUrl(term, this.options.country, limit))).json();
      return (data.results || []).filter(r => !/karaoke|instrumental/i.test(r.primaryGenreName)).map(r => ({
        title: r.trackName, artist: r.artistName, genre: this._mapGenre(r.primaryGenreName), cover: art(r.artworkUrl100),
        preview: r.previewUrl || '', itunes: String(r.trackId), deezer: '', itunesGenre: r.primaryGenreName || '',
      }));
    }

    randomSongs(count, filter = {}) {
      const list = this.getSongs(filter);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list.slice(0, count);
    }

    // ---------- recommending ----------

    // Best matches for a song, best first: [{ song, similarity, score, why, sharedTags, sameGenre }]
    // options: { count: 5, serendipity: 0.3, genre: null, exclude: [] }
    recommend(from, options = {}) {
      const src = this._song(from);
      return src ? this._rank(src, options) : [];
    }

    // How two songs relate, e.g. when going from one to the next:
    //   { similarity, rank, of, closeness, why, sharedTags, sameGenre, energy: [a, b], valence: [a, b] }
    // rank: b is a's rank-th closest song of `of`; closeness: the same as 0-1 (1: the closest of all).
    // energy and valence come from songs.csv, or, for songs without them (visitors'), from their closest songs.
    compare(a, b) {
      const s = this._song(a), o = this._song(b);
      if (!s || !o || !s.vec || !o.vec) return null;
      const similarity = dot(s.vec, o.vec);
      let closer = 0, best = -Infinity, of = 0;
      for (const x of this.songs) {
        if (x === s || !x.vec) continue;
        const d = dot(s.vec, x.vec);
        of++;
        if (d > similarity && x !== o) closer++;
        if (d > best) best = d;
      }
      return {
        similarity, rank: closer + 1, of, closeness: of > 1 ? 1 - closer / (of - 1) : 1,
        ...explain(s, o, similarity, best),
        energy: [this._stat(s, 'energy'), this._stat(o, 'energy')],
        valence: [this._stat(s, 'valence'), this._stat(o, 'valence')],
      };
    }

    // A song's popularity from 0 to 1 (0.5 when not known).
    _pop(s) {
      return s.popularity ?? 0.5;
    }

    _stat(s, name) {
      if (Number.isFinite(s.stats[name])) return s.stats[name];
      const known = (s.near || []).map(n => n.song.stats[name]).filter(Number.isFinite);
      return known.length ? known.reduce((t, x) => t + x, 0) / known.length : null;
    }

    // Draws one song at random among the good matches, never the same one twice in a visit.
    // Records a line on the map from `from` to the drawn song (options.record = false to skip).
    pick(from, options = {}) {
      const src = this._song(from);
      if (!src) return null;
      const serendipity = options.serendipity ?? 0.3;
      const pool = skip => this._rank(src, {
        ...options, count: 3 + Math.round(20 * serendipity), exclude: [...(options.exclude || []), ...skip],
      });
      let list = pool(this._picked);
      if (!list.length) { this._picked.clear(); list = pool([]); }
      if (!list.length) return null;
      let r = Math.random() * list.reduce((t, c) => t + c.score, 0);
      const choice = list.find(c => (r -= c.score) <= 0) || list[0];
      this._picked.add(choice.song.id);
      if (options.record !== false) this._record(src, choice.song);
      return choice;
    }

    // Songs that match a free sentence, e.g. '비 오는 날 듣기 좋은 노래'. Resolves to a list like recommend().
    async search(text, options = {}) {
      await this._whenReady;
      const probe = { id: '', title: '', artist: '', genre: '', genres: [], tags: [], stats: {} };
      [probe.tvec] = (await this._textVectors([clean(text)])).map(v => this._centered(v));
      this._finish(probe);
      return this._rank(probe, options);
    }

    newVisitor() {
      this._picked.clear();
      this._lastLink = null;
    }

    _rank(src, options) {
      const { count = 5, genre = null, exclude = [] } = options;
      const serendipity = clamp(options.serendipity ?? 0.3, 0, 1);
      const skip = new Set([...exclude].map(x => (typeof x === 'string' ? x : x.id)));
      const all = this.songs.filter(s => s !== src).map(s => ({ song: s, similarity: dot(src.vec, s.vec) }));
      const list = all.filter(c => !skip.has(c.song.id) && (!genre || c.song.genres.includes(genre)));
      if (!list.length) return [];
      const best = Math.max(...all.map(c => c.similarity));   // the closest song of all, drawn or not
      const spread = 0.02 + 0.2 * serendipity;
      for (const c of list) {
        c.score = Math.exp((c.similarity - best) / spread);
        if (src.genres.length && !c.song.genres.some(g => src.genres.includes(g))) c.score *= 1 + 2 * serendipity;
        if (src.artist && squash(c.song.artist) === squash(src.artist)) c.score *= 0.4;
        c.score *= Math.exp(this.options.popularity * (this._pop(c.song) - 0.5));
        Object.assign(c, explain(src, c.song, c.similarity, best));
      }
      return list.sort((a, b) => b.score - a.score).slice(0, count);
    }

    _record(from, to) {
      const link = { from: from.id, to: to.id, time: Date.now() };
      const again = this._lastLink && this._lastLink.from === link.from;   // drew again: replace the line
      for (const list of [this.links, this._local.links]) {
        const i = again ? list.indexOf(this._lastLink) : -1;
        if (i >= 0) list[i] = link;
        else list.push(link);
      }
      this._lastLink = link;
      this._save();
    }

    _song(x) {
      if (!x) return null;
      if (x.sentence && x.vec) return x;   // a sentence coin from describe()
      if (typeof x === 'string') return this.getSong(x) || this.findSong(x);
      return this._byId.get(x.id) === x ? x : null;
    }

    // ---------- the vending machine ----------

    // A sentence as a coin, e.g. '비 오는 날 혼자 걷고 싶은 노래': an object like a song (title = the sentence,
    // genre = the commonest among its closest songs) that vend(), compare(), recommend() and the views take.
    // Needs the language model: resolves to null without it.
    async describe(text) {
      await this._whenReady;
      const t = clean(text);
      if (!this._model || !t) return null;
      const coin = {
        id: 'sentence:' + t, title: t, artist: '', genre: '', genres: [], tags: [], stats: {}, comments: [],
        description: t, sentence: true, madeAt: Date.now(),
      };
      [coin.tvec] = (await this._embed([t])).map(v => this._centered(v));
      this._finish(coin);
      const scored = this.songs.filter(s => s.vec).map(s => ({ song: s, similarity: dot(coin.vec, s.vec) }));
      scored.sort((a, b) => b.similarity - a.similarity);
      coin.near = scored.slice(0, SPRINGS);
      const votes = new Map();
      for (const n of scored.slice(0, 20)) votes.set(n.song.genre, (votes.get(n.song.genre) || 0) + 1);
      coin.genre = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      coin.genres = coin.genre ? [coin.genre] : [];
      return coin;
    }

    // One song from the vending machine's buttons, relative to the coin (a song or a sentence coin):
    //   twin    the closest song                       like    a close song, other artists and genres favoured (like pick)
    //   jump    the closest song of another genre      up/down the closest song to a step toward more / less energy
    //   flip    a step toward the other brightness     hate    the furthest song of the same genre
    //   far     the furthest song of all               random  any song (to compare with)
    // Returns { song, mode, similarity, target, stat, sign, why, sharedTags, sameGenre } or null. target: the point
    // the up / down / flip buttons aimed at (a vector), stat: 'energy' or 'valence', sign: +1 more, -1 less.
    // options.exclude: songs not to give again.
    vend(from, mode, options = {}) {
      const src = this._song(from);
      if (!src || !src.vec) return null;
      const skip = new Set([...(options.exclude || [])].map(x => (typeof x === 'string' ? x : x.id)));
      const twinOf = s => squash(s.artist) === squash(src.artist) && dot(src.vec, s.vec) > 0.93;   // the same song again
      const pool = this.songs.filter(s => s.vec && s !== src && s.id !== src.id && !skip.has(s.id) && !twinOf(s));
      if (!pool.length) return null;
      const sim = s => dot(src.vec, s.vec);
      const most = (list, f) => {
        let best = null, top = -Infinity;
        for (const s of list) { const v = f(s); if (v > top) { top = v; best = s; } }
        return best;
      };
      const genres = src.genres.length ? src.genres : [this._guessGenre(src)].filter(Boolean);
      const inGenre = s => s.genres.some(g => genres.includes(g));
      let song = null, target = null, stat = null, sign = 0;
      if (mode === 'twin') song = most(pool, s => sim(s) + 0.025 * this.options.popularity * (this._pop(s) - 0.5));
      else if (mode === 'like') {
        const list = this._rank(src, { serendipity: 0.35, count: 12, exclude: [...skip] });
        let r = Math.random() * list.reduce((t, c) => t + c.score, 0);
        song = (list.find(c => (r -= c.score) <= 0) || list[0] || {}).song || null;
      } else if (mode === 'jump') song = most(pool.filter(s => s.genres.length && !inGenre(s)), sim);
      else if (mode === 'hate') song = most(pool.filter(inGenre), s => -sim(s)) || most(pool, s => -sim(s));
      else if (mode === 'far') song = most(pool, s => -sim(s));
      else if (mode === 'random') song = pool[Math.floor(Math.random() * pool.length)];
      else if (mode === 'up' || mode === 'down' || mode === 'flip') {
        stat = mode === 'flip' ? 'valence' : 'energy';
        const mine = this._stat(src, stat) ?? 0.5, d = this.direction(stat);
        sign = mode === 'up' ? 1 : mode === 'down' ? -1 : mine >= 0.5 ? -1 : 1;
        target = unit(Float32Array.from(src.vec, (x, j) => x + sign * STEP * d[j]));
        // songs really further that way: 0.15 more (less near the end of the scale), else any bit more
        const room = sign > 0 ? 1 - mine : mine, gap = Math.min(0.15, Math.max(0.05, room / 2));
        const by = s => { const v = this._stat(s, stat); return v == null ? -1 : sign * (v - mine); };
        const moved = pool.filter(s => by(s) >= gap - 1e-9);
        const some = moved.length ? moved : pool.filter(s => by(s) > 1e-9);
        song = most(some.length ? some : pool, s => dot(target, s.vec));
      }
      if (!song) return null;
      let best = -Infinity;
      for (const s of this.songs) if (s !== src && s.vec) best = Math.max(best, sim(s));
      const similarity = sim(song);
      return { song, mode, similarity, target, stat, sign, ...explain(src, song, similarity, best) };
    }

    // A whole playlist for `from` (a song or a sentence coin): songs close to it, no song twice, at most two by
    // one artist, spread out a little (each pick also pays for how close it is to the songs already picked, so
    // the list is not ten copies of one corner), then put in playing order: each song leads to the closest of
    // the rest. Returns _rank()-style items { song, mode: 'list', similarity, why, ... } in that order.
    // options: count (10), exclude (songs not to give), variety (0 to 1, 0.35), after (a song the order
    // continues from, e.g. the last song already in the visitor's playlist; default `from`).
    playlist(from, options = {}) {
      const src = this._song(from);
      if (!src || !src.vec) return [];
      const count = options.count ?? 10, variety = clamp(options.variety ?? 0.35, 0, 1);
      const skip = new Set([...(options.exclude || [])].map(x => (typeof x === 'string' ? x : x.id)));
      const pool = this._rank(src, { serendipity: 0.15, count: count * 8, exclude: [...skip] })
        .filter(c => c.song.vec && c.song.id !== src.id && !(src.artist && squash(c.song.artist) === squash(src.artist) && c.similarity > 0.93));
      const picked = [], perArtist = new Map(), titles = new Set();
      while (picked.length < count && pool.length) {
        let best = -1, top = -Infinity;
        pool.forEach((c, i) => {
          if ((perArtist.get(squash(c.song.artist)) || 0) >= 2 || titles.has(squash(c.song.title))) return;
          const crowd = picked.reduce((m, p) => Math.max(m, dot(p.song.vec, c.song.vec)), 0);
          const v = c.similarity - variety * crowd + 0.05 * this.options.popularity * (this._pop(c.song) - 0.5);
          if (v > top) { top = v; best = i; }
        });
        if (best < 0) break;
        const [c] = pool.splice(best, 1);
        picked.push(c);
        perArtist.set(squash(c.song.artist), (perArtist.get(squash(c.song.artist)) || 0) + 1);
        titles.add(squash(c.song.title));
      }
      const order = [];
      let at = ((options.after && this._song(options.after)) || src).vec;
      while (picked.length) {
        let i = 0;
        picked.forEach((c, j) => { if (dot(at, c.song.vec) > dot(at, picked[i].song.vec)) i = j; });
        const [c] = picked.splice(i, 1);
        order.push({ ...c, mode: 'list' });
        at = c.song.vec;
      }
      return order;
    }

    _guessGenre(s) {
      const votes = new Map();
      for (const n of (s.near || []).slice(0, 6)) votes.set(n.song.genre, (votes.get(n.song.genre) || 0) + 1);
      return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    }

    // How close every song is to `from` (cosine similarity, -1 to 1), in the order of music.songs (NaN: not read yet).
    similarities(from) {
      const v = this.vectorOf(from);
      return Float32Array.from(this.songs, s => (s.vec && v ? dot(v, s.vec) : NaN));
    }

    // The numbers a song (or a sentence coin) is: 384 from its words, then energy, valence, acoustic, tempo.
    // A vector (Float32Array) passes through, e.g. vend()'s target.
    vectorOf(x) {
      if (x instanceof Float32Array) return x;
      const s = this._song(x);
      return s && s.vec ? s.vec : null;
    }

    // The words a song is read from (description, visitors' sentences, tags); for a sentence coin, the sentence.
    textOf(x) {
      const s = this._song(x);
      return !s ? '' : s.sentence ? s.title : songText(s);
    }

    // A direction through all the songs, as a unit vector (cached), for the 2D views and the up / down / flip buttons:
    //   'energy', 'valence'  the average song high in it (0.7 or more) minus the average low one (0.3 or less)
    //   'tag:여름'            the average song with the tag minus the average song
    //   'axis:0' to 'axis:2'  the map's three axes (main directions)
    direction(name) {
      if (!this._dirs) this._dirs = new Map();
      if (this._dirs.has(name)) return this._dirs.get(name);
      const list = this.songs.filter(s => s.vec);
      let d = null;
      if (name.startsWith('axis:')) {
        const w = this._frame && this._frame.w[+name.slice(5)];
        if (w) d = unit(Float32Array.from(w));
      } else {
        const tag = name.startsWith('tag:') ? name.slice(4) : null;
        const hi = tag ? list.filter(s => s.tags.includes(tag)) : list.filter(s => s.stats[name] >= 0.7);
        const lo = tag ? list : list.filter(s => s.stats[name] <= 0.3);
        if (hi.length >= 3 && lo.length >= 3) {
          const a = average(hi.map(s => s.vec)), b = average(lo.map(s => s.vec));
          d = Float32Array.from(a, (x, j) => x - b[j]);
          // moods and tags move the words only, not the listening part: #이별 songs are mostly Korean, so a
          // listening part would drag any song toward Korean ballads instead of toward a sadder song like it
          if (this._listen) d.fill(0, d.length - this._listen.dim);
          unit(d);
        }
      }
      this._dirs.set(name, d);
      return d;
    }

    // What people play along with a song the machine knows little about (a visitor's song that is not in the
    // playlists data, e.g. an anime song): the songs on its artist's Deezer radio, which is Deezer's own
    // recommender. They join the machine for this visit only (not saved), with the song's listening vector,
    // since people do listen to them together. Resolves to [songs], best first ([] offline or not found).
    async listenAlike(from, count = 25) {
      const s = this._song(from);
      if (!s || s.sentence || !this.options.online) return [];
      if (s._alike) return s._alike;
      try {
        const hits = (await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(s.title + ' ' + s.artist)}&limit=5`)).data || [];
        const t = hits.find(x => squash(x.artist.name) === squash(s.artist)) || hits[0];
        if (!t) return (s._alike = []);
        const radio = (await jsonp(`https://api.deezer.com/artist/${t.artist.id}/radio?limit=${count}`)).data || [];
        const list = [];
        for (const r of radio) {
          if (!r.preview || squash(r.title) === squash(s.title)) continue;
          let song = this.findSong(r.title, r.artist.name);
          if (!song) {
            song = this._merge({
              title: r.title, artist: r.artist.name, cover: r.album && r.album.cover_big, preview: r.preview,
              genre: s.genres, description: [r.title, r.artist.name, r.album && r.album.title].filter(Boolean).join(' · '),
            }, false);
            song.online = true;
            this._setVectors([song], await this._textVectors([songText(song)]));
            if (s.lvec && song.listening !== 'known') this._listenLike(song, s.lvec);
            this._meet(song, true);
          }
          list.push(song);
        }
        s._alike = list;
        return list;
      } catch (err) {
        return [];
      }
    }

    // Gives a song a listening vector (and rebuilds its vector with it).
    _listenLike(song, m) {
      const L = this._listen;
      if (!L || !song.vec) return;
      const share = this.options.listeningShare ?? (L.shares ? L.shares.a : L.share), words = song.vec.length - L.dim;
      const old = song.vec.slice(0, words), n = Math.sqrt(dot(old, old)) || 1, w = Math.sqrt(1 - share) / n, a = Math.sqrt(share);
      for (let j = 0; j < words; j++) song.vec[j] = old[j] * w;   // the word part rescaled for the new share
      for (let j = 0; j < L.dim; j++) song.vec[words + j] = a * m[j];
      song.lvec = m;
      song.listening = 'alike';
    }

    // A direction from any words, e.g. 'anime' or '비 오는 날': what the language model makes of them, against
    // the average song (word part only). Resolves to its name for direction(), along() and the mixer, or null
    // without the language model.
    async wordDirection(text) {
      const t = clean(text);
      if (!t) return null;
      const name = 'word:' + t;
      if (this._dirs && this._dirs.get(name)) return name;
      const c = await this.describe(t);
      if (!c) return null;
      const d = Float32Array.from(c.vec);
      if (this._listen) d.fill(0, d.length - this._listen.dim);
      if (!this._dirs) this._dirs = new Map();
      this._dirs.set(name, unit(d));
      return name;
    }

    // Where x (a song, a sentence coin or a vector) sits along a direction (see direction()).
    along(x, name) {
      return dot(this.vectorOf(x), this.direction(name));
    }

    // Where every song sits along a direction, in the order of music.songs (cached).
    alongAll(name) {
      if (!this._alongs || this._alongs.n !== this.songs.length) this._alongs = { n: this.songs.length, map: new Map() };
      if (!this._alongs.map.has(name)) {
        const d = this.direction(name);
        this._alongs.map.set(name, Float32Array.from(this.songs, s => (s.vec && d ? dot(s.vec, d) : NaN)));
      }
      return this._alongs.map.get(name);
    }

    // The flat slice through the middle of the space that holds both a and b (songs, coins or vectors). In it
    // the angle between a and b is their real angle; every other song is its shadow on the slice.
    // { at(x) -> [x, y] (a at [1, 0], b above the x axis), all: [x0, y0, x1, y1, ...] in the order of music.songs }
    plane(a, b) {
      const va = this.vectorOf(a), vb = this.vectorOf(b);
      const e1 = unit(Float32Array.from(va)), c = dot(e1, vb);
      const e2 = unit(Float32Array.from(vb, (x, j) => x - c * e1[j]));
      const at = x => { const v = this.vectorOf(x); return v ? [dot(v, e1), dot(v, e2)] : [NaN, NaN]; };
      const all = new Float32Array(2 * this.songs.length);
      this.songs.forEach((s, i) => { [all[2 * i], all[2 * i + 1]] = s.vec ? [dot(s.vec, e1), dot(s.vec, e2)] : [NaN, NaN]; });
      return { at, all };
    }

    // How much of the real distance between a and b a 2D view along two directions shows, 0 to 1.
    shownShare(a, b, nameX, nameY) {
      const va = this.vectorOf(a), vb = this.vectorOf(b), dx = this.direction(nameX), dy = this.direction(nameY);
      if (!va || !vb || !dx || !dy) return 0;
      const diff = Float32Array.from(va, (x, j) => x - vb[j]), n = Math.sqrt(dot(diff, diff)) || 1;
      const c = dot(dx, dy), ey = unit(Float32Array.from(dy, (x, j) => x - c * dx[j]));   // the view's flat slice
      return Math.min(1, Math.hypot(dot(diff, dx), dot(diff, ey)) / n);
    }

    // Where x sits along a direction among all songs, 0 (lowest) to 1 (highest), e.g. for a hexagon chart.
    rankAlong(x, name) {
      if (!this._sorted || this._sorted.n !== this.songs.length) this._sorted = { n: this.songs.length, map: new Map() };
      if (!this._sorted.map.has(name)) this._sorted.map.set(name, Float32Array.from(this.alongAll(name).filter(Number.isFinite)).sort());
      const list = this._sorted.map.get(name), v = this.along(x, name);
      let lo = 0, hi = list.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < v) lo = mid + 1; else hi = mid; }
      return list.length ? lo / list.length : 0.5;
    }

    // The value along a direction that a share q (0 to 1) of all songs are below: the inverse of rankAlong.
    alongAt(name, q) {
      this.rankAlong(this.songs.find(s => s.vec), name);   // makes sure the sorted values are there
      const list = this._sorted.map.get(name);
      return list.length ? list[Math.round(clamp(q, 0, 1) * (list.length - 1))] : 0;
    }

    // Song arithmetic, like word vectors: terms [{ x, sign }] (songs, coins or vectors; sign +1 or -1), e.g.
    // A - B + C. Returns the sum made length 1 and the songs closest to it, leaving out the terms:
    // { target, results: [{ song, similarity }] }
    combine(terms, count = 5) {
      const parts = terms.map(t => ({ v: this.vectorOf(t.x), sign: t.sign || 1 })).filter(t => t.v);
      if (!parts.length) return null;
      const target = new Float32Array(parts[0].v.length);
      for (const p of parts) for (let j = 0; j < target.length; j++) target[j] += p.sign * p.v[j];
      unit(target);
      const skip = new Set(terms.map(t => t.x && t.x.id).filter(Boolean));
      const results = this.songs.filter(o => o.vec && !skip.has(o.id)).map(o => ({ song: o, similarity: dot(target, o.vec) }))
        .sort((a, b) => b.similarity - a.similarity).slice(0, count);
      return { target, results };
    }

    // How the language model reads x (a song or a sentence coin), step by step, for showing it:
    // { text, tokens: ['<s>', '▁query', ':', ...], tokenVectors: [384 numbers per token], pooled (their average,
    //   length 1), centred (minus the average song, length 1: the song's 384), vector (vectorOf(x), 388) }.
    // Needs the language model: resolves to null without it.
    async reading(x) {
      await this._whenReady;
      const s = this._song(x);
      if (!s || !this._model) return null;
      const text = (/e5/i.test(this.options.model) ? 'query: ' : '') + (s.sentence ? s.title : songText(s));
      const tok = this._model.tokenizer, enc = tok(text);
      const ids = Array.from(enc.input_ids.data, Number);
      let tokens = tok.tokenize ? [tok.bos_token || '<s>', ...tok.tokenize(text), tok.eos_token || '</s>'] : [];
      if (tokens.length !== ids.length) tokens = ids.map(id => tok.decode([id]));   // pieces with their word marks (▁)
      const out = await this._model(text, { pooling: 'none', normalize: false });
      const [, n, d] = out.dims, data = out.data;
      const tokenVectors = [];
      for (let i = 0; i < n; i++) tokenVectors.push(Float32Array.from(data.subarray(i * d, (i + 1) * d)));
      const pooled = unit(average(tokenVectors));
      return { text, tokens: tokens.slice(0, n), ids: ids.slice(0, n), tokenVectors, pooled, centred: this._centered(pooled), vector: this.vectorOf(s) };
    }

    // A sentence a visitor put in as a coin, kept with their name for later visitors (and in visitors.json).
    noteSentence(coin, by) {
      const c = this._song(coin);
      if (!c || !c.sentence) return;
      const e = { text: c.title, by: clean(by), time: c.madeAt || Date.now() };
      this._local.sentences.push(e);
      this.sentences.push(e);
      this._save();
    }

    // What earlier visitors said that means much the same as x (a song or a sentence coin): their sentences,
    // and their sentences about songs they put in. Closest first:
    // [{ text, by, time, similarity, song (the song it was about, or null), kept (songs they kept from that coin) }]
    async echoes(x, count = 3) {
      await this._whenReady;
      const c = this._song(x);
      if (!c || !c.tvec || !this._model) return [];
      const before = (c.madeAt || Date.now()) - 5000;
      const said = [
        ...this.sentences.map(e => ({ text: e.text, by: e.by, time: e.time, song: null })),
        ...this.songs.flatMap(s => s.comments.map(m => ({ text: m.text, by: m.by, time: m.time, song: s }))),
      ].filter(e => e.text && e.time < before && !(e.song && e.song === c && c.comments.some(m => m.time >= before)));
      if (!said.length) return [];
      const vectors = (await this._embed(said.map(e => e.text))).map(v => this._centered(v));
      said.forEach((e, i) => {
        e.similarity = dot(c.tvec, vectors[i]);
        const p = this.playlists.filter(q => (e.song ? q.coin.id === e.song.id : q.coin.text === e.text));
        e.kept = dedupe(p.flatMap(q => q.songs.map(t => this.getSong(t.id))).filter(Boolean), o => o.id);
      });
      return said.sort((a, b) => b.similarity - a.similarity).slice(0, count);
    }

    // The average song's 384 numbers from words (subtracted from every song so that songs differ more clearly).
    averageSong() {
      return this._mean ? Float32Array.from(this._mean) : null;
    }

    // The commonest tags: [[tag, count], ...]
    topTags(count = 30) {
      return [...countTags(this.songs)].sort((a, b) => b[1] - a[1]).slice(0, count);
    }

    // A visitor's finished playlist, kept for the day's record (and in visitors.json by download()):
    // coin (a song or a sentence coin), songs: [{ song, mode }], by (a name, optional).
    savePlaylist({ coin, songs, by }) {
      const c = this._song(coin);
      const p = {
        time: Date.now(), by: clean(by), coin: c && c.sentence ? { text: c.title } : { id: c ? c.id : '' },
        songs: songs.map(x => ({ id: (x.song || x).id, mode: x.mode || '' })),
      };
      this._local.playlists.push(p);
      this.playlists.push(p);
      this._save();
      return p;
    }

    // ---------- the map ----------

    // Places every song in 3D. Each song first goes to its place along the three main directions of
    // all songs' vectors (principal components; with the current songs they are energy, brightness,
    // and pop against band). Then it is pulled toward its most similar songs and pushed off songs
    // too close, while a weak pull (axisPull) keeps it near its place on the axes.
    layout() {
      this._findNear(this.songs);
      this._arrange();
    }

    _arrange() {
      const list = this.songs.filter(s => s.vec);   // songs not read yet are placed when they are
      this._frame = list.length >= 10 ? frameOf(list, this.options.mapSize) : null;
      for (const s of list) {
        const t = this._target(s), r = rand(s.id);
        [s.x, s.y, s.z] = [t[0] + (r() - 0.5) * 20, t[1] + (r() - 0.5) * 20, t[2] + (r() - 0.5) * 20];
        s.placed = true;
      }
      const steps = 300;
      for (let k = 0; k < steps; k++) this._relax(list, 1 - k / steps);
      this._describeAxes();
    }

    // A song's place on the three axes (remembered as song._t).
    _target(s) {
      const f = this._frame;
      s._t = f && s.vec ? f.w.map((w, i) => dot(s.vec, w) - f.c[i]) : [0, 0, 0];
      return s._t;
    }

    // this.axes: for each of the three directions, the tags most typical of its two ends and how it
    // goes with energy and valence (-1 to 1): [{ low: [tags], high: [tags], energy, valence }] (x, y, z)
    _describeAxes() {
      this._regions = null;
      this._fitted = false;
      const placed = this.songs.filter(s => s.placed && s.tags.length);
      if (placed.length < 20) { this.axes = null; return; }
      const all = countTags(placed), min = Math.max(8, placed.length * 0.008), used = new Set();
      const typical = group => {
        const here = countTags(group);
        const words = [...here].filter(([t]) => all.get(t) >= min && !used.has(t))
          .map(([t, k]) => [t, (k / group.length) / (all.get(t) / placed.length) * Math.log(k)])
          .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
        words.forEach(t => used.add(t));   // each end gets words of its own
        return words;
      };
      this.axes = ['x', 'y', 'z'].map(key => {
        const sorted = [...placed].sort((a, b) => a[key] - b[key]), cut = Math.round(sorted.length * 0.2);
        return {
          low: typical(sorted.slice(0, cut)), high: typical(sorted.slice(-cut)),
          energy: correlation(placed, s => s[key], s => s.stats.energy),
          valence: correlation(placed, s => s[key], s => s.stats.valence),
        };
      });
    }

    // Where each genre's songs are, middle of each, on screen: [{ genre, x, y, count }]
    regions() {
      if (!this._regions || this._regions.songs !== this.songs.length) {
        const spots = this.genres.map(genre => {
          const list = this.songs.filter(s => s.placed && s.genre === genre);
          return { genre, count: list.length, at: ['x', 'y', 'z'].map(k => median(list.map(s => s[k]))) };
        }).filter(r => r.count >= 10);
        this._regions = { songs: this.songs.length, spots };
      }
      return this._regions.spots.map(r => ({ genre: r.genre, count: r.count, ...this._project(...r.at) })).filter(r => r.f);
    }

    // The three axes drawn through the point the camera looks at, on screen, for labels:
    // [{ low: {x, y, f, depth}, high: {...} }] (x, y, z), and `middle`, that point.
    // length: how far out, in map units (default: 2.4 x mapSize).
    axisEnds(length = 2.4 * this.options.mapSize) {
      const v = this.view, c = [v.x, v.y, v.z];
      const ends = [0, 1, 2].map(i => {
        const at = sign => c.map((x, j) => (j === i ? x + sign * length : x));
        return { low: this._project(...at(-1)), high: this._project(...at(1)) };
      });
      ends.middle = this._project(...c);
      return ends;
    }

    _findNear(list) {
      for (const s of list) {
        const scored = [];
        for (const o of this.songs) if (o !== s && o.vec) scored.push({ song: o, similarity: dot(s.vec, o.vec) });
        scored.sort((a, b) => b.similarity - a.similarity);
        s.near = scored.slice(0, SPRINGS);
      }
    }

    // A song's closest songs, and it joins theirs when it is closer than their last. place: put it on the map.
    _meet(song, place = false) {
      const scored = [];
      for (const o of this.songs) {
        if (o === song || !o.vec) continue;
        const similarity = dot(song.vec, o.vec);
        scored.push({ song: o, similarity });
        const near = (o.near || []).filter(n => n.song !== song);
        if (near.length < SPRINGS || similarity > near[near.length - 1].similarity) {
          near.push({ song, similarity });
          near.sort((a, b) => b.similarity - a.similarity);
          near.length = Math.min(near.length, SPRINGS);
        }
        o.near = near;
      }
      scored.sort((a, b) => b.similarity - a.similarity);
      song.near = scored.slice(0, SPRINGS);
      if (place) this._place(song);
    }

    // One step of the map: songs push each other apart, similar songs pull together, and each song
    // is pulled a little toward its place on the axes. Only songs within REACH push, found through
    // a grid, so thousands of songs stay quick.
    _relax(movers, heat) {
      const maxStep = 1 + 25 * heat, grid = new Map(), cell = REACH, pull = this.options.axisPull;
      const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
      for (const o of this.songs) {
        if (!o.placed) continue;
        const k = key(Math.floor(o.x / cell), Math.floor(o.y / cell), Math.floor(o.z / cell));
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
      for (const s of movers) {
        let fx = 0, fy = 0, fz = 0;
        const cx = Math.floor(s.x / cell), cy = Math.floor(s.y / cell), cz = Math.floor(s.z / cell);
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          for (let gy = cy - 1; gy <= cy + 1; gy++) {
            for (let gz = cz - 1; gz <= cz + 1; gz++) {
              for (const o of grid.get(key(gx, gy, gz)) || []) {
                if (o === s) continue;
                let dx = s.x - o.x, dy = s.y - o.y, dz = s.z - o.z;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 > REACH * REACH) continue;
                if (d2 < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; dz = Math.random() - 0.5; }
                const d = Math.sqrt(Math.max(d2, 1)), push = 16000 / (d * d * d);
                fx += dx * push;
                fy += dy * push;
                fz += dz * push;
              }
            }
          }
        }
        (s.near || []).forEach((n, rank) => {
          if (!n.song.placed) return;
          const p = 0.06 / (1 + 0.5 * rank);
          fx += (n.song.x - s.x) * p;
          fy += (n.song.y - s.y) * p;
          fz += (n.song.z - s.z) * p;
        });
        const t = s._t || this._target(s);
        fx += (t[0] - s.x) * pull;
        fy += (t[1] - s.y) * pull;
        fz += (t[2] - s.z) * pull;
        const len = Math.hypot(fx, fy, fz);
        if (len > maxStep) { fx *= maxStep / len; fy *= maxStep / len; fz *= maxStep / len; }
        s.x += fx;
        s.y += fy;
        s.z += fz;
      }
    }

    // A new song lands next to its closest songs, a little toward its place on the axes; the rest stays put.
    _place(song) {
      const t = this._target(song), r = rand(song.id);
      let x = 0, y = 0, z = 0, total = 0;
      song.near.filter(n => n.song.placed).slice(0, 4).forEach((n, rank) => {
        const w = 1 / (1 + rank);
        x += n.song.x * w;
        y += n.song.y * w;
        z += n.song.z * w;
        total += w;
      });
      if (total) { x /= total; y /= total; z /= total; } else [x, y, z] = t;
      song.x = 0.8 * x + 0.2 * t[0] + (r() - 0.5) * 30;
      song.y = 0.8 * y + 0.2 * t[1] + (r() - 0.5) * 30;
      song.z = 0.8 * z + 0.2 * t[2] + (r() - 0.5) * 30;
      for (let k = 0; k < 60; k++) this._relax([song], 0.3 * (1 - k / 60));
      song.placed = true;
    }

    // ---------- drawing the map ----------

    // options: { target, area: {x, y, w, h}, highlight, hide, labels: 'auto' | true | false,
    //            unnamed (songs whose names the screen shows itself), lineColor, linkColor,
    //            highlightColor, textColor, nodeStroke }
    // Far songs are drawn first, smaller and fainter. Lines to the closest songs show once few
    // enough songs are on screen. Dots go straight to the canvas in a few paths, so thousands draw quickly.
    drawMap(options = {}) {
      const g = options.target || window, ctx = g.drawingContext;
      const area = options.area || { x: 0, y: 0, w: g.width, h: g.height };
      this._area = area;
      if (!this._fitted) this.fit(true);
      if (this._goal) {
        for (const k of ['x', 'y', 'z', 'zoom']) this.view[k] += (this._goal[k] - this.view[k]) * 0.12;
        const near = Math.hypot(this._goal.x - this.view.x, this._goal.y - this.view.y, this._goal.z - this.view.z);
        if (Math.abs(this._goal.zoom - this.view.zoom) < 0.001 && near < 0.5) this._goal = null;
      }
      const now = performance.now() / 1000;
      const hide = setOf(options.hide), glow = setOf(options.highlight), unnamed = setOf(options.unnamed);
      const pos = new Array(this.songs.length), order = [];
      for (const s of this.songs) {
        if (hide.has(s) || !s.placed) continue;
        const p = this._screen(s, now);
        if (!p) continue;
        p.in = p.x > area.x - 20 && p.x < area.x + area.w + 20 && p.y > area.y - 20 && p.y < area.y + area.h + 20;
        pos[s._i] = p;
        if (p.in) order.push(s);
      }
      order.sort((a, b) => pos[b._i].depth - pos[a._i].depth);   // far first
      const onScreen = order.length;
      const hover = this.songAt(options.mouseX ?? window.mouseX, options.mouseY ?? window.mouseY);

      g.push();
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.w, area.h);
      ctx.clip();

      if (this.options.lines && onScreen <= 400) {   // far in: lines to each song's closest songs
        const drawn = new Set(), n = this.songs.length;
        ctx.beginPath();
        for (const s of order) {
          const a = pos[s._i];
          for (const near of (s.near || []).slice(0, this.options.lines)) {
            const b = pos[near.song._i], pair = Math.min(s._i, near.song._i) * n + Math.max(s._i, near.song._i);
            if (!b || drawn.has(pair)) continue;
            drawn.add(pair);
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
          }
        }
        ctx.lineWidth = 1;
        ctx.strokeStyle = css(g, options.lineColor || 'rgba(130, 120, 180, 0.35)');
        ctx.stroke();
      }

      ctx.beginPath();
      for (const l of this.links) {
        const a = pos[this._byId.get(l.from)._i], b = pos[this._byId.get(l.to)._i];
        if (!a || !b) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = css(g, options.linkColor || 'rgba(242, 184, 75, 0.9)');
      ctx.stroke();

      const layers = 6, edge = css(g, options.nodeStroke ?? 255);
      for (let L = 0; L < layers; L++) {   // back to front; the back ones fainter
        const from = Math.floor((L * onScreen) / layers), to = Math.floor(((L + 1) * onScreen) / layers);
        const byColor = new Map();
        for (let i = from; i < to; i++) {
          const s = order[i], c = this.genreColor(s.genre);
          if (!byColor.has(c)) byColor.set(c, []);
          byColor.get(c).push(s);
        }
        ctx.globalAlpha = 0.3 + (0.7 * (L + 1)) / layers;
        for (const [color, list] of byColor) {
          ctx.beginPath();
          let width = 2;
          for (const s of list) {
            const p = pos[s._i], r = this._radius(s) * p.f;
            width = Math.min(2, r * 0.4);
            ctx.moveTo(p.x + r, p.y);
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          }
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = width;
          ctx.strokeStyle = edge;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      g.noFill();
      g.stroke(options.highlightColor || '#f2b84b');
      g.strokeWeight(3);
      for (const s of glow) {
        const p = s && pos[s._i];
        if (!p) continue;
        g.circle(p.x, p.y, (this._radius(s) * p.f + 7) * 2 * (1 + 0.2 * Math.sin(now * 4)));
      }

      // names: highlighted and hovered songs always; the rest once few enough songs are on screen
      const labels = options.labels ?? 'auto';
      const named = order.filter(s => {
        if (unnamed.has(s)) return false;
        if (glow.has(s) || s === hover) return true;
        return labels === true || (labels === 'auto' && onScreen <= 120);
      }).slice(-300);
      g.noStroke();
      g.fill(options.textColor ?? 60);
      g.textAlign('left', 'center');
      g.textSize(12);
      for (const s of named) {
        const p = pos[s._i], full = (glow.has(s) || s === hover) && s.artist;
        g.text(full ? `${s.title} · ${s.artist}` : s.title, p.x + this._radius(s) * p.f + 5, p.y);
      }

      ctx.restore();
      g.pop();
    }

    // The front-most song under (x, y). slack: how far off a dot still counts (more for fingers).
    songAt(x, y, slack = 5) {
      const a = this._area;
      if (!a || x === undefined || x < a.x || y < a.y || x > a.x + a.w || y > a.y + a.h) return null;
      const now = performance.now() / 1000;
      let best = null, bestDepth = Infinity;
      for (const s of this.songs) {
        if (!s.placed) continue;
        const p = this._screen(s, now);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < this._radius(s) * p.f + slack && p.depth < bestDepth) { best = s; bestDepth = p.depth; }
      }
      return best;
    }

    // { x, y } on screen, with depth (larger: further) and f (how much nearer songs are enlarged)
    screenPos(song) {
      const s = this._song(song);
      return s && s.placed ? this._screen(s, performance.now() / 1000) : null;
    }

    // Shows every song. The camera keeps its angle.
    fit(instant = false) {
      const a = this._area, list = this.songs.filter(s => s.placed);
      if (!a || !list.length) { this._fitted = false; return; }
      const c = ['x', 'y', 'z'].map(k => list.reduce((t, s) => t + s[k], 0) / list.length);
      const far = list.map(s => Math.hypot(s.x - c[0], s.y - c[1], s.z - c[2])).sort((p, q) => p - q);
      const radius = far[Math.floor(far.length * 0.95)] || 100;
      this._eye = 3 * radius;   // how far the eye is from the middle: the strength of the perspective
      const goal = { x: c[0], y: c[1], z: c[2], zoom: Math.min(a.w, a.h) / (1.9 * radius) };
      if (instant) { Object.assign(this.view, goal); this._goal = null; } else this._goal = goal;
      this.home = goal;   // the whole map: screens compare view.zoom with home.zoom
      this._fitted = true;
    }

    focus(song, zoom = 2.5) {
      const s = this._song(song);
      if (s && s.placed) this._goal = { x: s.x, y: s.y, z: s.z, zoom };
    }

    zoomAt(x, y, factor) {   // zooms on the middle of the map (x, y are kept for the old call)
      this.view.zoom = clamp(this.view.zoom * factor, 0.02, 20);
      if (this._goal) this._goal.zoom = this.view.zoom;
    }

    // Turns the map: dx around the up axis, dy tilting it (in pixels dragged).
    rotateBy(dx, dy) {
      this.view.yaw += dx * 0.006;
      this.view.pitch = clamp(this.view.pitch + dy * 0.006, -1.45, 1.45);
    }

    // Moves the map with the mouse, in the plane of the screen.
    panBy(dx, dy) {
      const v = this.view, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
      const x1 = -dx / v.zoom, y2 = dy / v.zoom, z1 = -sp * y2;
      v.x += cy * x1 - sy * z1;
      v.y += cp * y2;
      v.z += sy * x1 + cy * z1;
      this._goal = null;
    }

    genreColor(genre) {
      const colors = this.options.colors;
      if (!Array.isArray(colors)) return colors[genre] || '#bbbbbb';
      const k = this.genres.indexOf(genre);
      return k < 0 ? '#bbbbbb' : colors[k % colors.length];
    }

    _radius(s) {
      return (6 + 1.5 * Math.min(s.comments.length, 4)) * clamp(Math.sqrt(this.view.zoom), 0.35, 1.6);
    }

    // A point of the map on screen: turned by yaw and pitch, nearer points enlarged. null: behind the eye.
    _project(x, y, z) {
      const a = this._area || { x: 0, y: 0, w: window.width || 0, h: window.height || 0 }, v = this.view;
      const dx = x - v.x, dy = y - v.y, dz = z - v.z;
      const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
      const x1 = dx * cy + dz * sy, z1 = -dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp, depth = dy * sp + z1 * cp;
      const eye = this._eye || 3000;
      if (eye + depth < eye * 0.15) return null;
      const f = eye / (eye + depth);
      return { x: a.x + a.w / 2 + x1 * v.zoom * f, y: a.y + a.h / 2 - y2 * v.zoom * f, depth, f };
    }

    _screen(s, now) {
      const p = this._project(s.x, s.y, s.z);
      if (!p || !this.options.float) return p;
      p.x += 3 * Math.sin(now * 0.7 + s._phase[0]);
      p.y += 3 * Math.sin(now * 0.6 + s._phase[1]);
      return p;
    }

    // ---------- keeping visitors' songs ----------

    _load() {
      try {
        const d = JSON.parse(localStorage.getItem(this.options.storageKey + ':visitors'));
        if (d && d.version === 1) {
          return { entries: d.entries || [], links: d.links || [], playlists: d.playlists || [], sentences: d.sentences || [] };
        }
      } catch (e) { /* nothing saved */ }
      return { entries: [], links: [], playlists: [], sentences: [] };
    }

    // Only this browser's new visitors are kept here; earlier ones come from data/visitors.json.
    _save() {
      try {
        localStorage.setItem(this.options.storageKey + ':visitors', JSON.stringify({ version: 1, ...this._local }));
      } catch (e) {
        console.warn('MusicEngine: could not save visitors in this browser.', e);
      }
    }

    // Saves all visitors (earlier ones and this browser's) as visitors.json. Commit it to
    // data/visitors.json and every copy of the machine shows them.
    download(filename = 'visitors.json') {
      const data = {
        version: 1, savedAt: new Date().toISOString(), entries: this._entries, links: this.links, playlists: this.playlists,
        sentences: this.sentences,
      };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = filename;
      a.click();
    }

    // Forgets this browser's visitors (data/visitors.json stays). Resolves when the map is redrawn.
    async reset() {
      this._local = { entries: [], links: [], playlists: [], sentences: [] };
      this._save();
      this.newVisitor();
      await this._whenReady;
      this._build();
      this._fitted = false;
      if (this._useIndex(this.options.index)) {
        const todo = this.songs.filter(s => !s.indexed);
        this._setVectors(todo, await this._textVectors(todo.map(songText)));
        todo.forEach(s => this._meet(s, !s.placed));
        return;
      }
      this._setVectors(this.songs, await this._textVectors(this.songs.map(songText)), true);
      this.layout();
    }
  }

  // ---------- helpers ----------

  // The words a song is read from. Tested on the sample songs: description + tags matched
  // best; adding the genre name did not help (the map uses the genre separately).
  function songText(s) {
    const parts = [s.description, ...s.comments.map(c => c.text), s.tags.join(', ')].filter(Boolean);
    if (!s.description && !s.comments.length) parts.unshift(s.title, s.genres.join(', '));
    return parts.filter(Boolean).join('. ');
  }

  function explain(src, song, similarity, best) {
    const sharedTags = song.tags.filter(t => src.tags.includes(t));
    const sameGenre = song.genres.some(g => src.genres.includes(g));
    let why;
    if (sharedTags.length) why = sharedTags.slice(0, 2).map(t => '#' + t).join(' ') + ' 태그가 같아요';
    else if (similarity >= best - 0.05) why = '분위기가 가장 비슷한 곡이에요';
    else if (similarity >= best * 0.5) why = '비슷한 분위기의 곡이에요';
    else if (src.genres.length && !sameGenre) why = '다른 장르에서 골라 봤어요';
    else why = '새로운 느낌으로 골라 봤어요';
    return { why, sharedTags, sameGenre };
  }

  // Used before the model loads: whole words and two-letter pieces, so 청량한 and 청량 still match.
  function wordVector(text) {
    const v = new Float32Array(WORD_DIM);
    for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
      bump(v, word, 1);
      for (let i = 0; i + 2 <= word.length; i++) bump(v, word.slice(i, i + 2), 0.5);
    }
    return unit(v);
  }

  function bump(v, piece, weight) {
    const h = hash(piece);
    v[h % WORD_DIM] += (h & 0x80000000 ? -1 : 1) * weight;
  }

  // 'ko', 'ja' or 'other': songs.csv's language column, else guessed from the letters of the title and artist.
  // Guessed listening vectors come from songs of the same group.
  function langOf(s) {
    const l = s.language || (/[가-힣]/.test(s.title + s.artist) ? 'ko' : /[\u3040-\u30ff]/.test(s.title + s.artist) ? 'ja' : '');
    return l === 'ko' || l === 'ja' ? l : 'other';
  }

  function readStats(row, names) {
    const stats = {};
    for (const name of names) {
      const x = parseFloat(row[name]);
      if (Number.isFinite(x)) stats[name] = name === 'tempo' ? clamp((x - 60) / 120, 0, 1) : clamp(x, 0, 1);
    }
    return stats;
  }

  function rowsOf(data) {   // a p5.Table, CSV text, a list of rows, or a list of those
    if (!data) return [];
    if (Array.isArray(data)) {
      const many = data.some(d => d && (typeof d === 'string' || Array.isArray(d) || typeof d.getRows === 'function'));
      return many ? data.flatMap(rowsOf) : data;
    }
    if (typeof data === 'string') return parseCSV(data);
    if (typeof data.getRows === 'function') return data.getRows().map(r => r.obj);   // a p5.Table
    return [];
  }

  function parseCSV(text) {
    const rows = [[]];
    let cell = '', quoted = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') cell += ch;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { rows[rows.length - 1].push(cell); cell = ''; }
      else if (ch === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
      else if (ch !== '\r') cell += ch;
    }
    rows[rows.length - 1].push(cell);
    const [head, ...body] = rows.filter(r => r.some(c => c.trim()));
    return head ? body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? '']))) : [];
  }

  function lowerKeys(row) {
    const out = {};
    for (const k in row) out[k.replace(/^﻿/, '').trim().toLowerCase()] = row[k];   // Excel adds
    return out;
  }

  function listOf(x) {
    if (Array.isArray(x)) return unique(x.map(clean).filter(Boolean));
    return unique(clean(x).split(/[#,]/).map(t => t.trim()).filter(Boolean));
  }

  function clean(x) { return x == null ? '' : String(x).trim(); }
  function squash(x) { return clean(x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
  function unique(list) { return [...new Set(list)]; }
  function dedupe(list, keyOf) {
    const seen = new Set();
    return list.filter(x => !seen.has(keyOf(x)) && seen.add(keyOf(x)));
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function mean(list, f) { return list.reduce((t, x) => t + f(x), 0) / list.length; }

  // Pearson correlation of f and g over the items where both are numbers (0 when it cannot be told).
  function correlation(list, f, g) {
    const pairs = list.map(x => [f(x), g(x)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
    if (pairs.length < 3) return 0;
    const ma = mean(pairs, p => p[0]), mb = mean(pairs, p => p[1]);
    let ab = 0, aa = 0, bb = 0;
    for (const [a, b] of pairs) { ab += (a - ma) * (b - mb); aa += (a - ma) ** 2; bb += (b - mb) ** 2; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  }

  // The three main directions of the songs' vectors (principal components, by repeated
  // multiplication), turned into a projection: place on axis i = dot(vec, w[i]) - c[i], spread `size`.
  // Each direction is flipped so it rises with whichever of energy and valence it follows more.
  function frameOf(songs, size) {
    const n = songs.length, d = songs[0].vec.length, k = 3, r = rand('axes');
    const m = new Float32Array(d);
    for (const s of songs) for (let j = 0; j < d; j++) m[j] += s.vec[j] / n;
    const X = songs.map(s => Float32Array.from(s.vec, (x, j) => x - m[j]));
    let Q = Array.from({ length: k }, () => Float32Array.from({ length: d }, () => r() - 0.5));
    const proj = Array.from({ length: k }, () => new Float32Array(n));
    for (let it = 0; it < 40; it++) {
      orthonormal(Q);
      for (let a = 0; a < k; a++) for (let i = 0; i < n; i++) proj[a][i] = dot(X[i], Q[a]);
      Q = proj.map(p => {
        const z = new Float32Array(d);
        for (let i = 0; i < n; i++) { const x = X[i], y = p[i]; for (let j = 0; j < d; j++) z[j] += x[j] * y; }
        return z;
      });
    }
    orthonormal(Q);
    const w = [], c = [];
    Q.forEach((q, a) => {
      const p = X.map(x => dot(x, q)), sd = Math.sqrt(mean(p, x => x * x)) || 1;
      const e = correlation(songs.map((s, i) => [p[i], s]), x => x[0], x => x[1].stats.energy);
      const v = correlation(songs.map((s, i) => [p[i], s]), x => x[0], x => x[1].stats.valence);
      const flip = (Math.abs(e) >= Math.abs(v) ? e : v) < 0 ? -1 : 1;
      const wa = Float32Array.from(q, x => (x * flip * size) / sd);
      w.push(wa);
      c.push(dot(m, wa));
    });
    return { w, c };
  }

  function orthonormal(Q) {   // Gram-Schmidt, in place
    for (let a = 0; a < Q.length; a++) {
      for (let b = 0; b < a; b++) {
        const t = dot(Q[a], Q[b]);
        for (let j = 0; j < Q[a].length; j++) Q[a][j] -= t * Q[b][j];
      }
      const len = Math.sqrt(dot(Q[a], Q[a])) || 1;
      for (let j = 0; j < Q[a].length; j++) Q[a][j] /= len;
    }
  }
  function median(xs) {
    const v = [...xs].sort((a, b) => a - b);
    return v.length ? v[v.length >> 1] : 0;
  }
  function countTags(list) {
    const m = new Map();
    for (const s of list) for (const t of s.tags) m.set(t, (m.get(t) || 0) + 1);
    return m;
  }
  function setOf(x) { return new Set(x == null ? [] : Array.isArray(x) ? x : [x]); }

  function css(g, c) {   // a p5 color (number, list, string) as a canvas style
    if (typeof c === 'string') return c;
    return g.color(...[].concat(c)).toString();
  }

  function dot(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let t = 0;
    for (let i = 0; i < a.length; i++) t += a[i] * b[i];
    return t;
  }

  function average(vectors) {
    const mean = new Float32Array(vectors[0] ? vectors[0].length : 0);
    for (const v of vectors) for (let j = 0; j < mean.length; j++) mean[j] += v[j] / vectors.length;
    return mean;
  }

  function unit(v) {
    const n = Math.sqrt(dot(v, v)) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  }

  function hash(str) {   // FNV-1a
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  function textKey(t) { return hash(t).toString(36) + ':' + t.length; }

  function rand(seed) {   // the same seed gives the same numbers, so the map looks the same each time
    let a = hash(seed);
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function encode(v) {
    let s = '';
    for (const b of new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) s += String.fromCharCode(b);
    return btoa(s);
  }

  // data/listening.json: { dim, share, songs: [{ id, v (int8 base64), s }], bridge: { W (384 x dim float32 base64), b } }
  function readListening(data) {
    if (!data || !Array.isArray(data.songs)) return null;
    const byId = new Map(data.songs.map(e => [e.id, unit(decodeQ8(e.v, e.s))]));
    const level = new Map(data.songs.map(e => [e.id, e.l || 't']));
    return {
      dim: data.dim, share: data.share ?? 0.5, shares: data.shares || null, level, byId,
      W: decodeF32(data.bridge.W), b: Float32Array.from(data.bridge.b),
    };
  }

  // The listening vector guessed from a text vector (for sentences, and songs that are not in the playlists).
  function bridge(L, t) {
    const d = L.dim, out = Float32Array.from(L.b);
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (!x) continue;
      for (let j = 0, k = i * d; j < d; j++, k++) out[j] += x * L.W[k];
    }
    return out;
  }

  // A JSONP request (Deezer sends no CORS header, but answers JSONP): resolves to the data.
  function jsonp(url, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const name = '__music' + Math.random().toString(36).slice(2), tag = document.createElement('script');
      const done = (err, data) => {
        clearTimeout(timer);
        delete window[name];
        tag.remove();
        if (err) reject(err); else resolve(data);
      };
      const timer = setTimeout(() => done(new Error('timeout')), timeout);
      window[name] = data => done(null, data);
      tag.onerror = () => done(new Error('network'));
      tag.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + name;
      document.head.appendChild(tag);
    });
  }

  // Deezer preview links carry their end time (exp=…); iTunes ones never expire.
  function expired(url) {
    const m = /exp=(\d+)/.exec(url || '');
    return !!m && Number(m[1]) * 1000 < Date.now() + 60000;
  }

  function itunesUrl(term, country, limit) {
    return `https://itunes.apple.com/search?media=music&entity=song&limit=${limit}&country=${country}` +
      `&term=${encodeURIComponent(term)}`;
  }

  function art(url) { return (url || '').replace('100x100bb', '600x600bb'); }   // the 600-pixel cover

  function quantize(v) {   // a unit vector as one byte per number, for data/index.json
    let max = 0;
    for (const x of v) max = Math.max(max, Math.abs(x));
    const scale = max / 127 || 1, q = new Int8Array(v.length);
    for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i] / scale);
    return { scale: +scale.toPrecision(6), data: encode(q) };
  }

  function decodeQ8(s, scale) {
    const q = new Int8Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
    return Float32Array.from(q, x => x * scale);
  }

  function decodeF32(s) { return decode(s); }

  function decode(s) {
    return new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
  }

  // Helpers for tools/index.html (no engine needed)
  MusicEngine.parseCSV = parseCSV;
  MusicEngine.toCSV = (rows, columns) => [columns, ...rows.map(r => columns.map(c => r[c] ?? ''))]
    .map(line => line.map(cell => (/[",\n\r]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : cell)).join(','))
    .join('\n') + '\n';
  // The visitors this browser's machine has kept, and forgetting them.
  MusicEngine.localVisitors = (storageKey = DEFAULTS.storageKey) => MusicEngine.prototype._load.call({ options: { storageKey } });
  MusicEngine.clearLocalVisitors = (storageKey = DEFAULTS.storageKey) => localStorage.removeItem(storageKey + ':visitors');
  // How many of the songs data/index.json still fits: { songs, upToDate }. The rest are new or changed.
  MusicEngine.checkIndex = (data, index, visitors = null) => {
    const e = Object.create(MusicEngine.prototype);
    e.options = { ...DEFAULTS, visitors, storageKey: 'index-check' };
    e._rows = rowsOf(data);
    e._build();
    const built = new Map(((index && index.songs) || []).map(x => [x.id, x.h]));
    return { songs: e.songs.length, upToDate: e.songs.filter(s => built.get(s.id) === textKey(songText(s))).length };
  };

  window.MusicEngine = MusicEngine;
})();
