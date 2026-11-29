#!/usr/bin/env node
// The Yiniana producer.
//
// The station plays what has been rendered. This is what makes more: it takes
// the next topic the catalogue is missing, writes the lyrics, renders a few
// seeds, keeps the seed that carries the words, and publishes the song into
// the catalogue folder. The station's own catalogue scan picks the song up
// within the minute, with no restart.

import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { interpret } from "../../../../program/bridge/index.mjs";
import { resolveConfigBool, resolveConfigMap, resolveConfigMapNum, resolveConfigMapText, resolveConfigNum, resolveConfigText } from "../../../../program/configure/env.mjs";
import { channelLanes, channelProgrammes, parseChannels, readChannels } from "../program/library/channels.mjs";
import { countSheetWords, lyricCapacity, sheetFits, songLength } from "../program/library/length.mjs";
import { shortenSheet } from "../program/library/shape.mjs";
import { combineStyle, splitKey, styleRequest } from "../program/library/style.mjs";
import {
  catalogueLyrics,
  catalogueTitles,
  findReusedLyrics,
  findTakenTitle,
  lyricsFingerprint
} from "../program/library/lyrics_identity.mjs";
import { baseStyleFor } from "../program/library/workflow_style.mjs";
import { parseLanes } from "../program/library/rotation.mjs";
import { channelForLane, pickRebuildLane } from "../program/library/balance.mjs";
import { keepFile, wordPathsFor } from "../program/library/ticker.mjs";
import { measureTempo } from "../program/library/tempo.mjs";
import { trimSong } from "./yiniana_trim_tails.mjs";
import { fileDay, songTags, stampSong } from "../program/library/tags.mjs";
import { alignWordsToFile } from "../../../../command/lyrics_to_srt_from_timing.mjs";
import { HEAR_EXAMPLE } from "./yiniana_transcribe_catalogue.mjs";
import { recoverRate, transcriptText } from "./yiniana_lyric_recovery.mjs";
import { readCardIfItMatches, verifySongStructure } from "./yiniana_lyrics_chain.mjs";
import { loadDefaultConfig } from "../../../../command/run_pya_helpers.mjs";
import { PYASH_ROOT, housePath } from "../program/library/roots.mjs";

// The lane parser lives with the rotation now. The producer keeps exporting
// it, so the producer's own surface does not change under its callers.
export { parseLanes };

const DEFAULT_LANES = "radio/topics.txt";
const DEFAULT_CHANNELS = "radio/channels.txt";
const DEFAULT_SEEDS = 2;
const DEFAULT_SONGS_PER_RUN = 1;
export const DEFAULT_AUDITION_SECONDS = 0;
export const DEFAULT_CARD_DEPTH = "radio";
export const DEFAULT_MIN_RECOVERY = 10;
const DEFAULT_DURATION_SECONDS = 300;
const DEFAULT_COMFYUI_HOST = "http://localhost:8188";
const DEFAULT_HOUSEKEEPER_URL = "http://localhost:18886";

/**
 * A seed for a render. The seed is a whole number the workflow takes as it
 * is, and it is never negative: a node that refuses a negative seed fails
 * the whole render, so the lottery draws from the non-negative range only.
 */
export function pickSeed(random = Math.random) {
  return Math.floor(random() * 2 ** 32);
}

/**
 * Who chooses the style of a song, or nobody.
 *
 * A style per song, chosen by the mind from the song's own words, with the
 * channel's base style as the starting position. This is the station's voice
 * now: every channel starts from its own style and lets each song move within
 * it. The house can turn it off, and then every song of a channel is sung in
 * the one style the channel carries.
 */
export function styleDeciderFromConfig() {
  return (resolveConfigBool("radio producer song style") ?? true) ? chooseSongStyle : null;
}

/**
 * The songs the catalogue is still missing: every lane of every channel, in
 * the order the channels should hear them. A song that is already in the
 * catalogue is never made again.
 *
 * A channel carries its own voice, its own tempo and its own style, so the
 * song of a lane is made the way that channel sings it.
 */
export function buildWorkList({ channels = [], topics = [], published = [] } = {}) {
  const done = new Set(published);
  const work = [];
  for (const channel of channels) {
    for (const topic of channelLanes(channel, topics)) {
      const filename = `${channel.engine}-${topic}.mp3`;
      if (done.has(filename)) continue;
      work.push({
        topic,
        engine: channel.engine,
        filename,
        channel: channel.name,
        bpm: Number(channel.bpm ?? 0),
        style: String(channel.style ?? ""),
        own: Boolean(channel.own),
        // What kind of song this channel sings, so the words are written to
        // that standard: a Christian lane names Jesus or carries scripture.
        kind: String(channel.kind ?? "song")
      });
    }
  }
  return work;
}

/**
 * The seed that carries the most of the words wins. A tie goes to the seed
 * that was rendered first, so the choice is stable.
 */
export function chooseWinner(candidates = []) {
  let best = null;
  for (const candidate of candidates) {
    if (!best) {
      best = candidate;
      continue;
    }
    if (Number(candidate.percent ?? 0) > Number(best.percent ?? 0)) best = candidate;
  }
  return best;
}

function run(command, args, { cwd = process.cwd(), env = process.env, label = "" } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout: "", stderr });
        return;
      }
      const error = new Error(`${label || command} failed with status ${code}: ${stderr.trim().slice(-600)}`);
      error.statusCode = code;
      reject(error);
    });
  });
}

/**
 * The ffmpeg arguments that cut the render into the shape the hear lane
 * takes. The whole render is heard by default; a positive number of seconds
 * hears only the opening.
 */
export function buildAuditionArgs({ audioPath, windowPath, auditionSeconds = DEFAULT_AUDITION_SECONDS }) {
  const args = ["-v", "error", "-y", "-i", audioPath];
  if (Number(auditionSeconds) > 0) {
    args.push("-ss", "0", "-to", String(auditionSeconds));
  }
  args.push("-ar", "16000", "-ac", "1", windowPath);
  return args;
}

/**
 * Cut the render into the shape the hear lane takes, and let the hear lane
 * say what it hears. The whole render is heard by default: a window that
 * covers only the opening judges a song by its intro, and a song whose
 * words arrive late is thrown away for it.
 */
export async function scoreRender({
  audioPath,
  sheetPath,
  auditionSeconds = DEFAULT_AUDITION_SECONDS,
  repoRoot = process.cwd(),
  workDir = ""
}) {
  const dir = workDir || path.join(repoRoot, "artifacts", "radio-producer");
  await fs.mkdir(dir, { recursive: true });
  // Every render is heard on its own: the transcript of a song is kept with
  // the song, not overwritten by the next one. The subtitle beside it carries
  // the time of every line, which is what a ticker follows.
  const stem = path.basename(audioPath, path.extname(audioPath));
  const windowPath = path.join(dir, `${stem}.wav`);
  await run("ffmpeg", buildAuditionArgs({ audioPath, windowPath, auditionSeconds }), { label: "ffmpeg window" });
  // The song is heard through the hear lane, never by a machine named here:
  // the lane owns the engine, the chunks a long song is heard in, and what to
  // do when a chunk is refused. A song is sung, not spoken, so the lane hears
  // it with the engine the house keeps for singing.
  await run(process.execPath, [
    path.join(PYASH_ROOT, "command", "run_pya_program.mjs"),
    HEAR_EXAMPLE,
    "ob", "filename", windowPath, "to", "name", "audio", "ya",
    "ob", "filename", path.join(dir, `${stem}.srt`), "to", "name", "output"
  ], { label: "hear" });
  const wordsPath = path.join(dir, `${stem}.srt.plain.txt`);
  const [expected, heard] = await Promise.all([
    fs.readFile(sheetPath, "utf8"),
    fs.readFile(wordsPath, "utf8")
  ]);
  const result = recoverRate(expected, transcriptText(heard));
  return {
    percent: Number((result.fraction * 100).toFixed(1)),
    hits: result.hits,
    total: result.total,
    transcript: transcriptText(heard),
    transcriptPath: wordsPath,
    srtPath: path.join(dir, `${stem}.srt`)
  };
}

/**
 * Put a song into the catalogue without ever publishing half of one: the
 * render is written beside the catalogue first and then renamed into place.
 */
export async function publishSong({ sourcePath, catalogueDirectory, filename }) {
  // The folder is made first: a channel's songs live in the folder named for
  // the channel, and the station reads the folder as that channel's programme.
  await fs.mkdir(catalogueDirectory, { recursive: true });
  const target = path.join(catalogueDirectory, filename);
  const staging = `${target}.part`;
  await fs.copyFile(sourcePath, staging);
  await fs.rename(staging, target);
  return target;
}

/**
 * Keep the song a rebuild is about to replace.
 *
 * A rebuilt lane is sung again, and the song it replaces was a song a listener
 * could hear. The old file goes to the experiments folder of the catalogue's
 * neighbour, named for the day it was replaced, so the two readings can be
 * compared and the old one put back.
 */
export async function keepPreviousSong({ targetPath = "", keepDirectory = "" } = {}) {
  const target = String(targetPath ?? "").trim();
  const folder = String(keepDirectory ?? "").trim();
  if (!target || !folder) return "";
  try {
    await fs.access(target);
  } catch {
    return "";
  }
  await fs.mkdir(folder, { recursive: true });
  const name = path.basename(target);
  const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
  const kept = path.join(folder, `${stamp}-${name}`);
  await fs.copyFile(target, kept);
  return kept;
}

/**
 * Where the name of a song lies: beside its sheet, named for the same voice.
 *
 * A song's name belongs to the song, and the day song of a lane is not the
 * night song of it: the day name of "balance" was being read as the Christian
 * song's name, so every Christian song carried the day song's title. The voice
 * is part of the name, the same way it is part of the sheet's.
 */
export function songNamePath(radioDirectory, topic, engine = "") {
  const voice = String(engine ?? "").trim();
  const stem = voice ? `name-${voice}-${topic}` : `name-${topic}`;
  return path.join(radioDirectory, "lyrics", `${stem}.txt`);
}

/**
 * The name of a song, read from the file that holds it. A song that was never
 * named has no name, and keeps the lane it was made for.
 */
export async function readSongName({ namePath = "" } = {}) {
  if (!namePath) return "";
  try {
    const text = await fs.readFile(namePath, "utf8");
    return text.trim();
  } catch {
    return "";
  }
}

/**
 * The example that names a song. The house reads the sheet of a song and asks
 * the mind for the name of that song.
 */
export const SONG_NAME_EXAMPLE = "world/house/radio/examples/yiniana-radio-song-name.pya";

/**
 * The example that chooses the style of a song. The house reads the sheet of a
 * song and the base style of its channel, and asks the mind for the style this
 * song should be sung in.
 */
export const SONG_STYLE_EXAMPLE = "world/house/radio/examples/yiniana-radio-song-style.pya";

/**
 * Choose the style a song is rendered in.
 *
 * The base style of the channel is the starting position, and the song's own
 * words are the argument for changing it. The request is written beside the
 * render, so a style that went wrong can be read back: what the mind was asked,
 * and what it answered, are both on disk.
 *
 * A mind that answers with nothing is no answer, and the caller keeps the base
 * style. A channel that never asked for a style of its own is not given one.
 */
export async function chooseSongStyle({ repoRoot, topic, baseStyle = "", sheetPath = "", lyrics = "", bpm = 0, log = () => {} }) {
  const base = String(baseStyle ?? "").trim();
  if (!base) return "";
  const dir = path.join(repoRoot, "artifacts", "radio-producer");
  await fs.mkdir(dir, { recursive: true });
  const requestPath = path.join(dir, `${topic}-style-request.txt`);
  const answerPath = path.join(dir, `${topic}-style.txt`);
  await fs.writeFile(requestPath, styleRequest({ sheet: lyrics, baseStyle: base, bpm }), "utf8");
  await run(process.execPath, [
    path.join(PYASH_ROOT, "command", "run_pya_program.mjs"),
    SONG_STYLE_EXAMPLE,
    "ob", "filename", requestPath, "to", "name", "request", "ya",
    "ob", "filename", answerPath, "to", "name", "target"
  ], { cwd: repoRoot, label: "song style" });
  let style = "";
  try {
    style = (await fs.readFile(answerPath, "utf8")).trim();
  } catch {
    return "";
  }
  if (!style) return "";
  log(`the style was chosen from ${path.basename(sheetPath, ".txt")}`);
  // The mind is asked only for the tags this song adds, because the base is
  // already the channel's voice. The two are joined here, so the channel still
  // sounds like itself when the mind answers with nothing useful, and a mind
  // that repeats the base cannot flatten every song into it.
  return combineStyle({ baseStyle: base, variation: style });
}

/**
 * Name a song: ask the house for the name of the song in a sheet, and keep the
 * name beside the sheet. The name is asked once per song, and the name that is
 * kept is the name the house gives.
 */
export async function nameSong({ repoRoot, sheetPath, namePath, log = () => {} }) {
  await run(process.execPath, [
    path.join(PYASH_ROOT, "command", "run_pya_program.mjs"),
    SONG_NAME_EXAMPLE,
    "ob", "filename", sheetPath, "to", "name", "sheet", "ya",
    "ob", "filename", namePath, "to", "name", "target"
  ], { cwd: repoRoot, label: "song name" });
  log(`named the song of ${path.basename(sheetPath, ".txt")}`);
  return namePath;
}

/**
 * The name of a song, asked for when the song does not have one yet.
 *
 * A name that is already there is kept: the house names a song once, and the
 * name it gave is the name the song carries. A name that cannot be read is no
 * name, and the song keeps the lane it was made for.
 */
export async function ensureSongName({
  repoRoot,
  topic,
  radioDirectory,
  sheetPath,
  engine = "",
  own = false,
  name = nameSong,
  // A rebuild sang new words, so the name the last reading earned is the name
  // of a song that no longer exists. It is named again from its own words.
  rebuild = false,
  log = () => {}
} = {}) {
  const namePath = songNamePath(radioDirectory, topic, own ? engine : "");
  let exists = true;
  try {
    await fs.access(namePath);
  } catch {
    exists = false;
  }
  if (rebuild) exists = false;
  // A title belongs to the song's words. Different words are a different song,
  // and a different song may not take a name another song already has: two
  // songs under one title tell a listener they are one song.
  //
  // The same words are the same song and keep the same name; a voice that sings
  // words already on the air is qualified by `yiniana_retitle_catalogue.mjs`
  // rather than here, because the producer no longer makes those songs: each
  // song gathers its own words, and the duplicate guard refuses a sheet the
  // catalogue already sings.
  let attempts = 0;
  while (!exists && attempts < 3) {
    attempts += 1;
    try {
      await name({ repoRoot, sheetPath, namePath, log });
    } catch (error) {
      log(`the song of ${topic} keeps the lane name: ${error?.message ?? error}`);
      return "";
    }
    const asked = await readSongName({ namePath });
    const directory = path.join(radioDirectory, "audio");
    const taken = findTakenTitle({
      title: asked,
      lyrics: await fs.readFile(sheetPath, "utf8").catch(() => ""),
      titles: await catalogueTitles({ catalogueDirectory: directory }),
      songs: await catalogueLyrics({ catalogueDirectory: directory }),
      ignore: `${own ? `${engine}-` : ""}${topic}.mp3`
    });
    if (!taken) {
      exists = true;
      break;
    }
    log(`the name "${asked}" is already taken by ${taken.folder}/${taken.filename}, which sings different words; naming the song again`);
  }
  return readSongName({ namePath });
}

/**
 * Keep the transcript of a song: the words the house heard, with the time of
 * every line. The file is written to its place and renamed onto it, so a half
 * written transcript is never on the air.
 */
export async function keepTranscript({ srtPath = "", transcriptPath = "", log = () => {} }) {
  if (!srtPath || !transcriptPath) return "";
  const target = transcriptPath;
  try {
    await fs.access(srtPath);
  } catch {
    return "";
  }
  const staging = `${target}.part`;
  await fs.copyFile(srtPath, staging);
  await fs.rename(staging, target);
  log(`kept the transcript of ${path.basename(target)}`);
  return target;
}

/**
 * Place the words of the song at the times the house heard them.
 *
 * The hear lane says what it heard, and what it heard is not always the song:
 * a word can come out of the mouth of the song garbled. So the transcript is
 * not what a listener reads. The house's own alignment is: the words of the
 * sheet, placed at the times of the transcript.
 *
 * The alignment is written in the work folder, where its report lies too, and
 * the words are then kept beside the sheet of the song.
 *
 * A song whose words cannot be placed is left with its sheet alone.
 */
export async function alignWords({
  srtPath = "",
  sheetPath = "",
  alignedPath = "",
  workDirectory = "",
  repoRoot = process.cwd(),
  log = () => {}
} = {}) {
  if (!srtPath || !sheetPath || !alignedPath) return "";
  try {
    await fs.access(srtPath);
  } catch {
    return "";
  }
  const work = workDirectory || path.join(repoRoot, "artifacts", "radio-producer");
  await fs.mkdir(work, { recursive: true });
  const staged = path.join(work, `${path.basename(srtPath, ".srt")}.aligned.srt`);
  const placed = await alignWordsToFile({
    sheetPath,
    timingPath: srtPath,
    outputPath: staged,
    log: (line) => log(`${path.basename(sheetPath, ".txt")}: ${line}`)
  });
  if (!placed) return "";
  await keepFile({ from: staged, to: alignedPath });
  return alignedPath;
}

/**
 * The render of one seed, through the house keeper.
 */
async function renderSeed({
  repoRoot,
  workflow,
  lyrics,
  seed,
  duration,
  bpm = 0,
  style = "",
  key = "",
  outputPath,
  comfyHost,
  housekeeperUrl
}) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const options = { seed, maxDuration: duration };
  if (Number(bpm) > 0) options.bpm = Number(bpm);
  // The key is the encoder's own field. Left empty, the workflow keeps its own.
  if (String(key ?? "").trim()) options.keyscale = String(key).trim();
  await run(process.execPath, [
    path.join(PYASH_ROOT, "command", "music_comfyui_runner.mjs"),
    "--lyrics", lyrics,
    ...(style ? ["--style", style] : []),
    "--workflow-name", workflow,
    "--workflow-root", "./music/",
    "--host", comfyHost,
    "--options-json", JSON.stringify(options),
    "--output", outputPath
  ], {
    cwd: repoRoot,
    env: { ...process.env, PYA_GPU_HOUSEKEEPER_URL: housekeeperUrl },
    label: "render"
  });
  return outputPath;
}

/**
 * The examples that write a sheet. A card the radio already has is never
 * written twice: when the card is there and it is the card the radio wants,
 * only the hymn is written from it.
 */
export const SHEET_EXAMPLES = {
  hymn: "world/house/radio/examples/yiniana-radio-hymn.pya",
  chain: "world/house/radio/examples/yiniana-radio-lyrics.pya",
  night: "world/house/radio/examples/yiniana-radio-hymn-night.pya",
  // A lane of the Christian programme: every song names Jesus or carries a
  // scripture reference, and the parting line is his love.
  christian: "world/house/radio/examples/yiniana-radio-hymn-christian.pya"
};

async function archiveRejectedNightSheet({ sheetPath, radioDirectory, reason = "", log = () => {} } = {}) {
  const sheet = path.resolve(String(sheetPath ?? ""));
  const lyricsDirectory = path.resolve(radioDirectory, "lyrics");
  if (!sheet || path.dirname(sheet) !== lyricsDirectory) return "";
  try {
    await fs.access(sheet);
  } catch {
    return "";
  }

  const archiveDirectory = path.join(radioDirectory, "experiments", "rejected-night-lyrics");
  await fs.mkdir(archiveDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
  const basename = path.basename(sheet);
  let archivePath = "";
  let suffix = 0;
  for (;;) {
    archivePath = path.join(archiveDirectory, `${stamp}-${suffix}-${basename}`);
    try {
      await fs.access(archivePath);
      suffix += 1;
    } catch {
      break;
    }
  }
  await fs.rename(sheet, archivePath);
  log(`kept the rejected night sheet at ${archivePath}${reason ? ` (${reason})` : ""}`);
  return archivePath;
}

export async function chooseSheetExample({ teachingPath, cardDepth = DEFAULT_CARD_DEPTH, christian = false, kind = "song" } = {}) {
  const card = await readCardIfItMatches(teachingPath, cardDepth);
  // A Christian song is written by the Christian step whether or not the lane
  // already has a card: the step writes its own card-based sheet, and the day
  // hymn cannot write the Christian sheet because it does not know the sheet's
  // name. Falling back to the day hymn here put the day words in the Christian
  // sheet and lost the Christian standard entirely.
  if (christian || String(kind ?? "").trim().toLowerCase() === "christian") return SHEET_EXAMPLES.christian;
  if (String(kind ?? "").trim().toLowerCase() === "night") return SHEET_EXAMPLES.night;
  return card ? SHEET_EXAMPLES.hymn : SHEET_EXAMPLES.chain;
}

/**
 * Write the sheet for a topic when the station does not have one yet.
 *
 * The house sings in one voice for the lanes of the day programme, so those
 * songs carry the sheet of their lane. A channel that sings in a voice of its
 * own takes the words of the lane with it: the song it makes carries a sheet
 * of its own, so it is timed by its own hearing and not by the hearing of the
 * lane it was made for.
 */
async function ensureSheet({ repoRoot, topic, radioDirectory, engine = "", own = false, cardDepth = DEFAULT_CARD_DEPTH, kind = "song", wordBudget = 220, rebuild = false, log }) {
  const lyricsDirectory = path.join(radioDirectory, "lyrics");
  const words = wordPathsFor({ lyricsDirectory, engine, topic, own });
  // A song that is already written is kept. A rebuild researches the teaching
  // again and writes new words: the sheet on disk describes what the last
  // reading found, so it is not the sheet a rebuild wants.
  if (!rebuild) {
    try {
      await fs.access(words.sheetPath);
      return words.sheetPath;
    } catch {
      // no sheet yet
    }
  }
  // Each song gathers its own source, learns its own card and writes its own
  // words. Nothing is copied from another voice: the day song of "peace" and
  // the night song of "peace" are two songs, and the night one must not inherit
  // the day one's research or its words. The scope is the voice, so every
  // artifact the chain writes is named for the song that asked for it.
  const scope = own ? String(engine ?? "").trim() : "";
  const teachingPath = scope
    ? path.join(lyricsDirectory, `teaching-${scope}-${topic}.txt`)
    : path.join(lyricsDirectory, `teaching-${topic}.txt`);
  const isChristian = String(kind ?? "").toLowerCase() === "christian";
  const isNight = String(kind ?? "").toLowerCase() === "night";
  const example = await chooseSheetExample({ teachingPath, cardDepth, christian: isChristian, kind });
  // The card is the slow part, and a card the song already has is kept: it is
  // the same reading of the same lane in the same voice. A rebuild asks for a
  // fresh draw, because the words should come from a different reading.
  log(rebuild
    ? `reading the teaching of ${topic} again, from a fresh draw of the corpus`
    : `writing the lyrics for ${topic} from the card it has`);
  await run(process.execPath, [
    housePath("command", "yiniana_lyrics_chain.mjs"),
    topic,
    radioDirectory,
    ...(scope ? ["--scope", scope] : []),
    ...(rebuild ? ["--fresh"] : [])
  ], { cwd: repoRoot, label: "lyrics chain" });
  // The song step writes the sheet the render sings, out of the card this
  // song's own research produced. It is told the exact stem to write, because
  // a song's sheet is named for its own voice and must never land on another
  // voice's file.
  const sheetStem = path.basename(words.sheetPath, ".txt");
  const teachingStem = path.basename(teachingPath, ".txt");
  try {
    await run(process.execPath, [
      path.join(PYASH_ROOT, "command", "run_pya_program.mjs"),
      example,
      "ob", "text", topic, "to", "name", "topic", "ya",
      "ob", "text", radioDirectory, "to", "name", "radio_dir", "ya",
      "ob", "text", teachingStem, "to", "name", "teaching_name", "ya",
      "ob", "text", sheetStem, "to", "name", "song_name",
      ...(isNight ? ["ob", "num", String(wordBudget), "to", "name", "word_budget"] : [])
    ], { cwd: repoRoot, label: "song sheet" });
    await fs.access(words.sheetPath);
  } catch (error) {
    if (isNight) await fs.rm(words.sheetPath, { force: true });
    throw error;
  }
  return words.sheetPath;
}

/**
 * The producer: pick the next song the catalogue is missing, make it, keep
 * the seed that carries the words, publish it.
 */
export async function produce({
  repoRoot = process.cwd(),
  lanesFile = DEFAULT_LANES,
  channels = [],
  channel = "",
  engines = [],
  workflows = {},
  durations = {},
  catalogueDirectory = "",
  radioDirectory = "",
  seeds = DEFAULT_SEEDS,
  songsPerRun = DEFAULT_SONGS_PER_RUN,
  auditionSeconds = DEFAULT_AUDITION_SECONDS,
  minRecovery = DEFAULT_MIN_RECOVERY,
  cardDepth = DEFAULT_CARD_DEPTH,
  comfyHost = DEFAULT_COMFYUI_HOST,
  housekeeperUrl = DEFAULT_HOUSEKEEPER_URL,
  render = renderSeed,
  sheet = ensureSheet,
  score = scoreRender,
  publish = publishSong,
  name = nameSong,
  measure = measureTempo,
  styleFor = null,
  loop = false,
  pauseSeconds = 0,
  // When every lane has a song, the station can still make a new one: it
  // researches a teaching again and sings it fresh. `rebuildPerRun` is how many
  // such songs a pass may make, and 0 leaves the station filling gaps only.
  rebuildPerRun = 0,
  random = Math.random,
  log = () => {}
} = {}) {
  const lanes = parseLanes(await fs.readFile(path.resolve(repoRoot, lanesFile), "utf8"));
  const catalogue = path.resolve(repoRoot, catalogueDirectory);
  const radio = path.resolve(repoRoot, radioDirectory);
  await fs.mkdir(catalogue, { recursive: true });
  // The channel the producer fills. A producer that fills every channel
  // takes the house's own programme first, and the night programme after it.
  const wanted = String(channel ?? "").trim();
  const chosen = wanted ? channels.filter((entry) => entry.name === wanted) : channels;
  // A channel's songs live in the folder named for the channel, and a song is
  // published there. A channel without a folder publishes into the catalogue
  // root, which is where a station that has not been sorted yet reads.
  const folderFor = (name) => path.join(catalogue, String(name ?? "").trim() || "");
  const listPublished = async () => {
    const names = [];
    for (const channel of chosen) {
      const directory = folderFor(channel.name);
      try {
        const entries = await fs.readdir(directory);
        names.push(...entries.filter((name) => name.toLowerCase().endsWith(".mp3")));
      } catch {
        // the channel has no folder yet
      }
    }
    if (!chosen.length) {
      try {
        const entries = await fs.readdir(catalogue);
        names.push(...entries.filter((name) => name.toLowerCase().endsWith(".mp3")));
      } catch {
        // no catalogue yet
      }
    }
    return [...new Set(names)];
  };
  let published = await listPublished();
  // The words every song already sings, read once. A song published during
  // this pass is added as it lands, so two songs of the same pass cannot share
  // words either.
  const sungLyrics = await catalogueLyrics({ catalogueDirectory: catalogue });
  const summary = {
    lanes: lanes.length,
    channels: chosen.length,
    engines: engines.length,
    published: published.length,
    queued: buildWorkList({ channels: chosen, topics: lanes, published }).length,
    songs: []
  };
  let rebuilt = 0;
  for (;;) {
    const work = buildWorkList({ channels: chosen, topics: lanes, published });
    summary.queued = work.length;
    summary.published = published.length;
    let queue = work.slice(0, Math.max(1, songsPerRun));
    if (!queue.length) {
      // Every lane the rotation names already has its song. The station can
      // still make a new one: a lane is researched again and sung again, so the
      // teaching gets a second reading rather than the station standing still.
      if (rebuilt >= rebuildPerRun) {
        log("the catalogue holds every song of the rotation");
        break;
      }
      const lane = pickRebuildLane({ published, channels: chosen, random });
      if (!lane) {
        log("the catalogue holds no song to build on");
        break;
      }
      const channel = channelForLane(lane, chosen);
      if (!channel) {
        log(`the lane ${lane} belongs to no channel of this run`);
        break;
      }
      log(`rebuilding ${lane}: the station has ${rebuildPerRun - rebuilt} of ${rebuildPerRun} rebuilds left this pass`);
      queue = [{
        topic: lane,
        engine: channel.engine,
        filename: `${channel.engine}-${lane}.mp3`,
        channel: channel.name,
        bpm: Number(channel.bpm ?? 0),
        style: String(channel.style ?? ""),
        own: Boolean(channel.own),
        rebuild: true
      }];
      rebuilt += 1;
    }
    for (const item of queue) {
      const record = { topic: item.topic, engine: item.engine, channel: item.channel, status: "skipped", seeds: [], published: "" };
      const workflow = workflows[item.engine];
      const ceiling = Number(durations[item.engine] ?? DEFAULT_DURATION_SECONDS);
      const capacity = lyricCapacity({ bpm: item.bpm, maximumSeconds: ceiling });
      const isNight = String(item.kind ?? "").toLowerCase() === "night";
      const wordBudget = Math.min(220, capacity);
      if (isNight && wordBudget < 190) {
        record.status = "rejected";
        record.note = `the night form needs at least 190 words of capacity; this channel can carry ${capacity}`;
        log(record.note);
        summary.songs.push(record);
        continue;
      }
      let sheetPath = "";
      try {
        sheetPath = await sheet({
          repoRoot,
          topic: item.topic,
          radioDirectory: radio,
          engine: item.engine,
          own: item.own,
          cardDepth,
          kind: item.kind,
          wordBudget,
          rebuild: Boolean(item.rebuild),
          log
        });
      } catch (error) {
        record.note = `the house has no words for ${item.topic}: ${String(error?.message ?? error)}`;
        log(record.note);
        summary.songs.push(record);
        continue;
      }
      const written = await fs.readFile(sheetPath, "utf8");
      // A song is its words. If these words are already in the catalogue then
      // this is not a new song, it is an old one wearing a new filename — and
      // the render that would prove it costs minutes of GPU time. The words are
      // checked here, before anything is sung, and a sheet that repeats the
      // catalogue is refused rather than rendered. A rebuild is refused the
      // same way: singing the same words again is not a second reading.
      const reused = findReusedLyrics({
        lyrics: written,
        songs: sungLyrics,
        ignore: item.filename
      });
      if (reused) {
        record.status = "rejected";
        record.note = `the words of ${item.topic} are already sung by ${reused.folder}/${reused.filename}`
          + (reused.reason === "identical" ? "" : ` (${Math.round(reused.overlap * 100)}% of the words)`);
        log(record.note);
        if (isNight) await archiveRejectedNightSheet({ sheetPath, radioDirectory: radio, reason: "words already sung", log });
        summary.songs.push(record);
        continue;
      }
      const nightStructure = isNight
        ? verifySongStructure(written, { profile: "night", maxWords: wordBudget })
        : null;
      if (nightStructure && !nightStructure.ok) {
        const reason = !nightStructure.ordered
          ? "the night section order is invalid"
          : nightStructure.missing.length
            ? "the night sheet is missing a required section"
            : "the night sheet is structurally invalid";
        const detail = !nightStructure.wordCountValid
          ? `${nightStructure.words} words; expected 190-${wordBudget}`
          : !nightStructure.nightChorusValid
            ? "the closing chorus must keep the first three lines and turn the fourth"
            : !nightStructure.nightTagVocabularyValid
              ? "section tags must use the exact night vocabulary"
              : !nightStructure.nightSectionsValid
                ? "the night sections miss their line or word targets"
                : reason;
        record.status = "rejected";
        record.note = `the night sheet does not meet its lyric contract: ${detail}`;
        log(record.note);
        await archiveRejectedNightSheet({ sheetPath, radioDirectory: radio, reason: detail, log });
        summary.songs.push(record);
        continue;
      }
      // A sheet is as long as its words take to sing, and a slow channel sings
      // fewer words in the same time. A sheet longer than its channel can hold
      // is not a longer song: it is the same song crammed, because the length
      // is clamped to the ceiling when the render is made. So the words are
      // shortened to fit before anything is sung.
      const sheetWords = countSheetWords(written);
      const shaped = isNight
        ? { text: written, shape: "short", words: sheetWords, shortened: false, fit: sheetWords <= capacity }
        : shortenSheet(written, { capacity });
      if (!shaped.fit) {
        record.status = "rejected";
        record.note = `the words of ${item.topic} do not fit its channel: ${shaped.words} words, and ${item.bpm || "base"} bpm sings ${capacity} in ${ceiling}s`;
        log(record.note);
        summary.songs.push(record);
        continue;
      }
      let lyrics = shaped.text;
      if (shaped.shortened) {
        // The full sheet is kept beside the short one, because the words the
        // ceremony wrote are worth more than the arrangement the channel needs.
        const fullPath = sheetPath.replace(/\.txt$/u, ".full.txt");
        await fs.writeFile(fullPath, written, "utf8");
        await fs.writeFile(sheetPath, shaped.text, "utf8");
        log(`shortened the words of ${item.topic} from ${shaped.words} to fit ${capacity} words at ${item.bpm} bpm (${shaped.shape} shape)`);
        lyrics = await fs.readFile(sheetPath, "utf8");
      }
      record.sheetShape = shaped.shape;
      // The song is as long as its words take to sing at the pace of its
      // channel: the same sheet sung slow is a longer song than the same sheet
      // sung fast. The configured length of the engine is the longest a song of
      // that engine may be, so a slow channel can stretch and a fast one cannot
      // run away.
      const duration = songLength({
        words: countSheetWords(lyrics),
        bpm: item.bpm,
        maximumSeconds: ceiling
      });
      const fit = sheetFits({ words: countSheetWords(lyrics), bpm: item.bpm, maximumSeconds: ceiling });
      if (!fit.fits) {
        record.status = "rejected";
        record.note = `the words still do not fit after shortening: ${fit.words} words sung over ${fit.secondsAllowed}s is ${fit.wordsPerSecondSung.toFixed(2)} words a second`;
        log(record.note);
        summary.songs.push(record);
        continue;
      }
      record.durationSeconds = duration;
      // The song is named before it is sung: a player shows the name a
      // listener would remember, not the lane the song was made for.
      const songName = await ensureSongName({
        repoRoot,
        topic: item.topic,
        radioDirectory: radio,
        sheetPath,
        engine: item.engine,
        own: item.own,
        name,
        rebuild: Boolean(item.rebuild),
        log
      });
      // The style a song is rendered in. A channel carries one style for every
      // song it sings, which is a good starting position and a poor finish: a
      // song about stillness and a song about holy spirit are not the same
      // song. When the caller gives a decider, the mind reads the sheet and the
      // channel's base style and answers with the style for this song; the base
      // style is where it starts, not what it may not leave.
      let style = item.style;
      // The key the song is sung in. The channel's base style no longer names
      // one, so it is the mind's choice, and "" leaves the workflow's own key.
      let key = "";
      // The voice a song starts from, whether the channel named it or the
      // workflow carries it.
      let baseStyle = item.style;
      if (typeof styleFor === "function") {
        // A channel that says "-" carries the style the workflow already sings
        // in. The mind must start from that voice, not from nothing: an empty
        // base is an invitation to invent a new singer.
        baseStyle = await baseStyleFor({
          channelStyle: item.style,
          root: path.join(repoRoot, "music"),
          workflow
        });
        if (baseStyle && baseStyle !== item.style) {
          log(`${item.topic}: the base style is the workflow's own`);
        }
        const chosen = await styleFor({
          repoRoot,
          topic: item.topic,
          channel: item.channel,
          engine: item.engine,
          bpm: item.bpm,
          baseStyle,
          sheetPath,
          lyrics,
          log
        });
        if (chosen && String(chosen).trim()) {
          // The caption may end with the key the mind chose. The key is the
          // encoder's own field, not a caption tag, so it is lifted out of the
          // caption and handed to the render separately.
          const split = splitKey(String(chosen).trim());
          style = split.caption || baseStyle;
          key = split.key;
          log(`the style of ${item.topic} is its own: ${style}`);
          if (key) log(`the key of ${item.topic} is ${key}`);
        } else {
          log(`the style of ${item.topic} stays the base style of ${item.channel}`);
        }
      }
      record.style = style;
      record.key = key;
      record.styleIsBase = style === baseStyle;
      for (let attempt = 0; attempt < Math.max(1, seeds); attempt += 1) {
        const seed = pickSeed();
        const renderPath = path.join(repoRoot, "artifacts", "radio-producer", `${item.engine}-${item.topic}-${seed}.mp3`);
        await fs.mkdir(path.dirname(renderPath), { recursive: true });
        log(`rendering ${item.engine} ${item.topic} with seed ${seed}`);
        await render({
          repoRoot,
          workflow,
          lyrics,
          seed,
          duration,
          bpm: item.bpm,
          style,
          key,
          outputPath: renderPath,
          comfyHost,
          housekeeperUrl
        });
        // A render is asked for the length its words need, and the model does
        // not always use it. Trimmed here, before the song is heard, so the
        // transcript is taken from the audio a listener will actually get —
        // trimming after the hearing would leave the words timed against a
        // longer file than the one on the air.
        //
        // A file the trimmer cannot read is not a reason to lose the song: the
        // trim is a tidy-up, and the render is the thing that matters.
        try {
          const trim = await trimSong({ targetPath: renderPath });
          if (trim.cut) {
            log(`trimmed ${item.engine} ${item.topic}: ${trim.durationBefore}s -> ${trim.durationAfter}s`
              + (trim.tail?.cut ? ` (dead tail ${trim.tail.dead}s)` : "")
              + (trim.head?.cut ? ` (silent head ${trim.head.silent}s)` : ""));
          }
        } catch (error) {
          log(`the ends of ${item.topic} were left as rendered: ${error?.message ?? error}`);
        }
        const measured = await score({
          audioPath: renderPath,
          sheetPath,
          auditionSeconds,
          repoRoot
        });
        // The pace of the render is measured, not hoped for: a song the
        // channel asked for slow is slow only if the song itself is slow.
        // The channel's pace is the one the measurement counts in, so a slow
        // song is not reported as the double of itself.
        let tempoBpm = 0;
        try {
          const pace = await measure(renderPath, { likelyBpm: item.bpm });
          tempoBpm = Number(pace?.bpm ?? pace ?? 0) || 0;
        } catch (error) {
          log(`the pace of ${item.topic} could not be measured: ${String(error?.message ?? error)}`);
        }
        record.seeds.push({
          seed,
          percent: measured.percent,
          hits: measured.hits,
          total: measured.total,
          srtPath: measured.srtPath,
          tempoBpm
        });
        log(`seed ${seed} carried ${measured.percent}% of the words at ${Math.round(tempoBpm)} bpm`);
      }
      const winner = chooseWinner(record.seeds);
      if (!winner || Number(winner.percent ?? 0) < Number(minRecovery)) {
        record.status = "rejected";
        record.note = `the best seed carried ${winner?.percent ?? 0}% of the words, below the ${minRecovery}% the song needs`;
        log(record.note);
        summary.songs.push(record);
        continue;
      }
      const sourcePath = path.join(repoRoot, "artifacts", "radio-producer", `${item.engine}-${item.topic}-${winner.seed}.mp3`);
      // The song is published into its channel's folder, because that folder
      // is the channel's programme.
      const channelDirectory = folderFor(item.channel);
      // A rebuild replaces a song a listener could hear, so the song it
      // replaces is kept before the new one takes its place.
      let previous = "";
      if (item.rebuild) {
        previous = await keepPreviousSong({
          targetPath: path.join(channelDirectory, item.filename),
          keepDirectory: path.join(radio, "experiments", "replaced")
        });
        if (previous) log(`kept the song ${path.basename(previous)} that this rebuild replaces`);
      }
      const target = await publish({
        sourcePath,
        catalogueDirectory: channelDirectory,
        filename: item.filename
      });
      // The words the house heard are kept with the song, so a listener can
      // read along with it. The words of a song are the words of that song:
      // a song sung at another tempo is timed by its own hearing, not by the
      // hearing of the lane it was made for.
      const words = wordPathsFor({
        lyricsDirectory: path.join(radio, "lyrics"),
        engine: item.engine,
        topic: item.topic,
        own: item.own
      });
      await keepTranscript({
        srtPath: winner.srtPath,
        transcriptPath: words.transcriptPath,
        log
      });
      // The words of the song, placed at the times the house heard them.
      await alignWords({
        srtPath: winner.srtPath,
        sheetPath,
        alignedPath: words.alignedPath,
        repoRoot,
        log
      });
      // The song is stamped before it is heard: a player shows who made it,
      // what it is called, and the day the render finished.
      const tags = songTags({ filename: item.filename, title: songName, date: await fileDay(sourcePath) });
      await stampSong({ targetPath: target, tags });
      record.status = "published";
      record.seed = winner.seed;
      record.percent = winner.percent;
      record.tempoBpm = Number(winner.tempoBpm ?? 0);
      record.published = target;
      if (previous) record.previous = previous;
      log(`published ${item.filename} from seed ${winner.seed}`);
      // The song is in the catalogue now, so its words are spoken for: a later
      // lane in this same pass cannot sing them again.
      sungLyrics.push({
        filename: item.filename,
        folder: item.channel,
        filePath: target,
        lyrics: written,
        fingerprint: lyricsFingerprint(written)
      });
      summary.songs.push(record);
    }
    if (!loop) break;
    published = await listPublished();
    if (pauseSeconds > 0) {
      log(`waiting ${pauseSeconds}s before the next song`);
      await new Promise((resolve) => setTimeout(resolve, pauseSeconds * 1000));
    }
  }
  return summary;
}

/**
 * Read the producer's settings from the pyash configuration surface and run
 * the producer.
 */
export async function startProducer({ cwd = process.cwd() } = {}) {
  await loadDefaultConfig({ cwd, interpretFn: interpret });
  const engines = [];
  const workflows = {};
  const durations = {};
  for (const engine of Object.keys(resolveConfigMap("radio producer engines") ?? {})) {
    const workflow = resolveConfigMapText("radio producer engines", engine);
    if (!workflow) continue;
    engines.push(engine);
    workflows[engine] = workflow;
    durations[engine] = resolveConfigMapNum("radio producer durations", engine) ?? DEFAULT_DURATION_SECONDS;
  }
  const catalogueDirectory = resolveConfigText("radio catalogue") ?? "radio/audio";
  const radioDirectory = path.dirname(path.resolve(cwd, catalogueDirectory));
  const lanesFile = resolveConfigText("radio producer lanes") ?? DEFAULT_LANES;
  const lanes = parseLanes(await fs.readFile(path.resolve(cwd, lanesFile), "utf8"));
  // The channels are the programmes of the station: the producer fills the
  // lanes of each of them, in the voice and at the pace of that channel.
  const channelsFile = resolveConfigText("radio channels") ?? DEFAULT_CHANNELS;
  const fallback = engines.map((engine) => ({
    name: engine,
    engine,
    bpm: 0,
    style: "",
    lanes: [],
    everyLane: true
  }));
  const channels = channelProgrammes({
    channels: await readChannels(path.resolve(cwd, channelsFile), { fallback }),
    topics: lanes
  });
  const summary = await produce({
    repoRoot: cwd,
    lanesFile,
    channels,
    channel: resolveConfigText("radio producer channel") ?? "",
    engines,
    workflows,
    durations,
    catalogueDirectory,
    radioDirectory,
    seeds: resolveConfigNum("radio producer seeds") ?? DEFAULT_SEEDS,
    songsPerRun: resolveConfigNum("radio producer song count") ?? DEFAULT_SONGS_PER_RUN,
    auditionSeconds: resolveConfigNum("radio producer audition seconds") ?? DEFAULT_AUDITION_SECONDS,
    minRecovery: resolveConfigNum("radio producer min recovery") ?? DEFAULT_MIN_RECOVERY,
    cardDepth: resolveConfigText("radio card depth") ?? DEFAULT_CARD_DEPTH,
    styleFor: styleDeciderFromConfig(),
    // A pass that finds every lane filled still makes a song: a lane is
    // researched again and sung again, so the station keeps turning over new
    // readings of its teachings instead of standing still.
    rebuildPerRun: resolveConfigNum("radio rebuild count") ?? 0,
    loop: resolveConfigBool("radio producer loop") ?? false,
    pauseSeconds: resolveConfigNum("radio producer pause seconds") ?? 0,
    comfyHost: resolveConfigText("music host") ?? DEFAULT_COMFYUI_HOST,
    housekeeperUrl: resolveConfigText("gpu housekeeper url") ?? DEFAULT_HOUSEKEEPER_URL,
    log: (line) => process.stdout.write(`yiniana producer: ${line}\n`)
  });
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  return summary;
}

async function main() {
  await startProducer({ cwd: process.cwd() });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    process.stderr.write(`${String(error?.stack ?? error)}\n`);
    process.exit(1);
  });
}
