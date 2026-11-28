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
export const DEFAULT_DEAD_SECONDS = 8;
// How much of the last sound is kept, so a song does not stop mid-chord.
export const DEFAULT_RING_OUT_SECONDS = 2.5;
// The shortest a song may become. A cut that would leave less than this is a
// mistake in the detector, not a long tail.
export const MINIMUM_SONG_SECONDS = 60;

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
export async function clipTo(targetPath, seconds) {
  const part = `${targetPath}.part`;
  // The part file carries a `.part` suffix, which is not a container ffmpeg can
  // guess, so the format is named outright.
  const format = path.extname(targetPath).replace(/^\./u, "").toLowerCase() || "mp3";
  const before = await readSongTags({ filePath: targetPath }).catch(() => ({}));
  await run("ffmpeg", [
    "-y", "-v", "error",
    "-i", targetPath,
    "-t", String(seconds),
    "-c", "copy",
    "-map", "0:a",
    "-map_metadata", "0",
    "-id3v2_version", "3",
    "-f", format,
    part
  ]);
  await fs.rename(part, targetPath);
  // The tag is put back exactly as it was, day and all.
  if (before.title || before.date) {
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
    const vocal = await bandEnergy(file, { low: 200, high: 3500 });
    const low = await bandEnergy(file, { low: 30, high: 200 });
    const lastAlive = lastAliveSecond({ vocal, low });
    const point = trimPoint({
      durationSeconds: media.durationSeconds,
      lastAlive,
      deadSeconds,
      ringOutSeconds: ringOut
    });
    scanned += 1;
    if (!point.cut) continue;
    const rel = path.relative(root, file);
    if (dryRun) {
      process.stdout.write(`would clip ${rel}: ${media.durationSeconds}s -> ${point.keepSeconds}s (dead ${point.dead}s)\n`);
      cut += 1;
      continue;
    }
    await clipTo(file, point.keepSeconds);
    cut += 1;
    process.stdout.write(`clipped ${rel}: ${media.durationSeconds}s -> ${point.keepSeconds}s (dead ${point.dead}s)\n`);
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
