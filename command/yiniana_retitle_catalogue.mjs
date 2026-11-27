#!/usr/bin/env node
// Give every song a title of its own.
//
// A title belongs to a song's words. Two songs that sing the same words are one
// song — another voice, another pace — and keep the shared title. Two songs
// that sing different words must not share a title, and after a while of naming
// songs from their lane a catalogue can hold a title over several different
// songs.
//
// This walks the catalogue, finds each title held by songs that do not agree on
// their words, keeps it for the largest group of them, and names the rest
// again from their own words. Nothing is re-rendered: the audio is untouched,
// only the name beside the sheet and the title frame in the file.
//
// Usage:
//   node world/house/radio/command/yiniana_retitle_catalogue.mjs [--dry-run]

import fs from "node:fs/promises";
import path from "node:path";

import {
  SAME_SONG_OVERLAP,
  catalogueLyrics,
  catalogueTitles,
  lyricsOverlap,
  titleFingerprint
} from "../program/library/lyrics_identity.mjs";
import { nameSong, songNamePath } from "./yiniana_producer.mjs";
import { fileDay, readSongTags, songTags, stampSong } from "../program/library/tags.mjs";
import { parseTrackName } from "../program/library/catalogue.mjs";
import { wordPathsFor } from "../program/library/ticker.mjs";
import { PYASH_ROOT } from "../program/library/roots.mjs";

const DEFAULT_CATALOGUE = "/home/htaf/pyac/pyash/radio/audio";

/** Group a title's songs into clusters that share their words. */
export function clusterByWords(list = [], wordsBy = new Map()) {
  const clusters = [];
  for (const entry of list) {
    const lyrics = wordsBy.get(`${entry.folder}/${entry.filename}`)?.lyrics ?? "";
    let placed = false;
    for (const cluster of clusters) {
      // A song whose words are not known cannot be shown to differ, so it
      // belongs with the songs that do have words rather than claiming a
      // cluster of its own: `az-god-remembers` is an instrumental, and it must
      // not take "God Remembers All" away from the hymn that sings it.
      const anchor = cluster.find((item) => item.lyrics)?.lyrics ?? "";
      if (!lyrics || !anchor || lyricsOverlap(lyrics, anchor) >= SAME_SONG_OVERLAP) {
        cluster.push({ entry, lyrics });
        placed = true;
        break;
      }
    }
    if (!placed) clusters.push([{ entry, lyrics }]);
  }
  // The biggest cluster keeps the title: it is the song the title was written
  // for, and the others borrowed it.
  clusters.sort((left, right) => right.length - left.length);
  return clusters;
}

/**
 * The songs that must be renamed: every cluster of a shared title except the
 * one that keeps it.
 *
 * When clusters are the same size — usually one song against one song — the
 * title belongs to the song that was made first. A title is written for a song,
 * and a later song that carries it took it from the earlier one; on this
 * catalogue that is exactly what happened, because a Christian song was stamped
 * with the day song's name before names were kept per voice.
 */
export function planRetitle({ titles = [], songs = [] } = {}) {
  const wordsBy = new Map(songs.map((song) => [`${song.folder}/${song.filename}`, song]));
  const groups = new Map();
  for (const title of titles) {
    if (!groups.has(title.key)) groups.set(title.key, []);
    groups.get(title.key).push(title);
  }
  const plan = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const clusters = clusterByWords(list, wordsBy);
    // The biggest group keeps the title; when two groups are the same size, the
    // one made first keeps it. The day a song was stamped is the house's own
    // order; the file's age only decides between songs stamped the same day,
    // and the name is the last word so the choice is stable between runs.
    const oldest = (cluster) => Math.min(...cluster.map(({ entry }) => {
      const stamped = Number(entry.madeAt);
      if (Number.isFinite(stamped)) return stamped;
      const file = Number(entry.fileAt);
      return Number.isFinite(file) ? file : Infinity;
    }));
    const byName = (cluster) => String(cluster[0]?.entry?.filename ?? "");
    clusters.sort((left, right) => (right.length - left.length)
      || (oldest(left) - oldest(right))
      || byName(left).localeCompare(byName(right)));
    for (const cluster of clusters.slice(1)) {
      for (const { entry } of cluster) {
        plan.push({
          folder: entry.folder,
          filename: entry.filename,
          title: entry.title,
          key,
          reason: "its words differ from the song that owns this title"
        });
      }
    }
  }
  return plan;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const catalogue = process.env.PYA_RADIO_CATALOGUE || DEFAULT_CATALOGUE;
  const radio = path.dirname(path.resolve(catalogue));

  const titles = await catalogueTitles({ catalogueDirectory: catalogue });
  const songs = await catalogueLyrics({ catalogueDirectory: catalogue });
  const plan = planRetitle({ titles, songs });

  process.stdout.write(`retitle: ${plan.length} song(s) need a title of their own\n`);
  if (!plan.length) return;

  const done = [];
  for (const item of plan) {
    const { engine, topic } = parseTrackName(item.filename);
    const isDefault = item.folder === "day";
    const namePath = songNamePath(radio, topic, isDefault ? "" : engine);
    // A song's sheet is named for its voice, and the day programme's songs are
    // the lane's own sheet: the same rule the producer and the ticker use.
    const sheetPath = wordPathsFor({
      lyricsDirectory: path.join(radio, "lyrics"),
      engine,
      topic,
      own: !isDefault
    }).sheetPath;
    try {
      await fs.access(sheetPath);
    } catch {
      process.stdout.write(`  skip ${item.folder}/${item.filename}: no sheet to name it from\n`);
      continue;
    }
    if (dryRun) {
      process.stdout.write(`  would rename ${item.folder}/${item.filename} (was "${item.title}")\n`);
      continue;
    }
    try {
      // The naming ceremony is named from the pyash root, which is the
      // checkout this house is a checkout inside.
      await nameSong({ repoRoot: PYASH_ROOT, sheetPath, namePath });
      const name = (await fs.readFile(namePath, "utf8")).trim();
      if (!name) {
        process.stdout.write(`  skip ${item.folder}/${item.filename}: the house gave no name\n`);
        continue;
      }
      // The name is written into the file too, so a player shows it.
      const filePath = path.join(catalogue, item.folder, item.filename);
      const current = await readSongTags({ filePath });
      const tags = songTags({
        filename: item.filename,
        title: name,
        date: current.date || await fileDay(filePath),
        lane: topic
      });
      await stampSong({ targetPath: filePath, tags, force: true });
      done.push({ ...item, name });
      process.stdout.write(`  ${item.folder}/${item.filename}: "${item.title}" -> "${name}"\n`);
    } catch (error) {
      process.stdout.write(`  failed ${item.folder}/${item.filename}: ${error?.message ?? error}\n`);
    }
  }
  process.stdout.write(`retitle: renamed ${done.length} song(s)\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
}
