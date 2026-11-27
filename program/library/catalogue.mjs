import fs from "node:fs/promises";
import path from "node:path";

import { measureMp3Buffer } from "./mp3.mjs";
import { downloadUrlFor, listenUrlFor } from "./download.mjs";
import { readId3Title } from "./id3.mjs";
import { inContract } from "./rotation.mjs";

// The rendered catalogue follows the house folder contract
// `radio/audio/<engine>-<topic>.mp3`. The engine prefix is known, so the
// topic can be read off the name without guessing where the engine ends.
// "az" is Andrii Zvorygin, the house's own voice, for the songs the house
// made before the radio. "night" is the voice of the night channel, and
// "christian" the voice of the Christian programme.
const ENGINE_PREFIXES = ["ace-step", "yue2", "az", "night", "christian"];

function titleCase(text) {
  return String(text ?? "")
    .split(/\s+/u)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Split a catalogue file name into its engine, its topic and a display title.
 * A name that carries no known engine prefix is all topic.
 */
export function parseTrackName(filename) {
  const stem = String(filename ?? "").replace(/\.mp3$/iu, "");
  const lower = stem.toLowerCase();
  let engine = "";
  for (const candidate of ENGINE_PREFIXES) {
    if (lower === candidate || lower.startsWith(`${candidate}-`)) {
      engine = candidate;
      break;
    }
  }
  const topic = engine ? stem.slice(engine.length + 1) : stem;
  return {
    engine,
    topic,
    title: titleCase(topic.split("-").filter(Boolean).join(" ")) || stem
  };
}

/**
 * The lyric sheet that belongs to a song, when the chain has written one.
 *
 * A song of the house carries its own sheet, named for the song, so two songs
 * about the same theme do not fight over one file. A song of the rotation
 * carries the sheet of its lane.
 *
 * A channel that sings in a voice of its own keeps to the sheet of that
 * voice: a song sung slow is timed by its own hearing, and never by the
 * hearing of the lane it was made for.
 */
export async function findLyricSheet(lyricsDirectory, topic, engine = "", { own = false } = {}) {
  const directory = String(lyricsDirectory ?? "").trim();
  const name = String(topic ?? "").trim();
  if (!directory || !name) return "";
  const prefix = String(engine ?? "").trim();
  const candidates = [];
  if (prefix) candidates.push(path.join(directory, `song-${prefix}-${name}.txt`));
  if (!own) candidates.push(path.join(directory, `song-${name}.txt`));
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try the next one
    }
  }
  return "";
}

/**
 * Read the catalogue directory and describe every playable track. Files that
 * are not audio, and files whose frames cannot be read, are left out: the
 * station plays what it can play.
 *
 * The catalogue holds one folder per channel, and the folder IS the programme:
 * `radio/audio/night/` is every song the night channel plays, and a song is in
 * the night programme because it is in that folder. The engine prefix is still
 * read off the name, so a song keeps its voice when it moves between channels.
 *
 * A file that lies directly in the catalogue root is read too, so a catalogue
 * that has not been sorted into folders still plays.
 *
 * When a contract is given, only the songs of the rotation are read. An
 * experiment that shares the catalogue folder is kept on disk and stays out
 * of the programme.
 */
export async function scanCatalogue({ directory, lyricsDirectory = "", contract = null, own = false, folder = "" } = {}) {
  const root = String(directory ?? "").trim();
  if (!root) return [];
  // A named folder is one channel's programme: it is read alone.
  const base = folder ? path.join(root, folder) : root;
  let entries = [];
  try {
    entries = await fs.readdir(base, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp3"))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
  const tracks = [];
  for (const filename of names) {
    if (!inContract(filename, contract)) continue;
    const filePath = path.join(base, filename);
    let buffer = null;
    try {
      buffer = await fs.readFile(filePath);
    } catch {
      continue;
    }
    const media = measureMp3Buffer(buffer);
    if (!media.frames) continue;
    const { engine, topic, title: laneTitle } = parseTrackName(filename);
    // A song that carries its own title is named by that title. A song that
    // carries none is named by the lane it was made for.
    const title = readId3Title(buffer) || laneTitle;
    tracks.push({
      filename,
      // The path a listener's song is read from. A song in a channel folder is
      // servable by that path; the download and listen routes use it, so a
      // nested song is found without searching every folder again.
      path: filePath,
      folder: folder || "",
      engine,
      topic,
      title,
      durationSeconds: media.durationSeconds,
      dataOffset: media.dataOffset,
      frameOffsets: media.frameOffsets,
      frameSeconds: media.frameSeconds,
      bytes: media.bytes,
      sampleRate: media.sampleRate,
      channels: media.channels,
      lyricSheet: await findLyricSheet(lyricsDirectory, topic, engine, { own })
    });
  }
  return tracks;
}

/**
 * The channel folders the catalogue holds. A channel with a folder of its own
 * plays that folder; a channel without one keeps the songs that lie directly
 * in the catalogue root, which is how a station that has not been sorted yet
 * still plays.
 */
export async function channelFolders({ directory } = {}) {
  const root = String(directory ?? "").trim();
  if (!root) return { folders: [], names: [] };
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const loose = entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp3"))
      .map((entry) => entry.name);
    return { folders: folders.filter((name) => !name.startsWith(".")), names: loose };
  } catch {
    return { folders: [], names: [] };
  }
}

/**
 * The catalogue as the station reports it: no paths, no offsets.
 */
// The lane of a song, as a listener reads it: the topic with its dashes spaced,
// and the small words left small. A lane is what a song pertains to, and it is
// the first thing a listener looks for in the catalogue.
const SMALL_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "to", "for", "with", "as", "at", "by", "on", "from"]);

export function laneLabel(topic) {
  const text = String(topic ?? "").replace(/[-_]+/gu, " ").trim();
  if (!text) return "";
  const words = text.split(/\s+/u);
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && index < words.length - 1 && SMALL_WORDS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

/**
 * The address of a song's page: its own name, made readable in a url.
 */
export function songSlug(track = {}) {
  const { engine, topic } = parseTrackName(track.filename ?? "");
  const clean = (text) => String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 70)
    .replace(/-+$/gu, "");
  const fromTitle = clean(track.title);
  // The name a listener remembers is the name of the page, but two songs of the
  // station can carry the same name: the day song and the night song of one lane
  // sing the same words, so they are named the same. The voice and the lane keep
  // them apart, and the listener still reads the name first.
  const fromLane = clean(`${engine} ${topic}`) || clean(topic) || "song";
  return fromTitle ? `${fromTitle}-${fromLane}` : fromLane;
}

export function publicCatalogue(tracks = []) {
  return tracks.map((track) => ({
    filename: track.filename,
    title: track.title,
    topic: track.topic,
    // The label is computed here, where the helper lives. The page is a script
    // in a browser and cannot call a module of this process, so a label the
    // page needs is one the payload carries.
    lane: laneLabel(track.topic),
    engine: track.engine,
    durationSeconds: track.durationSeconds,
    lyricSheet: track.lyricSheet ? path.basename(track.lyricSheet) : "",
    listenUrl: listenUrlFor(track.filename),
    downloadUrl: downloadUrlFor(track.filename),
    // The page of the song, where its words, its style and its teaching are
    // written out. A listener arrives there from a search engine or from the
    // catalogue; the address is built from the name, so it is stable.
    pageUrl: `/song/${songSlug(track)}`
  }));
}
