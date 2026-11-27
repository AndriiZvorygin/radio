// The identity of a song's words.
//
// A song is its words. Two songs with the same words are one song sung twice,
// and a radio that plays the same words under two titles is not a radio with
// two songs in it. The catalogue is meant to grow by adding songs, so the same
// words must not arrive twice.
//
// The words are compared by what a listener hears, not by how they are
// laid out: the section marks are stripped, case and punctuation are dropped,
// and the words are joined into one line. That way a sheet that only differs in
// its blank lines or its [Chorus] spelling is still the same sheet, which is
// exactly the case that produced duplicates before.
//
// This module answers one question — do these words already exist in the
// catalogue — and the producer asks it before it spends a render.

import fs from "node:fs/promises";
import path from "node:path";

import { readId3Tags } from "./id3.mjs";
import { parseTrackName } from "./catalogue.mjs";

/**
 * The spoken identity of a set of lyrics: what a listener would hear, with the
 * layout removed.
 */
export function lyricsFingerprint(text) {
  return String(text ?? "")
    .toLowerCase()
    // The section marks are directions to a singer, not words in the song.
    .replace(/\[[^\]]*\]/gu, " ")
    // Everything that is not a letter or a space is punctuation or a digit; a
    // song's identity is its words.
    .replace(/[^a-z ]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * How many words two sets of lyrics have in common, as a fraction of the
 * shorter one. A sheet rewritten from the same reading of a teaching keeps most
 * of its lines, and that is the same song with a fresh coat of paint.
 */
export function lyricsOverlap(left, right) {
  const words = (value) => lyricsFingerprint(value).split(" ").filter(Boolean);
  const a = words(left);
  const b = words(right);
  if (!a.length || !b.length) return 0;
  const counts = new Map();
  for (const word of a) counts.set(word, (counts.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of b) {
    const left = counts.get(word) ?? 0;
    if (!left) continue;
    common += 1;
    counts.set(word, left - 1);
  }
  return common / Math.min(a.length, b.length);
}

/** How close two sheets must be to count as one song. */
export const SAME_SONG_OVERLAP = 0.85;

/**
 * The lyrics a song wrote, read back out of the song's own file. The renderer
 * keeps the whole prompt graph in a tag, so a song that has been rendered says
 * what it sang even when its sheet has moved.
 */
export function lyricsFromBuffer(buffer) {
  const prompt = readId3Tags(buffer).prompt ?? "";
  if (!prompt) return "";
  let graph;
  try {
    graph = JSON.parse(prompt);
  } catch {
    return "";
  }
  for (const entry of Object.values(graph ?? {})) {
    const inputs = entry?.inputs;
    if (!inputs || typeof inputs !== "object") continue;
    if (inputs.instrumental === true) continue;
    const lyrics = inputs.lyrics;
    if (typeof lyrics !== "string") continue;
    const words = lyrics.trim();
    if (!words || /^\[Instrumental\]$/iu.test(words)) continue;
    return words;
  }
  return "";
}

/**
 * Every song already in the catalogue, with the words it sings.
 *
 * A song's words are read from its own tag first, because that copy always
 * travels with the audio. A song made before the renderer kept the prompt there
 * — an import, or an older render — has no words in its tag, so its sheet is
 * read instead: the sheet is where the house wrote the words, and it is the
 * same words. Only a song with neither is a song whose words are unknown.
 */
export async function catalogueLyrics({ catalogueDirectory, lyricsDirectory = "" } = {}) {
  const root = String(catalogueDirectory ?? "").trim();
  const lyrics = String(lyricsDirectory ?? "").trim()
    || (root ? path.join(path.dirname(root), "lyrics") : "");
  const songs = [];
  if (!root) return songs;
  let folders = [];
  try {
    folders = (await fs.readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return songs;
  }
  const sheetText = async (filename) => {
    if (!lyrics) return "";
    const { engine, topic } = parseTrackName(filename);
    for (const name of [`song-${engine}-${topic}.txt`, `song-${topic}.txt`]) {
      try {
        return await fs.readFile(path.join(lyrics, name), "utf8");
      } catch {
        // try the next one
      }
    }
    return "";
  };
  for (const folder of folders) {
    const directory = path.join(root, folder);
    let names = [];
    try {
      names = (await fs.readdir(directory)).filter((name) => name.toLowerCase().endsWith(".mp3"));
    } catch {
      continue;
    }
    for (const name of names) {
      const filePath = path.join(directory, name);
      let buffer;
      try {
        buffer = await fs.readFile(filePath);
      } catch {
        continue;
      }
      const fromTag = lyricsFromBuffer(buffer);
      const words = fromTag || await sheetText(name);
      if (!words) continue;
      songs.push({
        filename: name,
        folder,
        filePath,
        lyrics: words,
        from: fromTag ? "tag" : "sheet",
        fingerprint: lyricsFingerprint(words)
      });
    }
  }
  return songs;
}

/**
 * The title a song carries, as an identity: the words a listener would read,
 * with the case and the punctuation removed so "Hold the Center, Steady!" and
 * "hold the center steady" are the same title.
 */
export function titleFingerprint(title) {
  return String(title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Every title already on the air, with the song that carries it.
 *
 * A title is a promise to a listener: it says this is a song you have not
 * heard. Two songs with one title break that promise even when their words
 * differ, so a new song may not take a title another song already has.
 */
export async function catalogueTitles({ catalogueDirectory } = {}) {
  const root = String(catalogueDirectory ?? "").trim();
  const titles = [];
  if (!root) return titles;
  let folders = [];
  try {
    folders = (await fs.readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return titles;
  }
  for (const folder of folders) {
    const directory = path.join(root, folder);
    let names = [];
    try {
      names = (await fs.readdir(directory)).filter((name) => name.toLowerCase().endsWith(".mp3"));
    } catch {
      continue;
    }
    for (const name of names) {
      const filePath = path.join(directory, name);
      let buffer;
      try {
        buffer = await fs.readFile(filePath);
      } catch {
        continue;
      }
      const tags = readId3Tags(buffer);
      const title = tags.title ?? "";
      const key = titleFingerprint(title);
      if (!key) continue;
      // When a title is held by two songs, the one made first owns it: a title
      // is written for a song, and a later song carrying it took it from the
      // earlier one. The day a song was stamped is the house's own order, so it
      // is compared before the file's age, which only decides between songs
      // stamped on the same day.
      const stamped = String(tags.date ?? "").trim();
      const stampedMs = stamped ? Date.parse(stamped) : Number.NaN;
      let fileMs = Number.NaN;
      try {
        fileMs = (await fs.stat(filePath)).mtimeMs;
      } catch {
        fileMs = Number.NaN;
      }
      titles.push({
        filename: name,
        folder,
        title: String(title).trim(),
        key,
        madeAt: Number.isFinite(stampedMs) ? stampedMs : Number.NaN,
        fileAt: Number.isFinite(fileMs) ? fileMs : Number.NaN
      });
    }
  }
  return titles;
}

/**
 * The title a song shows, qualified by the voice that sings it.
 *
 * The same words are one song, and one song keeps one title. But the same words
 * can be sung in more than one voice — the day programme's electronic reading
 * and the night programme's hymn are the same song, and a listener choosing
 * between them needs to know which is which. The qualifier names the voice the
 * song is sung in, so the title says "this song, in this voice" rather than two
 * songs wearing one name.
 *
 * The day programme is the station itself: it is the reading a listener gets
 * without asking, so its songs carry no qualifier and the other voices say
 * theirs. A folder outside the channels — an engine of its own, like `yue2` —
 * has no voice name to give, so it is left bare too.
 */
export function voiceQualifier(folder, channelNames = [], { defaultChannel = "" } = {}) {
  const name = String(folder ?? "").trim();
  if (!name) return "";
  if (name === String(defaultChannel ?? "").trim()) return "";
  const known = (Array.isArray(channelNames) ? channelNames : []).includes(name);
  return known ? name : "";
}

/**
 * The title with its voice, e.g. "Peace (night)".
 *
 * A title already carrying the qualifier is not qualified twice, so running the
 * retitle again changes nothing.
 */
export function qualifiedTitle({ title = "", folder = "", channelNames = [], defaultChannel = "" } = {}) {
  const base = unqualifiedTitle(title);
  const voice = voiceQualifier(folder, channelNames, { defaultChannel });
  if (!base || !voice) return base;
  return `${base} (${voice})`;
}

/**
 * The same title without its voice, for comparing titles that differ only by
 * the voice that sings them.
 */
export function unqualifiedTitle(title) {
  return String(title ?? "").replace(/\s*\([a-z0-9-]+\)\s*$/iu, "").trim();
}

/**
 * The song already carrying this title, if it sings DIFFERENT words.
 *
 * A title belongs to a song's words, not to the catalogue as a whole. The same
 * words sung again are the same song — a second voice, a slower pace, a fresh
 * render — and they keep their title, because a listener who sees the title
 * twice is seeing one song twice. Words that differ are a different song, and a
 * different song may not borrow a title: two songs under one name tell a
 * listener they are the same when they are not.
 *
 * `lyrics` is the words of the song being named. A title is only taken when the
 * songs behind it sing something else; one that shares most of these words is
 * the same song and keeps the name.
 */
export function findTakenTitle({ title = "", lyrics = "", titles = [], songs = [], ignore = "" } = {}) {
  const key = titleFingerprint(title);
  if (!key) return null;
  const skip = String(ignore ?? "").trim();
  const mine = lyricsFingerprint(lyrics);
  const wordsBy = new Map(
    (Array.isArray(songs) ? songs : []).map((song) => [`${song.folder}/${song.filename}`, song])
  );
  for (const entry of Array.isArray(titles) ? titles : []) {
    if (skip && entry.filename === skip) continue;
    if (entry.key !== key) continue;
    const other = wordsBy.get(`${entry.folder}/${entry.filename}`);
    // A song whose words are not known cannot be shown to differ, so it does
    // not stand in the way of this title.
    if (!mine || !other?.lyrics) return entry;
    const overlap = lyricsOverlap(lyrics, other.lyrics);
    if (overlap < SAME_SONG_OVERLAP) return { ...entry, overlap, reason: "different words" };
  }
  return null;
}

/**
 * The song in the catalogue that already sings these words, if there is one.
 *
 * This is the question the producer asks before a render: the words are free
 * and the render is not, so a sheet that already exists is caught here rather
 * than after ten minutes of GPU time.
 */
export function findReusedLyrics({ lyrics = "", songs = [], ignore = "" } = {}) {
  const fingerprint = lyricsFingerprint(lyrics);
  if (!fingerprint) return null;
  const skip = String(ignore ?? "").trim();
  for (const song of songs) {
    if (skip && song.filename === skip) continue;
    if (song.fingerprint === fingerprint) {
      return { ...song, overlap: 1, reason: "identical" };
    }
    const overlap = lyricsOverlap(lyrics, song.lyrics);
    if (overlap >= SAME_SONG_OVERLAP) {
      return { ...song, overlap, reason: "near-identical" };
    }
  }
  return null;
}
