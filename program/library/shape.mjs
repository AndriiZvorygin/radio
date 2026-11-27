// The shape of a song.
//
// A sheet is written in a fixed shape: three verses, three choruses, a bridge
// and an outro. That is a day song, sung at the pace of the day programme. The
// night programme sings the same density stretched over a slower tempo, so it
// can carry far fewer words in the longest song the house will sing: a full
// sheet is a sheet the night channel must cram.
//
// A song too long for its channel is shortened by taking sections away, not by
// asking a model to say the same thing in fewer words. Dropping a section keeps
// the lines that were written, keeps the chorus the listener remembers, and
// costs nothing to decide. The result is still a song of the house: a verse, a
// chorus, a bridge, and a close.

import { countSheetWords } from "./length.mjs";

/**
 * The shapes a sheet may take. Each is the order of its sections.
 *
 * A shape asks for names, not positions. When a name appears more than once the
 * last one is the closing one — the final chorus is the chorus that turns the
 * song's ending — so the last occurrence is always filled from the last section
 * of that name, and the earlier occurrences from the ones before it.
 */
export const SHEET_SHAPES = {
  // The day song: the shape the hymn ceremony writes.
  full: ["verse", "verse", "chorus", "verse", "chorus", "bridge", "chorus", "outro"],
  // A slow song: two verses, one chorus sung twice, a bridge, a close.
  short: ["verse", "verse", "chorus", "bridge", "chorus", "outro"],
  // The shortest song still worth singing: a verse, the chorus twice, a close.
  brief: ["verse", "chorus", "chorus", "outro"]
};

/**
 * The sections of a sheet, in the order they are sung.
 */
export function sheetSections(text) {
  const sections = [];
  let current = null;
  for (const raw of String(text ?? "").split(/\r?\n/u)) {
    const line = raw.trim();
    const head = line.match(/^\[([^\]]+)\]$/u);
    if (head) {
      const name = String(head[1] ?? "").trim().split(/[-\s]/u)[0].toLowerCase();
      current = { name, lines: [] };
      sections.push(current);
      continue;
    }
    if (!line || !current) continue;
    current.lines.push(line);
  }
  return sections;
}

/**
 * The sections a shape asks for, taken from the sheet in the order it was
 * written.
 *
 * The nth time a shape asks for a name it takes the nth section of that name,
 * except when it is the last time: the closing chorus takes the sheet's last
 * chorus, which is the one that turns the song's ending.
 */
export function sectionsForShape(sections, shape) {
  const wanted = SHEET_SHAPES[shape];
  if (!wanted) return null;
  const byName = new Map();
  for (const section of sections) {
    if (!byName.has(section.name)) byName.set(section.name, []);
    byName.get(section.name).push(section);
  }
  const taken = [];
  const seen = new Map();
  for (let index = 0; index < wanted.length; index += 1) {
    const name = wanted[index];
    const pool = byName.get(name) ?? [];
    if (!pool.length) return null;
    const occurrence = seen.get(name) ?? 0;
    seen.set(name, occurrence + 1);
    // Only the chorus is chosen by its meaning: the last chorus in the shape is
    // the one that turns the song's ending, so it takes the sheet's last
    // chorus. Every other section is taken in the order it was written, so two
    // verses are the first two verses and not the first and the last.
    const isClosingChorus = name === "chorus" && !wanted.slice(index + 1).includes(name);
    const pick = isClosingChorus ? pool[pool.length - 1] : pool[Math.min(occurrence, pool.length - 1)];
    taken.push(pick);
  }
  return taken;
}

/**
 * Write sections back into a sheet.
 */
export function writeSheet(sections) {
  return sections
    .map((section) => `[${section.name.charAt(0).toUpperCase()}${section.name.slice(1)}]\n${section.lines.join("\n")}`)
    .join("\n\n") + "\n";
}

/**
 * A sheet short enough for its channel.
 *
 * The sheet is tried as written first: a song that already fits is never
 * shortened. When it does not fit, the next shorter shape is taken, and so on
 * down to the briefest. A sheet that still does not fit at the last shape is
 * returned unchanged and `fit` says so: the caller decides whether to sing it
 * anyway or refuse it. A song is never quietly crammed.
 */
export function shortenSheet(text, { capacity } = {}) {
  const words = countSheetWords(text);
  const limit = Number.isFinite(capacity) ? capacity : null;

  if (limit === null) {
    return { text, shape: "full", words, shortened: false, fit: true };
  }
  if (words <= limit) {
    return { text, shape: "full", words, shortened: false, fit: true };
  }

  const sections = sheetSections(text);
  for (const shape of ["short", "brief"]) {
    const taken = sectionsForShape(sections, shape);
    if (!taken) continue;
    const candidate = writeSheet(taken);
    const count = countSheetWords(candidate);
    if (count <= limit) {
      return { text: candidate, shape, words: count, shortened: true, fit: true };
    }
  }

  // Even the briefest shape is too long. The sheet is returned as it was, and
  // the caller is told, rather than handing the renderer a song it cannot sing.
  return { text, shape: "full", words, shortened: false, fit: false };
}
