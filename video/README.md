# Radio music-video profiles

The default profile is `yiniana.json`. A profile selects the featured character,
identity reference, identity locks, wardrobe, visual style, image editor, and
video workflow. The planner may omit that character from any scene, or from the
whole video. Set `character` and `identityImage` to `null` to make the video
cast entirely song-led with no configured identity.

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

## Story and image workflow

The planner reads the full lyric sheet, its teaching card, and the timed lyric
cuts. It writes a beat for each cut. The current line anchors its own image;
neighboring lines and the full song help resolve references and shape the arc.
The plan can use a connected story, linked scenes, or a mix. It should show
specific events and relationships, let repeated choruses develop visually, and
make the bridge and final chorus add meaning. It does not invent a single
anonymous lead for every line.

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
