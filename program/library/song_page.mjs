// What a song is, for a listener who arrives from a search engine.
//
// A catalogue row is enough for someone already listening. A listener who finds
// a song from outside wants to know what it teaches before they press play: the
// words, the line they will remember, the style it was sung in, the day it was
// made, and the teaching it came from.
//
// That is also the only way the station is findable. A page titled "night-
// silence.mp3" is a page no one searches for; a page titled with the line the
// song repeats, and the lesson under it, is a page someone lands on and stays.
//
// This file builds that page's content from what the song already carries. It
// invents nothing: a page with no teaching behind it shows the words it has.

import fs from "node:fs/promises";
import path from "node:path";

import { readSongTags } from "./tags.mjs";
import { laneLabel, parseTrackName, songSlug } from "./catalogue.mjs";
import { readId3Tags } from "./id3.mjs";

/**
 * The style a song was rendered in, read from the workflow it carries.
 *
 * The renderer stores the whole prompt graph in the file's own tag, so the
 * caption is there whenever the song was made by the house. A song without one
 * simply has no style to show.
 */
export function styleFromPromptTag(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  let graph;
  try {
    graph = JSON.parse(text);
  } catch {
    return "";
  }
  const nodes = graph?.prompt && typeof graph.prompt === "object" ? graph.prompt : graph;
  for (const entry of Object.values(nodes ?? {})) {
    const inputs = entry?.inputs;
    if (!inputs || typeof inputs !== "object") continue;
    const style = inputs.tags;
    if (typeof style === "string" && style.trim()) return style.trim();
  }
  return "";
}

/**
 * The words a song was rendered with, read from its own prompt tag.
 *
 * The renderer keeps the whole prompt graph in the file, and the text encoder
 * in that graph carries the lyrics the song actually sang. A song whose sheet
 * has been moved or renamed still says what it sings, so the page is never left
 * claiming there are no words when the file carries them.
 */
export function lyricsFromPromptTag(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  let graph;
  try {
    graph = JSON.parse(text);
  } catch {
    return "";
  }
  const nodes = graph?.prompt && typeof graph.prompt === "object" ? graph.prompt : graph;
  for (const entry of Object.values(nodes ?? {})) {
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
 * The lesson lines of a learn card: the sections a listener would recognise as
 * the teaching behind the song.
 */
export function lessonFromCard(text) {
  const source = String(text ?? "").trim();
  if (!source) return { concept: "", sentence: "", headings: [] };
  const sections = [];
  let current = null;
  for (const raw of source.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[A-Z][A-Z '&-]{4,}$/u.test(line) && line.split(/\s+/u).length <= 6) {
      current = { heading: line, lines: [] };
      sections.push(current);
      continue;
    }
    if (current) current.lines.push(line.replace(/^[-*•]\s+/u, ""));
  }
  const find = (name) => sections.find((section) => section.heading.includes(name));
  return {
    concept: (find("SEED CONCEPT")?.lines ?? []).join(" ").trim(),
    sentence: (find("CARDINAL TRAINING SENTENCE")?.lines ?? []).join(" ").trim(),
    headings: sections.map((section) => section.heading),
    // The whole card, in the order the house wrote it, so the page can show the
    // teaching a song was made from rather than two lines of it.
    sections: sections.map((section) => ({
      heading: section.heading,
      lines: [...section.lines]
    }))
  };
}

/**
 * A name for the page, built from what the song says rather than from its file.
 *
 * The order is the order a listener cares: the line they will remember, then the
 * lesson, then the lane. A title with all three reads well in a search result
 * and still tells a listener what they are about to hear.
 */
export function seoTitle({ title = "", lesson = "", lane = "", station = "Zvorygin Radio" } = {}) {
  const parts = [String(title ?? "").trim()];
  const subject = String(lane ?? "").trim();
  const teaching = String(lesson ?? "").trim();
  if (teaching) parts.push(teaching);
  else if (subject) parts.push(subject);
  const head = parts.filter(Boolean).join(" — ");
  return head ? `${head} | ${station}` : station;
}

/**
 * The words of a set of lines, laid out the way a song is written.
 *
 * The line list carries a section on every line, because that is what a ticker
 * needs to follow the song. Written out, the section appears once above the
 * lines that belong to it, which is how a sheet reads.
 */
export function linesToLyrics(lines = []) {
  const parts = [];
  let section = "";
  for (const line of Array.isArray(lines) ? lines : []) {
    const text = String(line?.text ?? "").trim();
    const mark = String(line?.section ?? "").trim();
    if (mark && mark !== section) {
      if (parts.length) parts.push("");
      parts.push(`[${mark}]`);
      section = mark;
    }
    if (text) parts.push(text);
  }
  return parts.join("\n").trim();
}

/**
 * Everything a song's page shows, read from the files that hold it.
 */
export async function songPageData({
  track = {},
  catalogueDirectory = "",
  lyricsDirectory = "",
  station = "Zvorygin Radio",
  words = { lines: [], source: "none" },
  listenUrl = "",
  downloadUrl = "",
  lyricsUrl = "",
  trackPath = ""
} = {}) {
  const { engine, topic } = parseTrackName(track.filename);
  const lane = track.topic || topic;
  // A song found in a channel's folder carries where it was read from; a song
  // without one is looked up in the catalogue root.
  const filePath = String(trackPath ?? "").trim()
    || (catalogueDirectory ? path.join(catalogueDirectory, track.filename) : "");

  let tags = {};
  let style = "";
  let sung = "";
  if (filePath) {
    tags = await readSongTags({ filePath }).catch(() => ({}));
    try {
      const buffer = await fs.readFile(filePath);
      const prompt = readId3Tags(buffer).prompt ?? "";
      style = styleFromPromptTag(prompt);
      sung = lyricsFromPromptTag(prompt);
    } catch {
      style = "";
      sung = "";
    }
  }

  // The teaching behind the song, when the radio still has it.
  //
  // A channel with a voice of its own keeps its own reading of the lane, so its
  // card is named for that voice — `teaching-christian-delusion.txt`. Asking
  // only for the lane's card found nothing, and the page said the song had no
  // teaching when it had one.
  let card = "";
  for (const name of [`teaching-${engine}-${lane}.txt`, `teaching-${lane}.txt`]) {
    if (!lyricsDirectory) break;
    try {
      card = await fs.readFile(path.join(lyricsDirectory, name), "utf8");
      break;
    } catch {
      // try the next one
    }
  }
  const lesson = lessonFromCard(card);

  const title = String(tags.title ?? "").trim() || String(track.title ?? "").trim();
  // The sheet and its timings are the best words a page can show, because they
  // carry the time of every line. A song whose sheet has gone still says what
  // it sings in its own prompt tag, so the page falls back to that rather than
  // telling a listener the words were never written down.
  let lines = Array.isArray(words?.lines) ? words.lines : [];
  if (!lines.length && sung) {
    lines = sung
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const section = /^\[([^\]]+)\]$/u.exec(line);
        return section ? { text: "", section: section[1] } : { text: line };
      })
      .filter((line) => line.text || line.section);
  }

  return {
    filename: track.filename,
    title,
    lane,
    laneLabel: laneLabel(lane),
    engine: engine || track.engine || "",
    durationSeconds: Number(track.durationSeconds ?? 0),
    date: String(tags.date ?? "").trim(),
    artist: String(tags.artist ?? "").trim() || station,
    album: String(tags.album ?? "").trim() || station,
    style,
    concept: lesson.concept,
    sentence: lesson.sentence,
    headings: lesson.headings,
    // The card the song was written from, when the radio still has it.
    teaching: lesson.sections ?? [],
    lines,
    // The words exactly as the song sang them, section marks and all: the page
    // shows what the file says, not a reading of it. `lines` is for a caller
    // that wants the timing; `lyrics` is what a listener came for.
    lyrics: String(words?.lyrics ?? sung ?? "").trim() || linesToLyrics(lines),
    source: words?.source ?? "none",
    seoTitle: seoTitle({ title, lesson: lesson.sentence, lane: laneLabel(lane), station }),
    // The same address the catalogue row links to, so the two agree.
    slug: songSlug({ ...track, title }),
    listenUrl,
    downloadUrl,
    lyricsUrl,
    siteUrl: ""
  };
}
