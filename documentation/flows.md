# Working on the radio: the flows as they stand

This is the handoff note. `documentation/zvorygin-radio.md` is the reference —
it explains *why* everything is the way it is, and it is worth reading in full.
This note is the short version: what runs, what writes what, and the traps that
have actually bitten someone. Read this first, then go to the reference for the
reasoning.

Two things are true of the whole house and worth saying once:

- **Run from the pyash root**, never from here.
  `cd /home/htaf/pyac/pyash-dev && node --test world/house/radio/quiz/*.test.mjs`
- **A `.pya` file carries no `//` comments.** A comment line is a sentence, and
  its last word becomes the mood. Use quoted `text` facts.

---

## 1. The two folders called `radio/`

| Folder | Git | Holds |
| --- | --- | --- |
| `world/house/radio/radio/` (here) | tracked | `topics.txt`, `rotation.txt`, `channels.txt`, `imports.txt` — the curated config |
| `$RADIO` = `$PYA_RADIO_CATALOGUE/..` | runtime, not tracked | `audio/{day,night,christian}/`, `lyrics/`, `experiments/` |

`PYA_RADIO_CATALOGUE=/home/htaf/pyac/pyash/radio/audio` on this machine. **If a
command finds no songs, check this variable first** — a wrong value scans an
empty folder and reports zero songs rather than an error.

---

## 2. What actually runs

| Unit | Command | Purpose |
| --- | --- | --- |
| `yiniana-radio.service` | `command/yiniana_radio.mjs` | the station: serves every channel |
| `yiniana-radio-christian.service` | `command/yiniana_producer.mjs` | fills the **christian** channel |
| `yiniana-radio-producer.service` | `command/yiniana_producer.mjs` | the original, **for every channel**; stopped |
| `yiniana-radio-producer.timer` | — | wakes the original every 6 h |

Two producers exist because they point at different channels through
`PYA_RADIO_PRODUCER_CHANNEL`. They must not both run against the same channel.
Check before starting one:

```sh
systemctl --user is-active yiniana-radio.service yiniana-radio-christian.service yiniana-radio-producer.service
```

`journalctl --user -u yiniana-radio-christian.service -f` is how you watch a fill.

---

## 3. The song-production flow, in order

This is the spine. Everything else hangs off it.

```
1. PICK     buildWorkList        every lane of the channel with no song yet
2. SHEET    ensureSheet -----.
3. NAME       ensureSongName  |  before the render: the name decides the title
4. STYLE      chooseSongStyle |  the style and the key, from the song's words
5. RENDER     renderSeed      |  one whole render per seed
6. TRIM       trimSong        |  clip what has stopped being music  ← inside the loop
7. HEAR       score           |  the transcript: what the house heard
8. SCORE      lyric recovery  |  how much of the sheet came back
9. PUBLISH    publishSong     |  into `audio/<channel>/`, never a `.part`
10. KEEP      transcript, aligned srt, ID3 tags
```

**Step 6 is inside the render loop, deliberately.** Trimming after the hearing
would time the words against a longer file than the one on the air.

### 3.1 The sheet: every song gathers its own source

A lane's song in one voice is **not** the lane's song in another. `ensureSheet`
passes `--scope <engine>` to the lyrics chain, so:

```
lyrics/source-<engine>-<topic>.txt     its own corpus draw
lyrics/teaching-<engine>-<topic>.txt   its own learn card
lyrics/song-<engine>-<topic>.txt       its own words
lyrics/name-<engine>-<topic>.txt       its own title
```

The **day** channel is the exception: it is not `own`, so it uses the unscoped
names (`song-<topic>.txt`, `name-<topic>.txt`). Everything else is scoped.

**Nothing is copied between voices.** The old code copied the lane's sheet into
the night voice; that is what made every night song a re-render of a day one,
and it is gone. Do not bring it back.

### 3.2 The night refinery

The `night` channel declares `kind=night` in `radio/channels.txt`. That selects
`module/hymn_manuscript_night.pya` through
`examples/yiniana-radio-hymn-night.pya`, for both a new card and an existing
one. It writes its own six-section lyric form directly:

```
[Verse] [Verse] [Chorus] [Bridge] [Chorus] [Outro]
```

The closing chorus keeps the first three lines and turns the last. The target
is 190–220 words, with calm, reflective language and breath-length lines. The
producer passes the channel's computed capacity to the night verifier and
refuses a sheet outside its word budget; it does not post-prune the night form.

The shared `module/hymn_manuscript_core.pya` owns source analysis and the
section verify-and-retry ceremony used by the day, Christian, and night
composers. Each composer owns its lyric prompts and section order.

### 3.3 Lyrics must be unique

`program/library/lyrics_identity.mjs` is the rulebook. Before any render,
`findReusedLyrics` refuses a sheet whose words the catalogue already sings
(identical, or ≥85% the same words, compared by what a listener hears —
section marks, case and punctuation dropped). The render is the expensive part,
so this is checked first. A "song" that repeats another's words is not a song.

### 3.4 Titles belong to words

- **Same words → same title.** Two voices singing one song share its title.
- **Different words → different title.** `findTakenTitle` refuses a title whose
  current holder sings different words, and the producer names again (3 tries).
- When the same title *is* legitimately shared, the voice is written beside it:
  `"God Remembers All (night)"`. The day channel is the station itself and
  stays bare.

`command/yiniana_retitle_catalogue.mjs` applies all of this to a catalogue that
already exists, without re-rendering. Run it with `--dry-run` first.

### 3.5 Style and key are chosen per song

`chooseSongStyle` asks the mind for **the tags this song adds**, inside the
channel's base style. `combineStyle` joins them: the base is guaranteed, and a
variation that copies the base or names a different singer is dropped.

The answer may end with a key. `splitKey` lifts it out (the caption is for the
music model, the key is the encoder's own field) and the render gets it as
`keyscale`. **`auto` is only valid on the SFT encoder** — the turbo node accepts
only named keys, and passing `auto` fails the render.

### 3.5 Both ends are trimmed

`command/yiniana_trim_tails.mjs`, called by `trimSong`:

- **Tail**: dead when neither the vocal band (200–3500 Hz) nor the low band
  (30–200 Hz) has moved for **12 s**. 12 s, not 8, because a fade is a song
  ending and the lower bar cut `az-upbeat`'s fade-out.
- **Head**: cut only for **absolute silence** below −45 dB. A quiet intro is
  music at low volume — measured at −30 to −38 dB across this catalogue — and
  cutting it cuts the song's opening.

The tag is read before the cut and written back by hand after it. ffmpeg's
`-map_metadata` **silently drops `COMM` and rewrites `TDRC` into `TYER`**; if
you copy metadata with ffmpeg, check the day survived.

---

## 4. The station's flow

```
buildProgramme  (every 15 s)
   |
   +-- stationProgrammes()   re-reads topics, rotation, channels  ← must stay per-tick
   +-- scanCatalogue(folder)  the channel's folder is its programme
   +-- orderTracks()
   |
   +-- applyProgrammes()      no-op if the programme did not change
```

**The folder is the programme.** `audio/christian/` *is* the christian
programme. A channel with a folder ignores the rotation contract entirely; a
channel without one falls back to the contract. So removing a song from
`rotation.txt` does **not** stop it playing if it sits in a folder — move the
file.

`applyProgrammes` re-reads the programmes on every tick. It once read them once
at startup and reused the contract forever, so a song added to the rotation
never appeared; the rescan's own comment claimed otherwise. Do not hoist that
call back out of the loop.

---

## 5. The page a listener reads

- **The words are a plain dump** of the sheet — `[Verse]`, lines, blank line.
  Not per-line headings and not timecodes. The ticker needs timings; a reader
  does not.
- **The teaching card is shown whole**, rendered, never as a download.
- **The card is looked up for the song's voice first**
  (`teaching-christian-delusion.txt`) and only then for the lane. Missing this
  made a song about delusion show no teaching and never say the word.
- `lyrics.json` returns timed lines for the ticker; `/song/<slug>` is the page.

---

## 6. Traps that have actually bitten

| Symptom | Cause |
| --- | --- |
| A mind call hangs for minutes, then times out | the GPU job queued into a world nothing drains. Check `world root` in `configure/secret.pya` and that only one worker's folder is being used |
| A song's words are timed wrong | the transcript was made before a trim, or from another voice's sheet |
| `keyscale: 'auto' not in (list of length 34)` | `auto` is SFT-only; name a real key |
| A page says the words were never written | `christian` was not in `ENGINE_PREFIXES`, so the topic read as `christian-forgiveness` |
| Every song of a channel sounds the same | the mind was asked for the whole caption and copied the base; ask for the variation and let `combineStyle` join |
| A male voice on a female-led channel | a variation tag naming a singer; `namesASinger` strips it |
| `Unknown mood: target` from a naming run | the python was run with the wrong root; use `PYASH_ROOT` from `roots.mjs` |
| A retired song comes back | it is still in `imports.txt`; the importer reads a missing file as work to do |

---

## 7. Adding a lane

1. Add the word to `radio/topics.txt`, in the section that matches it (the
   heart, what it means, a person's weather, other people, what changes, the
   edges).
2. **Check the corpus supports it**: `grep -rli "<word>" /home/htaf/channelingtxt
   | wc -l` should be **40 or more sessions**. Below that the lane runs dry, and
   its rebuilds keep circling the same small pool. State the count in the commit.
3. The day and christian channels carry `*`, so both pick it up. A slow channel
   names its lanes — add it to the `night` line of `radio/channels.txt` only if
   its words are sparse enough to be sung slowly.

---

## 8. Checking your work

```sh
cd /home/htaf/pyac/pyash-dev

node --test world/house/radio/quiz/*.test.mjs    # the house: ~350 tests, ~15 s
node --test quiz/music_comfyui_runner.test.mjs   # the shared runner
node command/check_house_api.mjs                 # does the house still reach pyash
curl -s http://127.0.0.1:8090/status.json?channel=night
```

`node command/check_doc_prose.mjs` after editing prose. Run
`node command/vocab_suggest.mjs <file>` after touching a `.pya` example.

**A quiz for every new path**, happy and guard. The suite is fast, so there is
no excuse.

---

## 9. The house's own conventions

From `AGENTS.md`, which is authoritative:

- No Python. `.pya` and Node `.mjs` only.
- One verb family per file; ESM, 2-space indent, trailing semicolons, double
  quotes, camelCase.
- Never loosen the alignment gate in `lyrics_to_srt_from_timing.mjs` (0.350
  document-anchor coverage). The radio's placement is a separate path with its
  own bar. **Respect a refusal.**
- Commit with a short imperative lower-case subject, and push.
- Prefer config facts over new CLI flags.
- GPU work goes through the GPU housekeeper, one heavy job at a time.
