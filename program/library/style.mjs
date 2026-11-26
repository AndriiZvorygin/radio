// The style of a song.
//
// A channel carries one style for every song it sings, so every song of the
// night programme is rendered in the same words: the base style the house chose
// when it made the channel. That is a good starting position and a poor
// finish — a song about stillness and a song about holy spirit are not the same
// song, and the style should hear the difference.
//
// So the style is chosen per song: the mind is given the lane's sheet and the
// base style of the channel, and it answers with the style to render this song
// in. The base style is where it starts, not what it may not leave.
//
// What the mind says is not always a style. It may wrap it in quotes, label it,
// explain it, or answer in a paragraph. This file keeps the style and throws the
// rest away, so a song is rendered in a caption and never in an essay.

export const MAX_STYLE_CHARS = 400;
export const MIN_STYLE_CHARS = 12;

const STYLE_HEADING = "THE STYLE THE MIND GAVE:";
const BASE_HEADING = "BASE STYLE:";

// The labels a mind puts in front of an answer.
const LEADING_LABELS = [
  /^(?:the\s+)?(?:final\s+|recommended\s+|suggested\s+)?style\s*(?:prompt|caption|tags?)?\s*[:\-–]\s*/iu,
  /^(?:here\s+is|here's)\s+(?:the\s+|a\s+)?(?:style|prompt|caption)\s*(?:prompt|caption)?\s*[:\-–]?\s*/iu,
  /^(?:i\s+(?:would|'d)\s+(?:suggest|recommend|use))\s*[:\-–]?\s*/iu,
  /^(?:suggested|recommended)\s+style\s*[:\-–]\s*/iu
];

// A line that talks about the answer rather than being it.
const REPLY_OPENERS = /^(?:sure|certainly|of course|okay|absolutely|great|yes)\b/iu;
const REPLY_CLOSERS = /^(?:this|it|that)\s+(?:style|prompt|caption)\b/iu;

/**
 * Read the style out of what the mind said.
 *
 * The answer is the first line that reads like a caption: not a label, not a
 * sentence about the answer, not a list marker. Quotes and trailing punctuation
 * are trimmed, because the renderer wants the caption itself.
 */
export function readStyle(reply) {
  const lines = String(reply ?? "").split(/\r?\n/u);
  const kept = [];
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) continue;
    // drop a heading the mind added
    if (/^[A-Z][A-Z _-]{3,}:$/u.test(line)) continue;
    // drop a section mark or a bullet
    line = line.replace(/^[-*•]\s+/u, "").trim();
    // drop a "Style:" label of any shape
    for (const pattern of LEADING_LABELS) line = line.replace(pattern, "").trim();
    if (!line) continue;
    if (REPLY_OPENERS.test(line)) continue;
    if (REPLY_CLOSERS.test(line)) continue;
    line = line.replace(/^["'`“”‘’]+|["'`“”‘’]+$/gu, "").trim();
    line = line.replace(/[.;,]+$/u, "").trim();
    if (line.length < MIN_STYLE_CHARS) continue;
    kept.push(line);
    // The caption is one line. A mind that answers in several lines said more
    // than the renderer can use, and the first caption line is the style.
    break;
  }
  if (!kept.length) return "";
  return clampStyle(kept[0]);
}

/**
 * A style is one caption of a bounded length. A caption longer than the
 * renderer takes is cut at a tag boundary rather than mid-word.
 */
export function clampStyle(style) {
  const text = String(style ?? "").replace(/\s+/gu, " ").trim();
  if (text.length <= MAX_STYLE_CHARS) return text;
  const cut = text.slice(0, MAX_STYLE_CHARS);
  const atComma = cut.lastIndexOf(",");
  return (atComma > MAX_STYLE_CHARS * 0.6 ? cut.slice(0, atComma) : cut).trim();
}

/**
 * The style a song is rendered in, read from the house's answer.
 *
 * The answer carries what the mind said under a heading, followed by the
 * request it was given. Only the reply is read: a mind that answers with
 * nothing leaves the song in the base style, and the caller knows the base
 * style without having to find it in this text.
 */
export function styleFromAnswer(text) {
  const source = String(text ?? "");
  let reply = source;
  const styleAt = source.indexOf(STYLE_HEADING);
  if (styleAt >= 0) reply = source.slice(styleAt + STYLE_HEADING.length);
  const style = readStyle(reply);
  if (style) return { style, source: "mind" };
  return { style: "", source: "none" };
}

/**
 * The request the mind is given: the sheet of the song and the base style.
 */
export function styleRequest({ sheet = "", baseStyle = "", bpm = 0, engine = "" } = {}) {
  const parts = [];
  parts.push("You are choosing the musical style for one song.\n");
  parts.push("You are given the song's words and the base style the station already uses.");
  parts.push("Keep everything that makes the station sound like itself");
  parts.push("(the voice, the instrumentation family, the production quality),");
  parts.push("and change what should change for THIS song: its mood, its images, its pace.\n");
  parts.push("Rules:");
  parts.push("- One line only. Comma-separated style tags, the way a music model reads them.");
  parts.push("- Keep the base style's voice and production. Do not invent a new singer.");
  parts.push("- Let the song's own images choose the instruments and the mood.");
  parts.push("- Do not write lyrics, a title, or an explanation.");
  parts.push("- Do not add a bpm tag; the tempo is set by the channel.");
  if (Number(bpm) > 0) parts.push(`- The song is sung at ${Number(bpm)} bpm.`);
  if (String(engine ?? "").trim()) parts.push(`- The voice is: ${String(engine).trim()}.`);
  parts.push("");
  parts.push("BASE STYLE:");
  parts.push(String(baseStyle ?? "").trim());
  parts.push("");
  parts.push("THE SONG'S WORDS:");
  parts.push(String(sheet ?? "").trim());
  return parts.join("\n");
}
