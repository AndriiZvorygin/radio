import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parse } from "../../../../program/understand/index.mjs";

import {
  buildComfyInputUploadSpec,
  buildCharacterEditPrompt,
  compileComfySetGetNodes,
  buildDenseMotionPromptInstruction,
  buildDenseScenePromptInstruction,
  buildLtxScenePrompt,
  buildLtxScenePromptGraph,
  buildQwenImageEditPromptGraph,
  buildVideoTimeline,
  chooseProofCuts,
  collectComfyMedia,
  expandHomePath,
  missingModelFiles,
  restoreComfyWidgetInputs,
  resolveVideoNegativePrompt,
  validateMotionPrompt
} from "../program/library/radio_video.mjs";

const HOUSE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WARDROBE = "structured pearlescent white gown with a high architectural collar, long fitted sheer nano-mesh sleeves, and a sheer structured nano-mesh cape";

function qwenWorkflow({ saver = false } = {}) {
  const graph = {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "old-model.safetensors" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: "old-clip.safetensors" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "old-vae.safetensors" } },
    "4": { class_type: "FluxKontextImageScale", inputs: {} },
    "5": { class_type: "TextEncodeQwenImageEditPlus", inputs: { prompt: "old positive" } },
    "6": { class_type: "TextEncodeQwenImageEditPlus", inputs: { prompt: "old negative" } },
    "7": {
      class_type: "KSampler",
      inputs: {
        positive: ["5", 0],
        negative: ["6", 0],
        seed: 3,
        steps: 4,
        cfg: 1,
        sampler_name: "randomize",
        scheduler: "normal",
        denoise: 0.5
      }
    },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0] } }
  };
  if (saver) graph["9"] = { class_type: "SaveImageAdvanced", inputs: { images: ["8", 0], filename_prefix: "old" } };
  return graph;
}

test("the lyric timeline preserves aligned starts and ends at the song duration", () => {
  const timeline = buildVideoTimeline([
    { index: 2, since: 1.5, until: 3, obText: "First line" },
    { index: 3, since: 4, until: 5, obText: "Second line" }
  ], 7);
  assert.deepEqual(timeline.map(cut => [cut.index, cut.sourceStart, cut.sourceDuration]), [
    [2, 1.5, 2.5],
    [3, 4, 3]
  ]);
});

test("the timeline refuses missing, unordered, and out-of-range lyrics", () => {
  assert.throws(() => buildVideoTimeline([], 10), /at least one/u);
  assert.throws(() => buildVideoTimeline([{ since: 2, until: 3, text: "late" }, { since: 1, until: 2, text: "early" }], 10), /ordered/u);
  assert.throws(() => buildVideoTimeline([{ since: 10, until: 11, text: "late" }], 10), /song ends/u);
});

test("proof selection chooses representative lyric cuts without duplicates", () => {
  const cuts = Array.from({ length: 5 }, (_, index) => ({ index: index + 1 }));
  assert.deepEqual(chooseProofCuts(cuts, [0, 0.5, 1, 1]), [{ index: 1 }, { index: 3 }, { index: 5 }]);
});

test("edit prompts anchor face, wardrobe, lyric, and the planned visual scene", () => {
  const prompt = buildCharacterEditPrompt({
    lyric: "Mercy turns the night to light",
    sceneDescription: "Yiniana opens a lantern beside a rain-dark garden gate. She wears the white iridescent gown. The path shines after rain. Warm light rises through the mist.",
    identityLocks: ["the exact face and facial proportions from the source image", "long black hair with the neon green streak"],
    wardrobe: WARDROBE,
    imageStyle: "photorealistic",
    hasIdentityReference: true
  });
  assert.match(prompt, /Mercy turns the night/u);
  assert.match(prompt, /opens a lantern/u);
  assert.match(prompt, /Image 1 is the authoritative base photograph/u);
  assert.match(prompt, /Image 2 is a high-resolution identity check/u);
  assert.match(prompt, /Replace the plain background with the requested environment/u);
  assert.match(prompt, /Preserve the woman's exact face from Image 1, cross-checked against Image 2/u);
  assert.match(prompt, /hair clip, and the black headset microphone visible and unchanged/u);
  assert.match(prompt, /preserve the woman's head, face, hair, accessories, head angle, crop, and position exactly/u);
  assert.match(prompt, /at least one third of the frame height/u);
  assert.match(prompt, /Keep her face in crisp focus/u);
  assert.match(prompt, /facial proportions from Image 2/u);
  assert.match(prompt, /high architectural collar/u);
  assert.match(prompt, /sheer structured nano-mesh cape/u);
  assert.match(prompt, /photorealistic/u);
  assert.throws(() => buildCharacterEditPrompt(), /lyric or scene/u);
});

test("dense scene prompts preserve the character and established wardrobe", () => {
  const prompt = buildDenseScenePromptInstruction({
    character: "Yiniana",
    identityLocks: ["long black hair with a neon green streak", "the indigo eye-shaped hair clip"],
    wardrobe: WARDROBE,
    imageStyle: "photorealistic natural skin texture"
  });
  assert.match(prompt, /exactly four concise sentences/u);
  assert.match(prompt, /hard scene change/u);
  assert.match(prompt, /neon green streak/u);
  assert.match(prompt, /sheer structured nano-mesh cape/u);
  assert.match(prompt, /hand gesture near chest level/u);
  assert.match(prompt, /Do not choose full-body movement/u);
});

test("vision motion prompt asks the model to choreograph from the attached still and lyric context", () => {
  const prompt = buildDenseMotionPromptInstruction({
    character: "Yiniana",
    identityLocks: ["the exact face", "long black hair with the neon green streak"],
    wardrobe: WARDROBE
  });
  assert.match(prompt, /Inspect the attached edited still itself/u);
  assert.match(prompt, /current_cut and scene_plan decide what she does/u);
  assert.match(prompt, /opening through its middle to its ending/u);
  assert.match(prompt, /something visible in the still/u);
  assert.match(prompt, /Do not give a menu/u);
  assert.match(prompt, /pearlescent white gown/u);
});

test("vision motion prompt guard rejects weak or singing-conflicting directions", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  assert.equal(validateMotionPrompt(motion), motion);
  assert.throws(() => validateMotionPrompt("She moves around."), /20 to 100 words/u);
  assert.throws(() => validateMotionPrompt(`${motion} She smiles toward the opening.`), /singing cue/u);
});

test("LTX singing prompt uses image-specific choreography and one clear singing instruction", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  const prompt = buildLtxScenePrompt({
    cut: { text: "Fear turns into light" },
    sceneDescription: "Yiniana gives a closed-mouth smile. She walks through a lantern-lit garden and reaches toward a small flame.",
    motionDescription: motion,
    identityLocks: ["long black hair with a neon green streak", "the indigo eye-shaped hair clip"],
    wardrobe: WARDROBE
  });
  assert.match(prompt, /The woman opens her mouth and sings in sync with the supplied song audio\./u);
  assert.equal((prompt.match(/mouth/gu) || []).length, 1);
  assert.doesNotMatch(prompt, /lips|teeth|closed-mouth|mouth closed|smile/iu);
  assert.match(prompt, /Animate this image-specific action sequence/u);
  assert.match(prompt, /fracture widens as she leans forward/u);
  assert.match(prompt, /camera tracks beside her/u);
  assert.doesNotMatch(prompt, /vary gaze direction, walking, turning/u);
  assert.match(prompt, /supplied first frame/u);
  const instrumentalPrompt = buildLtxScenePrompt({
    cut: {},
    sceneDescription: "Yiniana waits in a cavern as golden motes drift past the stone walls.",
    identityLocks: ["long black hair with a neon green streak"],
    includeSingingCue: false
  });
  assert.doesNotMatch(instrumentalPrompt, /opens her mouth and sings/u);
});

test("Qwen graph wiring replaces the image, prompts, model files, and sampler settings", () => {
  const graph = buildQwenImageEditPromptGraph(qwenWorkflow(), {
    imageName: "slopcannon/source.png",
    identityImageName: "slopcannon/yiniana-identity.png",
    prompt: "A woman carries a candle through an old stone passage.",
    negativePrompt: "changed face",
    filenamePrefix: "slopcannon/test/scene-001",
    seed: 42,
    steps: 28,
    cfg: 3.5,
    sampler: "euler",
    scheduler: "simple",
    modelFile: "qwen-edit-int8.safetensors",
    clipFile: "qwen-clip.safetensors",
    vaeFile: "qwen-vae.safetensors"
  });
  assert.equal(graph["1"].inputs.unet_name, "qwen-edit-int8.safetensors");
  assert.equal(graph["2"].inputs.clip_name, "qwen-clip.safetensors");
  assert.equal(graph["3"].inputs.vae_name, "qwen-vae.safetensors");
  assert.equal(graph["5"].inputs.prompt, "A woman carries a candle through an old stone passage.");
  assert.equal(graph["6"].inputs.prompt, "changed face");
  assert.deepEqual(graph["4"].inputs.image, ["9", 0]);
  assert.deepEqual(graph["5"].inputs.image2, ["10", 0]);
  assert.deepEqual(graph["6"].inputs.image2, ["10", 0]);
  assert.equal(graph["10"].class_type, "LoadImage");
  assert.equal(graph["10"].inputs.image, "slopcannon/yiniana-identity.png");
  assert.equal(graph["7"].inputs.seed, 42);
  assert.equal(graph["7"].inputs.steps, 28);
  assert.equal(graph["7"].inputs.cfg, 3.5);
  assert.equal(graph["7"].inputs.sampler_name, "euler");
  assert.equal(graph["7"].inputs.scheduler, "simple");
  assert.equal(graph["7"].inputs.denoise, 1);
  assert.equal(graph["11"].class_type, "SaveImage");
});

test("Qwen graph reuses the workflow saver and reports incomplete edit requests", () => {
  const graph = buildQwenImageEditPromptGraph(qwenWorkflow({ saver: true }), {
    imageName: "source.png",
    prompt: "A clear visual scene.",
    filenamePrefix: "radio-video/scene",
    seed: 1
  });
  assert.equal(graph["9"].inputs.filename_prefix, "radio-video/scene");
  assert.equal(Object.values(graph).filter(node => node.class_type === "SaveImage").length, 0);
  assert.throws(() => buildQwenImageEditPromptGraph(qwenWorkflow(), { prompt: "scene", filenamePrefix: "out" }), /source image/u);
  assert.throws(() => buildQwenImageEditPromptGraph(qwenWorkflow(), { imageName: "source", filenamePrefix: "out" }), /edit prompt/u);
});

test("Qwen graph bypasses the Lightning LoRA for the standard high-quality sampler pass", () => {
  const workflow = qwenWorkflow();
  workflow["9"] = {
    class_type: "LoraLoaderModelOnly",
    inputs: { model: ["1", 0], lora_name: "lightning.safetensors", strength_model: 1 }
  };
  workflow["7"].inputs.model = ["9", 0];
  const graph = buildQwenImageEditPromptGraph(workflow, {
    imageName: "source.png",
    prompt: "Keep the same woman's face and replace only the background.",
    filenamePrefix: "radio-video/scene",
    steps: 40,
    cfg: 4,
    loraStrength: 0
  });
  assert.deepEqual(graph["7"].inputs.model, ["1", 0]);
  assert.equal(Object.values(graph).some(node => node.class_type === "LoraLoaderModelOnly"), false);
});

test("LTX widget-only values are restored into the API graph", () => {
  const workflow = {
    nodes: [
      { id: 1, type: "UNETLoader", widgets_values: ["ltx.safetensors", "default"] },
      { id: 2, type: "ResolutionSelector", widgets_values: ["16:9 (Widescreen)", 1, 32] },
      { id: 3, type: "ComfyMathExpression", widgets_values: ["a * b + 1"] },
      { id: 4, type: "ManualSigmas", widgets_values: ["1, 0.5, 0"] },
      {
        id: 5,
        type: "ResizeImageMaskNode",
        widgets_values: ["scale longer dimension", 1536, "lanczos"],
        widgets_values_named: {
          resize_type: "scale longer dimension",
          "resize_type.longer_size": 1536,
          scale_method: "lanczos"
        }
      }
    ]
  };
  const graph = restoreComfyWidgetInputs({
    "1": { class_type: "UNETLoader", inputs: { weight_dtype: "default" } },
    "2": { class_type: "ResolutionSelector", inputs: {} },
    "3": { class_type: "ComfyMathExpression", inputs: { "values.a": ["2", 0] } },
    "4": { class_type: "ManualSigmas", inputs: {} },
    "5": { class_type: "ResizeImageMaskNode", inputs: { input: ["7", 0] } }
  }, workflow);
  assert.equal(graph["1"].inputs.unet_name, "ltx.safetensors");
  assert.deepEqual(graph["2"].inputs, { aspect_ratio: "16:9 (Widescreen)", megapixels: 1, multiple: 32 });
  assert.equal(graph["3"].inputs.expression, "a * b + 1");
  assert.deepEqual(graph["3"].inputs["values.a"], ["2", 0]);
  assert.deepEqual(graph["4"].inputs, { sigmas: "1, 0.5, 0" });
  assert.equal(graph["5"].inputs.resize_type, "scale longer dimension");
  assert.equal(graph["5"].inputs["resize_type.longer_size"], 1536);
  assert.equal(graph["5"].inputs.scale_method, "lanczos");
  assert.deepEqual(graph["3"].inputs["values.a"], ["2", 0], "linked values remain connected");
});

test("LTX scene graph takes the aligned audio interval and first frame", () => {
  const base = {
    "411": { inputs: { text: "" } },
    "419": { inputs: { text: "" } },
    "452": { inputs: { image: "", upload: "" } },
    "453": { inputs: { filename_prefix: "" } },
    "460": { inputs: {} }
  };
  const graph = buildLtxScenePromptGraph(base, {
    audioName: "song.mp3",
    imageName: "scene.png",
    startTimeSeconds: 12.5,
    durationSeconds: 6,
    positivePrompt: "Yiniana crosses the stone bridge.",
    negativePrompt: "captions",
    filenamePrefix: "radio-video/clip-001"
  });
  assert.deepEqual(graph["460"].inputs, { audio: "song.mp3", start_time: 12.5, duration: 6 });
  assert.equal(graph["452"].inputs.image, "scene.png");
  assert.equal(graph["411"].inputs.text, "Yiniana crosses the stone bridge.");
  assert.equal(graph["419"].inputs.text, "captions");
  assert.equal(graph["453"].inputs.format, "mp4");
  assert.throws(() => buildLtxScenePromptGraph(base, { audioName: "song.mp3", imageName: "", startTimeSeconds: 0, durationSeconds: 1, positivePrompt: "scene", filenamePrefix: "out" }), /audio and first-frame/u);
});

test("LTX video negative prompt prefers its own override and falls back to the profile lock list", () => {
  assert.equal(resolveVideoNegativePrompt({
    video: { negativePrompt: "video override" },
    negativePrompt: "shared profile prompt"
  }), "video override");
  assert.equal(resolveVideoNegativePrompt({ negativePrompt: "extra fingers, malformed hands" }), "extra fingers, malformed hands");
  assert.equal(resolveVideoNegativePrompt({}), "");
});

test("model file checks reject missing and empty downloads", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "radio-video-models-"));
  await fs.mkdir(path.join(root, "diffusion_models"), { recursive: true });
  await fs.mkdir(path.join(root, "clip"), { recursive: true });
  await fs.writeFile(path.join(root, "diffusion_models", "ready.safetensors"), Buffer.from([1, 2, 3]));
  await fs.writeFile(path.join(root, "clip", "downloading.safetensors"), "");
  assert.deepEqual(await missingModelFiles(root, {
    diffusion_models: "ready.safetensors",
    clip: "downloading.safetensors",
    vae: "missing.safetensors"
  }), ["clip/downloading.safetensors", "vae/missing.safetensors"]);
});

test("Comfy media collection finds nested outputs once", () => {
  const result = {
    outputs: {
      "1": { images: [{ filename: "scene.png", subfolder: "run", type: "output" }] },
      "2": { images: [{ filename: "scene.png", subfolder: "run", type: "output" }, { filename: "other.png" }] }
    }
  };
  assert.deepEqual(collectComfyMedia(result), [
    { filename: "scene.png", subfolder: "run", type: "output" },
    { filename: "other.png", subfolder: "", type: "output" }
  ]);
});

test("Comfy SaveVideo outputs stored under images are recognized as videos", () => {
  const result = {
    outputs: {
      "453": {
        images: [{
          filename: "clip-intro_00001_.mp4",
          subfolder: "run",
          type: "output",
          metadata: { kind: "video" }
        }]
      }
    }
  };
  assert.deepEqual(collectComfyMedia(result, "videos"), [
    { filename: "clip-intro_00001_.mp4", subfolder: "run", type: "output" }
  ]);
});

test("home-relative configuration paths are expanded", () => {
  assert.equal(expandHomePath("~/Downloads/yiniana.png", "/home/example"), "/home/example/Downloads/yiniana.png");
  assert.equal(expandHomePath("/tmp/yiniana.png", "/home/example"), "/tmp/yiniana.png");
});

test("ComfyUI audio uploads use the supported image-input endpoint and field", () => {
  assert.deepEqual(buildComfyInputUploadSpec("audio", "slopcannon/run-1"), {
    endpoint: "/upload/image",
    field: "image",
    contentType: "audio/mpeg",
    subfolder: ""
  });
  assert.deepEqual(buildComfyInputUploadSpec("image", "/slopcannon/run-1/"), {
    endpoint: "/upload/image",
    field: "image",
    contentType: "image/png",
    subfolder: "slopcannon/run-1"
  });
  assert.throws(() => buildComfyInputUploadSpec("video"), /unsupported ComfyUI input upload kind/u);
});

test("ComfyUI SetNode and GetNode variables compile into direct API links", () => {
  const workflow = {
    nodes: [
      { id: 10, type: "SetNode", widgets_values: ["audio"] },
      { id: 11, type: "GetNode", widgets_values: ["audio"] },
      { id: 12, type: "GetNode", widgets_values: ["audio"] }
    ]
  };
  const graph = {
    "10": { class_type: "SetNode", inputs: { AUDIO: ["1", 0] } },
    "11": { class_type: "GetNode", inputs: {} },
    "12": { class_type: "GetNode", inputs: {} },
    "20": { class_type: "Consumer", inputs: { audio: ["11", 0], secondary: ["12", 0] } }
  };
  assert.deepEqual(compileComfySetGetNodes(graph, workflow), {
    "20": { class_type: "Consumer", inputs: { audio: ["1", 0], secondary: ["1", 0] } }
  });
  assert.throws(() => compileComfySetGetNodes({ "2": { class_type: "GetNode", inputs: {} } }, {
    nodes: [{ id: 2, type: "GetNode", widgets_values: ["missing"] }]
  }), /without a SetNode/u);
});

test("Yiniana's Qwen profile uses the standard 40-step base-model operating point", async () => {
  const profile = JSON.parse(await fs.readFile(path.join(HOUSE_ROOT, "video", "yiniana.json"), "utf8"));
  assert.equal(profile.imageEdit.steps, 40);
  assert.equal(profile.imageEdit.cfg, 4);
  assert.equal(profile.imageEdit.loraStrength, 0);
  assert.match(profile.imageEdit.loraFile, /Lightning-4steps/u);
  assert.equal(profile.proofCutPositions.length, 1);
  assert.match(profile.negativePrompt, /missing green streak/u);
});

test("proof and render examples are Pyash refineries that call the shared video module", async () => {
  const moduleText = await fs.readFile(path.join(HOUSE_ROOT, "module", "radio_video.pya"), "utf8");
  assert.match(moduleText, /radio\/command\/yiniana_video\.mjs/u);
  for (const [filename, operation] of [
    ["yiniana-radio-video-proof.pya", "preview"],
    ["yiniana-radio-video.pya", "create"]
  ]) {
    const source = await fs.readFile(path.join(HOUSE_ROOT, "examples", filename), "utf8");
    const sentences = source.split(/\r?\n/u).map(sentence => sentence.trim()).filter(Boolean);
    assert.ok(sentences.length > 0, `${filename} contains a Pyash program`);
    for (const sentence of sentences) assert.doesNotThrow(() => parse(sentence), `${filename} sentence parses`);
    assert.match(moduleText, new RegExp(`su name radio video ${operation} be ceremony def`, "u"));
    assert.match(source, /be refinery def/u);
    assert.match(source, new RegExp(`be radio video ${operation} do`, "u"));
    assert.match(source, /be refinery do/u);
    assert.match(source, /\.\.\/module\/radio_video\.pya/u);
  }
});
