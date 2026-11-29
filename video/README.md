# Radio music video profile

`yiniana.json` is the tracked SLOPCANNON profile. It keeps the existing
Krea2 Turbo 46 image as Yiniana's single identity reference, uses the installed
`image_qwen_image_edit_2511_int8` workflow for scene edits, and uses the
installed LTX 2.5 image-and-audio workflow for video clips. Recent Flux2 Klein
PNG prompt metadata in `~/Downloads` establishes her recurring outfit as a
structured pearlescent iridescent white gown with a high architectural collar,
long fitted sheer nano-mesh sleeves, sharp seams, and a sheer structured cape. The
profile keeps those details consistent across scenes. For each edit, Image 1 is
`~/Music/claudia/images/Yiniana_1360x752.png` and Image 2 is the original Krea2
high-resolution identity portrait. Image 1 provides the starting subject
face, hair, accessories, and pose; the written scene prompt tells Qwen Image
Edit to build the environment around her. Image 2 reinforces her face and
signature accessories. The prompt keeps her in a waist-up or closer frame, with
her face sharp and prominent while changing the scene, lighting, and wardrobe.
The edit profile uses Qwen Image Edit 2511's 40-step, CFG 4 base-model pass with
the Lightning LoRA disabled. This takes longer than the 4-step turbo mode, but
the first turbo proof was too soft to preserve her facial details. Proof mode
renders one representative still first so her identity can be checked before
the full set of scenes is edited.
After each scene still is edited, `qwen3.5:9b` examines that actual image plus
the current and neighboring lyrics and scene plan. It writes a specific
beginning-to-end action sequence and camera move grounded in visible objects.
That vision request and every image/video inference go through Housekeeper.
LTX receives the scene-specific motion prompt and one singing instruction:
“The woman opens her mouth and sings in sync with the supplied song audio.”
Its motion plan is saved beside the image and video prompts in the storyboard.
If the first aligned lyric begins after the audio starts, LTX renders a separate
instrumental intro clip without the singing cue, then begins the first lyric
clip at its aligned timestamp.

Generated material stays under the ignored `artifacts/radio-video/` directory.
The workflow runs in two deliberate phases so the character can be reviewed
before the full song is rendered:

```sh
# from the pyash root: run the proof refinery and render three representative stills
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya

# after reviewing those stills: run the full-render refinery
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

ComfyUI must have the diffusion model, text encoder, and VAE named in the
profile before the proof stage can submit a managed GPU job. The original
aligned lyric SRT is read beside the radio catalogue; it is not regenerated.

The Pyash examples `examples/yiniana-radio-video-proof.pya` and
`examples/yiniana-radio-video.pya` call the same thin command through
`module/radio_video.pya`.
