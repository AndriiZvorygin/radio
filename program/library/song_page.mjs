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
    headings: sections.map((section) => section.heading)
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
  lyricsUrl = ""
} = {}) {
  const { engine, topic } = parseTrackName(track.filename);
  const lane = track.topic || topic;
  const filePath = catalogueDirectory ? path.join(catalogueDirectory, track.filename) : "";

  let tags = {};
  let style = "";
  if (filePath) {
    tags = await readSongTags({ filePath }).catch(() => ({}));
    try {
      const buffer = await fs.readFile(filePath);
      style = styleFromPromptTag(readId3Tags(buffer).prompt ?? "");
    } catch {
      style = "";
    }
  }

  // The teaching behind the song, when the radio still has it.
  const teachingPath = lyricsDirectory ? path.join(lyricsDirectory, `teaching-${lane}.txt`) : "";
  let card = "";
  if (teachingPath) {
    card = await fs.readFile(teachingPath, "utf8").catch(() => "");
  }
  const lesson = lessonFromCard(card);

  const title = String(tags.title ?? "").trim() || String(track.title ?? "").trim();
  const lines = Array.isArray(words?.lines) ? words.lines : [];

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
    lines,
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
