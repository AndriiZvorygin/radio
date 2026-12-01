# Lyric-led visual-poem music video

The video is a sequence of images that helps the listener understand the song.
The lyrics lead; a continuous plot is optional. Each timed lyric cut receives a
specific visual beat. Images can move between people, places, performance,
symbolic moments, and linked vignettes. Their progression should deepen the
song's ideas, shift perspective at the bridge, reach its strongest synthesis in
the final chorus, and settle in the outro. This is a visual and emotional arc,
not a required character story.

Song comprehension is primary. Yiniana is an optional supporting spirit guide,
with no minimum screen time and less than two-thirds of lyric duration when she
appears. Lip-sync is optional and may be used when it adds to a scene. The
teaching card gives context checked against the lyrics; its suggested scenes
and gestures do not dictate the video.

## Run the video

Run from the pyash root:

```sh
cd /home/htaf/pyac/pyash-dev
node world/house/radio/command/yiniana_video.mjs christian-delusion render
```

`render` runs the entire pipeline: Qwen 3.8 27B plans the lyric-led visual
poem through GPU Housekeeper; FIBO2 edits the images with Yiniana's identity
reference only in the scenes that include her; Qwen 3.5 9B reads each edited
image and writes its motion prompt; LTX 2.5 renders the scenes; and the command
assembles the full song video with karaoke captions. It does not stop for a
separate proof-frame approval step. Existing finished assets are reused when a
run is resumed.

The prompt asks for one beat per timed lyric cut, in order. Adjacent cuts share
one image and LTX segment only when one continuous visual moment carries them
and the combined duration fits within 12 seconds. Every other cut starts a new
scene. The plan discourages repeated actions, compositions, and tableaux while
allowing a returning visual to gain meaning across choruses.

Plan-only and proof modes remain available for inspection:

```sh
node world/house/radio/command/yiniana_video.mjs christian-delusion plan
node world/house/radio/command/yiniana_video.mjs christian-delusion proof
```

The proof mode creates representative stills and image-grounded motion prompts.
It is optional; the full render creates any missing stills itself.

## Inputs and outputs

The planner reads the sectioned lyric sheet, aligned SRT, and (when present)
the song's teaching card from the runtime radio catalogue. The full lyrics are
the primary evidence. The card supplies its core teaching and progression as
secondary context; its suggested imagery is not passed through as a shot list.

The visual plan, scene manifest, prompts, stills, clips, and final video live
beside one another in:

```text
artifacts/radio-video/<song-id>/<run-key>/
```

The plan is `visual-poem-plan.json`; `visual-poem-refinery.json` records its
single optional repair attempt. The finished video is `music-video.mp4`.
The profile supplies the Yiniana reference, identity locks, selected white
pearlescent gown, FIBO2 workflow, and LTX 2.5 workflow. Image and video jobs go
through GPU Housekeeper, one heavy job at a time.
