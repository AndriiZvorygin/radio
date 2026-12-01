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
import { cleanPrompt } from "../../../../command/itinerary_promptify.mjs";
import { requestManagedOllamaChat, resolveGpuHousekeeperUrl, submitManagedGpuJob } from "../../../../program/runtime/gpu/managed-ollama.mjs";
import { HOUSE_ROOT, PYASH_ROOT } from "../program/library/roots.mjs";
import {
  buildComfyInputUploadSpec,
  buildCharacterEditPrompt,
  buildFibo2EditPrompt,
  buildFibo2EditPromptGraph,
  buildFlux2KleinImageEditPromptGraph,
  compileComfySetGetNodes,
  buildDenseMotionPromptInstruction,
  buildFibo2EditSceneDescription,
  buildLtxScenePrompt,
  buildLtxScenePromptGraph,
  buildQwenImageEditPromptGraph,
  buildVideoTimeline,
  buildVideoIntroSegments,
  chooseProofCuts,
  collectComfyMedia,
  expandHomePath,
  managedGpuWaitTimeoutMs,
  missingModelFiles,
  namedSupportingCharacterDesigns,
  restoreComfyWidgetInputs,
  resolveVideoNegativePrompt,
  validateMotionPromptForBeat
} from "../program/library/radio_video.mjs";
import {
  assignStorySectionsToCuts,
  parseNarrativeStoryReply,
  parseLyricSections
} from "../program/library/radio_video_story.mjs";
import {
  buildLyricPoemPlanPrompt,
  buildLyricPoemPlanSchema,
  validateLyricPoemPlan,
  extractLyricTeachingContext,
  buildLyricEssaySceneDescription,
  buildLyricEssaySceneManifest
} from "../program/library/radio_video_essay.mjs";

const PROFILE_PATH = path.join(HOUSE_ROOT, "video", "yiniana.json");
const DEFAULT_CATALOGUE = "/home/htaf/pyac/pyash/radio/audio";
const DEFAULT_COMFY_HOST = "http://mriczo:8188";
const DEFAULT_COMFY_MODEL_ROOT = "~/services/comfyui/comfyui/models";

function parseArgs(argv) {
  const args = argv.slice(2);
  const songId = String(args[0] ?? "").trim();
  const mode = String(args[1] ?? "proof").trim().toLowerCase();
  if (!songId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(songId)) {
    throw new Error("Usage: node command/yiniana_video.mjs <song-id> [plan|proof|render]");
  }
  if (!["plan", "story", "proof", "render"].includes(mode)) {
    throw new Error("mode must be plan, proof, or render");
  }
  return { songId, mode };
}

export function resetRejectedLyricEssayStoryDraft(record) {
  const rejectedDraft = {
    foundation: record.storyFoundation ?? null,
    skeleton: record.storySkeleton ?? null,
    arcSections: record.storyArcSections ?? {},
    arcAttempts: record.storyArcAttempts ?? {},
    sectionTreatments: record.sectionTreatments ?? {},
    sectionTreatmentAttempts: record.sectionTreatmentAttempts ?? {}
  };
  if (rejectedDraft.foundation || rejectedDraft.skeleton || Object.keys(rejectedDraft.arcSections).length || Object.keys(rejectedDraft.arcAttempts).length) {
    record.rejectedStoryDrafts ??= [];
    record.rejectedStoryDrafts.push(rejectedDraft);
  }
  for (const field of ["treatment", "treatmentReview", "storySkeleton", "storyCast", "storyFoundation"]) record[field] = null;
  for (const field of ["storyArcSections", "storyArcAttempts", "sectionTreatments", "sectionTreatmentAttempts", "sectionBeats", "sectionAttempts"]) record[field] = {};
  return record;
}

export function retainStableStoryCast(cast, { character = "Yiniana", primaryFocus = "" } = {}) {
  if (!Array.isArray(cast) || cast.length < 1 || cast.length > 5) return null;
  const roles = cast.map(person => String(person?.role ?? "").trim());
  if (new Set(roles).size !== roles.length || roles.some(role => !LYRIC_ESSAY_CHARACTER_NAMES.includes(role))) return null;
  const guideKey = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  if (primaryFocus === "self" && roles[0].toLocaleLowerCase("en-CA") === guideKey) return null;
  const retained = cast.filter(person => String(person?.role ?? "").trim().toLocaleLowerCase("en-CA") !== guideKey || /\badult\b/iu.test(String(person?.design ?? "")));
  return retained.length ? retained : null;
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
  const lyricSheet = path.join(lyricsRoot, `song-${songId}.txt`);
  const teachingCardPath = path.join(lyricsRoot, `teaching-${songId}.txt`);
  const titlePath = path.join(lyricsRoot, `name-${songId}.txt`);
  if (!fsSync.existsSync(alignedSrt)) throw new Error(`aligned lyric SRT is missing: ${alignedSrt}`);
  if (!fsSync.existsSync(lyricSheet)) throw new Error(`sectioned lyric sheet is missing: ${lyricSheet}`);
  const title = fsSync.existsSync(titlePath) ? String(await fs.readFile(titlePath, "utf8")).trim() : songId;
  const teachingCard = fsSync.existsSync(teachingCardPath)
    ? extractLyricTeachingContext(await fs.readFile(teachingCardPath, "utf8"))
    : "";
  return { audioPath: audioMatches[0], alignedSrt, lyricSheet, teachingCard, title, lyricsRoot };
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

async function createSilentAudio(outputPath, durationSeconds) {
  const duration = Math.max(0.25, Number(durationSeconds) || 0);
  await ensureDirectory(path.dirname(outputPath));
  await runCapture("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
    "-t", String(duration),
    "-c:a", "pcm_s16le",
    outputPath
  ]);
  return outputPath;
}

async function createAudioExcerpt(sourcePath, outputPath, startSeconds, durationSeconds) {
  const start = Math.max(0, Number(startSeconds) || 0);
  const duration = Math.max(0.25, Number(durationSeconds) || 0);
  await ensureDirectory(path.dirname(outputPath));
  await runCapture("ffmpeg", [
    "-v", "error", "-y", "-ss", String(start), "-i", sourcePath, "-t", String(duration),
    "-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", outputPath
  ]);
  return outputPath;
}

async function ensureDirectory(directory) {
  await fs.mkdir(directory, { recursive: true });
}

async function hashFile(hash, filename) {
  hash.update(await fs.readFile(filename));
}

async function buildRunRoot({ songId, sourceImage, sceneCanvasImage, alignedSrt, lyricSheet, audioPath, profile }) {
  const hash = crypto.createHash("sha256");
  const visualProfile = {
    ...Object.fromEntries(Object.entries(profile).filter(([key]) => key !== "motionModel")),
    imageEdit: { ...profile.imageEdit },
    video: { ...profile.video }
  };
  delete visualProfile.imageEdit.timeoutSeconds;
  delete visualProfile.video.segmentTimeoutSeconds;
  hash.update(JSON.stringify(visualProfile));
  await hashFile(hash, sourceImage);
  await hashFile(hash, sceneCanvasImage);
  await hashFile(hash, alignedSrt);
  await hashFile(hash, lyricSheet);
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

async function prepareNeutralSceneCanvas(outputPath, width, height) {
  await ensureDirectory(path.dirname(outputPath));
  await runCapture("ffmpeg", [
    "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0xe8e2d8:s=${width}x${height}:d=1`,
    "-frames:v", "1", "-vf", "format=rgb24", outputPath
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
  const contentType = kind === "audio" && path.extname(filename).toLowerCase() === ".wav"
    ? "audio/wav"
    : uploadSpec.contentType;
  const blob = new Blob([bytes], { type: contentType });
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
  try {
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
      timeoutMs: managedGpuWaitTimeoutMs(timeoutSec)
    });
    return result?.history || result;
  } catch (error) {
    if (!/timed out/iu.test(String(error?.message ?? error))) throw error;
    return waitForComfyPromptHistory({ host, prompt, timeoutSec });
  }
}

function comfyGraphFromTuple(value) {
  return Array.isArray(value) && value[2] && typeof value[2] === "object" ? value[2] : {};
}

function comfySavePrefix(graph) {
  const saver = Object.values(graph ?? {}).find(node => node?.class_type === "SaveVideo");
  return String(saver?.inputs?.filename_prefix ?? "").trim();
}

function comfyHistoryMatchesPrefix(entry, expectedPrefix) {
  return comfySavePrefix(comfyGraphFromTuple(entry?.prompt)) === expectedPrefix;
}

async function waitForComfyPromptHistory({ host, prompt, timeoutSec }) {
  const expectedPrefix = comfySavePrefix(prompt);
  if (!expectedPrefix) throw new Error("timed-out ComfyUI job has no SaveVideo filename prefix to recover");
  const deadline = Date.now() + Math.max(600000, (Number(timeoutSec) || 900) * 2000);
  let promptId = "";
  let lastReadError = "";

  while (Date.now() < deadline) {
    try {
      if (!promptId) {
        const queueResponse = await fetch(`${host}/queue`, { signal: AbortSignal.timeout(15000) });
        if (!queueResponse.ok) throw new Error(`ComfyUI queue read failed (${queueResponse.status})`);
        const queue = await queueResponse.json();
        const queued = [...(queue.queue_running ?? []), ...(queue.queue_pending ?? [])]
          .find(row => comfySavePrefix(comfyGraphFromTuple(row)) === expectedPrefix);
        if (queued) promptId = String(queued[1] ?? "");
      }

      let entry = null;
      if (promptId) {
        const response = await fetch(`${host}/history/${encodeURIComponent(promptId)}`, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`ComfyUI history read failed (${response.status})`);
        const history = await response.json();
        entry = history[promptId] ?? null;
      } else {
        const response = await fetch(`${host}/history?max_items=50`, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`ComfyUI history read failed (${response.status})`);
        const history = await response.json();
        entry = Object.values(history).find(value => comfyHistoryMatchesPrefix(value, expectedPrefix)) ?? null;
        if (entry) promptId = String(entry.prompt?.[1] ?? "");
      }

      if (entry?.status?.completed) {
        if (String(entry.status.status_str ?? "").toLowerCase() === "success") return entry;
        throw new Error(`ComfyUI job ${expectedPrefix} completed with status ${entry.status.status_str || "unknown"}`);
      }
      lastReadError = "";
    } catch (readError) {
      if (/completed with status/iu.test(String(readError?.message ?? ""))) throw readError;
      lastReadError = String(readError?.message ?? readError);
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }

  throw new Error(`timed-out ComfyUI job ${expectedPrefix} did not finish within the recovery window${lastReadError ? `; last read error: ${lastReadError}` : ""}`);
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

async function requestManagedPromptMind({ host, model, systemPrompt, cutText, options = {}, format = "", vramRequiredMb = 0, deviceId = "", targetHostId = "", timeoutMs = 600000 }) {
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
    options,
    format,
    think: false,
    keepAlive: 300,
    timeoutMs,
    ollamaUrl: host,
    managerUrl,
    targetHostId,
    requireManager: true,
    allowDirect: false,
    env: {
      ...process.env,
      ...(Number(vramRequiredMb) > 0 ? { PYA_OLLAMA_VRAM_REQUIRED_MB: String(Math.trunc(Number(vramRequiredMb))) } : {}),
      ...(String(deviceId).trim() ? { PYA_GPU_DEVICE_ID: String(deviceId).trim() } : {}),
      PYA_GPU_MANAGER_REQUIRED: "true",
      PYA_GPU_MANAGER_ALLOW_DIRECT: "false"
    }
  });
  const prompt = String(response?.message?.content ?? response?.response ?? "").trim();
  if (!prompt) throw new Error("managed scene prompt request returned no prompt text");
  return prompt;
}

async function callManagedVisionMind({ host, model, systemPrompt, context, imagePath, vramRequiredMb = 0, deviceId = "" }) {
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
    env: {
      ...process.env,
      ...(Number(vramRequiredMb) > 0 ? { PYA_OLLAMA_VRAM_REQUIRED_MB: String(Math.trunc(Number(vramRequiredMb))) } : {}),
      ...(String(deviceId).trim() ? { PYA_GPU_DEVICE_ID: String(deviceId).trim() } : {}),
      PYA_GPU_MANAGER_REQUIRED: "true",
      PYA_GPU_MANAGER_ALLOW_DIRECT: "false"
    }
  });
  const prompt = cleanPrompt(response?.message?.content ?? response?.response ?? "");
  if (!prompt) throw new Error("Housekeeper vision motion request returned no prompt text");
  return prompt;
}

async function planLyricPoem({ songId, profile, sections, sectionedCuts, teachingCard = "", runRoot }) {
  const planPath = path.join(runRoot, "visual-poem-plan.json");
  const refineryPath = path.join(runRoot, "visual-poem-refinery.json");
  const config = profile.story ?? {};
  const model = config.model || profile.motionModel || "qwen3.8:27b";
  const prompt = buildLyricPoemPlanPrompt({
    sections,
    sectionedCuts,
    teachingCard,
    interpretation: config.interpretation,
    character: profile.character || "Yiniana",
    style: profile.imageStyle,
    forbiddenVisuals: config.forbiddenVisuals
  });
  const schema = buildLyricPoemPlanSchema(sectionedCuts);
  const plannerVersion = "lyric-led-visual-poem-v2-compact";
  const sourceSignature = crypto.createHash("sha256")
    .update(JSON.stringify({ songId, sections, sectionedCuts, teachingCard, plannerVersion, prompt, schema, model }))
    .digest("hex");
  const validationOptions = {
    character: profile.character || "Yiniana",
    forbiddenVisuals: config.forbiddenVisuals || [],
    maxSceneSeconds: 12
  };

  if (fsSync.existsSync(planPath)) {
    const prior = await readJson(planPath);
    if (prior?.sourceSignature === sourceSignature && !validateLyricPoemPlan(prior.plan, sectionedCuts, validationOptions).length) return prior.plan;
  }

  const previous = fsSync.existsSync(refineryPath) ? await readJson(refineryPath) : null;
  const record = previous?.sourceSignature === sourceSignature
    ? previous
    : { songId, plannerVersion, model, sourceSignature, attempts: [] };
  record.attempts ??= [];
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const numPredict = Math.min(12000, Math.max(6000, 1000 + sectionedCuts.length * 250));
  let feedback = "";
  for (let attempt = record.attempts.length + 1; attempt <= 2; attempt += 1) {
    let response = "";
    let candidate = null;
    let errors = [];
    try {
      response = await requestManagedPromptMind({
        host,
        model,
        systemPrompt: "You are a music-video visual poet. Follow the supplied lyric-led visual-poem brief and return only its structured JSON plan.",
        cutText: [prompt, feedback].filter(Boolean).join("\n\nPlan correction:\n"),
        options: { temperature: attempt === 1 ? 0.25 : 0.35, num_predict: numPredict },
        format: schema,
        vramRequiredMb: config.vramRequiredMb,
        deviceId: config.deviceId,
        targetHostId: config.targetHostId,
        timeoutMs: 900000
      });
      candidate = parseNarrativeStoryReply(response);
      errors = validateLyricPoemPlan(candidate, sectionedCuts, validationOptions);
    } catch (error) {
      errors.push(String(error?.message ?? error));
    }
    record.attempts.push({ attempt, candidate, errors, response });
    await ensureDirectory(runRoot);
    await fs.writeFile(`${refineryPath}.tmp`, `${JSON.stringify(record, null, 2)}\n`, "utf8");
    await fs.rename(`${refineryPath}.tmp`, refineryPath);
    if (!errors.length) {
      const document = { songId, model, plannerVersion, sourceSignature, acceptedAt: new Date().toISOString(), plan: candidate };
      await fs.writeFile(`${planPath}.tmp`, `${JSON.stringify(document, null, 2)}\n`, "utf8");
      await fs.rename(`${planPath}.tmp`, planPath);
      return candidate;
    }
    feedback = "Revise only these checks and return the complete JSON plan again: " + errors.join("; ");
  }
  const completeDraft = [...record.attempts].reverse().find(item =>
    item?.candidate && validateLyricPoemPlan(item.candidate, sectionedCuts, validationOptions).length === 0
  );
  if (completeDraft) {
    const document = {
      songId, model, plannerVersion, sourceSignature,
      acceptedAt: new Date().toISOString(),
      acceptedWithWarnings: completeDraft.errors ?? [],
      plan: completeDraft.candidate
    };
    await fs.writeFile(`${planPath}.tmp`, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    await fs.rename(`${planPath}.tmp`, planPath);
    return completeDraft.candidate;
  }
  throw new Error(`lyric-led visual-poem plan did not pass after one repair; see ${refineryPath}`);
}

async function planVisionMotionPrompts({ songId, selectedCuts, profile, storyPlan, sectionedCuts, scenePrompts, imageFiles, host, runRoot }) {
  const filename = path.join(runRoot, "motion-prompts.json");
  let saved = {};
  if (fsSync.existsSync(filename)) {
    const document = await readJson(filename);
    if (document?.scenes && typeof document.scenes === "object") saved = document.scenes;
  }
  const model = profile.motionModel || "qwen3.5:9b";
  const storySignature = crypto.createHash("sha256").update(JSON.stringify(storyPlan)).digest("hex");
  const history = [];

  for (const cut of selectedCuts) {
    const key = String(cut.index);
    const imagePath = imageFiles.get(cut.index);
    if (!imagePath || !fsSync.existsSync(imagePath)) throw new Error(`vision motion planning is missing the edited image for cut ${cut.index}`);
    const scenePlan = String(scenePrompts.get(cut.index) || "").trim();
    const imageBytes = await fs.readFile(imagePath);
    const imageHash = crypto.createHash("sha256").update(imageBytes).digest("hex");
    const prior = saved[key];
    const sectionedCut = sectionedCuts.find(item => Number(item.index) === Number(cut.cutIndexes?.[0] ?? cut.index));
    const sceneBeats = Array.isArray(cut.sceneBeats) ? cut.sceneBeats : [];
    const storyBeat = sceneBeats.length
      ? { ...sceneBeats[0], action: sceneBeats.map(item => String(item.action ?? "").trim()).filter(Boolean).join(" Then, "), consequence: sceneBeats.at(-1)?.consequence ?? sceneBeats[0]?.consequence }
      : storyPlan.beats.find(item => Number(item.cutIndex) === Number(cut.index));
    const storySection = storyPlan.sections.find(item => item.sectionId === (cut.sectionId || sectionedCut?.sectionId));
    const instruction = buildDenseMotionPromptInstruction({
      character: profile.character,
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      yinianaVisible: cut.yinianaVisible !== false,
      performance: cut.performance === true
    });
    if (prior && prior.model === model && prior.lyric === cut.text && prior.scenePlan === scenePlan && prior.imageSha256 === imageHash && prior.storySignature === storySignature) {
      try {
        history.push(validateMotionPromptForBeat(prior.prompt, {
          storyBeat,
          cast: storyPlan.cast,
          character: profile.character,
          earlierMotionPrompts: history.slice(-2)
        }));
        if (history.length > 2) history.shift();
        continue;
      } catch {
        delete saved[key];
      }
    }

    const previousMotion = history.slice(-2);
    const context = [
      `current_cut: ${cut.text}`,
      `story_visual_proposition: ${storyPlan.visualProposition || storyPlan.logline || ""}`,
      `section_context: ${JSON.stringify(storySection ? { sectionId: storySection.sectionId, setting: storySection.setting, lyricIdea: storySection.lyricIdea, action: storySection.action, change: storySection.change } : null)}`,
      `current_visual_beat: ${JSON.stringify(storyBeat ? { action: storyBeat.action, meaning: storyBeat.meaning, consequence: storyBeat.consequence, setting: storyBeat.setting, yinianaVisible: storyBeat.yinianaVisible, performance: storyBeat.performance } : null)}`,
      ...(sceneBeats.length ? [`all_actions_in_this_scene: ${JSON.stringify(sceneBeats.map(item => ({ action: item.action, meaning: item.meaning, consequence: item.consequence })))}`] : []),
      `scene_plan: ${scenePlan || "Let the visible still and lyric determine the action."}`,
      ...(previousMotion.length ? [`earlier_motion_prompts: ${previousMotion.join(" | ")}`] : []),
      "Inspect the attached edited still. Describe only movement that fits its actual visible composition and objects."
    ].join("\n");

    let motionPrompt = "";
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const retryContext = attempt === 0
        ? context
        : `${context}\nCorrection: the previous draft was rejected because ${lastError?.message ?? "it did not follow the current visual beat"}. Rewrite it as a concrete 35-to-70-word sequence for this exact scene. Use the attached image as evidence for visible objects, positions, lighting, and camera feasibility. Carry the visual action through this shot without inventing a new plot event. Do not reuse an earlier scene's movement or camera direction. Keep the motion text free of facial or vocal direction; the fixed optional singing cue is handled separately.`;
      try {
        motionPrompt = validateMotionPromptForBeat(await callManagedVisionMind({
          host,
          model,
          systemPrompt: instruction,
          context: retryContext,
          imagePath,
          vramRequiredMb: profile.motionVramRequiredMb,
          deviceId: profile.motionDeviceId
        }), {
          storyBeat,
          cast: storyPlan.cast,
          character: profile.character,
          earlierMotionPrompts: previousMotion
        });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) throw lastError;
    saved[key] = { model, lyric: cut.text, sectionId: sectionedCut?.sectionId ?? "", scenePlan, imageSha256: imageHash, storySignature, prompt: motionPrompt };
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
  const uploadedImage = await uploadComfyInput(host, imageReference, uploadOptions);
  const uploadedIdentityImage = identityReferenceImage
    ? await uploadComfyInput(host, identityReferenceImage, uploadOptions)
    : "";
  const edit = profile.imageEdit;
  const modelFile = process.env.PYA_RADIO_VIDEO_IMAGE_MODEL
    || (edit.backend === "flux2-klein-4b"
      ? process.env.PYA_RADIO_VIDEO_KLEIN_MODEL
      : edit.backend === "fibo2-edit-turbo"
        ? process.env.PYA_RADIO_VIDEO_FIBO_MODEL
        : process.env.PYA_RADIO_VIDEO_QWEN_MODEL)
    || edit.modelFile;
  const graphOptions = {
    prompt,
    filenamePrefix: `slopcannon/${runKey}/${path.basename(outputPath, path.extname(outputPath))}`,
    seed,
    steps: edit.steps,
    cfg: edit.cfg,
    sampler: edit.sampler,
    modelFile,
    clipFile: edit.clipFile,
    vaeFile: edit.vaeFile
  };
  const graph = edit.backend === "flux2-klein-4b"
    ? buildFlux2KleinImageEditPromptGraph(workflowPrompt, {
      ...graphOptions,
      characterImageName: uploadedIdentityImage,
      sceneReferenceImageName: uploadedImage
    })
    : edit.backend === "fibo2-edit-turbo"
      ? buildFibo2EditPromptGraph(workflowPrompt, {
        ...graphOptions,
        sceneImageName: uploadedImage,
        identityImageName: uploadedIdentityImage,
        width: edit.width,
        height: edit.height
      })
    : edit.backend === "qwen-image-edit-2511"
      ? buildQwenImageEditPromptGraph(workflowPrompt, {
        ...graphOptions,
        imageName: uploadedImage,
        identityImageName: uploadedIdentityImage,
        negativePrompt: profile.negativePrompt,
        loraStrength: edit.loraStrength ?? 1,
        scheduler: edit.scheduler
      })
      : null;
  if (!graph) throw new Error(`unsupported radio video image editor: ${edit.backend}`);
  const result = await runManagedComfyJob({
    host,
    profileName: edit.profileName,
    kind: "comfyui-draw",
    prompt: graph,
    timeoutSec: Math.max(60, Number(edit.timeoutSeconds) || 1200)
  });
  const media = collectComfyMedia(result, "images")[0];
  if (!media) throw new Error("image edit completed without an image output");
  return downloadComfyOutput(host, media, outputPath);
}

async function writeStoryboard(filename, timeline, imagePromptByCut, videoPromptByCut, scenePlanByCut, motionPromptByCut) {
  const body = {
    generatedAt: new Date().toISOString(),
    scenes: timeline.map(cut => ({
      index: cut.index,
      sceneId: cut.sceneId || "",
      cutIndexes: cut.cutIndexes || [cut.index],
      since: cut.sourceStart,
      duration: cut.sourceDuration,
      lyric: cut.text,
      participants: cut.participants || [],
      yinianaVisible: cut.yinianaVisible !== false,
      performance: cut.performance === true,
      visualPurpose: cut.visualPurpose || "",
      meaning: cut.meaning || "",
      consequence: cut.consequence || "",
      scenePlan: scenePlanByCut.get(cut.index) || "",
      imagePrompt: imagePromptByCut.get(cut.index) || "",
      motionPrompt: motionPromptByCut.get(cut.index) || "",
      videoPrompt: videoPromptByCut.get(cut.index) || ""
    }))
  };
  await ensureDirectory(path.dirname(filename));
  await fs.writeFile(filename, `${JSON.stringify(body, null, 2)}\n`, "utf8");
}

function sceneDescriptionForCut({ profile, storyPlan, scenePrompts, cut }) {
  const generatedDescription = scenePrompts.get(cut.index) || "";
  if (generatedDescription) return generatedDescription;
  const beat = storyPlan?.beats?.find(item => Number(item.cutIndex) === Number(cut.cutIndexes?.[0] ?? cut.index));
  return beat ? buildFibo2EditSceneDescription(beat) : "";
}

async function runProof({ songId, profile, workflowPrompt, storyPlan, sectionedCuts, scenePrompts, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage, host, runKey }) {
  const imageDirectory = path.join(runRoot, "proofs");
  await ensureDirectory(imageDirectory);
  const imagePrompts = new Map();
  const videoPrompts = new Map();
  const scenePlans = new Map();
  const imageFiles = new Map();
  for (const cut of proofCuts) {
    const output = path.join(imageDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`);
    const sceneDescription = sceneDescriptionForCut({ profile, storyPlan, scenePrompts, cut });
    const promptOptions = {
      lyric: cut.text,
      sceneDescription,
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      imageStyle: profile.imageStyle,
      supportingCharacterDesigns: namedSupportingCharacterDesigns(storyPlan?.cast, sceneDescription, profile.character),
      yinianaVisible: cut.yinianaVisible !== false,
      hasIdentityReference: Boolean(identityReferenceImage && cut.yinianaVisible !== false),
      imageReferenceMode: profile.imageEdit.backend === "flux2-klein-4b" ? "character-first" : "identity-second"
    };
    const prompt = profile.imageEdit.backend === "fibo2-edit-turbo"
      ? buildFibo2EditPrompt(promptOptions)
      : buildCharacterEditPrompt(promptOptions);
    imagePrompts.set(cut.index, prompt);
    scenePlans.set(cut.index, sceneDescription);
    imageFiles.set(cut.index, output);
    if (!fsSync.existsSync(output)) {
      await renderImageEdit({
        host,
        profile,
        workflowPrompt,
        imageReference: sceneCanvasImage,
        identityReferenceImage: cut.yinianaVisible === false ? "" : identityReferenceImage,
        prompt,
        outputPath: output,
        runKey,
        seed: stableSeed(`${songId}:${cut.index}:proof`)
      });
    }
  }
  const motionPrompts = await planVisionMotionPrompts({
    songId,
    selectedCuts: proofCuts,
    profile,
    storyPlan,
    sectionedCuts,
    scenePrompts: scenePlans,
    imageFiles,
    host,
    runRoot
  });
  for (const cut of proofCuts) {
    videoPrompts.set(cut.index, buildLtxScenePrompt({
      cut,
      sceneDescription: scenePlans.get(cut.index),
      motionDescription: motionPrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      includeSingingCue: cut.performance === true,
      yinianaVisible: cut.yinianaVisible !== false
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

function timelineFrameCount(startSeconds, endSeconds, fps) {
  const startFrame = Math.round(Number(startSeconds) * Number(fps));
  const endFrame = Math.round(Number(endSeconds) * Number(fps));
  const frameCount = endFrame - startFrame;
  if (!Number.isFinite(frameCount) || frameCount < 1) {
    throw new Error("video scene timing must cover at least one output frame");
  }
  return frameCount;
}

async function assembleVideo({ clipFiles, clipFrameCounts, audioPath, outputPath, width, height, fps, scratchDirectory }) {
  if (!clipFiles.length) throw new Error("cannot assemble a video without scene clips");
  if (clipFrameCounts.length !== clipFiles.length) throw new Error("video clips and timeline frame counts must have the same length");
  await ensureDirectory(scratchDirectory);
  const normalizedDirectory = path.join(scratchDirectory, "normalized");
  await ensureDirectory(normalizedDirectory);
  const normalizedFiles = [];
  for (let index = 0; index < clipFiles.length; index += 1) {
    const normalizedPath = path.join(normalizedDirectory, path.basename(clipFiles[index]));
    if (!fsSync.existsSync(normalizedPath)) {
      const frameCount = clipFrameCounts[index];
      await ffmpegRun([
        "-v", "error", "-y", "-i", clipFiles[index],
        "-map", "0:v:0",
        "-vf", `fps=${fps},tpad=stop_mode=clone:stop_duration=12,trim=end_frame=${frameCount},setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`,
        "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
        normalizedPath
      ]);
    }
    normalizedFiles.push(normalizedPath);
  }
  const concatFile = path.join(scratchDirectory, "clips.txt");
  const lines = normalizedFiles.map(filename => `file '${concatEscape(filename)}'`);
  await fs.writeFile(concatFile, `${lines.join("\n")}\n`, "utf8");
  await ensureDirectory(path.dirname(outputPath));
  await ffmpegRun([
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", concatFile,
    "-i", audioPath,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy",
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

async function runFullRender({ songId, profile, workflowPrompt, storyPlan, sectionedCuts, scenePrompts, assets, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage, host, runKey }) {
  const proofDirectory = path.join(runRoot, "proofs");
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
    const sceneDescription = sceneDescriptionForCut({ profile, storyPlan, scenePrompts, cut });
    const promptOptions = {
      lyric: cut.text,
      sceneDescription,
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      imageStyle: profile.imageStyle,
      supportingCharacterDesigns: namedSupportingCharacterDesigns(storyPlan?.cast, sceneDescription, profile.character),
      yinianaVisible: cut.yinianaVisible !== false,
      hasIdentityReference: Boolean(identityReferenceImage && cut.yinianaVisible !== false),
      imageReferenceMode: profile.imageEdit.backend === "flux2-klein-4b" ? "character-first" : "identity-second"
    };
    const prompt = profile.imageEdit.backend === "fibo2-edit-turbo"
      ? buildFibo2EditPrompt(promptOptions)
      : buildCharacterEditPrompt(promptOptions);
    imagePromptByCut.set(cut.index, prompt);
    scenePlanByCut.set(cut.index, sceneDescription);
    if (!fsSync.existsSync(scenePath)) {
      const proofPath = path.join(proofDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`);
      if (proofIndexes.has(cut.index) && fsSync.existsSync(proofPath)) {
        await fs.copyFile(proofPath, scenePath);
      } else {
        await renderImageEdit({
          host,
          profile,
          workflowPrompt,
          imageReference: sceneCanvasImage,
          identityReferenceImage: cut.yinianaVisible === false ? "" : identityReferenceImage,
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
    selectedCuts: timeline,
    profile,
    storyPlan,
    sectionedCuts,
    scenePrompts: scenePlanByCut,
    imageFiles,
    host,
    runRoot
  });
  for (const cut of timeline) {
    videoPromptByCut.set(cut.index, buildLtxScenePrompt({
      cut,
      sceneDescription: scenePlanByCut.get(cut.index),
      motionDescription: motionPrompts.get(cut.index),
      identityLocks: profile.identityLocks,
      wardrobe: profile.wardrobe,
      includeSingingCue: cut.performance === true,
      yinianaVisible: cut.yinianaVisible !== false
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
  let uploadedSilentAudio = "";
  if (profile.video.audioConditioning !== "none") {
    const longestCut = Math.max(12, ...timeline.map(cut => cut.sourceDuration));
    const silentAudioPath = await createSilentAudio(path.join(runRoot, "inputs", "silent.wav"), longestCut + 0.25);
    uploadedSilentAudio = await uploadComfyInput(host, silentAudioPath, { kind: "audio", subfolder: `slopcannon/${runKey}` });
  }
  const clipFiles = [];
  const clipFrameCounts = [];
  for (const intro of buildVideoIntroSegments(timeline[0].sourceStart)) {
    const introName = `clip-intro-${String(intro.index).padStart(3, "0")}.mp4`;
    const introPath = path.join(clipDirectory, introName);
    if (!fsSync.existsSync(introPath)) {
      const uploadedImage = await uploadComfyInput(host, sceneFiles[0], { kind: "image", subfolder: `slopcannon/${runKey}` });
      const positivePrompt = buildLtxScenePrompt({
        sceneDescription: scenePlanByCut.get(timeline[0].index),
        identityLocks: profile.identityLocks,
        wardrobe: profile.wardrobe,
        includeSingingCue: false,
        yinianaVisible: timeline[0].yinianaVisible !== false
      });
      const graph = buildLtxScenePromptGraph(basePromptGraph, {
        nodeIds: profile.video.nodes,
        audioName: uploadedAudio,
        latentAudioName: uploadedSilentAudio,
        imageName: uploadedImage,
        startTimeSeconds: intro.sourceStart,
        durationSeconds: intro.sourceDuration,
        positivePrompt,
        negativePrompt: resolveVideoNegativePrompt(profile),
        filenamePrefix: `slopcannon/${runKey}/clip-intro-${String(intro.index).padStart(3, "0")}`
      });
      const result = await runManagedComfyJob({
        host,
        profileName: profile.video.profileName,
        kind: "comfyui-prompt",
        prompt: graph,
        timeoutSec: Math.max(60, Number(profile.video.segmentTimeoutSeconds) || 900)
      });
      const media = collectComfyMedia(result, "videos")[0];
      if (!media) throw new Error("LTX 2.5 render returned no video for instrumental intro segment " + intro.index);
      await downloadComfyOutput(host, media, introPath);
    }
    clipFiles.push(introPath);
    clipFrameCounts.push(timelineFrameCount(intro.sourceStart, intro.sourceStart + intro.sourceDuration, profile.video.fps));
  }
  for (let i = 0; i < timeline.length; i += 1) {
    const cut = timeline[i];
    const clipPath = path.join(clipDirectory, `clip-${String(cut.index).padStart(3, "0")}.mp4`);
    if (!fsSync.existsSync(clipPath)) {
      const uploadedImage = await uploadComfyInput(host, sceneFiles[i], { kind: "image", subfolder: `slopcannon/${runKey}` });
      let latentAudioName = uploadedSilentAudio;
      if (cut.performance === true) {
        const excerptPath = path.join(runRoot, "inputs", `performance-${String(cut.index).padStart(3, "0")}.wav`);
        if (!fsSync.existsSync(excerptPath)) {
          await createAudioExcerpt(assets.audioPath, excerptPath, cut.sourceStart, cut.sourceDuration);
        }
        latentAudioName = await uploadComfyInput(host, excerptPath, { kind: "audio", subfolder: `slopcannon/${runKey}` });
      }
      const graph = buildLtxScenePromptGraph(basePromptGraph, {
        nodeIds: profile.video.nodes,
        audioName: uploadedAudio,
        latentAudioName,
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
        timeoutSec: Math.max(60, Number(profile.video.segmentTimeoutSeconds) || 900)
      });
      const media = collectComfyMedia(result, "videos")[0];
      if (!media) throw new Error(`LTX 2.5 render returned no video for visual scene ${cut.index}`);
      await downloadComfyOutput(host, media, clipPath);
    }
    clipFiles.push(clipPath);
    clipFrameCounts.push(timelineFrameCount(cut.timelineStart, cut.timelineEnd, profile.video.fps));
  }

  const rawVideo = path.join(runRoot, "music-video-raw.mp4");
  if (!fsSync.existsSync(rawVideo)) {
    await assembleVideo({
      clipFiles,
      clipFrameCounts,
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
  const lyricSheetText = await fs.readFile(assets.lyricSheet, "utf8");
  const lyricSections = parseLyricSections(lyricSheetText);
  const sectionedCuts = assignStorySectionsToCuts(timeline, lyricSections);
  const runRoot = await buildRunRoot({
    songId,
    sourceImage,
    sceneCanvasImage: sceneCanvasSource || sourceImage,
    alignedSrt: assets.alignedSrt,
    lyricSheet: assets.lyricSheet,
    audioPath: assets.audioPath,
    profile
  });
  const runKey = `${songId}/${path.basename(runRoot)}`;
  const storyPlan = await planLyricPoem({
    songId,
    profile,
    sections: lyricSections,
    sectionedCuts,
    teachingCard: assets.teachingCard,
    runRoot
  });
  const visualScenes = buildLyricEssaySceneManifest(timeline, storyPlan);
  await ensureDirectory(runRoot);
  await fs.writeFile(path.join(runRoot, "scene-manifest.json"), `${JSON.stringify({
    songId,
    scenes: visualScenes
  }, null, 2)}\n`, "utf8");
  if (mode === "story" || mode === "plan") {
    process.stdout.write(`${path.join(runRoot, "visual-poem-plan.json")}\n`);
    process.stdout.write(`${path.join(runRoot, "scene-manifest.json")}\n`);
    return;
  }
  const proofCuts = chooseProofCuts(visualScenes, profile.proofCutPositions);
  const host = comfyHost();
  const modelRoot = configuredPath(profile.comfyModelRoot || DEFAULT_COMFY_MODEL_ROOT, process.env.PYA_RADIO_VIDEO_MODEL_ROOT || "");
  const edit = profile.imageEdit;
  const isKlein = edit.backend === "flux2-klein-4b";
  const isFibo = edit.backend === "fibo2-edit-turbo";
  const workflowOverride = process.env.PYA_RADIO_VIDEO_IMAGE_WORKFLOW
    || (isKlein
      ? process.env.PYA_RADIO_VIDEO_KLEIN_WORKFLOW
      : isFibo
        ? process.env.PYA_RADIO_VIDEO_FIBO_WORKFLOW
        : process.env.PYA_RADIO_VIDEO_QWEN_WORKFLOW)
    || "";
  const modelFile = process.env.PYA_RADIO_VIDEO_IMAGE_MODEL
    || (isKlein
      ? process.env.PYA_RADIO_VIDEO_KLEIN_MODEL
      : isFibo
        ? process.env.PYA_RADIO_VIDEO_FIBO_MODEL
        : process.env.PYA_RADIO_VIDEO_QWEN_MODEL)
    || edit.modelFile;
  const editWorkflowPath = configuredPath(edit.workflowFile, workflowOverride);
  const editWorkflow = await readJson(editWorkflowPath);
  const editPromptGraph = restoreComfyWidgetInputs(normalizePromptObject(editWorkflow), editWorkflow);
  await ensureModelFiles(modelRoot, {
    diffusion_models: modelFile,
    [isKlein || isFibo ? "text_encoders" : "clip"]: edit.clipFile,
    vae: edit.vaeFile,
    ...(!isKlein && edit.loraFile && Number(edit.loraStrength ?? 1) > 0
      ? { loras: edit.loraFile }
      : {})
  });
  await ensureComfyNodes(host, isKlein
    ? ["Flux2Scheduler", "CLIPTextEncode"]
    : isFibo
      ? ["TextEncodeFibo2"]
      : ["TextEncodeQwenImageEditPlus"]);

  const scenePrompts = new Map(visualScenes.map(scene => [scene.index, buildLyricEssaySceneDescription(scene)]));

  const sceneCanvasImage = path.join(runRoot, "scene-canvas.png");
  if (!fsSync.existsSync(sceneCanvasImage)) {
    if (sceneCanvasSource) await fs.copyFile(sceneCanvasSource, sceneCanvasImage);
    else if (isKlein || isFibo) await prepareNeutralSceneCanvas(sceneCanvasImage, profile.imageEdit.width, profile.imageEdit.height);
    else await prepareWidescreenIdentity(sourceImage, sceneCanvasImage, profile.imageEdit.width, profile.imageEdit.height);
  }
  if (mode === "proof") {
    await runProof({ songId, profile, workflowPrompt: editPromptGraph, storyPlan, sectionedCuts, scenePrompts, timeline: visualScenes, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage: sourceImage, host, runKey });
    return;
  }
  await runFullRender({
    songId,
    profile,
    workflowPrompt: editPromptGraph,
    storyPlan,
    sectionedCuts,
    scenePrompts,
    assets,
    timeline: visualScenes,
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
