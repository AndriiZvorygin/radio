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
  buildFibo2EditPrompt,
  buildFibo2EditPromptGraph,
  buildFlux2KleinImageEditPromptGraph,
  compileComfySetGetNodes,
  buildDenseMotionPromptInstruction,
  buildDenseScenePromptInstruction,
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
  buildNarrativeStoryRefineryFeedback,
  buildNarrativeStoryPrompts,
  buildNarrativeStorySchema,
  parseNarrativeStoryReply,
  parseLyricSections,
  selectAcceptedStoryRefineryCandidate,
  selectLatestStoryRefineryHistory,
  validateNarrativeStoryPlan
} from "../program/library/radio_video_story.mjs";
import {
  buildLyricEssayMeaningPrompt,
  buildLyricEssayMeaningSchema,
  buildLyricEssayStoryConceptPrompt,
  buildLyricEssayStoryConceptSchema,
  buildLyricEssayStoryConceptSelectionPrompt,
  buildLyricEssayStoryConceptSelectionSchema,
  validateLyricEssayStoryConceptOption,
  buildLyricEssayDeterministicRepairFeedback,
  extractLyricTeachingContext,
  buildLyricEssayRefineryFeedback,
  buildLyricEssaySceneDescription,
  buildLyricEssaySceneManifest,
  buildLyricEssaySectionBeatPrompt,
  buildLyricEssaySectionBeatSchema,
  buildLyricEssaySectionTreatmentPrompt,
  buildLyricEssaySectionTreatmentSchema,
  LYRIC_ESSAY_CHARACTER_NAMES,
  buildLyricEssayStorySchema,
  buildLyricEssayStoryFoundationSchema,
  buildLyricEssayStoryArcSectionPrompt,
  buildLyricEssayStoryArcSectionSchema,
  buildLyricEssayStorySkeletonPrompt,
  buildLyricEssayStorySkeletonSchema,
  buildLyricEssayTreatmentReviewPrompt,
  buildLyricEssayTreatmentReviewSchema,
  selectAcceptedLyricEssayCandidate,
  translateLyricMetaphorsInMeaning,
  validateLyricEssayMeaning,
  buildRejectedLyricEssayConceptFeedback,
  isUsableLyricEssayStoryConcept,
  normalizeLyricEssayStoryConcept,
  lyricEssayStoryConceptRefreshCount,
  validateLyricEssayStoryConcepts,
  validateLyricEssaySectionNovelty,
  validateLyricEssaySectionBeats,
  validateLyricEssaySectionTreatment,
  validateLyricEssayStoryArcSection,
  validateLyricEssayStorySkeleton,
  sanitizeLyricEssayStoryMotifs,
  shouldReplaceLyricEssayStoryConcept,
  validateLyricEssayTreatmentReview,
  validateLyricEssayTreatment,
  validateLyricEssayStoryPlan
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
    throw new Error("Usage: node command/yiniana_video.mjs <song-id> [story|proof|render]");
  }
  if (!["story", "proof", "render"].includes(mode)) {
    throw new Error("mode must be story, proof, or render");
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

async function callManagedPromptMind(options) {
  const prompt = cleanPrompt(await requestManagedPromptMind(options));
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

function storySourcePacket({ sections, sectionedCuts }) {
  return JSON.stringify({
    sections: sections.map(section => ({
      sectionId: section.id,
      sectionName: section.displayName,
      lyrics: section.lines
    })),
    cuts: sectionedCuts.map(cut => ({
      cutIndex: cut.index,
      sectionId: cut.sectionId,
      sectionName: cut.sectionName,
      lyric: cut.text,
      durationSeconds: Number(cut.sourceDuration.toFixed(3))
    }))
  }, null, 2);
}

function storySceneSummaries(beats = []) {
  const groups = [];
  for (const beat of Array.isArray(beats) ? beats : []) {
    let group = groups.at(-1);
    if (!group || group.sceneId !== beat.sceneId) {
      group = {
        sceneId: beat.sceneId,
        sectionId: beat.sectionId,
        action: [],
        composition: beat.composition,
        setting: beat.setting,
        staging: beat.staging,
        yinianaVisible: beat.yinianaVisible,
        motif: beat.motif
      };
      groups.push(group);
    }
    group.action.push(String(beat.action ?? "").trim());
  }
  return groups.map(group => ({
    ...group,
    action: group.action.filter(Boolean).join(" Then, ")
  }));
}

function qualifyStorySceneIds(beats = [], sectionNumber = 1) {
  const ids = new Map();
  return (Array.isArray(beats) ? beats : []).map(beat => {
    const original = String(beat?.sceneId ?? "");
    if (!ids.has(original)) ids.set(original, `s${String(sectionNumber).padStart(2, "0")}-g${String(ids.size + 1).padStart(2, "0")}`);
    return { ...beat, sceneId: ids.get(original) };
  });
}

async function refineNarrativeStory({ songId, profile, sections, sectionedCuts, teachingCard = "", runRoot }) {
  const storyPath = path.join(runRoot, "story-plan.json");
  const refineryPath = path.join(runRoot, "story-refinery.json");
  const model = profile.story?.model || profile.motionModel || "qwen3.5:9b";
  const source = storySourcePacket({ sections, sectionedCuts });
  const plannerVersion = "comprehension-first-v147-enacted-accountability";
  const meaningPrompt = buildLyricEssayMeaningPrompt({
    sections,
    interpretation: profile.story?.interpretation,
    teachingCard,
    primaryFocus: profile.story?.primaryFocus
  });
  const meaningSchema = buildLyricEssayMeaningSchema(sectionedCuts);
  const storyConceptForms = profile.story?.primaryFocus === "self"
    ? ["single-throughline", "linked-vignettes"]
    : ["single-throughline", "linked-vignettes", "ensemble"];
  const storyConceptSchemas = storyConceptForms.map(form => buildLyricEssayStoryConceptSchema(form));
  const storyConceptSelectionSchema = buildLyricEssayStoryConceptSelectionSchema();
  const treatmentPromptTemplate = buildLyricEssayStorySkeletonPrompt({
    character: profile.character,
    style: profile.imageStyle,
    interpretation: profile.story?.interpretation,
    teachingCard,
    sectionMeanings: [],
    primaryFocus: profile.story?.primaryFocus,
    forbiddenMotifs: profile.story?.forbiddenMotifs,
    includeSectionArc: false
  });
  const sectionIds = [...new Set(sectionedCuts.map(cut => String(cut.sectionId ?? "").trim()).filter(Boolean))];
  const treatmentSchema = buildLyricEssayStorySkeletonSchema([], sectionIds);
  const foundationSchema = buildLyricEssayStoryFoundationSchema();
  const storyArcSectionSchemas = sectionIds.map(sectionId => buildLyricEssayStoryArcSectionSchema(sectionId));
  const sectionTreatmentSchemas = sectionIds.map(sectionId => buildLyricEssaySectionTreatmentSchema(sectionId));
  const treatmentReviewSchema = buildLyricEssayTreatmentReviewSchema();
  const storySchema = buildLyricEssayStorySchema(sectionedCuts);
  const sourceSignature = crypto.createHash("sha256")
    .update(JSON.stringify({ source, plannerVersion, meaningPrompt, meaningSchema, storyConceptSchemas, storyConceptSelectionSchema, treatmentPromptTemplate, foundationSchema, storyArcSectionSchemas, treatmentSchema, sectionTreatmentSchemas, treatmentReviewSchema, storySchema, model }))
    .digest("hex");
  const validationOptions = {
    forbiddenVisuals: profile.story?.forbiddenVisuals || [],
    forbiddenMotifs: profile.story?.forbiddenMotifs || [],
    character: profile.character || "Yiniana",
    sectionIds
  };
  const prior = fsSync.existsSync(storyPath) ? await readJson(storyPath) : null;
  if (prior?.sourceSignature === sourceSignature) {
    const errors = validateLyricEssayStoryPlan(prior.story, sectionedCuts, validationOptions);
    if (!errors.length) return prior.story;
  }
  const historyEntries = [];
  const historyRoot = path.dirname(runRoot);
  const historyDirectories = await fs.readdir(historyRoot, { withFileTypes: true }).catch(() => []);
  for (const entry of historyDirectories) {
    if (!entry.isDirectory()) continue;
    const historyPath = path.join(historyRoot, entry.name, "story-refinery.json");
    if (!fsSync.existsSync(historyPath)) continue;
    try {
      const [document, metadata] = await Promise.all([readJson(historyPath), fs.stat(historyPath)]);
      historyEntries.push({ document, lastModifiedMs: metadata.mtimeMs });
    } catch {
      continue;
    }
  }
  const latestSongHistory = historyEntries
    .filter(entry => entry.document?.songId === songId)
    .sort((left, right) => Number(right.lastModifiedMs || 0) - Number(left.lastModifiedMs || 0))
    .at(0)?.document ?? null;
  const latestHistoryHasAcceptedStory = Boolean(selectAcceptedLyricEssayCandidate(latestSongHistory, sectionedCuts, validationOptions));
  const inheritedRejectedStoryConcepts = latestSongHistory
    ? [
      ...(Array.isArray(latestSongHistory.priorRejectedStoryConcepts) ? latestSongHistory.priorRejectedStoryConcepts : []),
      ...(Array.isArray(latestSongHistory.storyConceptAttempts) ? latestSongHistory.storyConceptAttempts : [])
        .filter(attempt => Array.isArray(attempt?.errors) && attempt.errors.length && attempt.candidate)
        .map(attempt => attempt.candidate),
      ...(!latestHistoryHasAcceptedStory && Array.isArray(latestSongHistory.storyConceptOptions?.options)
        ? latestSongHistory.storyConceptOptions.options
        : [])
    ].slice(-8)
    : [];
  let previousHistory = selectLatestStoryRefineryHistory(historyEntries, sourceSignature);
  const acceptedStory = selectAcceptedLyricEssayCandidate(previousHistory, sectionedCuts, validationOptions);
  if (acceptedStory && previousHistory?.plannerVersion === plannerVersion) {
    await ensureDirectory(runRoot);
    await fs.writeFile(`${storyPath}.tmp`, `${JSON.stringify({
      songId,
      model: previousHistory.model || model,
      sourceSignature,
      acceptedAt: new Date().toISOString(),
      resumedFromHistory: true,
      story: acceptedStory
    }, null, 2)}\n`, "utf8");
    await fs.rename(`${storyPath}.tmp`, storyPath);
    return acceptedStory;
  }
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const attemptLimit = Math.max(1, Math.min(16, Math.floor(Number(profile.story?.maxAttempts) || 3)));
  const stageLimit = Math.max(1, Math.min(5, attemptLimit));
  const record = previousHistory?.plannerVersion === plannerVersion
    ? structuredClone(previousHistory)
    : { songId, model, plannerVersion, sourceSignature, priorRejectedStoryConcepts: inheritedRejectedStoryConcepts, meaningAttempts: [], storyConceptAttempts: [], storyConceptSelectionAttempts: [], storyConceptOptions: null, treatmentAttempts: [], storyCast: null, storyFoundation: null, storyArcAttempts: {}, storyArcSections: {}, sectionTreatmentAttempts: {}, sectionTreatments: {}, sectionAttempts: {}, sectionBeats: {}, attempts: [] };
  record.songId = songId;
  record.model = model;
  record.plannerVersion = plannerVersion;
  record.sourceSignature = sourceSignature;
  record.priorRejectedStoryConcepts ??= inheritedRejectedStoryConcepts;
  record.meaningAttempts ??= [];
  record.storyConceptAttempts ??= [];
  record.storyConceptRefreshAttempts ??= [];
  record.storyConceptSelectionAttempts ??= [];
  record.storyConceptFormFailures ??= [];
  record.storyConceptOptions ??= null;
  record.treatmentAttempts ??= [];
  record.rejectedStoryDrafts ??= [];
  record.storyCast ??= null;
  record.storyFoundation ??= null;
  record.storyArcAttempts ??= {};
  record.storyArcSections ??= {};
  record.sectionTreatmentAttempts ??= {};
  record.sectionTreatments ??= {};
  record.sectionAttempts ??= {};
  record.sectionBeats ??= {};
  record.attempts ??= [];
  const conceptValidationContext = (...additionalCandidates) => {
    const rejectedAttempts = [
      ...record.storyConceptAttempts,
      ...record.storyConceptRefreshAttempts,
      ...record.treatmentAttempts
    ]
      .filter(attempt => Array.isArray(attempt?.errors) && attempt.errors.length && attempt.candidate)
      .map(attempt => attempt.candidate);
    const rejectedTreatments = record.treatmentAttempts
      .filter(attempt => Array.isArray(attempt?.errors) && attempt.errors.length && attempt.selectedConcept)
      .map(attempt => attempt.selectedConcept);
    return {
      primaryFocus: profile.story?.primaryFocus,
      priorCandidates: [
        ...record.priorRejectedStoryConcepts,
        ...rejectedAttempts,
        ...rejectedTreatments,
        ...additionalCandidates.filter(Boolean)
      ].slice(-16)
    };
  };
  const conceptValidationContextWithout = excludedCandidates => {
    const context = conceptValidationContext();
    const excluded = new Set((Array.isArray(excludedCandidates) ? excludedCandidates : [excludedCandidates]).map(candidate => JSON.stringify(candidate)));
    return {
      ...context,
      priorCandidates: context.priorCandidates.filter(candidate => !excluded.has(JSON.stringify(candidate)))
    };
  };
  const saveRecord = async () => {
    await ensureDirectory(runRoot);
    await fs.writeFile(`${refineryPath}.tmp`, `${JSON.stringify(record, null, 2)}\n`, "utf8");
    await fs.rename(`${refineryPath}.tmp`, refineryPath);
  };
  const callJson = async ({ systemPrompt, userText, schema, maxTokens, temperature = 0.3 }) => requestManagedPromptMind({
    host,
    model,
    systemPrompt,
    cutText: userText,
    options: { temperature, num_predict: maxTokens },
    format: schema,
    vramRequiredMb: profile.story?.vramRequiredMb,
    deviceId: profile.story?.deviceId,
    targetHostId: profile.story?.targetHostId
  });
  const raiseRouteFailure = error => {
    const message = String(error?.message ?? error);
    if (/no local or peer route is executable|peer execution slot occupied/iu.test(message)) {
      throw new Error(`story refinery paused because GPU Housekeeper has no free route; existing story history is preserved: ${message}`);
    }
    if (/free VRAM plus safely reclaimable idle VRAM is insufficient/iu.test(message)) {
      throw new Error(`story refinery paused because GPU Housekeeper could not honor the requested VRAM reservation; existing story history is preserved: ${message}`);
    }
    return message;
  };
  const validFixedCast = cast => {
    if (!Array.isArray(cast) || cast.length < 1 || cast.length > 5) return null;
    const roles = cast.map(person => String(person?.role ?? "").trim());
    if (new Set(roles).size !== roles.length || roles.some(role => !LYRIC_ESSAY_CHARACTER_NAMES.includes(role))) return null;
    return cast;
  };

  let meaningAnalysis = record.meaningAnalysis ?? null;
  let meaningErrors = validateLyricEssayMeaning(meaningAnalysis, sectionedCuts, { primaryFocus: profile.story?.primaryFocus });
  if (meaningErrors.length) {
    meaningAnalysis = null;
    let feedback = buildLyricEssayRefineryFeedback(record.meaningAttempts.at(-1));
    for (let attempt = record.meaningAttempts.length + 1; attempt <= stageLimit; attempt += 1) {
      let raw = "";
      let candidate = null;
      let errors = [];
      try {
        raw = await callJson({
          systemPrompt: meaningPrompt,
          userText: "Translate the lyrics into their plain human meaning. Do not plan images." + (feedback ? `\nRepair these analysis checks: ${feedback}` : ""),
          schema: meaningSchema,
          maxTokens: 1200
        });
        candidate = translateLyricMetaphorsInMeaning(parseNarrativeStoryReply(raw));
        errors = validateLyricEssayMeaning(candidate, sectionedCuts, { primaryFocus: profile.story?.primaryFocus });
      } catch (error) {
        errors.push(raiseRouteFailure(error));
      }
      record.meaningAttempts.push({ attempt, candidate, errors, response: raw });
      if (!errors.length) {
        record.meaningAnalysis = candidate;
        meaningAnalysis = candidate;
      } else record.meaningAnalysis = null;
      await saveRecord();
      if (meaningAnalysis) break;
      feedback = errors.join("; ");
    }
    meaningErrors = validateLyricEssayMeaning(meaningAnalysis, sectionedCuts, { primaryFocus: profile.story?.primaryFocus });
  }
  if (!meaningAnalysis || meaningErrors.length) throw new Error(`lyric meaning analysis did not pass after ${stageLimit} attempts; see ${refineryPath}`);
  record.storyConceptSelectionAttempts ??= [];
  let storyConceptOptions = record.storyConceptOptions ?? null;
  let conceptErrors = validateLyricEssayStoryConcepts(storyConceptOptions, conceptValidationContextWithout(storyConceptOptions?.options ?? []));
  if (conceptErrors.length) {
    storyConceptOptions = null;
    const options = [];
    const storyConceptAttemptLimit = Math.min(2, stageLimit);
    for (const [formIndex, form] of storyConceptForms.entries()) {
      let acceptedOption = record.storyConceptAttempts.slice().reverse()
        .find(attempt => attempt.form === form && validateLyricEssayStoryConceptOption(attempt.candidate, form, conceptValidationContextWithout(attempt.candidate)).length === 0)?.candidate ?? null;
      let feedback = [
        record.storyConceptAttempts.slice().reverse().find(attempt => attempt.form === form)?.errors?.join("; ") ?? "",
        buildRejectedLyricEssayConceptFeedback(record.storyConceptAttempts, record.priorRejectedStoryConcepts)
      ].filter(Boolean).join("\n");
      for (let attempt = 1; !acceptedOption && attempt <= storyConceptAttemptLimit; attempt += 1) {
        let response = "";
        let candidate = null;
        let errors = [];
        try {
          response = await callJson({
            systemPrompt: buildLyricEssayStoryConceptPrompt({
              form,
              sections,
              sectionMeanings: meaningAnalysis.sections,
              lesson: meaningAnalysis.lesson,
              teachingCard,
              primaryFocus: profile.story?.primaryFocus,
              feedback
            }),
            userText: `Write one concise song-comprehension concept in the ${form} form.`,
            schema: storyConceptSchemas[formIndex],
            maxTokens: 800,
            temperature: attempt === 1 ? 0.5 : 0.8
          });
          candidate = normalizeLyricEssayStoryConcept(parseNarrativeStoryReply(response));
          errors = validateLyricEssayStoryConceptOption(candidate, form, conceptValidationContext());
        } catch (error) {
          errors.push(raiseRouteFailure(error));
        }
        record.storyConceptAttempts.push({ form, attempt, candidate, errors, response });
        if (!errors.length) acceptedOption = candidate;
        await saveRecord();
        feedback = [
          errors.join("; "),
          buildRejectedLyricEssayConceptFeedback(record.storyConceptAttempts, record.priorRejectedStoryConcepts)
        ].filter(Boolean).join("\n");
      }
      if (acceptedOption) {
        options.push(acceptedOption);
        break;
      }
      else {
        const failedAttempts = record.storyConceptAttempts.filter(attempt => attempt.form === form).slice(-storyConceptAttemptLimit);
        record.storyConceptFormFailures.push({ form, attempts: failedAttempts });
        await saveRecord();
      }
    }
    if (options.length < 1) throw new Error(`no story concept form passed; see ${refineryPath}`);
    const optionsSignature = crypto.createHash("sha256").update(JSON.stringify(options)).digest("hex");
    let selection = options.length === 1
      ? { recommendedIndex: 0, selectionReason: "This is the only concept that passed the story checks." }
      : record.storyConceptSelectionAttempts.slice().reverse()
        .find(attempt => attempt.optionsSignature === optionsSignature && !attempt.errors.length)?.candidate ?? null;
    for (let attempt = 1; !selection && attempt <= Math.min(3, stageLimit); attempt += 1) {
      let response = "";
      let candidate = null;
      let errors = [];
      try {
        response = await callJson({
          systemPrompt: buildLyricEssayStoryConceptSelectionPrompt({
            options,
            sectionMeanings: meaningAnalysis.sections,
            lesson: meaningAnalysis.lesson,
            teachingCard,
            primaryFocus: profile.story?.primaryFocus
          }),
          userText: "Select the concept that best explains the song's complete teaching and progression.",
          schema: buildLyricEssayStoryConceptSelectionSchema(options.length),
          maxTokens: 500,
          temperature: 0.2
        });
        candidate = parseNarrativeStoryReply(response);
        const shortlist = { options, ...candidate };
        errors = validateLyricEssayStoryConcepts(shortlist, conceptValidationContextWithout(options));
      } catch (error) {
        errors.push(raiseRouteFailure(error));
      }
      record.storyConceptSelectionAttempts.push({ attempt, optionsSignature, candidate, errors, response });
      if (!errors.length) selection = candidate;
      await saveRecord();
    }
    if (selection) {
      storyConceptOptions = { options, ...selection };
      conceptErrors = validateLyricEssayStoryConcepts(storyConceptOptions, conceptValidationContextWithout(options));
      record.storyConceptOptions = storyConceptOptions;
      await saveRecord();
    } else {
      conceptErrors = record.storyConceptSelectionAttempts.at(-1)?.errors ?? ["story concept selection failed"];
    }
  }
  if (!storyConceptOptions || conceptErrors.length) throw new Error(`story concept shortlist did not pass modular generation and selection; see ${refineryPath}`);
  const meaningFocusCounts = meaningAnalysis.sections.reduce((counts, section) => {
    const focus = String(section?.focus ?? "unclear");
    counts[focus] = (counts[focus] ?? 0) + 1;
    return counts;
  }, {});
  validationOptions.primaryFocus = profile.story?.primaryFocus || Object.entries(meaningFocusCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "unclear";

  const treatmentPrompt = buildLyricEssayStorySkeletonPrompt({
    character: profile.character,
    style: profile.imageStyle,
    interpretation: profile.story?.interpretation,
    sectionMeanings: meaningAnalysis.sections,
    primaryFocus: validationOptions.primaryFocus,
    forbiddenMotifs: profile.story?.forbiddenMotifs
  });
  const sectionSource = new Map(sections.map(section => [section.id, section]));
  let recoveredFoundation = false;
  if (!record.storyFoundation && storyConceptOptions?.options?.length) {
    const conceptIndex = Math.max(0, Math.min(storyConceptOptions.options.length - 1, Number(storyConceptOptions.recommendedIndex) || 0));
    const selectedConcept = storyConceptOptions.options[conceptIndex];
    const savedFoundationAttempt = record.treatmentAttempts.slice().reverse().find(attempt => {
      if (!attempt?.candidate || attempt.selectedConcept?.premise !== selectedConcept?.premise) return false;
      const foundationErrors = validateLyricEssayStorySkeleton(attempt.candidate, {
        ...validationOptions,
        sectionIds: [],
        selectedConcept
      });
      return foundationErrors.length === 0;
    });
    if (savedFoundationAttempt) {
      record.storyFoundation = savedFoundationAttempt.candidate;
      record.storyCast = validFixedCast(savedFoundationAttempt.candidate.cast) ?? record.storyCast;
      recoveredFoundation = true;
      const restoredSections = [];
      const rejectedDrafts = Array.isArray(record.rejectedStoryDrafts) ? [...record.rejectedStoryDrafts].reverse() : [];
      for (const sectionId of sectionIds) {
        let section = record.storyArcSections[sectionId] ?? null;
        if (!section) {
          for (const draft of rejectedDrafts) {
            const arcAttempts = Array.isArray(draft?.arcAttempts?.[sectionId]) ? [...draft.arcAttempts[sectionId]].reverse() : [];
            section = arcAttempts.find(attempt => attempt?.candidate
              && validateLyricEssayStoryArcSection(attempt.candidate, sectionId, restoredSections, { cast: record.storyFoundation.cast }).length === 0)?.candidate ?? null;
            if (section) break;
          }
        }
        if (section && !validateLyricEssayStoryArcSection(section, sectionId, restoredSections, { cast: record.storyFoundation.cast }).length) {
          record.storyArcSections[sectionId] = section;
          restoredSections.push(section);
        }
      }
      await saveRecord();
    }
  }
  let treatment = record.treatment ?? null;
  let treatmentReview = record.treatmentReview ?? null;
  let treatmentErrors = [
    ...validateLyricEssayTreatment(treatment, sectionedCuts, validationOptions),
    ...(!treatmentReview?.pass ? ["treatment has not passed the independent song-comprehension review"] : [])
  ];
  if (treatmentErrors.length) {
    treatment = null;
    treatmentReview = null;
    let feedback = buildLyricEssayRefineryFeedback(record.treatmentAttempts.slice(-3));
    const treatmentAttemptStart = record.treatmentAttempts.length + 1;
    const treatmentAttemptLimit = recoveredFoundation ? Math.min(2, stageLimit) : stageLimit;
    const treatmentAttemptEnd = treatmentAttemptStart + treatmentAttemptLimit - 1;
    for (let attempt = treatmentAttemptStart; attempt <= treatmentAttemptEnd; attempt += 1) {
      let candidate = null;
      let errors = [];
      let review = null;
      let reviewNote = "";
      let arcReview = null;
      let arcReviewNote = "";
      let outlineResponse = "";
      const fixedCast = validFixedCast(record.storyCast) ?? [];
      const usableConceptIndexes = storyConceptOptions.options
        .map((option, index) => isUsableLyricEssayStoryConcept(option, { primaryFocus: profile.story?.primaryFocus }) ? index : -1)
        .filter(index => index >= 0);
      const recommendedConceptIndex = usableConceptIndexes.includes(storyConceptOptions.recommendedIndex)
        ? storyConceptOptions.recommendedIndex
        : usableConceptIndexes[0];
      const recommendedPosition = usableConceptIndexes.indexOf(recommendedConceptIndex);
      const previousTreatmentAttempt = record.treatmentAttempts.at(-1) ?? null;
      const previousConceptIndex = previousTreatmentAttempt
        ? storyConceptOptions.options.findIndex(option => option.premise === previousTreatmentAttempt.selectedConcept?.premise)
        : -1;
      const replaceConceptCount = record.treatmentAttempts.filter(item => item.replaceConcept === true).length;
      const conceptIndex = previousTreatmentAttempt?.replaceConcept !== true && usableConceptIndexes.includes(previousConceptIndex)
        ? previousConceptIndex
        : usableConceptIndexes[(recommendedPosition + replaceConceptCount) % usableConceptIndexes.length];
      let selectedConcept = storyConceptOptions.options[conceptIndex];
      const sameRejectedConcept = !recoveredFoundation && previousTreatmentAttempt?.replaceConcept === true
        && selectedConcept?.premise === previousTreatmentAttempt.selectedConcept?.premise;
      let replacementFailed = false;
      if (sameRejectedConcept) {
        const form = selectedConcept.form;
        const formIndex = storyConceptForms.indexOf(form);
        const rejectedPremises = record.treatmentAttempts
          .filter(item => item.selectedConcept?.form === form)
          .map(item => item.selectedConcept.premise);
        let replacement = null;
        let replacementFeedback = [
          feedback,
          "Create a materially different human situation and different outward actions. Do not reuse or lightly reword this rejected premise: " + String(selectedConcept.premise ?? ""),
          "Recent rejected premises for this form: " + JSON.stringify(rejectedPremises.slice(-3))
        ].filter(Boolean).join("\n");
        const premiseRefreshCount = lyricEssayStoryConceptRefreshCount(record.storyConceptRefreshAttempts, selectedConcept.premise);
        for (let refreshAttempt = premiseRefreshCount + 1; !replacement && refreshAttempt <= 2; refreshAttempt += 1) {
          let response = "";
          let candidate = null;
          let errors = [];
          try {
            response = await callJson({
              systemPrompt: buildLyricEssayStoryConceptPrompt({
                form,
                sectionMeanings: meaningAnalysis.sections,
                lesson: meaningAnalysis.lesson,
                teachingCard,
                primaryFocus: profile.story?.primaryFocus,
                feedback: replacementFeedback
              }),
              userText: "Replace the rejected " + form + " concept with a fresh, specific story that follows this song's teaching. Do not recycle its situation, turning event, or final choice.",
              schema: storyConceptSchemas[formIndex],
              maxTokens: 800,
              temperature: 0.65
            });
            candidate = normalizeLyricEssayStoryConcept(parseNarrativeStoryReply(response));
            errors = validateLyricEssayStoryConceptOption(candidate, form, conceptValidationContext(selectedConcept));
            if (candidate?.premise === selectedConcept.premise) errors.push("replacement concept must materially change the rejected situation");
          } catch (error) {
            errors.push(raiseRouteFailure(error));
          }
          record.storyConceptRefreshAttempts.push({ form, attempt: refreshAttempt, rejectedPremises, candidate, errors, response });
          if (!errors.length) replacement = candidate;
          await saveRecord();
          replacementFeedback = [
            replacementFeedback,
            ...errors.map(error => "Validation: " + error)
          ].filter(Boolean).join("\n");
        }
        if (replacement) {
          selectedConcept = replacement;
          storyConceptOptions.options[conceptIndex] = replacement;
          storyConceptOptions.recommendedIndex = conceptIndex;
          record.storyConceptOptions = storyConceptOptions;
          await saveRecord();
        } else {
          errors.push("could not generate a valid replacement for the repeatedly rejected story concept");
          replacementFailed = true;
        }
      }
      if (replacementFailed) {
        const failureNotes = record.storyConceptRefreshAttempts
          .filter(item => Array.isArray(item.rejectedPremises) && item.rejectedPremises.includes(selectedConcept.premise))
          .flatMap(item => Array.isArray(item.errors) ? item.errors : []);
        errors.push(...failureNotes.map(error => "replacement concept: " + error));
        record.treatmentAttempts.push({
          attempt,
          conceptIndex,
          selectedConcept,
          replaceConcept: true,
          candidate: null,
          review: "",
          reviewResult: null,
          arcReview: "",
          arcReviewResult: null,
          errors: [...new Set(errors)],
          response: ""
        });
        resetRejectedLyricEssayStoryDraft(record);
        await saveRecord();
        feedback = buildLyricEssayRefineryFeedback(record.treatmentAttempts.slice(-3));
        continue;
      }
      const preserveSelectedConcept = Boolean(feedback && previousTreatmentAttempt && previousTreatmentAttempt.replaceConcept !== true && previousConceptIndex === conceptIndex);
      const attemptOptions = { ...validationOptions, selectedConcept };
      try {
        let skeleton = record.storySkeleton ?? null;
        let skeletonErrors = validateLyricEssayStorySkeleton(skeleton, attemptOptions);
        if (skeletonErrors.length) {
          const foundationOptions = { ...attemptOptions, sectionIds: [] };
          let foundation = record.storyFoundation ?? null;
          let foundationErrors = validateLyricEssayStorySkeleton(foundation, foundationOptions);
          if (foundationErrors.length) {
            outlineResponse = await callJson({
              systemPrompt: buildLyricEssayStorySkeletonPrompt({
                character: profile.character,
                style: profile.imageStyle,
                interpretation: profile.story?.interpretation,
                teachingCard,
                sectionMeanings: meaningAnalysis.sections,
                primaryFocus: validationOptions.primaryFocus,
                forbiddenMotifs: profile.story?.forbiddenMotifs,
                fixedCast,
                selectedConcept,
                feedback,
                preserveSelectedConcept,
                includeSectionArc: false
              }),
              userText: (fixedCast.length
                ? "Write a fresh song-specific story foundation using the exact accepted cast names. Use names consistently without forcing every person into every sentence. "
                : preserveSelectedConcept
                  ? "Repair only the named validation failures while preserving the selected story concept and its exact human situation. "
                : feedback
                  ? "Start a new song-specific story foundation from scratch. Do not repair or continue the previously rejected plot; preserve only the song's teaching. "
                  : "Choose a song-specific story foundation from the complete meaning map. ") + (feedback ? `\nFailure notes only; do not reuse their story details:\n${feedback}` : ""),
              schema: foundationSchema,
              maxTokens: 1600,
              temperature: 0.68
            });
            foundation = parseNarrativeStoryReply(outlineResponse);
            if (foundation && typeof foundation === "object" && !Array.isArray(foundation)) {
              foundation.motifs = sanitizeLyricEssayStoryMotifs(foundation.motifs, profile.story?.forbiddenMotifs);
            }
            candidate = foundation;
            foundationErrors = validateLyricEssayStorySkeleton(foundation, foundationOptions);
            const generatedCast = validFixedCast(foundation?.cast);
            const retainedCast = retainStableStoryCast(generatedCast, {
              character: profile.character,
              primaryFocus: profile.story?.primaryFocus
            });
            if (!record.storyCast && retainedCast) record.storyCast = retainedCast;
            if (fixedCast.length && JSON.stringify(foundation?.cast?.map(person => person.role)) !== JSON.stringify(fixedCast.map(person => person.role))) {
              foundationErrors.push("story foundation must keep the exact accepted cast names: " + fixedCast.map(person => person.role).join(", "));
            }
            record.storyFoundation = foundationErrors.length ? null : foundation;
            await saveRecord();
          }
          if (foundationErrors.length) errors.push(...foundationErrors);
          if (!foundationErrors.length) {
            const arcSections = [];
            for (const [index, sectionId] of sectionIds.entries()) {
              let arcSection = record.storyArcSections[sectionId] ?? null;
              let arcErrors = validateLyricEssayStoryArcSection(arcSection, sectionId, arcSections, { cast: foundation.cast });
              if (arcErrors.length) {
                const arcAttempts = record.storyArcAttempts[sectionId] ?? [];
                record.storyArcAttempts[sectionId] = arcAttempts;
                const sourceSection = sectionSource.get(sectionId) ?? { id: sectionId, lines: [] };
                const meaningSection = meaningAnalysis.sections.find(item => item.sectionId === sectionId);
                const sectionFeedback = [
                  feedback,
                  ...arcAttempts.slice(-2).flatMap(item => Array.isArray(item.errors) ? item.errors : []),
                  ...arcErrors
                ].filter(Boolean).join("; ");
                let arcResponse = "";
                let arcCandidate = null;
                try {
                  arcResponse = await callJson({
                    systemPrompt: "Plan one lyric-specific story arc entry at a time. The viewer should understand the song through the human action and its consequence. Return only the requested section arc entry.",
                    userText: buildLyricEssayStoryArcSectionPrompt({
                      sectionId,
                      sectionLyrics: sourceSection.lines ?? [],
                      sectionMeaning: meaningSection ? `${meaningSection.focus}: ${meaningSection.meaning}` : "",
                      foundation,
                      previousSections: arcSections,
                      teachingCard,
                      feedback: sectionFeedback
                    }),
                    schema: storyArcSectionSchemas[index],
                    maxTokens: 850,
                    temperature: 0.55
                  });
                  arcCandidate = parseNarrativeStoryReply(arcResponse);
                  arcErrors = validateLyricEssayStoryArcSection(arcCandidate, sectionId, arcSections, { cast: foundation.cast });
                } catch (error) {
                  arcErrors.push(raiseRouteFailure(error));
                }
                arcAttempts.push({ attempt: arcAttempts.length + 1, candidate: arcCandidate, errors: arcErrors, response: arcResponse });
                if (!arcErrors.length) record.storyArcSections[sectionId] = arcCandidate;
                await saveRecord();
              }
              if (arcErrors.length) {
                errors.push(...arcErrors);
                break;
              }
              arcSections.push(record.storyArcSections[sectionId] ?? arcSection);
            }
            if (!errors.length && arcSections.length === sectionIds.length) {
              skeleton = { ...foundation, sectionArc: arcSections };
              skeletonErrors = validateLyricEssayStorySkeleton(skeleton, attemptOptions);
              candidate = skeleton;
              errors.push(...skeletonErrors);
              record.storySkeleton = skeletonErrors.length ? null : skeleton;
              await saveRecord();
            } else skeletonErrors = errors;
          } else skeletonErrors = foundationErrors;
        }
        if (skeletonErrors.length) errors.push(...skeletonErrors);
        if (skeleton && typeof skeleton === "object" && !Array.isArray(skeleton)) {
          const arcReviewRaw = await callJson({
            systemPrompt: "You independently review the whole-song story arc for song comprehension, meaningful escalation, and repetitive activity. Do not rewrite it.",
            userText: buildLyricEssayTreatmentReviewPrompt({ sections, sectionMeanings: meaningAnalysis.sections, teachingCard, treatment: skeleton }),
            schema: treatmentReviewSchema,
            maxTokens: 1000
          });
          arcReview = parseNarrativeStoryReply(arcReviewRaw);
          errors.push(...validateLyricEssayTreatmentReview(arcReview));
          if (arcReview.pass === false) errors.push(...arcReview.notes.map(note => "story-arc review: " + note));
          if (arcReview.pass === true && !errors.length) arcReviewNote = "PASS: independent whole-song arc review";
          if (arcReview && !arcReview.pass) {
            review = arcReview;
            arcReviewNote = "REVISE: " + (Array.isArray(arcReview.notes) ? arcReview.notes.join("; ") : "story arc review did not pass");
          }
        }
        if (!errors.length) {
          const sectionDetails = [];
          for (const sectionId of sectionIds) {
            const savedSection = record.sectionTreatments[sectionId];
            let sectionErrors = validateLyricEssaySectionTreatment(savedSection, sectionId, validationOptions);
            sectionErrors.push(...validateLyricEssaySectionNovelty(savedSection, sectionDetails));
            if (sectionErrors.length) {
              const sourceSection = sectionSource.get(sectionId) ?? { id: sectionId, lines: [] };
              const sectionAttempts = record.sectionTreatmentAttempts[sectionId] ?? [];
              record.sectionTreatmentAttempts[sectionId] = sectionAttempts;
              if (sectionAttempts.length >= stageLimit) {
                errors.push(...sectionErrors.map(error => `${sectionId} detail retry limit reached: ${error}`));
                break;
              }
              const meaningSection = meaningAnalysis.sections.find(item => item.sectionId === sectionId);
              const sectionMeaning = meaningSection ? `${meaningSection.focus}: ${meaningSection.meaning}` : "";
              let sectionResponse = "";
              let sectionCandidate = null;
              try {
                sectionResponse = await callJson({
                  systemPrompt: "Write one short lyric-specific story treatment section. Follow the accepted whole-song story foundation and return only the requested section fields.",
                  userText: buildLyricEssaySectionTreatmentPrompt({
                    skeleton,
                    section: { ...sourceSection, id: sectionId },
                    meaning: sectionMeaning,
                    arcSection: (Array.isArray(skeleton.sectionArc) ? skeleton.sectionArc : []).find(item => item.sectionId === sectionId) ?? {},
                    teachingCard,
                    previousSections: sectionDetails.map(detail => ({
                      sectionId: detail.sectionId,
                      action: detail.action,
                      change: detail.change
                    })),
                    style: profile.imageStyle,
                    feedback: [feedback, sectionErrors.join("; ")].filter(Boolean).join("; ")
                  }),
                  schema: buildLyricEssaySectionTreatmentSchema(sectionId),
                  maxTokens: 1000,
                  temperature: 0.45
                });
                sectionCandidate = parseNarrativeStoryReply(sectionResponse);
                sectionErrors = validateLyricEssaySectionTreatment(sectionCandidate, sectionId, validationOptions);
                sectionErrors.push(...validateLyricEssaySectionNovelty(sectionCandidate, sectionDetails));
              } catch (error) {
                sectionErrors.push(raiseRouteFailure(error));
              }
              sectionAttempts.push({ attempt: sectionAttempts.length + 1, candidate: sectionCandidate, errors: sectionErrors, response: sectionResponse });
              if (!sectionErrors.length) {
                record.sectionTreatments[sectionId] = sectionCandidate;
                sectionDetails.push(sectionCandidate);
              } else errors.push(...sectionErrors);
              await saveRecord();
            } else sectionDetails.push(savedSection);
          }
          candidate = { ...skeleton, sections: sectionDetails };
          if (sectionDetails.length !== sectionIds.length && !errors.length) errors.push("section treatment must cover every song section");
          if (!errors.length) errors.push(...validateLyricEssayTreatment(candidate, sectionedCuts, validationOptions));
        }
        if (!errors.length) {
          const reviewRaw = await callJson({
            systemPrompt: "You independently judge whether a proposed music-video story makes its song understandable. Apply the review criteria strictly; do not rewrite the treatment.",
            userText: buildLyricEssayTreatmentReviewPrompt({ sections, sectionMeanings: meaningAnalysis.sections, teachingCard, treatment: candidate }),
            schema: treatmentReviewSchema,
            maxTokens: 1200
          });
          review = parseNarrativeStoryReply(reviewRaw);
          errors.push(...validateLyricEssayTreatmentReview(review));
          if (review.pass === false) errors.push(...review.notes.map(note => "comprehension review: " + note));
          if (review.pass === true && !errors.length) reviewNote = "PASS: independent song-comprehension review";
        }
      } catch (error) {
        errors.push(raiseRouteFailure(error));
      }
      if (review && !review.pass) reviewNote = "REVISE: " + (Array.isArray(review.notes) ? review.notes.join("; ") : "review did not pass");
      const conceptRejection = shouldReplaceLyricEssayStoryConcept(record.treatmentAttempts, selectedConcept, {
        reviewRejected: review?.pass === false || arcReview?.pass === false,
        errors
      });
      record.treatmentAttempts.push({ attempt, conceptIndex, selectedConcept, replaceConcept: conceptRejection, candidate, review: reviewNote, reviewResult: review, arcReview: arcReviewNote, arcReviewResult: arcReview, errors, response: outlineResponse });
      if (!errors.length) {
        record.treatment = candidate;
        treatment = candidate;
        record.treatmentReview = review;
        treatmentReview = review;
      } else if (conceptRejection) {
        resetRejectedLyricEssayStoryDraft(record);
      } else {
        record.treatment = null;
        record.treatmentReview = null;
      }
      await saveRecord();
      if (treatment) break;
      const latestAttempt = record.treatmentAttempts.at(-1);
      feedback = latestAttempt.replaceConcept
        ? buildLyricEssayRefineryFeedback(record.treatmentAttempts.slice(-3))
        : buildLyricEssayDeterministicRepairFeedback(latestAttempt.errors);
    }
    treatmentErrors = [
      ...validateLyricEssayTreatment(treatment, sectionedCuts, validationOptions),
      ...(!treatmentReview?.pass ? ["treatment has not passed the independent song-comprehension review"] : [])
    ];
  }
  if (!treatment || treatmentErrors.length) throw new Error(`narrative treatment did not pass after ${stageLimit} attempts; see ${refineryPath}`);

  const grouped = new Map(sectionIds.map(sectionId => [sectionId, sectionedCuts.filter(cut => cut.sectionId === sectionId)]));
  const outputs = new Map();
  const sceneSummaries = (additionalBeats = []) => storySceneSummaries([...outputs.values()].flat().concat(additionalBeats));

  const draftSection = async (sectionId, sectionNumber, { force = false, extraFeedback = "" } = {}) => {
    const cuts = grouped.get(sectionId) ?? [];
    const sourceSection = sectionSource.get(sectionId) ?? { id: sectionId, lines: [] };
    const localOptions = { ...validationOptions };
    const savedBeats = record.sectionBeats[sectionId];
    const acceptedBeats = [];
    const attemptMap = record.sectionAttempts[sectionId] ?? {};
    record.sectionAttempts[sectionId] = attemptMap;
    for (const cut of cuts) {
      const previousScenes = sceneSummaries(acceptedBeats);
      const savedBeat = (Array.isArray(savedBeats) ? savedBeats : []).find(beat => Number(beat?.cutIndex) === Number(cut.index));
      if (!force && savedBeat && !validateLyricEssaySectionBeats([savedBeat], [cut], treatment, { ...localOptions, previousScenes }).length) {
        acceptedBeats.push(savedBeat);
        continue;
      }
      const attempts = attemptMap[String(cut.index)] ?? [];
      attemptMap[String(cut.index)] = attempts;
      let feedback = [buildLyricEssayRefineryFeedback(attempts.slice(-3)), extraFeedback].filter(Boolean).join("\n");
      let acceptedBeat = null;
      for (let attempt = attempts.length + 1; attempt <= stageLimit + 2; attempt += 1) {
        let raw = "";
        let candidate = null;
        let beatBatch = [];
        let errors = [];
        const sectionPrompt = buildLyricEssaySectionBeatPrompt({
          character: profile.character,
          style: profile.imageStyle,
          identityLocks: profile.identityLocks,
          treatment,
          section: { ...sourceSection, sectionId },
          cuts: [cut],
          previousScenes: sceneSummaries(acceptedBeats),
          feedback
        });
        try {
          raw = await callJson({
            systemPrompt: sectionPrompt,
            userText: `Write exactly one beat for lyric cut ${cut.index} in ${sectionId}.`,
            schema: buildLyricEssaySectionBeatSchema([cut], treatment.motifs),
            maxTokens: 1200
          });
          candidate = parseNarrativeStoryReply(raw);
          beatBatch = Array.isArray(candidate?.beats) ? candidate.beats : [];
          if (beatBatch.length === 1) beatBatch[0].sceneId = `s${String(sectionNumber).padStart(2, "0")}-c${String(cut.index).padStart(3, "0")}`;
          errors = validateLyricEssaySectionBeats(beatBatch, [cut], treatment, {
            ...localOptions,
            previousScenes: sceneSummaries(acceptedBeats)
          });
        } catch (error) {
          errors.push(raiseRouteFailure(error));
        }
        attempts.push({ attempt, candidate, errors, response: raw });
        if (!errors.length) {
          acceptedBeat = beatBatch[0];
          break;
        }
        feedback = buildLyricEssayRefineryFeedback(attempts.slice(-3));
        await saveRecord();
      }
      if (!acceptedBeat) throw new Error(`lyric cut ${cut.index} in ${sectionId} did not pass after ${stageLimit + 2} attempts; see ${refineryPath}`);
      acceptedBeats.push(acceptedBeat);
      record.sectionBeats[sectionId] = acceptedBeats;
      await saveRecord();
    }
    record.sectionBeats[sectionId] = acceptedBeats;
    const qualified = qualifyStorySceneIds(acceptedBeats, sectionNumber);
    outputs.set(sectionId, qualified);
    return qualified;
  };

  let repairTargets = new Set();
  let globalFeedback = "";
  for (let pass = record.attempts.length + 1; pass <= 3; pass += 1) {
    for (const [index, sectionId] of sectionIds.entries()) {
      await draftSection(sectionId, index + 1, {
        force: repairTargets.has(sectionId),
        extraFeedback: repairTargets.has(sectionId) ? globalFeedback : ""
      });
    }
    const beats = sectionIds.flatMap(sectionId => outputs.get(sectionId) ?? []);
    const candidate = { ...treatment, beats };
    const errors = validateLyricEssayStoryPlan(candidate, sectionedCuts, validationOptions);
    record.attempts.push({ attempt: pass, candidate, errors, review: errors.join("; "), verdict: errors.length ? "REVISE" : "PASS" });
    await saveRecord();
    if (!errors.length) {
      await fs.writeFile(`${storyPath}.tmp`, `${JSON.stringify({
        songId,
        model,
        sourceSignature,
        plannerVersion,
        acceptedAt: new Date().toISOString(),
        story: candidate
      }, null, 2)}\n`, "utf8");
      await fs.rename(`${storyPath}.tmp`, storyPath);
      return candidate;
    }
    if (pass === 3) break;
    globalFeedback = errors.join("; ");
    const sceneNames = errors.flatMap(error => [...String(error).matchAll(/scene\s+(s\d{2}-g\d{2})/giu)].map(match => match[1]));
    const offendingSections = new Set(sceneNames.map(sceneId => candidate.beats.find(beat => beat.sceneId === sceneId)?.sectionId).filter(Boolean));
    repairTargets = new Set();
    if (!offendingSections.size) {
      for (const sectionId of sectionIds) repairTargets.add(sectionId);
    } else {
      for (const sectionId of offendingSections) {
        const index = sectionIds.indexOf(sectionId);
        repairTargets.add(sectionId);
        if (sectionIds[index + 1]) repairTargets.add(sectionIds[index + 1]);
      }
    }
  }

  throw new Error(`narrative story plan did not pass after sectional repair; see ${refineryPath}`);
}

async function promptSceneCuts({ songId, timeline, selectedCuts, profile, storyPlan, sectionedCuts, runRoot }) {
  const filename = path.join(runRoot, "scene-prompts.json");
  let saved = {};
  if (fsSync.existsSync(filename)) {
    const document = await readJson(filename);
    if (document?.scenes && typeof document.scenes === "object") saved = document.scenes;
  }
  const selected = new Set(selectedCuts.map(cut => Number(cut.index)));
  const promptCuts = timeline.map(cut => ({ ...cut, obText: cut.text }));
  const fullScript = buildDistinctFullScript(promptCuts);
  const baseInstruction = buildDenseScenePromptInstruction({
    character: profile.character,
    identityLocks: profile.identityLocks,
    wardrobe: profile.wardrobe,
    imageStyle: profile.imageStyle,
    interpretation: profile.story?.interpretation,
    forbiddenVisuals: profile.story?.forbiddenVisuals
  });
  const storySignature = crypto.createHash("sha256").update(JSON.stringify(storyPlan)).digest("hex");
  const model = profile.story?.sceneModel || profile.motionModel || profile.story?.model || resolveTextModel(process.env.PYA_MIND_MODEL || "");
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const history = [];
  let changed = false;

  for (let index = 0; index < timeline.length; index += 1) {
    const cut = timeline[index];
    const key = String(cut.index);
    const sectionedCut = sectionedCuts.find(item => Number(item.index) === Number(cut.index));
    const storyBeat = storyPlan.beats.find(item => Number(item.cutIndex) === Number(cut.index));
    const storySection = storyPlan.sections.find(item => item.sectionId === sectionedCut?.sectionId);
    const prior = saved[key];
    if (prior && String(prior.lyric ?? "") === cut.text && prior.storySignature === storySignature) {
      history.push(String(prior.prompt ?? ""));
      if (history.length > 2) history.shift();
      continue;
    }
    if (!selected.has(Number(cut.index))) continue;
    const acceptedStoryContext = JSON.stringify({
      lesson: storyPlan.lesson,
      logline: storyPlan.logline,
      cast: storyPlan.cast,
      section: storySection ? { sectionId: storySection.sectionId, setting: storySection.setting } : null,
      beat: storyBeat
    }, null, 2);
    const systemPrompt = `${baseInstruction}\n\nThe accepted story plan for the whole film and this cut is:\n${acceptedStoryContext}`;
    const cutInput = buildPromptifyPacket({
      cuts: promptCuts,
      index,
      instruction: systemPrompt,
      fullScript,
      previousPrompts: history,
      packetTemplate: densePromptPacketTemplate()
    });
    const prompt = await callManagedPromptMind({
      host,
      model,
      systemPrompt,
      cutText: cutInput,
      vramRequiredMb: profile.story?.sceneVramRequiredMb || profile.motionVramRequiredMb,
      deviceId: profile.story?.sceneDeviceId || profile.motionDeviceId
    });
    saved[key] = { lyric: cut.text, sectionId: sectionedCut?.sectionId ?? "", storySignature, prompt };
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
      yinianaVisible: cut.yinianaVisible !== false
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
      `current_story_beat: ${JSON.stringify(storyBeat ? { action: storyBeat.action, consequence: storyBeat.consequence, setting: storyBeat.setting, yinianaVisible: storyBeat.yinianaVisible, performance: storyBeat.performance } : null)}`,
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
        : `${context}\nCorrection: the previous draft was rejected because ${lastError?.message ?? "it did not follow the current beat"}. Rewrite it as a concrete 35-to-70-word sequence for this exact scene. Use the attached image as evidence for visible objects, positions, lighting, and camera feasibility. Carry the accepted action sequence through this scene without inventing a new plot event. Do not reuse an earlier scene's movement or camera direction. Keep the motion text free of facial or vocal direction; the fixed optional singing cue is handled separately.`;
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

async function runFullRender({ songId, profile, workflowPrompt, storyPlan, sectionedCuts, scenePrompts, assets, timeline, proofCuts, runRoot, sceneCanvasImage, identityReferenceImage, host, runKey }) {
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
      if (proofIndexes.has(cut.index)) {
        await fs.copyFile(path.join(proofDirectory, `scene-${String(cut.index).padStart(3, "0")}.png`), scenePath);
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
  const storyPlan = await refineNarrativeStory({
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
  if (mode === "story") {
    process.stdout.write(`${path.join(runRoot, "story-plan.json")}\n`);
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

  if (mode === "render") {
    for (const cut of proofCuts) {
      const proofPath = path.join(runRoot, "proofs", `scene-${String(cut.index).padStart(3, "0")}.png`);
      if (!fsSync.existsSync(proofPath)) throw new Error("run proof mode and review its identity frames before starting the full render");
    }
  }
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
