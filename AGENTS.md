# Working in the radio house

A guide for an agent who has been dropped into this repository and needs to
find its way, change something, and know it still works.

Read this first. `README.md` says what the house is; this says how to work in
it. The deep detail is in `documentation/`: `zvorygin-radio.md` for the station
and the chain, `hymn-manuscript-refinery.md` for the lyric refinery.

---

## 1. What this is, in one paragraph

Zvorygin Radio is a radio station that makes its own music. For each lane (one
word, like `peace` or `patience`) it writes a lyric sheet, renders it to mp3
with ACE-Step through ComfyUI, and plays it on a plain HTTP mp3 stream. A
listener reads the words as they are sung. The station, the producer, the
lyrics chain and the words are all here.

**The songs are not.** The catalogue is runtime data outside the repository, at
pyash's `radio/audio/`, named by `PYA_RADIO_CATALOGUE`. Never expect to find an
mp3 in this tree.

---

## 2. Orientation: where everything is

| What | Where |
| --- | --- |
| the station: streams, channels, page, words | `command/yiniana_radio.mjs` |
| makes songs the catalogue is missing | `command/yiniana_producer.mjs` |
| lyrics steps 1–2: excerpts and the learn card | `command/yiniana_lyrics_chain.mjs` |
| lyric step 3: the hymn ceremony | `module/hymn_manuscript.pya`, run by `examples/yiniana-radio-hymn.pya` |
| trims a dead tail or a silent head | `command/yiniana_trim_tails.mjs` |
| what makes two songs one song: words and titles | `program/library/lyrics_identity.mjs` |
| gives a title back to the song it belongs to | `command/yiniana_retitle_catalogue.mjs` |
| one song's style and key, from its own words | `module/radio_song_style.pya`, `program/library/style.mjs` |
| hears songs, keeps the words with times | `command/yiniana_transcribe_catalogue.mjs` |
| brings old songs into the rotation | `command/yiniana_song_import.mjs` |
| writes the tags a player reads | `command/yiniana_tag_catalogue.mjs` |
| the radio's own modules | `program/library/*.mjs` |
| the lanes | `radio/topics.txt` |
| what the day channel plays first | `radio/rotation.txt` |
| the channels | `radio/channels.txt` |
| songs imported from before the radio | `radio/imports.txt` |
| the tests | `quiz/*.test.mjs` |

The commands are thin: they wire the ceremonies in `module/` to files, config
and the GPU. The logic that matters lives in `program/library/`.

**Before touching the produce path, read `documentation/flows.md`.** It is the
short version of how a lane becomes a song and how a song reaches a listener,
in order, with the traps that have actually bitten someone.

**Two folders are called `radio/`, and they are not the same thing:**

| Folder | Tracked here? | What it holds |
| --- | --- | --- |
| `radio/` (in this repo) | yes | the curated config: lanes, rotation, channels, imports |
| `$RADIO/` (`$PYA_RADIO_CATALOGUE/..`) | no, runtime | `audio/{day,night,christian}/` the mp3s, `lyrics/` the sheets and words |

`$RADIO` is `/home/htaf/pyac/pyash/radio` on this machine. If a command seems
to find no songs, the first thing to check is `PYA_RADIO_CATALOGUE` — a wrong
value scans an empty folder and reports zero songs rather than an error.

**The channel folder is the programme.** `audio/night/` is every song the night
channel plays, and a song joins that channel by being moved into that folder.
Removing a song from `rotation.txt` does not stop it playing; moving the file
does.

---

## 3. Running it

Run from the **pyash root**, not from this folder:

```sh
cd /home/htaf/pyac/pyash-dev          # the pyash checkout this house lives in
```

That is the convention: this house is a checkout under `world/house/`, and both
the config surface and the interpreter belong to pyash above it.

```sh
# 1. the tests — run these before and after any change (~15 s)
node --test world/house/radio/quiz/*.test.mjs

# 2. write lyrics for one lane (needs the channeling corpus and a model)
node world/house/radio/command/yiniana_lyrics_chain.mjs peace <radioDir>

# 3. render one song (needs ComfyUI + the GPU housekeeper)
PYA_RADIO_CATALOGUE=/home/htaf/pyac/pyash/radio/audio \
  node world/house/radio/command/yiniana_producer.mjs

# 4. the station
node world/house/radio/command/yiniana_radio.mjs
#    then GET http://127.0.0.1:8090/?channel=night

# 5. hear songs that have no transcript yet
PYA_RADIO_CATALOGUE=/home/htaf/pyac/pyash/radio/audio \
  node world/house/radio/command/yiniana_transcribe_catalogue.mjs
```

The station and the producer run as systemd user units:
`systemctl --user status yiniana-radio.service yiniana-radio-producer.service`.

---

## 4. The two generators you will care about

### Lyrics: how a sheet is written

A sheet is written three steps deep, and each step is a separate artifact on
disk. Understanding that layout is most of understanding the generator.

The lyrics folder is **beside the catalogue**, which is runtime data outside this
repository. With `PYA_RADIO_CATALOGUE=/home/htaf/pyac/pyash/radio/audio`, the
lyrics are in `/home/htaf/pyac/pyash/radio/lyrics/`:

```
$RADIO/lyrics/source-<topic>.txt      step 1  excerpts grepped from the corpus
$RADIO/lyrics/teaching-<topic>.txt    step 2  the learn card (a distilled brief)
$RADIO/lyrics/song-<topic>.txt        step 3  the sheet: [Verse] / [Chorus] lines
$RADIO/lyrics/name-<topic>.txt                the song's title
$RADIO/lyrics/song-<topic>.srt                the words the house heard, with times
$RADIO/lyrics/song-<topic>.aligned.srt        the sheet's lines placed on that hearing
```

`$RADIO/lyrics/source-night-<topic>.txt` and `teaching-night-<topic>.txt` are the
night song's own research; `song-night-<topic>.txt` is its distinct short-form
sheet, `name-night-<topic>.txt` its title, and its transcript and alignment are
timed by its own hearing.

**Step 1–2** are `command/yiniana_lyrics_chain.mjs`. It greps the topic out of
`/home/htaf/channelingtxt` into a source file, then distils that into a learn
card. A card that already fits is reused — the card is the slow part, so it is
never written twice.

**Step 3** is the hymn refinery: `module/hymn_manuscript.pya`. It writes one
section at a time (verse, verse, chorus, verse, chorus, bridge, chorus, outro),
and each section goes through a verify-and-retry loop with an LLM judge. It is a
pyash **refinery**: a ceremony with checks that retries itself. See
`documentation/hymn-manuscript-refinery.md` for the section targets, the gates,
and why the section tags must be spelled `[Verse]` / `[Chorus]` exactly.

The lyric entry points, and the difference matters:

- `examples/yiniana-radio-hymn.pya` — from an existing learn card. This is what
  the ordinary day producer uses.
- `examples/yiniana-radio-hymn-christian.pya` — the Christian lyric contract.
- `examples/yiniana-radio-hymn-night.pya` — the night programme's own short
  hymn form and lyric requirements.
- `examples/yiniana-radio-lyrics.pya` — the full chain, all three steps.

**Night songs have their own words and refinery.** They gather a scoped source
and teaching card, then write a calm, reflective night hymn with two verses,
two choruses, a bridge and an outro. The target is 190–220 words, with lines
written to be sung breath by breath. The night sheet is not copied from the day
sheet.

### Songs: how a render becomes a published song

`command/yiniana_producer.mjs`. One run publishes one song, unless looping.

1. **Pick the work.** `buildWorkList` — every lane of every channel that has no
   song yet. The catalogue folder is the truth: a file that exists is done.
2. **Ensure the sheet.** Write it if missing (see above).
3. **Name the song** before it is sung, from the sheet, into `name-<topic>.txt`.
4. **Render seeds.** `music_comfyui_runner.mjs` through the GPU housekeeper,
   one job at a time. Each seed is a whole render.
5. **Hear it.** The hear lane (`examples/yiniana-radio-hear.pya`) transcribes
   the render; `yiniana_lyric_recovery.mjs` scores how much of the sheet's
   n-grams came back.
6. **Choose the winner.** The seed that carries the most words, above
   `radio producer min recovery` (10%).
7. **Publish.** Copy beside the catalogue, tag it, keep its words, align the
   sheet to what was heard, rename into place.

**Length is derived, not chosen.** `program/library/length.mjs` sets a song's
length from its word count and the channel's tempo. The configured
`radio producer durations` is a *ceiling*, and the default 240 s ceiling is
measured: ACE-Step XL turbo sings at 175 s and 240 s and comes back
**instrumental at 282 s**. If you raise the ceiling past that, songs lose their
voice — and nothing errors, you just get music. That is the single most
surprising trap in this repository.

**A song is named from its own words.** Not from its lane: a listener sees
"Choose Calm Acceptance over Angry Release of Fire", never "Anger".
`module/radio_song_name.pya` asks the mind for the line the song repeats,
shortened to its heart; `command/extract_song_name.mjs` reads it back as a title
and throws away the mind's chatter. The name is kept in `name-<topic>.txt` and
stamped into the mp3's ID3 tag, which is what the page shows. A song with no
name file shows its lane title-cased — so if you see a bare one-word title on the
station, that song predates the naming and should be given a name (see §6).

**The words on the page** come from `program/library/ticker.mjs`: the house's
alignment first, then the placement of sheet lines on heard words, then an
even spread. The raw ASR is never shown to a listener.

### The station keeps making songs

A lane with no song gets one. That alone makes a station that fills up and then
stands still, and it is balanced however the filling happened to go.

Every pass also **rebuilds** a lane: it reads a different subset of the corpus
for that teaching, runs the learn pass again, writes new words, and sings them in
the channel's voice with a style chosen for the new words. The song it replaces
is kept in `radio/experiments/replaced/`, named for the moment it was replaced,
so the two readings can be compared and the old one put back.

That needs the research to actually differ, which it did not: the corpus is
walked in sorted order and the source is capped at 40 files, so every rebuild of
a topic read the same first 40 files and wrote the same song. `collectTopicExcerpts`
now finds every file that speaks of the topic and draws a subset at random, and
`--fresh` makes the chain learn the teaching again instead of keeping the card
that describes the previous reading.

`radio rebuild count` is how many rebuilds a pass may make; `0` leaves the
station filling gaps only.

### How long a song may be, and what fits

A song is as long as its words take to sing, and a slow channel sings **fewer
words a second**: the day programme's density (1.8 words/s at 128 bpm) stretched
over 75 bpm is 1.06 words/s. The ceiling is 240 s, because at 282 s ACE-Step
returns an instrumental with no voice at all.

So the words a channel can carry are

- day: `240 x 1.8 x 128/128` = **432 words**
- night: `240 x 1.8 x 75/128` = **253 words**

A full day or Christian hymn sheet is about 300-370 words. The night refinery
writes a shorter 190-220 word sheet directly, with fewer sections, so the words
fit the slower pace instead of being carried over from the day form.

`program/library/length.mjs` now says so plainly: `sheetFits` reports how fast a
sheet would actually be sung, and `lyricCapacity` is the number to stay under.

`program/library/shape.mjs` shortens a sheet by **taking sections away**, never
by asking a model to say the same thing in fewer words: `full` is the shape the
ceremony writes, then `short` (two verses, the first chorus, bridge, the LAST
chorus, outro), then `brief`. Lines are never paraphrased, the closing chorus is
always kept, and the full sheet is saved beside the short one as
`<sheet>.full.txt`. A sheet that still does not fit at the briefest shape is
**refused**, not crammed.

The night refinery writes its short form directly. Its producer path enforces
the word budget without silently pruning that form.

### Balance

`program/library/balance.mjs` counts what the catalogue holds per lane and per
channel voice, and `pickRebuildLane` draws a lane to rebuild weighted toward the
lanes that hold the fewest songs — so rebuilding repairs balance as it goes.

A small channel is not a channel that wants fewer songs. Night holds fewer lanes
because few sheets are sparse enough to be sung slowly, so a lane is compared
with the lanes of its own channel, never with the whole catalogue.

Every song carries its lane in the ID3 genre frame (`TCON`), not only in the tail
of the comment: a song's lane is something the station counts, and prose is not
countable.

### One style per song, starting from the channel's voice

This is the station's voice: a channel keeps **one style it sings in**, and each
song is allowed to move within it. `program/library/style.mjs` and
`module/radio_song_style.pya` ask the mind for a style, given the song's own
sheet and the channel's base style as the starting position. The mind is told to
keep the voice and the production and to let the song's images choose the mood
and instruments.

The base style is the channel's line in `radio/channels.txt`. A channel that
says `-` instead — the day channel does — carries the style the workflow already
sings in, and `program/library/workflow_style.mjs` reads it out of the workflow
file (`music/<backend>/<workflow>.json`). So the day songs start from the
electroclash caption and the night songs from the Mennonite hymn, and neither
starts from nothing: an empty base is an invitation to invent a new singer.

It is on by default and turned off by one config fact:

```
exists su name radio producer song style ob bool truth be default ya
```

When it is on, each render records the style it used in the producer's summary
(`style`, `styleIsBase`), and both artifacts land in
`artifacts/radio-producer/<topic>-style-request.txt` and `-style.txt` — so a
style that went wrong can be read back: what the mind was asked, and what it
answered.

A mind that answers with nothing leaves the song in the base style. The reply is
read defensively by `command/extract_song_style.mjs`: labels, quotes, bullets and
chatter are stripped, and a caption longer than the renderer takes is cut at a
tag boundary. The mind sometimes obeys the "no bpm tag" rule loosely — grace came
back with `75 bpm` in the caption — which is harmless (it matches the channel)
but worth knowing when reading a style back.

### The station

`command/yiniana_radio.mjs` serves each channel as a plain mp3
(`/<channel>.mp3`), plus `/playlist.json`, `/lyrics.json`, `/events` (SSE),
`/listen/<name>` (a song in the page's player) and `/song/<name>` (a download).
It rescans the catalogue every few seconds, so a new song joins without a
restart. A channel is one line of `radio/channels.txt`:

```
<name> | <engine> | <bpm> | <style> | <lane>, <lane>, ...
```

`*` means every lane. The first channel is the default and plays
`radio/rotation.txt` first.

**The stream keeps a lead.** `program/library/station.mjs` holds the last
`LEAD_SECONDS` (a minute) of audio and hands it to a listener the moment they
connect. That is what lets a phone walk between wifi zones without the music
stopping: the browser already holds the minute. A listener who joins mid-song
starts where the station is, with a full buffer — it is a broadcast, so they do
not hear the start of the song.

**Two players, on purpose.** The page shows a plain play/pause button for the
live stream and hides the native `<audio>` player: a broadcast has no position
to scrub to, and a seek bar on an endless stream is a lie. Clicking *Listen* on
a catalogue song swaps in the native player, where seeking is exactly what a
listener wants. `showMode()` is the single place that decides which is visible.

---

## 5. Conventions that will bite you

From pyash's `AGENTS.md`, plus what is specific here:

- **No Python.** `.pya` and Node `.mjs` only.
- **`.pya` files carry no `//` comments** — a comment line is parsed as a
  sentence and its last word becomes the mood. Use quoted `text` facts.
- **One verb family per file**; ESM, 2-space indent, trailing semicolons,
  double quotes, camelCase.
- **A quiz for every new code path**, happy and guard. The house has 346 tests
  across 33 files and the whole suite runs in about 15 seconds, so there is no
  excuse for skipping it.
- **Do not loosen the alignment gate.** The 0.350 document-anchor coverage in
  `command/lyrics_to_srt_from_timing.mjs` (pyash) protects the karaoke videos.
  The radio's placement is a separate path with its own bar. Respect a refusal.
- **Commit with a short imperative lower-case subject**, and push.
- Prefer config facts over new CLI flags.
- GPU work goes through the GPU housekeeper, one heavy job at a time.

---

## 6. Changing things: the usual jobs

**Add a lane.** Add the word to `radio/topics.txt`, in the section that matches
it. **Check the corpus supports it first** — `grep -rli "<word>"
/home/htaf/channelingtxt | wc -l` should be 40 or more sessions. Below that the
lane runs dry and its rebuilds keep circling the same small pool. Say the count
in the commit; `delusion` sits exactly on the floor at 40 for the whole word
family. For a slow channel, also add it to the night line of
`radio/channels.txt`.

**Add a channel.** Add a line to `radio/channels.txt`. The engine is the voice
*and* the folder: its songs are `audio/<engine>/<engine>-<topic>.mp3` and carry
their own source, card, sheet and name (`<kind>-<engine>-<topic>.*`). Add the
engine to `radio producer engines` and `radio producer durations`.
**If the engine is new, add it to `ENGINE_PREFIXES` in
`program/library/catalogue.mjs`** — a missing prefix makes the topic read as the
rest of the filename and its sheet lookup fails silently.

**Re-render a song.** Delete its file from the catalogue folder (the producer
treats a missing file as work to do), then run the producer. Prefer moving it
aside over deleting.

**Retire a song.** Move it out of `audio/<channel>/` into `audio-experiments/`,
and remove its line from `radio/imports.txt`. The move alone is not enough: the
importer reads a missing file as work to do and copies it straight back.

**Give a title back to the right song.** `command/yiniana_retitle_catalogue.mjs`
applies the identity rules to a catalogue that already exists — renaming a song
whose words differ from the song that owns its title, and writing the voice
beside a title that is legitimately shared. `--dry-run` first. No re-render.

**Trim a song's ends.** `command/yiniana_trim_tails.mjs`. It runs as part of
production; use it on a catalogue that predates that. `--dry-run` first,
`--tail N` to move the dead-tail bar, `--silence-db N` for the head. It writes
the tag back by hand because ffmpeg's metadata copy loses `COMM` and the day.

**Change how lyrics are written.** `module/hymn_manuscript.pya` — section
prompts and the check series at the bottom of the file. Every new path needs a
quiz in `quiz/`.

**Change song length.** `program/library/length.mjs`. Read the ceiling note
above first.

**Change a channel's voice, pace or style.** One line of `radio/channels.txt`:
`<name> | <engine> | <bpm> | <style> | <lanes>`. The style is the base every
song of that channel varies inside; `-` means the workflow's own caption. Do not
put a key in it — the key is the song's choice.

**Change what a listener sees.** `program/library/song_page_html.mjs` (the page
and its lyrics block), `program/library/song_page.mjs` (what the page is built
from), `program/library/ticker.mjs` (which line is now).

**Name a song that only shows its lane.** Run the naming ceremony against the
sheet, then stamp the tag into the audio — both are what the producer does:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-song-name.pya \
  ob filename "$RADIO/lyrics/song-<topic>.txt" to name sheet ya \
  ob filename "$RADIO/lyrics/name-<topic>.txt" to name target
```

then re-run the tagger (`yiniana_tag_catalogue.mjs`) so the mp3 carries the name.
The station rescans and shows it without a restart.

**Change how lyrics are written.** `module/hymn_manuscript.pya` — section
prompts and the check series at the bottom of the file. Every new path needs a
quiz in `quiz/`.

**Change song length.** `program/library/length.mjs`. Read the ceiling note
above first.

**Change what a listener sees.** `program/library/page.mjs` (the page) and
`program/library/ticker.mjs` (which line is now).

**Name a song that only shows its lane.** Run the naming ceremony against the
sheet, then stamp the tag into the audio — both are what the producer does:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-song-name.pya \
  ob filename "$RADIO/lyrics/song-<topic>.txt" to name sheet ya \
  ob filename "$RADIO/lyrics/name-<topic>.txt" to name target
```

then re-run the tagger (`yiniana_tag_catalogue.mjs`) so the mp3 carries the name.
The station rescans and shows it without a restart.

---

## 7. Checking your work

```sh
# the house's own tests — the minimum bar
node --test world/house/radio/quiz/*.test.mjs

# pyash's suite, when you touched a shared module
cd /home/htaf/pyac/pyash-dev && node --test quiz/*.mjs

# does this house still reach pyash correctly?
node command/check_house_api.mjs

# is the station still up and playing?
curl -s http://127.0.0.1:8090/status.json?channel=night
```

If you touched a `.pya` example, `node command/vocab_suggest.mjs` against it,
and run `node command/check_doc_prose.mjs` after editing documentation.

---

## 8. The one thing not to break

The house reaches pyash by **climbing four levels**: `../../../../program/...`.
That relative climb is the contract `command/check_house_api.mjs` checks, and it
is why the tests run from the pyash root. Commands that pyash runs for the house
are named from the pyash root instead, which `program/library/roots.mjs` works
out from the house's own place. If you move files, those two mechanisms are what
you must keep working.
