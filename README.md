![radio](icon.png)

# The radio house

Zvorygin Radio: the station, the songs it makes, and the words it sings them
with.

This is a house — its own project, checked out under pyash's `world/house/`.
Everything specific to the radio lives here. Pyash above it keeps only what is
general: the interpreter, the configuration surface, the runners that call the
GPU housekeeper, and the text helpers that other houses also use.

**Working here for the first time? Read [`AGENTS.md`](./AGENTS.md).** It has the
orientation, the two generators step by step, the conventions, the usual jobs, and
the one measured trap that silently ruins renders.

## What is here

| Folder | What it holds |
| --- | --- |
| `program/library/` | the radio's own modules: the catalogue, the station, the ticker, the tempo, the channels, the page, the mp3 and the id3 readers, and `roots.mjs` which finds pyash |
| `command/` | the commands: the station, the producer, the transcribe pass, the song import, the tagger, the lyrics chain |
| `module/` | the pyash ceremonies the commands drive (`radio_*.pya`, `hymn_manuscript.pya`) |
| `examples/` | the pyash programs those ceremonies are run as |
| `quiz/` | the house's automated checks |
| `radio/` | the curated config: the lanes, the rotation, the channels and the import manifest |
| `video/` | Yiniana's identity and wardrobe profile, ComfyUI pipeline settings, and run notes |
| `documentation/` | the flows (`flows.md` — start here), the station (`zvorygin-radio.md`), the lyric refinery, and the [music-video story workflow](./documentation/radio-video-story.md) |

The songs are not here. The catalogue and the lyrics are runtime data outside
the repository, named by `PYA_RADIO_CATALOGUE` — see `AGENTS.md` §2, which
explains the two different folders both called `radio`.

## Running it

The commands are run from the pyash root, the way every house is:

```sh
# the station
node world/house/radio/command/yiniana_radio.mjs

# the producer: one song per run, or looping
node world/house/radio/command/yiniana_producer.mjs

# hear the songs that have no transcript yet
PYA_RADIO_CATALOGUE=/home/htaf/pyac/pyash/radio/audio \
  node world/house/radio/command/yiniana_transcribe_catalogue.mjs

# refine the story, review three identity proof frames, then render
node world/house/radio/command/yiniana_video.mjs christian-delusion story
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

The quizzes likewise:

```sh
node --test world/house/radio/quiz/*.test.mjs
```

## Reaching pyash

The house imports pyash two ways, both by relative path so a checkout is
self-contained:

- **Modules** climb four levels: `../../../../program/library/...`. A house
  cannot reach pyash any other way, and that is deliberate — the relative climb
  is the contract `command/check_house_api.mjs` checks.
- **Commands** the house runs (the interpreter, the GPU runners) are named from
  the pyash root at run time, which `program/library/roots.mjs` works out from
  the house's own place rather than from the working directory.

When the house needs something pyash does not have, that is a change to pyash.
When pyash needs something only the radio wants, it belongs here.
