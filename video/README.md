# SLOPCANNON profile

`yiniana.json` configures the music-video pipeline. Yiniana's 16:9 identity
reference is `~/Music/claudia/images/Yiniana_1360x752.png`. Scene direction is
edited from a neutral canvas, with the identity portrait supplied as a separate
reference only when the plan places Yiniana in that scene. This is meant to
anchor her recognizable face, natural skin tone, long black hair, neon-green
streak, indigo-blue eye-shaped clip, black headset microphone, and clothing.
Cutaway scenes omit the portrait reference completely.

The wardrobe follows prompt metadata from recent Flux2 Klein images in
`~/Downloads`: a structured pearlescent iridescent white gown with a high
architectural collar, long fitted sheer nano-mesh sleeves, and a sheer
structured nano-mesh cape. Keep these clothing cues stable when Yiniana appears.

The current image editor is the four-step FIBO2 Edit Turbo ComfyUI workflow.
The video backend is the installed LTX 2.5 Image Audio to Video workflow. Story
planning uses Qwen3.8 27B Q4 through GPU Housekeeper on the RTX 3090 with a
20 GB VRAM reservation. It first translates the lyrics into a plain-language
meaning map, compares single-throughline, linked-vignette, and ensemble story
concepts, then builds a compact causal foundation from the model's recommended
form. It writes the treatment one lyric section at a time, independently reviews the complete arc for lyric
comprehension and meaningful novelty, then plans one timed beat per request in
lyric order. The story planner receives the teaching card's training sentence
and progression without its suggested scene imagery. Qwen3.5 9B remains the
image-aware motion writer. The model
chooses the story form, cast, settings, and actions that best explain the
lyrics. Yiniana is optional and may occupy less than two-thirds of lyric
duration, with no minimum presence. Each accepted lyric plan groups
adjacent cuts into scene intervals no longer than 12 seconds. Qwen 3.5 9B reads
each edited still and writes image-grounded motion for that scene. Lip-sync
remains optional by scene; the main goal is to make the song's meaning visible.
All text, image, and video model work runs through GPU Housekeeper.

Run proof first, inspect the frames, then run the full video from the pyash
root:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

The proof and full-render artifacts are stored under the ignored
`artifacts/radio-video/<song-id>/<run-key>/` directory. The final edit of the
aligned karaoke captions uses the original radio SRT and does not retime or
regenerate the lyrics.
