#!/usr/bin/env node
// The Yiniana radio lyrics chain, steps 1 and 2.
//
// Step 1 greps one topic out of the channeling corpus and writes the matching
// excerpts to a source file.
// Step 2 runs the learning distillation over that source file and writes the
// learnteaching (the learn card) next to it.
//
// Step 3, the lyrics themselves, lives in the house's hymn examples. The
// producer chooses the day, Christian, or night refinery from the channel kind.
//
// Usage:
//   node world/house/radio/command/yiniana_lyrics_chain.mjs <topic> [radioDir]
//   node world/house/radio/command/yiniana_lyrics_chain.mjs --verify-song <songPath> [--profile night] [--max-words N]
//
// The topic is a single word by contract; the curated list in radio/topics.txt
// keeps it that way so the pyash program and this helper agree on file names.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

import { validateLearnCard } from "../../../../command/validate_learn_card.mjs";
import { cardMatchesDepth, headingsForDepth } from "../../../../program/library/learn_card_headings.mjs";
import { interpret } from "../../../../program/bridge/index.mjs";
import { resolveConfigText } from "../../../../program/configure/env.mjs";
import { loadDefaultConfig } from "../../../../command/run_pya_helpers.mjs";

export const DEFAULT_CORPUS_DIR = "/home/htaf/channelingtxt";
export const DEFAULT_MAX_FILES = 40;
export const DEFAULT_CONTEXT_LINES = 2;
// How much corpus one song's teaching is read from.
//
// The learn pass reads the source in 8 KB chunks with 1.8 KB of overlap, so the
// size of the source IS the cost of the pass: 96 KB was 17 chunks and took the
// better part of an hour, which is not what a song needs. A song is 250 words;
// 24 KB is about three chunks and reads the teaching as well as a full pass did.
export const DEFAULT_MAX_SOURCE_BYTES = 24 * 1024;
export const DEFAULT_MAX_FILE_BYTES = 256 * 1024;
// How long the learn pass may take. The pass is a 9B mind reading a hundred
// kilobytes of corpus and answering in card sections, and a hard topic can take
// the better part of an hour; the ceiling was 45 minutes, which a slow reading
// of a large source ran into. The house can set its own.
export const LEARN_PIPELINE_TIMEOUT_MS = Number(process.env.PYA_LEARN_TIMEOUT_MS) > 0
  ? Number(process.env.PYA_LEARN_TIMEOUT_MS)
  : 120 * 60 * 1000;
export const DEFAULT_CARD_DEPTH = "radio";

const TOPIC_ALIASES_PATH = new URL("../radio/topic_aliases.txt", import.meta.url);
const TOPIC_ALIASES = parseTopicAliases(fs.readFileSync(TOPIC_ALIASES_PATH, "utf8"));

// --------------------------------------------------------------------- paths

export function slugifyTopic(topic) {
  const text = String(topic ?? "").trim().toLowerCase();
  if (!text || !/^[a-z0-9]+$/u.test(text)) {
    throw new Error(`yiniana lyrics chain: topic must be a single word, got "${topic}"`);
  }
  return text;
}

export function buildSourcePath(radioDir, topic, scope = "") {
  return path.join(radioDir, "lyrics", `${prefixed("source", topic, scope)}.txt`);
}

export function buildTeachingPath(radioDir, topic, scope = "") {
  return path.join(radioDir, "lyrics", `${prefixed("teaching", topic, scope)}.txt`);
}

export function buildSongPath(radioDir, topic, scope = "") {
  return path.join(radioDir, "lyrics", `${prefixed("song", topic, scope)}.txt`);
}

/**
 * A chain artifact's name.
 *
 * A lane's change is the whole voice on it: the day song of "peace" and the
 * night song of "peace" are two songs, and neither may reuse the other's
 * research, its learn card or its words. The scope names whose reading it is,
 * so `song-night-peace.txt` is the night voice's own song of the peace lane and
 * cannot be confused with the day one.
 */
function prefixed(kind, topic, scope = "") {
  const name = slugifyTopic(topic);
  const voice = String(scope ?? "").trim().toLowerCase();
  if (!voice) return `${kind}-${name}`;
  if (!/^[a-z0-9-]+$/u.test(voice)) {
    throw new Error(`yiniana lyrics chain: scope must be a slug, got "${scope}"`);
  }
  return `${kind}-${voice}-${name}`;
}

// ------------------------------------------------------------------ excerpts

/**
 * The things in a new order, by the draw given. The order is the only thing
 * decided: nothing is dropped, so every file of the topic stays a candidate.
 */
function shuffle(items, random = Math.random) {
  const list = [...(items ?? [])];
  for (let index = list.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = list[index];
    list[index] = list[swap];
    list[swap] = held;
  }
  return list;
}

export function parseTopicAliases(text) {
  const aliases = new Map();
  for (const line of String(text ?? "").split("\n")) {
    const content = line.replace(/#.*/u, "").trim();
    if (!content) continue;
    const separator = content.indexOf("|");
    if (separator < 0) continue;
    const lane = content.slice(0, separator).trim().toLowerCase();
    if (!/^[a-z0-9]+$/u.test(lane)) continue;
    const terms = content.slice(separator + 1)
      .split(",")
      .map((term) => term.trim().toLowerCase())
      .filter((term) => /^[a-z0-9]+$/u.test(term));
    aliases.set(lane, [...new Set(terms)]);
  }
  return aliases;
}

export function buildTopicPattern(topic) {
  const text = String(topic ?? "").trim().toLowerCase();
  if (!text) return null;
  const terms = [...new Set([text, ...(TOPIC_ALIASES.get(text) ?? [])])]
    .sort((left, right) => right.length - left.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  return new RegExp(`(?<![A-Za-z0-9])(?:${terms.join("|")})(?![A-Za-z0-9])`, "iu");
}

export async function listCorpusFiles(corpusDir) {
  const files = [];
  const seenDirs = new Set();

  async function walk(dir) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      let stat;
      try {
        // stat follows symlinks; the corpus keeps its years behind links.
        stat = await fsp.stat(full);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        const real = await fsp.realpath(full).catch(() => full);
        if (seenDirs.has(real)) continue;
        seenDirs.add(real);
        await walk(full);
        continue;
      }
      if (stat.isFile() && entry.name.endsWith(".txt")) files.push(full);
    }
  }

  await walk(corpusDir);
  return files;
}

export async function collectTopicExcerpts({
  corpusDir = DEFAULT_CORPUS_DIR,
  topic,
  maxFiles = DEFAULT_MAX_FILES,
  contextLines = DEFAULT_CONTEXT_LINES,
  maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  files = null,
  random = Math.random
} = {}) {
  const pattern = buildTopicPattern(topic);
  if (!pattern) return { text: "", files: [], matches: 0 };

  const corpusFiles = files ?? (await listCorpusFiles(corpusDir));
  const sections = [];
  const usedFiles = [];
  let bytes = 0;
  let matches = 0;

  // The files that speak of the topic, in the order the corpus lists them. The
  // corpus is walked in sorted order, so a topic with more to say than the
  // source can hold was always read from the same first files: the same song
  // came out of every rebuild. A rebuild is meant to research the topic again,
  // so the files that speak of it are found first, then a subset of them is
  // taken at random.
  const speaking = [];
  for (const file of corpusFiles) {
    let content;
    try {
      content = await fsp.readFile(file, "utf8");
    } catch {
      continue;
    }
    if (content.length > maxFileBytes) content = content.slice(0, maxFileBytes);
    const lines = content.split("\n");
    const hits = [];
    for (let index = 0; index < lines.length; index += 1) {
      if (pattern.test(lines[index])) hits.push(index);
    }
    if (!hits.length) continue;
    matches += hits.length;
    speaking.push({ relative: path.relative(corpusDir, file) || path.basename(file), lines, hits });
  }

  // A subset of the files that speak of the topic, in a different order each
  // time. Every file that speaks of it is still a candidate: the draw decides
  // which, not the alphabet.
  for (const entry of shuffle(speaking, random)) {
    // The room left, not the total so far: checking the total before adding a
    // file lets the last one overshoot the cap by its own size.
    if (usedFiles.length >= maxFiles) break;
    const { relative, lines, hits } = entry;
    const blocks = [];
    for (const hit of hits) {
      const start = Math.max(0, hit - contextLines);
      const end = Math.min(lines.length - 1, hit + contextLines);
      const last = blocks[blocks.length - 1];
      if (last && start <= last.end + 1) {
        for (let index = last.end + 1; index <= end; index += 1) last.lines.push(lines[index]);
        last.end = end;
        continue;
      }
      blocks.push({ start, end, lines: lines.slice(start, end + 1) });
    }

    const body = blocks
      .map((block) => block.lines
        .map((line, offset) => `${relative}:${block.start + offset + 1}:${line}`)
        .join("\n"))
      .join("\n");
    const section = `${body}\n`;
    const size = Buffer.byteLength(section, "utf8");
    // A random first candidate can be larger than the whole source budget.
    // Skip it and keep looking: stopping here made a valid topic appear to
    // have no excerpts whenever the draw started with one oversized file.
    if (bytes + size > maxSourceBytes) continue;
    sections.push(section);
    bytes += size;
    usedFiles.push(relative);
  }

  return { text: sections.join("\n"), files: usedFiles, matches, bytes };
}

// ------------------------------------------------------------------- writing

export async function writeFileAtomic(target, text) {
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp-${process.pid}-${Date.now()}`;
  await fsp.writeFile(temp, text, "utf8");
  await fsp.rename(temp, target);
  return target;
}

// ------------------------------------------------------------- learnteaching

export function runLearnPipeline({ sourcePath, topic, cwd = process.cwd(), cardDepth = DEFAULT_CARD_DEPTH, timeoutMs = LEARN_PIPELINE_TIMEOUT_MS }) {
  const runner = path.join(cwd, "command", "learn_from_filename_pipeline.mjs");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [runner, sourcePath, topic], {
      cwd,
      env: { ...process.env, PYA_RADIO_CARD_DEPTH: cardDepth },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("yiniana lyrics chain: learn pipeline timed out"));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`yiniana lyrics chain: learn pipeline failed (${code}): ${stderr.trim()}`));
        return;
      }
      resolve({ card: stdout.trim(), stderr });
    });
  });
}

export function readCardFromResult(stdout) {
  const text = String(stdout ?? "");
  const match = /FINAL_RESULT_FILE:\s*(\S+)/u.exec(text);
  if (!match) return text.trim();
  return fs.readFileSync(match[1], "utf8").trim();
}

// ---------------------------------------------------------------- song check

// The hymn manuscript writes the yiniana reference arrangement: three verses,
// three choruses, a bridge and a closing outro, in this fixed order. The
// second chorus repeats the first verbatim and the third chorus keeps the
// first three lines and turns only the last one, so the sheet must carry
// exactly eight sections. Section tags use the reference vocabulary
// ([Verse], [Chorus], [Bridge], [Outro]) and each tag opens its own line.
export const SONG_SECTION_ORDER = [
  "verse",
  "verse",
  "chorus",
  "verse",
  "chorus",
  "bridge",
  "chorus",
  "outro"
];

export const NIGHT_SONG_SECTION_ORDER = ["verse", "verse", "chorus", "bridge", "chorus", "outro"];

export function parseSongSections(text) {
  const tags = [];
  for (const match of String(text ?? "").matchAll(/^\s*\[([^\]]+)\]/gmu)) {
    const inside = String(match[1] ?? "").trim();
    const name = inside.split("-", 1)[0].replace(/\s+\d+$/u, "").toLowerCase();
    if (name) tags.push(name);
  }
  return tags;
}

function parseSongParts(text) {
  const parts = [];
  let current = null;
  for (const raw of String(text ?? "").split(/\r?\n/u)) {
    const line = raw.trim();
    const tag = line.match(/^\[([^\]]+)\]$/u);
    if (tag) {
      const rawTag = String(tag[1] ?? "").trim();
      current = {
        rawTag,
        tag: rawTag.split("-", 1)[0].replace(/\s+\d+$/u, "").toLowerCase(),
        lines: []
      };
      parts.push(current);
      continue;
    }
    if (line && current) current.lines.push(line);
  }
  return parts;
}

function countSongWords(text) {
  return String(text ?? "")
    .split(/\r?\n/u)
    .filter((line) => !/^\s*\[[^\]]+\]\s*$/u.test(line))
    .join(" ")
    .match(/[A-Za-z']+/gu)?.length ?? 0;
}

export function verifySongStructure(text, { profile = "day", minWords = 190, maxWords = 220 } = {}) {
  const night = String(profile ?? "day").trim().toLowerCase() === "night";
  const expectedOrder = night ? NIGHT_SONG_SECTION_ORDER : SONG_SECTION_ORDER;
  const tags = parseSongSections(text);
  const count = (name) => tags.filter((tag) => tag === name).length;
  const required = new Map();
  for (const tag of expectedOrder) required.set(tag, (required.get(tag) ?? 0) + 1);
  const missing = [];
  for (const [tag, needed] of required) {
    if (count(tag) < needed) missing.push(tag);
  }
  const ordered =
    tags.length === expectedOrder.length &&
    expectedOrder.every((tag, index) => tags[index] === tag);
  const parts = parseSongParts(text);
  const choruses = parts.filter((part) => part.tag === "chorus");
  const nightChorusValid = !night || (
    choruses.length === 2 &&
    choruses[0].lines.length === 4 &&
    choruses[1].lines.length === 4 &&
    choruses[0].lines[0] === choruses[1].lines[0] &&
    choruses[0].lines[1] === choruses[1].lines[1] &&
    choruses[0].lines[2] === choruses[1].lines[2] &&
    choruses[0].lines[3] !== choruses[1].lines[3]
  );
  const words = countSongWords(text);
  const wordCountValid = !night || (words >= minWords && words <= maxWords);
  const tagLinesValid = !night || parts.length === tags.length;
  const nightTagVocabularyValid = !night || (
    parts.length === tags.length &&
    parts.every((part) => ["Verse", "Chorus", "Bridge", "Outro"].includes(part.rawTag))
  );
  const wordsIn = (lines) => lines.join(" ").match(/[A-Za-z']+/gu)?.length ?? 0;
  const nightSectionsValid = !night || (
    parts.length === NIGHT_SONG_SECTION_ORDER.length &&
    parts.every((part, index) => {
      const lineCount = part.lines.length;
      const sectionWords = wordsIn(part.lines);
      if (part.tag === "verse") return lineCount === 6 && sectionWords >= 36 && sectionWords <= 42 &&
        part.lines.every((line) => {
          const lineWords = line.match(/[A-Za-z']+/gu)?.length ?? 0;
          return lineWords >= 5 && lineWords <= 7;
        });
      if (part.tag === "chorus") {
        if (lineCount !== 4 || wordsIn([part.lines[0]]) !== 6) return false;
        if (index === 2) {
          return sectionWords >= 36 && sectionWords <= 42 && part.lines.slice(1).every((line) => {
            const lineWords = wordsIn([line]);
            return lineWords >= 9 && lineWords <= 11;
          });
        }
        return sectionWords >= 33 && sectionWords <= 39 &&
          part.lines[1] && wordsIn([part.lines[1]]) >= 9 && wordsIn([part.lines[1]]) <= 11 &&
          part.lines[2] && wordsIn([part.lines[2]]) >= 9 && wordsIn([part.lines[2]]) <= 11 &&
          wordsIn([part.lines[3]]) === 9;
      }
      if (part.tag === "bridge") return lineCount === 4 && sectionWords >= 30 && sectionWords <= 34 &&
        part.lines.every((line) => {
          const lineWords = wordsIn([line]);
          return lineWords >= 6 && lineWords <= 9;
        });
      if (part.tag === "outro") return lineCount === 3 && sectionWords >= 16 && sectionWords <= 20 &&
        part.lines.every((line) => {
          const lineWords = wordsIn([line]);
          return lineWords >= 5 && lineWords <= 7;
        });
      return false;
    }) &&
    choruses.length === 2 &&
    wordsIn([choruses[0].lines[0]]) === 6 &&
    wordsIn([choruses[1].lines[3]]) === 9 &&
    wordsIn(choruses[1].lines) === wordsIn(choruses[0].lines.slice(0, 3)) + wordsIn([choruses[1].lines[3]])
  );
  return {
    ok: missing.length === 0 && ordered && nightChorusValid && wordCountValid && tagLinesValid && nightTagVocabularyValid && nightSectionsValid,
    missing,
    ordered,
    tags,
    words,
    wordCountValid,
    nightChorusValid,
    tagLinesValid,
    nightTagVocabularyValid,
    nightSectionsValid
  };
}

// -------------------------------------------------------------------- driver

export async function runLyricsChain({
  topic,
  radioDir,
  corpusDir = DEFAULT_CORPUS_DIR,
  runLearn = runLearnPipeline,
  cardDepth = DEFAULT_CARD_DEPTH,
  cwd = process.cwd(),
  // A rebuild researches the topic again and learns it again. The card on disk
  // describes what the last research found, so a rebuild does not keep it.
  fresh = false,
  // Whose reading this is. Each song gathers its own source, learns its own
  // card and writes its own words; a channel is the scope that keeps those
  // apart, so the night voice's peace song cannot reuse the day voice's.
  scope = "",
  random = Math.random
} = {}) {
  const sourcePath = buildSourcePath(radioDir, topic, scope);
  const teachingPath = buildTeachingPath(radioDir, topic, scope);

  const excerpts = await collectTopicExcerpts({ corpusDir, topic, random });
  if (!excerpts.text.trim()) {
    throw new Error(`yiniana lyrics chain: no channeling excerpts for "${topic}"`);
  }
  await writeFileAtomic(sourcePath, excerpts.text);

  // A card the radio already has is kept when it is the card the radio wants.
  // The card is the slow part of the chain, so a card that already fits is
  // never written twice. A rebuild is the one caller that wants the slow part
  // run: it researched a different subset, and the card must describe that.
  const kept = fresh ? "" : await readCardIfItMatches(teachingPath, cardDepth);
  if (kept) {
    return {
      topic,
      scope,
      sourcePath,
      teachingPath,
      files: excerpts.files,
      matches: excerpts.matches,
      bytes: excerpts.bytes,
      cardDepth,
      card: kept,
      reused: true
    };
  }

  const learned = await runLearn({ sourcePath, topic, cwd, cardDepth });
  const card = readCardFromResult(learned.card);
  const defect = validateLearnCard(card, headingsForDepth(cardDepth));
  if (defect) throw new Error(`yiniana lyrics chain: ${defect}`);
  await writeFileAtomic(teachingPath, card);

  return {
    topic,
    scope,
    sourcePath,
    teachingPath,
    files: excerpts.files,
    matches: excerpts.matches,
    bytes: excerpts.bytes,
    cardDepth,
    card,
    reused: false
  };
}

/**
 * The card the radio already has for a topic, when it is the card the radio
 * wants. A card of another depth is not kept: the radio wants its own shape.
 */
export async function readCardIfItMatches(teachingPath, cardDepth = DEFAULT_CARD_DEPTH) {
  let text = "";
  try {
    text = await fsp.readFile(teachingPath, "utf8");
  } catch {
    return "";
  }
  if (!cardMatchesDepth(text, cardDepth)) return "";
  if (validateLearnCard(text, headingsForDepth(cardDepth))) return "";
  return text.trim();
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args[0] === "--verify-song") {
    let profile = "day";
    let maxWords = 220;
    for (let index = 2; index < args.length; index += 1) {
      if (args[index] === "--profile") { profile = String(args[index + 1] ?? "day").trim().toLowerCase(); index += 1; continue; }
      if (args[index] === "--max-words") { maxWords = Number(args[index + 1] ?? 220); index += 1; }
    }
    return { mode: "verify-song", songPath: args[1] ?? "", profile, maxWords };
  }
  // --fresh researches the topic again and learns it again, which is what a
  // rebuild wants: the words should come from a different reading this time.
  // --scope names whose reading it is, so each channel's song of a lane gets
  // its own source, its own card and its own words.
  let fresh = false;
  let scope = "";
  const rest = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--fresh") { fresh = true; continue; }
    if (arg === "--scope") { scope = String(args[index + 1] ?? "").trim(); index += 1; continue; }
    rest.push(arg);
  }
  return { mode: "chain", topic: rest[0] ?? "", radioDir: rest[1] ?? "", fresh, scope };
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.mode === "verify-song") {
    if (!args.songPath) throw new Error("yiniana lyrics chain: --verify-song needs a path");
    const text = await fsp.readFile(args.songPath, "utf8");
    const verdict = verifySongStructure(text, { profile: args.profile, maxWords: args.maxWords });
    if (!verdict.ok) {
      const missing = verdict.missing.length ? `missing sections ${verdict.missing.join(", ")}` : "";
      const order = verdict.ordered
        ? ""
        : `section order is ${verdict.tags.join(", ")} but the ${args.profile === "night" ? "night" : "yiniana reference"} needs ${(args.profile === "night" ? NIGHT_SONG_SECTION_ORDER : SONG_SECTION_ORDER).join(", ")}`;
      const wordCount = args.profile === "night" && !verdict.wordCountValid
        ? `night song has ${verdict.words} words; expected 190-${args.maxWords}`
        : "";
      const refrain = args.profile === "night" && !verdict.nightChorusValid
        ? "the closing chorus must keep the first three lines and turn the fourth"
        : "";
      const tags = args.profile === "night" && !verdict.tagLinesValid
        ? "section tags must be on their own lines"
        : "";
      const vocabulary = args.profile === "night" && !verdict.nightTagVocabularyValid
        ? "night section tags must be exactly [Verse], [Chorus], [Bridge], or [Outro]"
        : "";
      const sections = args.profile === "night" && !verdict.nightSectionsValid
        ? "night sections do not meet their line and word targets"
        : "";
      throw new Error(`yiniana lyrics chain: song ${[missing, order, wordCount, refrain, tags, vocabulary, sections].filter(Boolean).join("; ")}`);
    }
    process.stdout.write(`${args.songPath}\n`);
    return;
  }

  if (!args.topic) {
    throw new Error("yiniana lyrics chain: usage: node command/yiniana_lyrics_chain.mjs <topic> [radioDir]");
  }
  const radioDir = path.resolve(args.radioDir || path.join(process.cwd(), "radio"));
  const corpusDir = process.env.RADIO_CORPUS_DIR || DEFAULT_CORPUS_DIR;
  await loadDefaultConfig({ cwd: process.cwd(), interpretFn: interpret });
  const cardDepth = resolveConfigText("radio card depth") || DEFAULT_CARD_DEPTH;
  const result = await runLyricsChain({ topic: args.topic, radioDir, corpusDir, cardDepth, fresh: args.fresh, scope: args.scope });
  process.stdout.write(`${result.teachingPath}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error?.message ?? String(error)}\n`);
    process.exit(1);
  });
}
