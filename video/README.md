# Radio music video profile

`yiniana.json` is the tracked SLOPCANNON profile. It keeps the existing
Krea2 Turbo 46 image as Yiniana's single identity reference, uses the installed
`image_qwen_image_edit_2511_int8` workflow for scene edits, and uses the
installed LTX 2.5 image-and-audio workflow for video clips. Recent Flux2 Klein
PNG prompt metadata in `~/Downloads` establishes her recurring outfit as a
white iridescent gown with sheer mesh sleeves. The profile keeps that wardrobe
consistent and allows a flowing white himation for sacred or ceremonial scenes.
The dense storyboard planner varies concrete movement and gaze from cut to cut.
The LTX prompt gives Yiniana one singing instruction: “The woman opens her
mouth and sings in sync with the supplied song audio.”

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
