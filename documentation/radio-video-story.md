# The radio's music-video story workflow

The music video follows a story that explains the song through visible choices.
Yiniana is the protagonist, but she does not sing or lip-sync to camera. The
song remains the soundtrack while she and a small supporting cast act out one
continuous cause-and-effect story.

## 1. Refine the story before rendering

Run the story mode from the pyash root:

```sh
cd /home/htaf/pyac/pyash-dev
node world/house/radio/command/yiniana_video.mjs christian-delusion story
```

This reads the song's sectioned lyric sheet and aligned SRT, maps timed lyric
cuts back to their verse, chorus, bridge, or outro, then asks `qwen3.5:9b` for a
structured story plan. The request goes through the GPU Housekeeper; direct
Ollama access is disabled for this path. Story mode creates no ComfyUI images or
video.

The plan gives the story a child-clear lesson, a logline, a stable cast, and a
few recurring visual motifs. It assigns a dramatic job and change of state to
every lyric section, then writes one concrete action, meaning, and consequence
for every timed cut. The bridge must turn the story, repeated choruses must
advance the same motif, and the final chorus must earn a visible payoff beyond
the previous chorus by having the guarded supporting person show compassion to
someone else. Yiniana's design is explicitly kept adult. A second model call
acts as a verifier; deterministic
checks also require every cut and section exactly once, a stable supporting
character design, a concrete final-chorus action, and a changed final-chorus
state. The song-specific interpretation and forbidden-image list live in
`video/yiniana.json`: they let the model invent an everyday story from the
lyrics' meaning while preventing a few metaphors from being drawn literally.
A failed plan is retried up to the configured limit and kept with its raw
attempts for review.

The artifacts are written beside the video run:

```text
artifacts/radio-video/<song-id>/<run-key>/story-plan.json
artifacts/radio-video/<song-id>/<run-key>/story-refinery.json
```

## 2. Turn the accepted story into images and motion

After the story plan is accepted, proof mode asks the text model for a keyframe
prompt for the selected lyric cuts. Each prompt uses the accepted beat, section
job, whole-story arc, character locks, and wardrobe. The current profile uses the
four-step Flux.2 Klein 4B distilled workflow: its first image is Yiniana's
identity source and its second image is the story-scene reference. This matches
the workflow embedded in the recent `Flux2-Klein` reference images. The profile
uses a simple 2D storybook design with a small
set of signature features: black hair, the neon-green streak, blue eye-shaped
clip, headset, and pearlescent white gown. The reduced facial detail is meant to
make identity easier to keep stable across action scenes.

The 4B workflow expects `flux-2-klein-4b-fp8.safetensors` in
`diffusion_models/`, `qwen_3_4b.safetensors` in `text_encoders/`, and
`flux2-vae.safetensors` in `vae/` under the configured ComfyUI model root.

For each edited proof still, the vision model receives the image itself and the
accepted story beat. It writes a concrete motion cue grounded in the visible
objects and composition, including a beginning, a physical action, a visible
result, and a motivated camera move. The cue avoids fine finger choreography.

Review the opening, bridge, and final-chorus proof frames before running the
full render:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

The render refuses to start until the proof still exists. LTX 2.5 renders one
timed lyric cut per clip, capped by its source timing (the longest current cut
is just under 12 seconds). Each clip has a 15-minute Housekeeper timeout, and
each Klein image edit has a 10-minute timeout. A silent audio track conditions
the visual motion; the song audio is attached to the clip for assembly, but it
does not drive lip-sync. The final assembly restores the full song and lyric
captions.

## 3. What the story is trying to teach

The plan must show compassion changing what happens between people. A
protagonist notices someone who is afraid or guarded, listens, offers practical
help without forcing a response, and gives that person room to choose trust.
The recurring setting or object changes as the relationship changes. The final
chorus shows the other person carrying that compassionate action forward, and
the outro resolves the motif with a small action that makes the lesson visible.

This keeps the video tied to the lyrics without turning every line into a new
symbolic image. The accepted plan, scene prompts, motion prompts, storyboard,
and render all live together under the run-key folder, so a weak scene can be
traced back to its lyric beat and story decision.
