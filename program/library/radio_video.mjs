import fs from "node:fs/promises";
import path from "node:path";

export const VIDEO_PROFILE_PATH = "video/yiniana.json";

export function expandHomePath(value, home = process.env.HOME || "") {
  const input = String(value ?? "").trim();
  if (input === "~") return home;
  if (input.startsWith("~/")) return path.join(home, input.slice(2));
  return input;
}

export function buildComfyInputUploadSpec(kind = "image", subfolder = "radio-video") {
  const normalizedKind = String(kind ?? "image").trim().toLowerCase();
  if (normalizedKind !== "image" && normalizedKind !== "audio") {
    throw new Error(`unsupported ComfyUI input upload kind: ${normalizedKind || "empty"}`);
  }
  const normalizedSubfolder = String(subfolder ?? "").trim().replace(/^\/+|\/+$/gu, "");
  return {
    endpoint: "/upload/image",
    field: "image",
    contentType: normalizedKind === "audio" ? "audio/mpeg" : "image/png",
    subfolder: normalizedKind === "audio" ? "" : normalizedSubfolder
  };
}

export function buildVideoTimeline(cuts = [], durationSeconds) {
  const duration = Number(durationSeconds);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("video timeline requires a positive song duration");
  }
  if (!Array.isArray(cuts) || cuts.length === 0) {
    throw new Error("video timeline requires at least one aligned lyric cut");
  }

  const rows = cuts.map((cut, index) => ({
    index: Number(cut?.index ?? index + 1),
    since: Number(cut?.since),
    until: Number(cut?.until),
    text: String(cut?.obText ?? cut?.text ?? "").trim()
  }));
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Number.isFinite(row.since) || !Number.isFinite(row.until) || row.since < 0 || row.until <= row.since) {
      throw new Error(`video timeline has invalid cut timing at row ${i + 1}`);
    }
    if (!row.text) throw new Error(`video timeline has empty lyric text at row ${i + 1}`);
    if (row.since >= duration) throw new Error(`video timeline cut ${row.index} begins after the song ends`);
    if (i > 0 && row.since <= rows[i - 1].since) {
      throw new Error("video timeline lyric cuts must be ordered by start time");
    }
  }

  return rows.map((row, index) => {
    const since = row.since;
    const until = index + 1 < rows.length ? rows[index + 1].since : duration;
    if (until <= since) throw new Error(`video timeline has no playable duration at cut ${row.index}`);
    return {
      ...row,
      sourceStart: since,
      sourceDuration: until - since,
      timelineStart: since,
      timelineEnd: until
    };
  });
}

export function chooseProofCuts(cuts = [], positions = [0, 0.36, 0.72]) {
  if (!Array.isArray(cuts) || cuts.length === 0) throw new Error("proof selection requires lyric cuts");
  const selected = new Set();
  for (const position of positions) {
    const ratio = Math.max(0, Math.min(1, Number(position)));
    if (!Number.isFinite(ratio)) continue;
    selected.add(Math.round(ratio * (cuts.length - 1)));
  }
  return [...selected].sort((a, b) => a - b).map(index => cuts[index]);
}

export function buildCharacterEditPrompt({ lyric = "", sceneDescription = "", identityLocks = [], wardrobe = "", imageStyle = "", hasIdentityReference = false } = {}) {
  const lockText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ")
    .replace(/\bfrom the source image\b/giu, hasIdentityReference ? "from Image 2" : "from the input image")
    .replace(/\bsource image\b/giu, hasIdentityReference ? "Image 2" : "input image");
  const lyricText = String(lyric ?? "").replace(/\s+/g, " ").trim();
  const sceneText = String(sceneDescription ?? "").replace(/\s+/g, " ").trim();
  if (!lyricText && !sceneText) throw new Error("character edit prompt requires a lyric or scene description");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  return [
    hasIdentityReference
      ? "Create a 16:9 landscape music-video still. Image 1 is the authoritative base photograph; preserve the woman's head, face, hair, accessories, head angle, crop, and position exactly as shown. Image 2 is a high-resolution identity check for this same woman; use it to reinforce her exact likeness, never its background or portrait crop. Replace the plain background with the requested environment and change only her visible clothing and small shoulder or arm gestures. Do not widen, zoom out, or reconstruct her face. Depict her once."
      : "Edit the input image into a 16:9 landscape music-video still.",
    lyricText ? `The current lyric moment is: ${lyricText}.` : "",
    sceneText ? `Show this planned scene: ${sceneText}` : "",
    hasIdentityReference
      ? `Preserve the woman's exact face from Image 1, cross-checked against Image 2: keep her facial proportions, eyes, nose, lips, skin tone, age, and recognizable likeness unchanged. Keep her long black hair and neon green streak, the indigo eye-shaped hair clip, and the black headset microphone visible and unchanged. Preserve these identity details: ${lockText || "her visible identity and accessories from Image 1 and Image 2"}. Do not redraw, substitute, beautify, blur, turn, cover, obscure, remove, or redesign her face, hair, or accessories. Keep both hands below her chin.`
      : "Use the input image as the single authoritative character identity. Preserve the exact same adult woman, face, facial proportions, eyes, skin tone, age, and recognizable likeness. Preserve these identity details: " + (lockText || "all visible features from the input image") + ".",
    wardrobeText ? `Dress her in this established outfit: ${wardrobeText}.` : "Keep her established outfit consistent with the input image.",
    "Keep the Image 1 head-and-shoulders composition and face size; do not change the camera distance or angle. Keep her head and face at least one third of the frame height, with the eyes, green streak, hair clip, and headset microphone sharp, visible, and unobstructed. Keep her face in crisp focus with natural skin texture; reserve atmospheric softness for the background. Show the scene through the setting and her small upper-body action, not by shrinking or covering her face.",
    String(imageStyle ?? "").trim()
  ].filter(Boolean).join(" ");
}

export function buildDenseScenePromptInstruction({ character = "Yiniana", identityLocks = [], wardrobe = "", imageStyle = "" } = {}) {
  const identityText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  const styleText = String(imageStyle ?? "").replace(/\s+/g, " ").trim();
  return [
    `Write one photorealistic, visual-only scene prompt for a music-video cut featuring ${String(character || "Yiniana").trim()} as the same adult woman in every scene.`,
    "Return exactly four concise sentences, 30 to 70 words total: first sentence gives her a concrete, dynamic action tied to current_cut; second describes her clothing; third gives a specific setting and visible details; fourth sets mood and lighting.",
    "Use previous_cut, next_cut, full_script, and earlier prompts to shape an overall visual arc, but make a hard scene change when current_cut changes. Do not repeat a setting unless the lyrics call for it.",
    `Keep these character details stable: ${identityText || "the exact identity in the reference image"}.`,
    wardrobeText ? `Keep this wardrobe consistent: ${wardrobeText}.` : "Keep the wardrobe consistent with the reference image.",
    styleText ? `Visual style: ${styleText}.` : "Use grounded photorealistic imagery and natural materials.",
    "Vary her actions across cuts with a shoulder turn, gaze shift, or hand gesture near chest level; keep every action legible in a close or waist-up frame. Do not choose full-body movement, hands near her face, or props that cover her eyes, hair accessories, or headset. Do not describe facial expressions or singing motion in the still prompt.",
    "Use visual metaphors for abstract lyrics. Avoid static posing, fashion/editorial framing, visible text, titles, logos, and watermarks. Output only the four-sentence prompt."
  ].join(" ");
}

export function buildDenseMotionPromptInstruction({ character = "Yiniana", identityLocks = [], wardrobe = "" } = {}) {
  const identityText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  return [
    `You are the motion choreographer for a short music-video clip starring ${String(character || "Yiniana").trim()}. Inspect the attached edited still itself before planning motion.`,
    "Use the visible pose, framing, setting, light, and objects as the physical evidence for what can move. Let current_cut and scene_plan decide what she does; use previous_cut, next_cut, and full_script only to shape continuity and contrast.",
    "Write one specific continuous action sequence in 35 to 70 words. Describe an observable change from the clip's opening through its middle to its ending, including how she physically interacts with something visible in the still. Add one motivated camera move that follows or reveals that action.",
    "Do not give a menu of possible movements, generic advice, a static pose, scene changes, or newly invented props, people, wardrobe, or locations. Keep her identity and clothing stable; use these locks: " + (identityText || "the exact identity in the attached still") + ".",
    wardrobeText ? `Preserve this wardrobe: ${wardrobeText}.` : "Preserve the wardrobe visible in the attached still.",
    "Return only the motion direction. Do not describe facial features, facial expressions, mouth, lips, teeth, smiling, laughter, singing, dialogue, titles, or visible text; a separate fixed instruction handles singing.",
    "Make the physical action and its progression specific to this lyric, this image, and this scene plan."
  ].join(" ");
}

export function validateMotionPrompt(value) {
  const prompt = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!prompt) throw new Error("vision motion prompt is empty");
  const words = prompt.match(/[\p{L}\p{N}'’-]+/gu) ?? [];
  if (words.length < 20 || words.length > 100) {
    throw new Error(`vision motion prompt must contain 20 to 100 words, received ${words.length}`);
  }
  if (/\b(?:mouth|lips|teeth|smiles?|smiling|grins?|grinning|laughs?|laughing|expression|sing|sings|singing)\b/iu.test(prompt)) {
    throw new Error("vision motion prompt contains an expression or singing cue reserved for the fixed lip-sync instruction");
  }
  return prompt;
}

export function buildLtxScenePrompt({ cut = {}, sceneDescription = "", motionDescription = "", identityLocks = [], wardrobe = "", includeSingingCue = true } = {}) {
  const identityText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  const lyric = String(cut?.text ?? cut?.obText ?? "").replace(/\s+/g, " ").trim();
  const sceneText = String(sceneDescription ?? "")
    .split(/(?<=[.!?])\s+/u)
    .map(sentence => sentence.trim())
    .filter(sentence => !/\b(?:mouth|lips|teeth|smile|smiling|grin|grinning|laugh|laughing|expression)\b/iu.test(sentence))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const motionText = String(motionDescription ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return [
    "Create a photorealistic music-video shot of the exact same woman shown in the supplied first frame.",
    lyric ? `Illustrate this lyric moment: ${lyric}.` : "Continue the music-video moment shown in the supplied first frame.",
    motionText
      ? `Animate this image-specific action sequence: ${motionText}`
      : (sceneText ? `Continue the planned scene: ${sceneText}` : "Continue the visual moment shown in the supplied first frame."),
    ...(includeSingingCue ? ["The woman opens her mouth and sings in sync with the supplied song audio."] : []),
    identityText ? `Preserve her face, facial proportions, age, skin tone, hairstyle and accessories: ${identityText}.` : "Preserve her face, appearance, and identity from the supplied first frame.",
    wardrobeText ? `Keep her established wardrobe stable: ${wardrobeText}.` : "Keep her established wardrobe stable.",
    "Keep this as one continuous shot with coherent body motion and hands. Do not add dialogue, titles, or lyrics as visible text."
  ].join(" ");
}

function graphNode(graph, id, expectedType = "") {
  const node = graph[String(id)];
  if (!node) throw new Error(`image edit workflow is missing node ${id}`);
  if (expectedType && node.class_type !== expectedType) {
    throw new Error(`image edit workflow node ${id} must be ${expectedType}, found ${node.class_type || "unknown"}`);
  }
  return node;
}

function findAncestorNode(graph, nodeId, classType, visited = new Set()) {
  const id = String(nodeId ?? "");
  if (!id || visited.has(id)) return "";
  visited.add(id);
  const node = graph[id];
  if (!node) return "";
  if (node.class_type === classType) return id;
  for (const value of Object.values(node.inputs ?? {})) {
    if (!Array.isArray(value) || value.length < 2 || typeof value[0] !== "string") continue;
    const found = findAncestorNode(graph, value[0], classType, visited);
    if (found) return found;
  }
  return "";
}

function nextGraphId(graph) {
  return String(Math.max(0, ...Object.keys(graph).map(value => Number(value)).filter(Number.isFinite)) + 1);
}

export function buildQwenImageEditPromptGraph(workflowPrompt, {
  imageName,
  identityImageName = "",
  prompt,
  negativePrompt = "",
  filenamePrefix,
  seed = 1,
  steps = 20,
  cfg = 4,
  loraStrength = 1,
  sampler = "euler",
  scheduler = "simple",
  modelFile = "qwen_image_edit_2511_int8_convrot.safetensors",
  clipFile = "qwen_2.5_vl_7b_fp8_scaled.safetensors",
  vaeFile = "qwen_image_vae.safetensors"
} = {}) {
  if (!String(imageName ?? "").trim()) throw new Error("Qwen image edit requires an uploaded source image");
  if (!String(prompt ?? "").trim()) throw new Error("Qwen image edit requires an edit prompt");
  if (!String(filenamePrefix ?? "").trim()) throw new Error("Qwen image edit requires an output prefix");
  for (const [name, value] of Object.entries({ steps, cfg })) {
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) throw new Error(`Qwen image edit ${name} must be positive`);
  }
  if (!Number.isFinite(Number(loraStrength)) || Number(loraStrength) < 0) {
    throw new Error("Qwen image edit LoRA strength must be zero or positive");
  }

  const graph = structuredClone(workflowPrompt ?? {});
  if (!Object.keys(graph).length) throw new Error("Qwen image edit workflow prompt graph is empty");
  const samplerId = Object.keys(graph).find(id => graph[id]?.class_type === "KSampler");
  const scaleId = Object.keys(graph).find(id => graph[id]?.class_type === "FluxKontextImageScale");
  const decodeId = Object.keys(graph).find(id => graph[id]?.class_type === "VAEDecode");
  const loadModelId = Object.keys(graph).find(id => graph[id]?.class_type === "UNETLoader");
  const loadClipId = Object.keys(graph).find(id => graph[id]?.class_type === "CLIPLoader");
  const loadVaeId = Object.keys(graph).find(id => graph[id]?.class_type === "VAELoader");
  if (!samplerId || !scaleId || !decodeId || !loadModelId || !loadClipId || !loadVaeId) {
    throw new Error("Qwen image edit workflow is missing a required loader, scale, sampler, or decoder node");
  }

  const samplerNode = graphNode(graph, samplerId, "KSampler");
  const positiveId = findAncestorNode(graph, samplerNode.inputs?.positive?.[0], "TextEncodeQwenImageEditPlus");
  const negativeId = findAncestorNode(graph, samplerNode.inputs?.negative?.[0], "TextEncodeQwenImageEditPlus");
  if (!positiveId || !negativeId) throw new Error("Qwen image edit workflow could not resolve positive and negative prompt nodes");
  const positiveNode = graphNode(graph, positiveId, "TextEncodeQwenImageEditPlus");
  const negativeNode = graphNode(graph, negativeId, "TextEncodeQwenImageEditPlus");
  positiveNode.inputs.prompt = String(prompt);
  negativeNode.inputs.prompt = String(negativePrompt ?? "");

  const imageNodeId = nextGraphId(graph);
  graph[imageNodeId] = { class_type: "LoadImage", inputs: { image: String(imageName) } };
  graphNode(graph, scaleId, "FluxKontextImageScale").inputs.image = [imageNodeId, 0];
  if (String(identityImageName ?? "").trim()) {
    const identityNodeId = nextGraphId(graph);
    graph[identityNodeId] = { class_type: "LoadImage", inputs: { image: String(identityImageName) } };
    positiveNode.inputs.image2 = [identityNodeId, 0];
    negativeNode.inputs.image2 = [identityNodeId, 0];
  }
  graphNode(graph, loadModelId, "UNETLoader").inputs.unet_name = String(modelFile);
  graphNode(graph, loadClipId, "CLIPLoader").inputs.clip_name = String(clipFile);
  graphNode(graph, loadVaeId, "VAELoader").inputs.vae_name = String(vaeFile);
  for (const [loraId, loraNode] of Object.entries(graph)) {
    if (loraNode?.class_type !== "LoraLoaderModelOnly") continue;
    if (Number(loraStrength) > 0) {
      loraNode.inputs.strength_model = Number(loraStrength);
      continue;
    }
    const modelInput = loraNode.inputs?.model;
    if (!Array.isArray(modelInput) || modelInput.length < 2 || typeof modelInput[0] !== "string") {
      throw new Error(`Qwen image edit LoRA node ${loraId} is missing its upstream model`);
    }
    for (const node of Object.values(graph)) {
      if (node === loraNode) continue;
      for (const [name, value] of Object.entries(node?.inputs ?? {})) {
        if (Array.isArray(value) && value.length >= 2 && value[0] === loraId) {
          node.inputs[name] = [...modelInput];
        }
      }
    }
    delete graph[loraId];
  }
  samplerNode.inputs.seed = Math.max(0, Math.floor(Number(seed)));
  samplerNode.inputs.steps = Math.floor(Number(steps));
  samplerNode.inputs.cfg = Number(cfg);
  samplerNode.inputs.sampler_name = String(sampler);
  samplerNode.inputs.scheduler = String(scheduler);
  samplerNode.inputs.denoise = 1;

  const saveNodes = Object.entries(graph).filter(([, node]) => ["SaveImage", "SaveImageAdvanced"].includes(node?.class_type));
  if (saveNodes.length) {
    for (const [, node] of saveNodes) node.inputs.filename_prefix = String(filenamePrefix);
  } else {
    const saveId = nextGraphId(graph);
    graph[saveId] = {
      class_type: "SaveImage",
      inputs: { images: [decodeId, 0], filename_prefix: String(filenamePrefix) }
    };
  }
  return graph;
}

const COMFY_WIDGET_FIELDS = {
  UNETLoader: ["unet_name", "weight_dtype"],
  VAELoader: ["vae_name"],
  CLIPLoader: ["clip_name", "type", "device"],
  LatentUpscaleModelLoader: ["model_name"],
  ResolutionSelector: ["aspect_ratio", "megapixels", "multiple"],
  PrimitiveInt: ["value", "control_after_generate"],
  PrimitiveFloat: ["value"],
  PrimitiveBoolean: ["value"],
  ComfyMathExpression: ["expression"],
  ManualSigmas: ["sigmas"],
  SolidMask: ["value", "width", "height"],
  LTXVPreprocess: ["img_compression"],
  LTXVImgToVideoInplace: ["strength", "bypass"],
  EmptyLTXVLatentVideo: ["width", "height", "length", "batch_size"],
  VAEDecodeTiled: ["tile_size", "overlap", "temporal_size", "temporal_overlap"],
  LTXVDualCFGGuider: ["video_cfg", "audio_cfg"]
};

export function restoreComfyWidgetInputs(promptGraph, workflow) {
  const graph = structuredClone(promptGraph ?? {});
  for (const source of Array.isArray(workflow?.nodes) ? workflow.nodes : []) {
    const id = String(source?.id ?? "");
    const target = graph[id];
    const fields = COMFY_WIDGET_FIELDS[String(source?.type ?? "")];
    const values = Array.isArray(source?.widgets_values) ? source.widgets_values : [];
    if (!target || values.length === 0) continue;
    if (source.type === "ResizeImageMaskNode") {
      const named = source.widgets_values_named && typeof source.widgets_values_named === "object"
        ? source.widgets_values_named
        : {};
      const resizeType = String(named.resize_type ?? values[0] ?? "");
      target.inputs.resize_type = resizeType;
      const dynamicFields = Object.keys(named).filter(name => name.startsWith("resize_type."));
      for (const name of dynamicFields) target.inputs[name] = named[name];
      if (!dynamicFields.length && values.length >= 2) {
        const fieldByType = {
          "scale dimensions": ["resize_type.width", "resize_type.height", "resize_type.crop"],
          "scale by multiplier": ["resize_type.multiplier"],
          "scale longer dimension": ["resize_type.longer_size"],
          "scale shorter dimension": ["resize_type.shorter_size"],
          "scale width": ["resize_type.width"],
          "scale height": ["resize_type.height"],
          "scale total pixels": ["resize_type.megapixels"],
          "match size": ["resize_type.match", "resize_type.crop"],
          "scale to multiple": ["resize_type.multiple"]
        };
        for (const [index, field] of (fieldByType[resizeType] ?? []).entries()) {
          if (values[index + 1] !== undefined) target.inputs[field] = values[index + 1];
        }
      }
      const scaleMethod = named.scale_method ?? values[2];
      if (scaleMethod !== undefined) target.inputs.scale_method = scaleMethod;
      continue;
    }
    if (!fields) continue;
    for (let index = 0; index < fields.length && index < values.length; index += 1) {
      const field = fields[index];
      if (target.inputs[field] === undefined) target.inputs[field] = values[index];
    }
  }
  return graph;
}

export function compileComfySetGetNodes(promptGraph, workflow) {
  const graph = structuredClone(promptGraph ?? {});
  const variables = new Map();
  const getters = [];
  const variableNodeIds = new Set();
  for (const node of Array.isArray(workflow?.nodes) ? workflow.nodes : []) {
    const type = String(node?.type ?? "");
    if (type !== "SetNode" && type !== "GetNode") continue;
    const id = String(node?.id ?? "");
    const name = String(node?.widgets_values?.[0] ?? "").trim();
    if (!id || !name || !graph[id]) throw new Error(`ComfyUI ${type} node is missing its id, name, or API graph entry`);
    variableNodeIds.add(id);
    if (type === "GetNode") {
      getters.push({ id, name });
      continue;
    }
    if (variables.has(name)) throw new Error(`ComfyUI variable ${name} has more than one SetNode`);
    const sources = Object.values(graph[id].inputs ?? {}).filter(value => Array.isArray(value) && value.length >= 2);
    if (sources.length !== 1) throw new Error(`ComfyUI variable ${name} must have exactly one linked SetNode input`);
    variables.set(name, [String(sources[0][0]), Number(sources[0][1])]);
  }

  const getterSources = new Map();
  for (const getter of getters) {
    const source = variables.get(getter.name);
    if (!source) throw new Error(`ComfyUI GetNode ${getter.id} refers to variable ${getter.name} without a SetNode`);
    getterSources.set(getter.id, source);
  }
  for (const [id, node] of Object.entries(graph)) {
    if (variableNodeIds.has(id)) continue;
    for (const [name, value] of Object.entries(node?.inputs ?? {})) {
      if (!Array.isArray(value) || value.length < 2) continue;
      const source = getterSources.get(String(value[0]));
      if (source) node.inputs[name] = [...source];
    }
  }
  for (const id of variableNodeIds) delete graph[id];
  return graph;
}

export function buildLtxScenePromptGraph(workflowPrompt, {
  nodeIds = {},
  audioName,
  imageName,
  startTimeSeconds,
  durationSeconds,
  positivePrompt,
  negativePrompt,
  filenamePrefix
} = {}) {
  const graph = structuredClone(workflowPrompt ?? {});
  const resolve = (key, fallback) => String(nodeIds[key] ?? fallback);
  const audioId = resolve("audio", "460");
  const imageId = resolve("image", "452");
  const positiveId = resolve("positivePrompt", "411");
  const negativeId = resolve("negativePrompt", "419");
  const saveId = resolve("saveVideo", "453");
  for (const id of [audioId, imageId, positiveId, negativeId, saveId]) {
    if (!graph[id]) throw new Error(`LTX workflow is missing configured node ${id}`);
  }
  const start = Number(startTimeSeconds);
  const duration = Number(durationSeconds);
  if (!String(audioName ?? "").trim() || !String(imageName ?? "").trim()) throw new Error("LTX scene requires uploaded audio and first-frame images");
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(duration) || duration <= 0) throw new Error("LTX scene has invalid audio bounds");
  if (!String(positivePrompt ?? "").trim() || !String(filenamePrefix ?? "").trim()) throw new Error("LTX scene requires a prompt and output prefix");

  graph[audioId].inputs = { audio: String(audioName), start_time: start, duration };
  graph[imageId].inputs.image = String(imageName);
  graph[imageId].inputs.upload = "image";
  graph[positiveId].inputs.text = String(positivePrompt);
  graph[negativeId].inputs.text = String(negativePrompt ?? "");
  graph[saveId].inputs.filename_prefix = String(filenamePrefix);
  graph[saveId].inputs.format = "mp4";
  graph[saveId].inputs.codec = { codec: "h264" };
  return graph;
}

export function resolveVideoNegativePrompt(profile = {}) {
  return String(profile?.video?.negativePrompt ?? profile?.negativePrompt ?? "").trim();
}

export async function missingModelFiles(modelRoot, required = {}) {
  const missing = [];
  for (const [folder, names] of Object.entries(required)) {
    for (const name of Array.isArray(names) ? names : [names]) {
      if (!name) continue;
      try {
        const info = await fs.stat(path.join(modelRoot, folder, String(name)));
        if (!info.isFile() || info.size <= 0) missing.push(`${folder}/${name}`);
      } catch {
        missing.push(`${folder}/${name}`);
      }
    }
  }
  return missing;
}

export function collectComfyMedia(result, mediaKind = "images") {
  const found = [];
  const seen = new Set();
  const visit = value => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }
    const entries = mediaKind === "videos"
      ? [
        ...(Array.isArray(value.videos) ? value.videos : []),
        ...(Array.isArray(value.images) ? value.images.filter(entry =>
          String(entry?.metadata?.kind ?? "").toLowerCase() === "video" || /\.(?:mp4|webm|mov|mkv)$/iu.test(String(entry?.filename ?? ""))
        ) : [])
      ]
      : Array.isArray(value[mediaKind]) ? value[mediaKind] : [];
    for (const entry of entries) {
      const filename = String(entry?.filename ?? "").trim();
      if (!filename) continue;
      const key = `${filename}\u0000${entry?.subfolder ?? ""}\u0000${entry?.type ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ filename, subfolder: String(entry?.subfolder ?? ""), type: String(entry?.type ?? "output") });
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === mediaKind) continue;
      visit(child);
    }
  };
  visit(result);
  return found;
}
