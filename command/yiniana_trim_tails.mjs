#!/usr/bin/env node
// Clip the dead tail from a song.
//
// A render is asked for the length its words need, and the model does not
// always use it: the last minute can be the band holding a chord with nobody
// singing. To a listener that is a song that will not end — a long song has a
// long silence after it.
//
// The tail is found by listening for the two things a song is made of. The
// vocal band is the part a voice lives in; the low band is the bass and the
// room. A tail is dead when neither has moved for a while at the end of the
// file. A fade that is still a chord, a held pad, a low drone with nothing over
// it — those are the cases a listener walks away from, and they are what this
// removes.
//
// This is destructive, so it is careful: it only cuts what is clearly dead,
// keeps a short ring-out after the last sound, and writes the file through a
// part file so a half-written song is never on the air.
//
// Usage:
//   node world/house/radio/command/yiniana_trim_tails.mjs [--dry-run]
//        [--tail N] [--ring-out N] [--folder day,night,christian] [--limit N]

import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

import { PYASH_ROOT, housePath } from "../program/library/roots.mjs";
import { measureMp3Buffer } from "../program/library/mp3.mjs";
import { readSongTags, stampSong } from "../program/library/tags.mjs";

const DEFAULT_CATALOGUE = "/home/htaf/pyac/pyash/radio/audio";
// How quiet the end must be, in seconds, before it counts as dead.
//
// A song is allowed to fade out: a fade is the song ending, and cutting it
// would cut the ending. The bar is set so a fade of a few seconds stays, and
// only a stretch long enough to be a section of nothing is removed.
export const DEFAULT_DEAD_SECONDS = 12;
// How much of the last sound is kept, so a song does not stop mid-chord.
export const DEFAULT_RING_OUT_SECONDS = 2.5;
// The shortest a song may become. A cut that would leave less than this is a
// mistake in the detector, not a long tail.
export const MINIMUM_SONG_SECONDS = 60;
// A head below this level is silence rather than a quiet intro. Absolute, not
// relative: an intro is music at low volume and must survive.
export const DEFAULT_SILENCE_DB = -45;

/**
 * The energy of a band, once a second.
 *
 * ffmpeg does the filtering, because it does it fast and correctly; Node only
 * sums squares, which is the whole of an RMS. Asking for the samples of one
 * band at a time keeps this exact without a spectrum library.
 */
export async function bandEnergy(file, { low = 200, high = 3500, sampleRate = 16000 } = {}) {
  const samples = await readSamples(file, sampleRate, { low, high });
  const perSecond = sampleRate;
  const seconds = [];
  for (let start = 0; start < samples.length; start += perSecond) {
    const end = Math.min(samples.length, start + perSecond);
    let sum = 0;
    for (let index = start; index < end; index += 1) {
      const value = samples[index];
      sum += value * value;
    }
    seconds.push(Math.sqrt(sum / Math.max(1, end - start)));
  }
  return seconds;
}

/** The samples of a file, mono, as a plain array, optionally filtered to a band. */
export async function readSamples(file, sampleRate = 16000, band = null) {
  const filters = band ? ["-af", `highpass=f=${band.low},lowpass=f=${band.high}`] : [];
  const chunks = [];
  await new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v", "error", "-i", file, ...filters,
      "-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "-"
    ]);
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", () => {});
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg could not read ${file} (${code})`)));
  });
  const buffer = Buffer.concat(chunks);
  return new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4));
}

/** The second after which nothing in the song is alive any more. */
export function lastAliveSecond({ vocal = [], low = [] } = {}, { aliveFraction = 0.25, lowFraction = 0.4 } = {}) {
  const median = (list) => {
    const sorted = [...list].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  const vocalFloor = median(vocal) * aliveFraction;
  const lowFloor = median(low) * lowFraction;
  let last = 0;
  for (let index = 0; index < Math.max(vocal.length, low.length); index += 1) {
    const v = vocal[index] ?? 0;
    const l = low[index] ?? 0;
    if (v > vocalFloor || l > lowFloor) last = index + 1;
  }
  return last;
}

/**
 * Where a song should end.
 *
 * A song ends at the last second that is alive, plus a ring-out so it does not
 * stop mid-chord. If that is within the dead-seconds bar of the end of the
 * file, the file is not cut at all: a song is allowed an ending.
 */
export function trimPoint({ durationSeconds = 0, lastAlive = 0, deadSeconds = DEFAULT_DEAD_SECONDS, ringOutSeconds = DEFAULT_RING_OUT_SECONDS, minimumSeconds = MINIMUM_SONG_SECONDS } = {}) {
  const duration = Number(durationSeconds) || 0;
  const dead = duration - Number(lastAlive || 0);
  if (!duration || dead < deadSeconds) return { cut: false, dead, keepSeconds: duration };
  const keep = Math.min(duration, Number(lastAlive || 0) + ringOutSeconds);
  if (keep < minimumSeconds) return { cut: false, dead, keepSeconds: duration, reason: "too short to cut" };
  return { cut: true, dead, keepSeconds: Number(keep.toFixed(2)) };
}

/**
 * Where a song should begin.
 *
 * A song's head is not the same problem as its tail. A tail can be a drone —
 * the band still holding a chord — and a listener walks away from it. A head is
 * almost always an intro: quiet, but music, and cutting it would cut the song's
 * opening. The only head worth removing is one that is actually silent, which a
 * render sometimes leaves in front of the first note.
 *
 * So this cuts silence only, measured in absolute level rather than against the
 * song's own: a quiet intro is still sound, and stays.
 */
export function headPoint({ durationSeconds = 0, silentSeconds = [], silenceDb = -45, keepSeconds = 0.5, minimumSeconds = MINIMUM_SONG_SECONDS } = {}) {
  const duration = Number(durationSeconds) || 0;
  if (!duration || !silentSeconds.length) return { cut: false, keepFrom: 0, silent: 0 };
  let silent = 0;
  for (const level of silentSeconds) {
    if (Number(level) >= silenceDb) break;
    silent += 1;
  }
  // A fraction of a second at the front is the player, not the song.
  if (silent < 2) return { cut: false, keepFrom: 0, silent };
  const from = Math.max(0, silent - Number(keepSeconds || 0));
  // A cut that would leave almost nothing is a mistake in the detector.
  if (duration - from < minimumSeconds) return { cut: false, keepFrom: 0, silent, reason: "too short to cut" };
  return { cut: true, keepFrom: Number(from.toFixed(2)), silent };
}

function run(command, args, { cwd = process.cwd() } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`${command} exited ${code}: ${stderr.slice(-400)}`)));
  });
}

/**
 * Write a song that ends at `seconds`, keeping its tags.
 *
 * ffmpeg copies the tag through, but it also rewrites the day frame into a year
 * frame on the way — and a song's day is what orders it against other songs
 * that share its title. So the tag is read before the cut and written back
 * afterwards, and the audio is only ever shortened.
 */
export async function silentHeadSeconds(file, { sampleRate = 16000 } = {}) {
  const samples = await readSamples(file, sampleRate);
  const perSecond = sampleRate;
  const out = [];
  for (let start = 0; start < samples.length; start += perSecond) {
    const end = Math.min(samples.length, start + perSecond);
    let sum = 0;
    for (let index = start; index < end; index += 1) {
      const value = samples[index];
      sum += value * value;
    }
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    out.push(20 * Math.log10(Math.max(rms, 1e-9)));
  }
  return out;
}

/** Write a song between `startSeconds` and `keepSeconds`, keeping its tags. */
export async function clipSong({ targetPath, startSeconds = 0, keepSeconds = 0 } = {}) {
  const part = `${targetPath}.part`;
  const format = path.extname(targetPath).replace(/^\./u, "").toLowerCase() || "mp3";
  const before = await readSongTags({ filePath: targetPath }).catch(() => ({}));
  const args = ["-y", "-v", "error"];
  // Seeking before the input is fast and lands on a frame; trimming after it is
  // exact but decodes from the front.
  if (startSeconds > 0) args.push("-ss", String(startSeconds));
  args.push("-i", targetPath);
  if (keepSeconds > 0) args.push("-t", String(Math.max(0, keepSeconds - startSeconds)));
  // The audio is copied; the tag is written back by hand below. ffmpeg's own
  // metadata mapping silently drops the comment frame and rewrites the day
  // frame into a year, so it is not asked to carry the tag at all.
  args.push("-c", "copy", "-map", "0:a", "-id3v2_version", "3", "-f", format, part);
  await run("ffmpeg", args);
  await fs.rename(part, targetPath);
  if (before.title || before.date || before.comment || before.genre) {
    await stampSong({
      targetPath,
      tags: {
        title: before.title ?? "",
        artist: before.artist ?? "",
        album: before.album ?? "",
        date: before.date ?? "",
        genre: before.genre ?? "",
        comment: before.comment ?? ""
      },
      force: true
    });
  }
}

/** Write a song that ends at `seconds`, keeping its tags. */
export async function clipTo(targetPath, seconds) {
  return clipSong({ targetPath, startSeconds: 0, keepSeconds: seconds });
}

/**
 * Look at one song's two ends and clip whatever has stopped being music.
 *
 * This is the one call a caller needs: it measures the tail for a drone and the
 * head for silence, decides, and clips once. It is used both by the catalogue
 * command below and by the producer, so a song that has just been rendered is
 * trimmed before it is ever heard or published — the transcript is then taken
 * from the audio a listener will actually get.
 */
export async function trimSong({
  targetPath,
  durationSeconds = 0,
  deadSeconds = DEFAULT_DEAD_SECONDS,
  ringOutSeconds = DEFAULT_RING_OUT_SECONDS,
  silenceDb = DEFAULT_SILENCE_DB,
  // Measure and decide, but leave the file alone.
  dryRun = false
} = {}) {
  const media = durationSeconds ? { durationSeconds } : measureMp3Buffer(await fs.readFile(targetPath));
  const duration = Number(media.durationSeconds ?? durationSeconds) || 0;
  const vocal = await bandEnergy(targetPath, { low: 200, high: 3500 });
  const low = await bandEnergy(targetPath, { low: 30, high: 200 });
  const tail = trimPoint({
    durationSeconds: duration,
    lastAlive: lastAliveSecond({ vocal, low }),
    deadSeconds,
    ringOutSeconds
  });
  const head = headPoint({
    durationSeconds: duration,
    silentSeconds: await silentHeadSeconds(targetPath),
    silenceDb
  });
  if (!tail.cut && !head.cut) {
    return { cut: false, durationBefore: duration, durationAfter: duration, head, tail };
  }
  const start = head.cut ? head.keepFrom : 0;
  const end = tail.cut ? tail.keepSeconds : duration;
  if (dryRun) {
    return {
      cut: true,
      dryRun: true,
      durationBefore: duration,
      durationAfter: Number((end - start).toFixed(2)),
      start,
      end,
      head,
      tail
    };
  }
  await clipSong({ targetPath, startSeconds: start, keepSeconds: end });
  const after = measureMp3Buffer(await fs.readFile(targetPath));
  return {
    cut: true,
    durationBefore: duration,
    durationAfter: Number(after.durationSeconds) || end - start,
    start,
    end,
    head,
    tail
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const value = (name, fallback) => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : fallback;
  };
  const catalogue = process.env.PYA_RADIO_CATALOGUE || DEFAULT_CATALOGUE;
  const deadSeconds = Number(value("--tail", DEFAULT_DEAD_SECONDS));
  const ringOut = Number(value("--ring-out", DEFAULT_RING_OUT_SECONDS));
  const silenceDb = Number(value("--silence-db", DEFAULT_SILENCE_DB));
  const folders = String(value("--folder", "")).split(",").map((entry) => entry.trim()).filter(Boolean);
  const limit = Number(value("--limit", 0));

  const root = path.resolve(catalogue);
  const names = [];
  for (const folder of await fs.readdir(root, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    if (folders.length && !folders.includes(folder.name)) continue;
    for (const name of await fs.readdir(path.join(root, folder.name))) {
      if (name.toLowerCase().endsWith(".mp3")) names.push(path.join(root, folder.name, name));
    }
  }

  let cut = 0;
  let scanned = 0;
  for (const file of names.sort()) {
    if (limit && cut >= limit) break;
    const buffer = await fs.readFile(file);
    const media = measureMp3Buffer(buffer);
    if (!media.frames) continue;
    scanned += 1;
    const result = await trimSong({
      targetPath: file,
      durationSeconds: media.durationSeconds,
      deadSeconds,
      ringOutSeconds: ringOut,
      silenceDb,
      dryRun
    });
    if (!result.cut) continue;
    const tail = result.tail;
    const head = result.head;
    const rel = path.relative(root, file);
    const end = tail.cut ? tail.keepSeconds : media.durationSeconds;
    const start = head.cut ? head.keepFrom : 0;
    const summary = [
      tail.cut ? `dead tail ${tail.dead}s` : "",
      head.cut ? `silent head ${head.silent}s` : ""
    ].filter(Boolean).join(", ");
    if (dryRun) {
      process.stdout.write(`would clip ${rel}: ${media.durationSeconds}s -> ${start}-${end}s (${summary})\n`);
      cut += 1;
      continue;
    }
    cut += 1;
    process.stdout.write(`clipped ${rel}: ${media.durationSeconds}s -> ${start}-${end}s (${summary})\n`);
  }
  process.stdout.write(`trim: scanned ${scanned}, ${dryRun ? "would clip" : "clipped"} ${cut}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
}

void PYASH_ROOT;
void housePath;
