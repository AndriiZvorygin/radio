#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { normalizePromptObject } from "../../../../command/draw_comfyui_runner.mjs";
import { parseSrtToCuts } from "../../../../command/itinerary_io.mjs";
import { buildDistinctFullScript, buildPromptifyPacket, cleanPrompt } from "../../../../command/itinerary_promptify.mjs";
import { resolveTextModel } from "../../../../program/runtime/gpu/text-model.mjs";
import { requestManagedOllamaChat, resolveGpuHousekeeperUrl, submitManagedGpuJob } from "../../../../program/runtime/gpu/managed-ollama.mjs";
import { HOUSE_ROOT, PYASH_ROOT } from "../program/library/roots.mjs";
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

const PROFILE_PATH = path.join(HOUSE_ROOT, "video", "yiniana.json");
const DEFAULT_CATALOGUE = "/home/htaf/pyac/pyash/radio/audio";
const DEFAULT_COMFY_HOST = "http://mriczo:8188";
const DEFAULT_COMFY_MODEL_ROOT = "~/services/comfyui/comfyui/models";

function parseArgs(argv) {
  const args = argv.slice(2);
  const songId = String(args[0] ?? "").trim();
  const mode = String(args[1] ?? "proof").trim().toLowerCase();
  if (!songId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(songId)) {
    throw new Error("Usage: node command/yiniana_video.mjs <song-id> [proof|render]");
  }
  if (mode !== "proof" && mode !== "render") {
    throw new Error("mode must be proof or render");
  }
  return { songId, mode };
}

async function readJson(filename) {
  return JSON.parse(await fs.readFile(filename, "utf8"));
}

function configuredPath(value, envValue = "") {
  return path.resolve(expandHomePath(envValue || value, os.homedir()));
}

function catalogueRoot() {
  if (process.env.PYA_RADIO_CATALOGUE) return path.resolve(process.env.PYA_RADIO_CATALOGUE);
  const candidates = [
    path.resolve(PYASH_ROOT, "..", "pyash", "radio", "audio"),
    path.join(PYASH_ROOT, "radio", "audio"),
    DEFAULT_CATALOGUE
  ];
  return candidates.find(candidate => fsSync.existsSync(candidate)) || candidates[0];
}

async function resolveSongAssets(songId, audioRoot = catalogueRoot()) {
  const channels = await fs.readdir(audioRoot, { withFileTypes: true });
  const audioMatches = [];
  for (const entry of channels) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(audioRoot, entry.name, `${songId}.mp3`);
    if (fsSync.existsSync(candidate)) audioMatches.push(candidate);
  }
  if (audioMatches.length !== 1) {
    throw new Error(audioMatches.length
      ? `song id is ambiguous in the radio catalogue: ${songId}`
      : `radio song is missing from the catalogue: ${songId}`);
  }
  const lyricsRoot = path.resolve(audioRoot, "..", "lyrics");
  const alignedSrt = path.join(lyricsRoot, `song-${songId}.aligned.srt`);
  const titlePath = path.join(lyricsRoot, `name-${songId}.txt`);
  if (!fsSync.existsSync(alignedSrt)) throw new Error(`aligned lyric SRT is missing: ${alignedSrt}`);
  const title = fsSync.existsSync(titlePath) ? String(await fs.readFile(titlePath, "utf8")).trim() : songId;
  return { audioPath: audioMatches[0], alignedSrt, title, lyricsRoot };
}

function runCapture(command, args, { cwd = process.cwd() } = {}) {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", chunk => { stdout += String(chunk ?? ""); });
    child.stderr.on("data", chunk => { stderr += String(chunk ?? ""); });
    child.on("error", reject);
    child.on("close", code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} failed with status ${code}: ${stderr.trim().slice(-1800)}`));
    });
  });
}

async function audioDurationSeconds(audioPath) {
  const { stdout } = await runCapture("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", audioPath
  ]);
  const duration = Number(String(stdout).trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`could not read song duration: ${audioPath}`);
  return duration;
}

async function ensureDirectory(directory) {
  await fs.mkdir(directory, { recursive: true });
}

async function hashFile(hash, filename) {
  hash.update(await fs.readFile(filename));
}

async function buildRunRoot({ songId, sourceImage, sceneCanvasImage, alignedSrt, audioPath, profile }) {
  const hash = crypto.createHash("sha256");
  const visualProfile = Object.fromEntries(Object.entries(profile).filter(([key]) => key !== "motionModel"));
  hash.update(JSON.stringify(visualProfile));
  await hashFile(hash, sourceImage);
  await hashFile(hash, sceneCanvasImage);
  await hashFile(hash, alignedSrt);
  await hashFile(hash, audioPath);
  return path.join(HOUSE_ROOT, "artifacts", "radio-video", songId, hash.digest("hex").slice(0, 14));
}

async function prepareWidescreenIdentity(sourcePath, outputPath, width, height) {
  await ensureDirectory(path.dirname(outputPath));
  await runCapture("ffmpeg", [
    "-v", "error", "-y", "-i", sourcePath,
    "-vf", `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x242331,setsar=1,format=rgb24`,
    "-frames:v", "1", outputPath
  ]);
}

function comfyHost() {
  return String(process.env.PYA_DRAW_HOST || DEFAULT_COMFY_HOST).replace(/\/+$/u, "");
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`ComfyUI request failed (${response.status}) at ${url}: ${body.slice(0, 500)}`);
  }
  return response.json();
}

async function ensureModelFiles(modelRoot, required) {
  const missing = await missingModelFiles(modelRoot, required);
  if (missing.length) {
    throw new Error(`ComfyUI model files are missing or incomplete under ${modelRoot}: ${missing.join(", ")}`);
  }
}

async function ensureComfyNodes(host, nodeNames = []) {
  for (const nodeName of nodeNames) {
    const response = await fetch(`${host}/object_info/${encodeURIComponent(nodeName)}`);
    if (!response.ok) throw new Error(`ComfyUI does not expose the required node: ${nodeName}`);
    const schema = await response.json().catch(() => ({}));
    if (!schema[nodeName]) throw new Error(`ComfyUI does not expose the required node: ${nodeName}`);
  }
}

function uploadPath(payload) {
  const name = String(payload?.name ?? payload?.filename ?? payload?.file ?? "").trim();
  const subfolder = String(payload?.subfolder ?? "").trim().replace(/^\/+|\/+$/gu, "");
  if (!name) throw new Error("ComfyUI upload response did not include a filename");
  return subfolder ? `${subfolder}/${name}` : name;
}

async function uploadComfyInput(host, filename, { kind = "image", subfolder = "radio-video" } = {}) {
  const uploadSpec = buildComfyInputUploadSpec(kind, subfolder);
  const bytes = await fs.readFile(filename);
  const blob = new Blob([bytes], { type: uploadSpec.contentType });
  const form = new FormData();
  form.append(uploadSpec.field, blob, path.basename(filename));
  form.append("type", "input");
  form.append("subfolder", uploadSpec.subfolder);
  form.append("overwrite", "true");
  const response = await fetch(`${host}${uploadSpec.endpoint}`, { method: "POST", body: form });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`ComfyUI input upload failed (${response.status}): ${body.slice(0, 500)}`);
  }
  return uploadPath(await response.json());
}

function managerUrl(host) {
  return resolveGpuHousekeeperUrl({
    managerUrl: process.env.PYA_GPU_HOUSEKEEPER_URL || "",
    ollamaUrl: host
  });
}

async function runManagedComfyJob({ host, profileName, kind, prompt, timeoutSec = 1800 }) {
  const result = await submitManagedGpuJob({
    runtimeName: "comfyui",
    profileName,
    providerUrl: host,
    managerUrl: managerUrl(host),
    ...(process.env.PYA_GPU_HOST_ID ? { targetHostId: process.env.PYA_GPU_HOST_ID } : {}),
    jobSpec: {
      kind,
      prompt,
      clientId: `slopcannon-${crypto.randomBytes(6).toString("hex")}`,
      timeoutSec
    },
    timeoutMs: (timeoutSec + 120) * 1000
  });
  return result?.history || result;
}

async function downloadComfyOutput(host, media, outputPath) {
  const query = new URLSearchParams({
    filename: media.filename,
    subfolder: media.subfolder,
    type: media.type || "output"
  });
  const response = await fetch(`${host}/view?${query.toString()}`);
  if (!response.ok) throw new Error(`ComfyUI output download failed (${response.status}): ${media.filename}`);
  await ensureDirectory(path.dirname(outputPath));
  await fs.writeFile(outputPath, Buffer.from(await response.arrayBuffer()));
  return outputPath;
}

function stableSeed(value) {
  return crypto.createHash("sha256").update(String(value)).digest().readUInt32BE(0);
}

async function callManagedPromptMind({ host, model, systemPrompt, cutText }) {
  const managerUrl = resolveGpuHousekeeperUrl({
    managerUrl: process.env.PYA_GPU_HOUSEKEEPER_URL || "",
    ollamaUrl: host
  });
  const response = await requestManagedOllamaChat({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: cutText }
    ],
    think: false,
    keepAlive: 300,
    ollamaUrl: host,
    managerUrl,
    requireManager: true,
    allowDirect: false,
    env: { ...process.env, PYA_GPU_MANAGER_REQUIRED: "true", PYA_GPU_MANAGER_ALLOW_DIRECT: "false" }
  });
  const prompt = cleanPrompt(response?.message?.content ?? response?.response ?? "");
  if (!prompt) throw new Error("managed scene prompt request returned no prompt text");
  return prompt;
}

async function callManagedVisionMind({ host, model, systemPrompt, context, imagePath }) {
  const managerUrl = resolveGpuHousekeeperUrl({
    managerUrl: process.env.PYA_GPU_HOUSEKEEPER_URL || "",
    ollamaUrl: host
  });
  const image = (await fs.readFile(imagePath)).toString("base64");
  const response = await requestManagedOllamaChat({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: context, images: [image] }
    ],
    think: false,
    keepAlive: 300,
    options: { temperature: 0.25, num_predict: 180 },
    ollamaUrl: host,
    managerUrl,
    requireManager: true,
    allowDirect: false,
    env: { ...process.env, PYA_GPU_MANAGER_REQUIRED: "true", PYA_GPU_MANAGER_ALLOW_DIRECT: "false" }
  });
  const prompt = cleanPrompt(response?.message?.content ?? response?.response ?? "");
  if (!prompt) throw new Error("Housekeeper vision motion request returned no prompt text");
  return prompt;
}

function densePromptPacketTemplate() {
  return [
    "instruction: [[instruction]]",
    "current_cut: [[current_cut]]",
    "previous_cut: [[previous_cut]]",
    "next_cut: [[next_cut]]",
    "full_script: [[full_script]]",
    "previous_prompt_1: [[previous_prompt_1]]",
    "previous_prompt_2: [[previous_prompt_2]]"
  ].join("\n");
}

async function promptSceneCuts({ songId, timeline, selectedCuts, profile, runRoot }) {
  const filename = path.join(runRoot, "scene-prompts.json");
  let saved = {};
  if (fsSync.existsSync(filename)) {
    const document = await readJson(filename);
    if (document?.scenes && typeof document.scenes === "object") saved = document.scenes;
  }
  const selected = new Set(selectedCuts.map(cut => Number(cut.index)));
  const promptCuts = timeline.map(cut => ({ ...cut, obText: cut.text }));
  const fullScript = buildDistinctFullScript(promptCuts);
  const systemPrompt = buildDenseScenePromptInstruction({
    character: profile.character,
    identityLocks: profile.identityLocks,
    wardrobe: profile.wardrobe,
    imageStyle: profile.imageStyle
  });
  const model = resolveTextModel(process.env.PYA_MIND_MODEL || "");
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const history = [];
  let changed = false;

  for (let index = 0; index < timeline.length; index += 1) {
    const cut = timeline[index];
    const key = String(cut.index);
    const prior = saved[key];
    if (prior && String(prior.lyric ?? "") === cut.text) {
      history.push(String(prior.prompt ?? ""));
      if (history.length > 2) history.shift();
      continue;
    }
    if (!selected.has(Number(cut.index))) continue;
    const cutInput = buildPromptifyPacket({
      cuts: promptCuts,
      index,
      instruction: systemPrompt,
      fullScript,
      previousPrompts: history,
      packetTemplate: densePromptPacketTemplate()
    });
    const prompt = await callManagedPromptMind({ host, model, systemPrompt, cutText: cutInput });
    saved[key] = { lyric: cut.text, prompt };
    history.push(prompt);
    if (history.length > 2) history.shift();
    changed = true;
    await ensureDirectory(path.dirname(filename));
    await fs.writeFile(`${filename}.tmp`, `${JSON.stringify({ songId, scenes: saved }, null, 2)}\n`, "utf8");
    await fs.rename(`${filename}.tmp`, filename);
  }

  if (!changed && !fsSync.existsSync(filename)) {
    await ensureDirectory(path.dirname(filename));
    await fs.writeFile(filename, `${JSON.stringify({ songId, scenes: saved }, null, 2)}\n`, "utf8");
  }
  return new Map(Object.entries(saved).map(([index, entry]) => [Number(index), String(entry?.prompt ?? "")]));
}

async function planVisionMotionPrompts({ songId, timeline, selectedCuts, profile, scenePrompts, imageFiles, host, runRoot }) {
  const filename = path.join(runRoot, "motion-prompts.json");
  let saved = {};
  if (fsSync.existsSync(filename)) {
    const document = await readJson(filename);
    if (document?.scenes && typeof document.scenes === "object") saved = document.scenes;
  }
  const promptCuts = timeline.map(cut => ({ ...cut, obText: cut.text }));
  const fullScript = buildDistinctFullScript(promptCuts);
  const instruction = buildDenseMotionPromptInstruction({
    character: profile.character,
    identityLocks: profile.identityLocks,
    wardrobe: profile.wardrobe
  });
  const model = profile.motionModel || "qwen3.5:9b";
  const history = [];

  for (const cut of selectedCuts) {
    const key = String(cut.index);
    const imagePath = imageFiles.get(cut.index);
    if (!imagePath || !fsSync.existsSync(imagePath)) throw new Error(`vision motion planning is missing the edited image for cut ${cut.index}`);
    const scenePlan = String(scenePrompts.get(cut.index) || "").trim();
    const imageBytes = await fs.readFile(imagePath);
    const imageHash = crypto.createHash("sha256").update(imageBytes).digest("hex");
    const prior = saved[key];
    if (prior && prior.model === model && prior.lyric === cut.text && prior.scenePlan === scenePlan && prior.imageSha256 === imageHash) {
      try {
        history.push(validateMotionPrompt(prior.prompt));
        if (history.length > 2) history.shift();
        continue;
      } catch {
        delete saved[key];
      }
    }

    const index = timeline.findIndex(item => Number(item.index) === Number(cut.index));
    const previousCut = timeline[index - 1]?.text || "none";
    const nextCut = timeline[index + 1]?.text || "none";
    const previousMotion = history.slice(-2);
    const context = [
      `current_cut: ${cut.text}`,
      `previous_cut: ${previousCut}`,
      `next_cut: ${nextCut}`,
      `full_script: ${fullScript}`,
      `scene_plan: ${scenePlan || "Let the visible still and lyric determine the action."}`,
      ...(previousMotion.length ? [`earlier_motion_prompts: ${previousMotion.join(" | ")}`] : []),
      "Inspect the attached edited still. Describe only movement that fits its actual visible composition and objects."
    ].join("\n");

    let motionPrompt = "";
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const retryContext = attempt === 0
        ? context
        : `${context}\nCorrection: write a concrete image-grounded motion sequence of 20 to 100 words. Do not mention face, expression, mouth, lips, teeth, smile, laughter, or singing.`;
      try {
        motionPrompt = validateMotionPrompt(await callManagedVisionMind({
          host,
          model,
          systemPrompt: instruction,
          context: retryContext,
          imagePath
        }));
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) throw lastError;
    saved[key] = { model, lyric: cut.text, scenePlan, imageSha256: imageHash, prompt: motionPrompt };
    history.push(motionPrompt);
    if (history.length > 2) history.shift();
    await ensureDirectory(path.dirname(filename));
    await fs.writeFile(`${filename}.tmp`, `${JSON.stringify({ songId, model, scenes: saved }, null, 2)}\n`, "utf8");
    await fs.rename(`${filename}.tmp`, filename);
  }

  return new Map(Object.entries(saved).map(([index, entry]) => [Number(index), String(entry?.prompt ?? "")]));
}

function collectRequiredLtxModels(promptGraph) {
  const required = { diffusion_models: [], text_encoders: [], vae: [], latent_upscale_models: [] };
  for (const node of Object.values(promptGraph)) {
    if (node?.class_type === "UNETLoader" && node.inputs?.unet_name) required.diffusion_models.push(node.inputs.unet_name);
    if (node?.class_type === "CLIPLoader" && node.inputs?.clip_name) required.text_encoders.push(node.inputs.clip_name);
    if (node?.class_type === "VAELoader" && node.inputs?.vae_name) required.vae.push(node.inputs.vae_name);
    if (node?.class_type === "LatentUpscaleModelLoader" && node.inputs?.model_name) required.latent_upscale_models.push(node.inputs.model_name);
  }
  return required;
}

async function renderImageEdit({ host, profile, workflowPrompt, imageReference, identityReferenceImage, prompt, outputPath, runKey, seed }) {
  const uploadOptions = { kind: "image", subfolder: `slopcannon/${runKey}` };
  const [uploadedImage, uploadedIdentityImage] = await Promise.all([
    uploadComfyInput(host, imageReference, uploadOptions),
    uploadComfyInput(host, identityReferenceImage, uploadOptions)
  ]);
  const edit = profile.imageEdit;
  const graph = buildQwenImageEditPromptGraph(workflowPrompt, {
    imageName: uploadedImage,
    identityImageName: uploadedIdentityImage,
    prompt,
    negativePrompt: profile.negativePrompt,
    filenamePrefix: `slopcannon/${runKey}/${path.basename(outputPath, path.extname(outputPath))}`,
    seed,
    steps: edit.steps,
    cfg: edit.cfg,
    loraStrength: edit.loraStrength ?? 1,
    sampler: edit.sampler,
    scheduler: edit.scheduler,
    modelFile: process.env.PYA_RADIO_VIDEO_QWEN_MODEL || edit.modelFile,
    clipFile: edit.clipFile,
    vaeFile: edit.vaeFile
  });
  const result = await runManagedComfyJob({
    host,
    profileName: edit.profileName,
    kind: "comfyui-draw",
    prompt: graph
  });
  const media = collectComfyMedia(result, "images")[0];
  if (!media) throw new Error("Qwen image edit completed without an image output");
  return downloadComfyOutput(host, media, outputPath);
}

async function writeStoryboard(filename, timeline, imagePromptByCut, videoPromptByCut, scenePlanByCut, motionPromptByCut) {
  const body = {
    generatedAt: new Date().toISOString(),
    scenes: timeline.map(cut => ({
      index: cut.index,
      since: cut.sourceStart,
      duration: cut.sourceDuration,
      lyric: cut.text,
      scenePlan: scenePlanByCut.get(cut.index) || "",
      imagePrompt: imagePromptByCut.get(cut.index) || "",
      motionPrompt: motionPromptByCut.get(cut.index) || "",
      videoPrompt: videoPromptByCut.get(cut.index) || ""
    }))
  };
  await ensureDirectory(path.dirname(filename));
  await fs.writeFile(filename, `${JSON.stringify(body, null, 2)}\n`, "utf8");
}

async function runProof({ songId, profile, workflowPrompt, scenePrompts, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage, host, runKey }) {
  const imageDirectory = path.join(runRoot, "proofs");
  await ensureDirectory(imageDirectory);
  const imagePrompts = new Map();
  const videoPrompts = new Map();
  const scenePlans = new Map();
  const imageFiles = new Map();
  for (const cut of proofCuts) {
    const output = path.join(imageDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`);
    const prompt = buildCharacterEditPrompt({
      lyric: cut.text,
      sceneDescription: scenePrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      imageStyle: profile.imageStyle,
      hasIdentityReference: Boolean(identityReferenceImage)
    });
    imagePrompts.set(cut.index, prompt);
    scenePlans.set(cut.index, scenePrompts.get(cut.index) || "");
    imageFiles.set(cut.index, output);
    if (!fsSync.existsSync(output)) {
      await renderImageEdit({
        host,
        profile,
        workflowPrompt,
        imageReference: sceneCanvasImage,
        identityReferenceImage,
        prompt,
        outputPath: output,
        runKey,
        seed: stableSeed(`${songId}:${cut.index}:proof`)
      });
    }
  }
  const motionPrompts = await planVisionMotionPrompts({
    songId,
    timeline,
    selectedCuts: proofCuts,
    profile,
    scenePrompts,
    imageFiles,
    host,
    runRoot
  });
  for (const cut of proofCuts) {
    videoPrompts.set(cut.index, buildLtxScenePrompt({
      cut,
      sceneDescription: scenePrompts.get(cut.index),
      motionDescription: motionPrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe
    }));
  }
  await writeStoryboard(path.join(runRoot, "proofs", "storyboard.json"), proofCuts, imagePrompts, videoPrompts, scenePlans, motionPrompts);
  process.stdout.write(`${proofCuts.map(cut => path.join(imageDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`)).join("\n")}\n`);
}

async function ffmpegRun(args) {
  await runCapture("ffmpeg", args);
}

function concatEscape(filename) {
  return String(filename).replace(/'/g, "'\\''");
}

async function assembleVideo({ clipFiles, audioPath, outputPath, width, height, fps, scratchDirectory }) {
  if (!clipFiles.length) throw new Error("cannot assemble a video without scene clips");
  await ensureDirectory(scratchDirectory);
  const concatFile = path.join(scratchDirectory, "clips.txt");
  const lines = clipFiles.map(filename => `file '${concatEscape(filename)}'`);
  await fs.writeFile(concatFile, `${lines.join("\n")}\n`, "utf8");
  await ensureDirectory(path.dirname(outputPath));
  await ffmpegRun([
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", concatFile,
    "-i", audioPath,
    "-map", "0:v:0", "-map", "1:a:0",
    "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps}`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", outputPath
  ]);
}

async function burnCaptionsAndHeading({ rawVideo, alignedSrt, profile, runRoot }) {
  const captioned = path.join(runRoot, "music-video-karaoke.mp4");
  const finalVideo = path.join(runRoot, "music-video.mp4");
  await runCapture(process.execPath, [
    path.join(PYASH_ROOT, "command", "footnote_video.mjs"),
    rawVideo,
    alignedSrt,
    captioned,
    "--mode", "karaoke",
    "--margin-ratio", "0.40"
  ]);
  await runCapture(process.execPath, [
    path.join(PYASH_ROOT, "command", "video_heading_burn.mjs"),
    captioned,
    finalVideo,
    "--text", String(profile.heading || "Yiniana"),
    "--seconds", "2",
    "--y-ratio", "0.15",
    "--max-width-ratio", "0.82",
    "--font-scale", "0.6"
  ]);
  return finalVideo;
}

async function runFullRender({ songId, profile, workflowPrompt, scenePrompts, assets, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage, host, runKey }) {
  const proofDirectory = path.join(runRoot, "proofs");
  for (const cut of proofCuts) {
    const proofPath = path.join(proofDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`);
    if (!fsSync.existsSync(proofPath)) {
      throw new Error("run proof mode and review its identity frames before starting the full render");
    }
  }

  const sceneDirectory = path.join(runRoot, "scenes");
  const clipDirectory = path.join(runRoot, "clips");
  await ensureDirectory(sceneDirectory);
  await ensureDirectory(clipDirectory);
  const proofIndexes = new Set(proofCuts.map(cut => cut.index));
  const imagePromptByCut = new Map();
  const videoPromptByCut = new Map();
  const scenePlanByCut = new Map();
  const imageFiles = new Map();
  const sceneFiles = [];
  for (const cut of timeline) {
    const scenePath = path.join(sceneDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`);
    const prompt = buildCharacterEditPrompt({
      lyric: cut.text,
      sceneDescription: scenePrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      imageStyle: profile.imageStyle,
      hasIdentityReference: Boolean(identityReferenceImage)
    });
    imagePromptByCut.set(cut.index, prompt);
    scenePlanByCut.set(cut.index, scenePrompts.get(cut.index) || "");
    if (!fsSync.existsSync(scenePath)) {
      if (proofIndexes.has(cut.index)) {
        await fs.copyFile(path.join(proofDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`), scenePath);
      } else {
        await renderImageEdit({
          host,
          profile,
          workflowPrompt,
          imageReference: sceneCanvasImage,
          identityReferenceImage,
          prompt,
          outputPath: scenePath,
          runKey,
          seed: stableSeed(`${songId}:${cut.index}:scene`)
        });
      }
    }
    imageFiles.set(cut.index, scenePath);
    sceneFiles.push(scenePath);
  }
  const motionPrompts = await planVisionMotionPrompts({
    songId,
    timeline,
    selectedCuts: timeline,
    profile,
    scenePrompts,
    imageFiles,
    host,
    runRoot
  });
  for (const cut of timeline) {
    videoPromptByCut.set(cut.index, buildLtxScenePrompt({
      cut,
      sceneDescription: scenePrompts.get(cut.index),
      motionDescription: motionPrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe
    }));
  }
  await writeStoryboard(path.join(runRoot, "storyboard.json"), timeline, imagePromptByCut, videoPromptByCut, scenePlanByCut, motionPrompts);

  const workflowPath = configuredPath(profile.video.workflowFile, process.env.PYA_RADIO_VIDEO_LTX_WORKFLOW || "");
  const workflow = await readJson(workflowPath);
  const basePromptGraph = compileComfySetGetNodes(
    restoreComfyWidgetInputs(normalizePromptObject(workflow), workflow),
    workflow
  );
  const modelRoot = configuredPath(profile.comfyModelRoot, process.env.PYA_RADIO_VIDEO_MODEL_ROOT || "");
  await ensureModelFiles(modelRoot, collectRequiredLtxModels(basePromptGraph));
  await ensureComfyNodes(host, ["LTXVAudioVAEEncode", "LTXVImgToVideoInplace", "SaveVideo"]);

  const uploadedAudio = await uploadComfyInput(host, assets.audioPath, { kind: "audio", subfolder: `slopcannon/${runKey}` });
  const clipFiles = [];
  if (timeline[0].sourceStart > 0) {
    const introPath = path.join(clipDirectory, "clip-intro.mp4");
    if (!fsSync.existsSync(introPath)) {
      const uploadedImage = await uploadComfyInput(host, sceneFiles[0], { kind: "image", subfolder: `slopcannon/${runKey}` });
      const positivePrompt = buildLtxScenePrompt({
        sceneDescription: scenePrompts.get(timeline[0].index),
        identityLocks: profile.identityLocks,
        wardrobe: profile.wardrobe,
        includeSingingCue: false
      });
      const graph = buildLtxScenePromptGraph(basePromptGraph, {
        nodeIds: profile.video.nodes,
        audioName: uploadedAudio,
        imageName: uploadedImage,
        startTimeSeconds: 0,
        durationSeconds: timeline[0].sourceStart,
        positivePrompt,
        negativePrompt: resolveVideoNegativePrompt(profile),
        filenamePrefix: `slopcannon/${runKey}/clip-intro`
      });
      const result = await runManagedComfyJob({
        host,
        profileName: profile.video.profileName,
        kind: "comfyui-prompt",
        prompt: graph,
        timeoutSec: 3600
      });
      const media = collectComfyMedia(result, "videos")[0];
      if (!media) throw new Error("LTX 2.5 render returned no video for the instrumental intro");
      await downloadComfyOutput(host, media, introPath);
    }
    clipFiles.push(introPath);
  }
  for (let i = 0; i < timeline.length; i += 1) {
    const cut = timeline[i];
    const clipPath = path.join(clipDirectory, `clip-${String(cut.index).padStart(3, "0")}.mp4`);
    if (!fsSync.existsSync(clipPath)) {
      const uploadedImage = await uploadComfyInput(host, sceneFiles[i], { kind: "image", subfolder: `slopcannon/${runKey}` });
      const graph = buildLtxScenePromptGraph(basePromptGraph, {
        nodeIds: profile.video.nodes,
        audioName: uploadedAudio,
        imageName: uploadedImage,
        startTimeSeconds: cut.sourceStart,
        durationSeconds: cut.sourceDuration,
        positivePrompt: videoPromptByCut.get(cut.index),
        negativePrompt: resolveVideoNegativePrompt(profile),
        filenamePrefix: `slopcannon/${runKey}/clip-${String(cut.index).padStart(3, "0")}`
      });
      const result = await runManagedComfyJob({
        host,
        profileName: profile.video.profileName,
        kind: "comfyui-prompt",
        prompt: graph,
        timeoutSec: 3600
      });
      const media = collectComfyMedia(result, "videos")[0];
      if (!media) throw new Error(`LTX 2.5 render returned no video for lyric cut ${cut.index}`);
      await downloadComfyOutput(host, media, clipPath);
    }
    clipFiles.push(clipPath);
  }

  const rawVideo = path.join(runRoot, "music-video-raw.mp4");
  if (!fsSync.existsSync(rawVideo)) {
    await assembleVideo({
      clipFiles,
      audioPath: assets.audioPath,
      outputPath: rawVideo,
      width: profile.video.width,
      height: profile.video.height,
      fps: profile.video.fps,
      scratchDirectory: path.join(runRoot, "assembly")
    });
  }
  const finalVideo = await burnCaptionsAndHeading({ rawVideo, alignedSrt: assets.alignedSrt, profile, runRoot });
  process.stdout.write(`${finalVideo}\n`);
}

export async function main(argv = process.argv) {
  const { songId, mode } = parseArgs(argv);
  const profile = await readJson(PROFILE_PATH);
  const sourceImage = configuredPath(profile.identityImage, process.env.PYA_RADIO_VIDEO_IDENTITY_IMAGE || "");
  if (!fsSync.existsSync(sourceImage)) throw new Error(`Yiniana identity source image is missing: ${sourceImage}`);
  const sceneCanvasSource = profile.sceneCanvasImage
    ? configuredPath(profile.sceneCanvasImage, process.env.PYA_RADIO_VIDEO_SCENE_CANVAS || "")
    : "";
  if (sceneCanvasSource && !fsSync.existsSync(sceneCanvasSource)) {
    throw new Error(`Yiniana scene canvas is missing: ${sceneCanvasSource}`);
  }
  const assets = await resolveSongAssets(songId);
  const srtText = await fs.readFile(assets.alignedSrt, "utf8");
  const cuts = parseSrtToCuts(srtText);
  const duration = await audioDurationSeconds(assets.audioPath);
  const timeline = buildVideoTimeline(cuts, duration);
  const proofCuts = chooseProofCuts(timeline, profile.proofCutPositions);
  const runRoot = await buildRunRoot({
    songId,
    sourceImage,
    sceneCanvasImage: sceneCanvasSource || sourceImage,
    alignedSrt: assets.alignedSrt,
    audioPath: assets.audioPath,
    profile
  });
  const runKey = `${songId}/${path.basename(runRoot)}`;
  const host = comfyHost();
  const modelRoot = configuredPath(profile.comfyModelRoot || DEFAULT_COMFY_MODEL_ROOT, process.env.PYA_RADIO_VIDEO_MODEL_ROOT || "");
  const editWorkflowPath = configuredPath(profile.imageEdit.workflowFile, process.env.PYA_RADIO_VIDEO_QWEN_WORKFLOW || "");
  const editWorkflow = await readJson(editWorkflowPath);
  const editPromptGraph = restoreComfyWidgetInputs(normalizePromptObject(editWorkflow), editWorkflow);
  await ensureModelFiles(modelRoot, {
    diffusion_models: process.env.PYA_RADIO_VIDEO_QWEN_MODEL || profile.imageEdit.modelFile,
    clip: profile.imageEdit.clipFile,
    vae: profile.imageEdit.vaeFile,
    ...(profile.imageEdit.loraFile && Number(profile.imageEdit.loraStrength ?? 1) > 0
      ? { loras: profile.imageEdit.loraFile }
      : {})
  });
  await ensureComfyNodes(host, ["TextEncodeQwenImageEditPlus"]);

  if (mode === "render") {
    for (const cut of proofCuts) {
      const proofPath = path.join(runRoot, "proofs", `scene-${String(cut.index).padStart(3, "0")}.png`);
      if (!fsSync.existsSync(proofPath)) throw new Error("run proof mode and review its identity frames before starting the full render");
    }
  }
  const selectedCuts = mode === "proof" ? proofCuts : timeline;
  const scenePrompts = await promptSceneCuts({ songId, timeline, selectedCuts, profile, runRoot });

  const sceneCanvasImage = path.join(runRoot, "scene-canvas.png");
  if (!fsSync.existsSync(sceneCanvasImage)) {
    if (sceneCanvasSource) await fs.copyFile(sceneCanvasSource, sceneCanvasImage);
    else await prepareWidescreenIdentity(sourceImage, sceneCanvasImage, profile.imageEdit.width, profile.imageEdit.height);
  }
  if (mode === "proof") {
    await runProof({ songId, profile, workflowPrompt: editPromptGraph, scenePrompts, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage: sourceImage, host, runKey });
    return;
  }
  await runFullRender({
    songId,
    profile,
    workflowPrompt: editPromptGraph,
    scenePrompts,
    assets,
    timeline,
    proofCuts,
    runRoot,
    sceneCanvasImage,
    identityReferenceImage: sourceImage,
    host,
    runKey
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(error => {
    process.stderr.write(`${error?.message ?? String(error)}\n`);
    process.exitCode = 1;
  });
}
