# Dense lyric-led music video

The video makes the song easier to understand. A connected story, linked
vignettes, and a blend of both are all valid. A fixed protagonist is optional;
the song's meaning chooses its people, places, and events.

The workflow makes a short arc first, then plans each timed lyric cut in order.
The current cut anchors its image. The whole lyric sheet and teaching card
resolve meaning and section progression; the previous two visual prompts guard
against repetition. A changed actor, event, place, time, or subject makes a
hard scene change. Repeated chorus lines return with a new event or consequence
that develops their meaning. The bridge shifts understanding, and the final
chorus gives the clearest synthesis.

Song comprehension comes first. The configured character is optional and may
be Yiniana, Claudia, or absent. Its identity reference and wardrobe are used
only in scenes that feature that named character. Lip-sync is optional. A
single LTX segment is capped at 12 seconds.

## Run the video

Run from the pyash root:

```sh
cd /home/htaf/pyac/pyash-dev
node world/house/radio/command/yiniana_video.mjs christian-delusion plan
node world/house/radio/command/yiniana_video.mjs christian-delusion proof
node world/house/radio/command/yiniana_video.mjs christian-delusion render
```

`plan` writes the arc and cut-by-cut scene plan. `proof` creates representative
still images and image-grounded motion prompts. `render` completes missing
stills, motion prompts, LTX clips, and the full song video with aligned karaoke
captions. Existing completed assets are reused when a run resumes. All model
and GPU work goes through GPU Housekeeper.

The default profile is `world/house/radio/video/yiniana.json`. For the first
song-led run with no fixed character:

```sh
PYA_RADIO_VIDEO_PROFILE=world/house/radio/video/story-led.json \
  node world/house/radio/command/yiniana_video.mjs christian-delusion plan
```

To select Claudia instead:

```sh
PYA_RADIO_VIDEO_PROFILE=world/house/radio/video/claudia.json \
  node world/house/radio/command/yiniana_video.mjs christian-delusion plan
```

The planner can select recurring and one-off story characters from the song;
Yiniana and Claudia remain optional profiles for later comparisons.

## Inputs and outputs

The planner reads the sectioned lyric sheet, aligned SRT, and (when present)
the song's teaching card from the runtime radio catalogue. The full lyrics are
the primary evidence. The card supplies teaching context as a secondary input;
its suggested imagery is not passed through as a shot list.

The arc, per-cut prompts, scene manifest, stills, clips, and final video live
under:

```text
artifacts/radio-video/<song-id>/<run-key>/
```

`visual-poem-plan.json` stores the accepted plan. `visual-poem-refinery.json`
records the arc and each completed cut prompt so an interrupted plan can resume.
The finished video is `music-video.mp4`.
