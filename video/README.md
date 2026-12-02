# Radio music-video profiles

The default profile is `yiniana.json`. A profile selects the featured character,
identity reference, identity locks, wardrobe, visual style, image editor, and
video workflow. The planner may omit that character from any scene, or from the
whole video. `story-led.json` sets both `character` and `identityImage` to `null`
for a first pass driven entirely by the song's imagery and cast.

Both profiles use the original dense refinery's hand-drawn 2D storybook look.
Each cut's short image prompt leads with a concrete action, uses simple natural
settings, and switches imagery when the lyric changes.

`claudia.json` is an alternate profile using the Claudia portrait in
`~/Downloads/claudia-z-image-turbo_00136_.png`. Choose it for a proof or render
with `PYA_RADIO_VIDEO_PROFILE`:

```sh
PYA_RADIO_VIDEO_PROFILE=world/house/radio/video/claudia.json \
  node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
```

For a song-led plan with no fixed identity:

```sh
PYA_RADIO_VIDEO_PROFILE=world/house/radio/video/story-led.json \
  node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-story.pya
```

## Story and image workflow

The planner reads the full lyric sheet, its teaching card, and the timed lyric
cuts. It writes one image beat per cut. The current line anchors its own image;
neighboring lines and the full song shape the progression. A connected story,
linked scenes, and lyric-specific visual poems may be mixed. The treatment
changes imagery when the lyric changes, develops repeated choruses, and gives
the bridge and final chorus a clear visual turn. No single lead or setting is
required.

Each still is edited from a neutral scene canvas. The configured identity image
is supplied only for scenes that feature that character. FIBO2 Edit Turbo makes
the stills; Qwen3.5 9B reads each edited still to write its motion direction;
LTX 2.5 renders the audio-conditioned clip. Lip-sync remains optional. Each
clip is capped at 12 seconds, and the final video uses the song's aligned SRT
captions.

Run a proof, review its images and motion prompts, then render from the pyash
root:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

Artifacts are stored under the ignored
`artifacts/radio-video/<song-id>/<run-key>/` directory.
