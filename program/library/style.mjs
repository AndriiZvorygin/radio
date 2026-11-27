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

// The longest caption a song is rendered in. A caption is the channel's base
// style plus the tags this song adds, and the day channel's base alone is about
// 420 characters, so the ceiling has to be well clear of a base plus a
// variation or the base itself is cut at a tag boundary.
export const MAX_STYLE_CHARS = 700;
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

// A tag that assigns a voice rather than describing a sound. The singer
// belongs to the channel: the base style decides who sings, and a song that
// names its own lead replaces the channel's voice for that song, so every song
// drifts to whoever the mind imagined this time.
//
// Only a voice TYPE counts. "male" alone is not a voice, and "choir", "bass
// guitar" and "harmony" are arrangement, so they stay.
const VOICE_TYPE = /\b(?:male|female|man|woman|masculine|feminine)\b|\b(?:baritone|tenor|soprano|mezzo|contralto|alto)\b|\b(?:lead|backing|harmony)\s+(?:vocals?|singer|voice)\b/iu;

export function namesASinger(tag) {
  const text = String(tag ?? "");
  if (!VOICE_TYPE.test(text)) return false;
  // A tag is a singer's name when it names a voice type, or when the whole tag
  // is about who sings. An instrument that happens to carry one of these words
  // ("bass guitar", "alto sax") is not a singer.
  if (/\b(?:guitar|sax|saxophone|flute|clarinet|trombone|trumpet|cello|viola|violin|piano|organ|synth|drum|bass line)\b/iu.test(text)) return false;
  return true;
}

// The keys the renderer accepts. "auto" is not one of them on the turbo
// encoder, so a key has to be named outright; the model is asked for one and
// this is the only set a named key may come from.
export const KEY_NAMES = (() => {
  const out = [];
  for (const root of ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"]) {
    out.push(`${root} major`, `${root} minor`);
  }
  return out;
})();

const KEY_PATTERN = /\b([A-G](?:#|b)?)\s*(major|minor)\b/iu;

/**
 * The key a caption names, and the caption without it.
 *
 * The key is not a style tag: it is the encoder's own field, and leaving it in
 * the caption asks the model for a key twice. It is lifted out here so the
 * render can be given the field and the caption can keep only sound.
 */
export function splitKey(caption) {
  const text = String(caption ?? "");
  const match = KEY_PATTERN.exec(text);
  if (!match) return { key: "", caption: text.trim() };
  const wanted = `${match[1][0].toUpperCase()}${match[1].slice(1)} ${match[2].toLowerCase()}`;
  const key = KEY_NAMES.includes(wanted) ? wanted : "";
  if (!key) return { key: "", caption: text.trim() };
  // Drop the key from the caption, and tidy the comma it leaves behind.
  const without = text
    .replace(match[0], "")
    .replace(/\s*,\s*,/gu, ", ")
    .replace(/^\s*,\s*/u, "")
    .replace(/\s*,\s*$/u, "")
    .replace(/\s{2,}/gu, " ")
    .trim();
  return { key, caption: without };
}

/**
 * The caption a song is rendered in: the channel's own voice, then the tags
 * this song adds inside it.
 *
 * The base is what makes every song of a channel sound like that channel, and
 * the variation is what makes this song different from its neighbours. They
 * are kept apart while the mind is asked — it is asked only for the variation
 * — and joined here, so neither can be lost: a mind that copies the base has
 * its copy dropped rather than being allowed to flatten every song into it, and
 * a channel's voice is in every caption whether or not the mind remembered to
 * say it.
 *
 * A tag that names a singer is dropped too. The base says who sings; a song
 * that answers "soft male baritone harmony" puts a different voice on top of
 * the channel's alto, and the render follows the louder instruction.
 */
export function combineStyle({ baseStyle = "", variation = "" } = {}) {
  const tags = [];
  const seen = new Set();
  const add = (text) => {
    for (const raw of String(text ?? "").split(",")) {
      const tag = raw.trim();
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(tag);
    }
  };
  add(baseStyle);
  const baseTags = new Set(String(baseStyle ?? "").split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean));
  // The mind's tags are added after the base, except any that only repeat it
  // or that would hand the song to a different singer.
  for (const raw of String(variation ?? "").split(",")) {
    const tag = raw.trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (baseTags.has(key) || seen.has(key)) continue;
    if (namesASinger(tag)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return clampStyle(tags.join(", "));
}

/**
 * The request the mind is given: the sheet of the song and the base style.
 */
export function styleRequest({ sheet = "", baseStyle = "", bpm = 0, engine = "" } = {}) {
  const parts = [];
  parts.push("You are writing the style caption for one song. The caption is read by a music model, so it must name sound and not meaning.\n");
  parts.push("The caption is built from tags. A tag is a short noun phrase that names something the renderer can do: a genre, an instrument, a timbre, a texture, a production quality, a vocal character, an energy. \"warm male lead\" is a tag. \"imagery of sunlight\" and \"seeds growing\" are not: a music model cannot sing an image, so those words are wasted.\n");
  parts.push("The base style is the channel's own voice. It is already applied to every song the channel sings, so it is the frame you are working inside. You are not writing it again: you are writing the tags this one song adds to it.\n");
  parts.push("Rules:");
  parts.push("- One line only, comma-separated tags.");
  parts.push("- Write 6 to 10 tags of your own. Do not copy the base style's tags: the base is already applied, and copying it makes every song sound the same.");
  parts.push("- Do not restate what the base already says (the genre, the singer, the general production). Add what is specific to THIS song.");
  parts.push("- Every tag must name a sound: an instrument, a timbre, a texture, a rhythm feel, a dynamic shape, an energy. Never an image, a theme, a concept, a feeling word alone, or a lyric.");
  parts.push("- Choose from the song's own words: what does this song actually sound like? A song about a garden has fingerpicked acoustic guitar and brushed drums; a song about fear breaking has a low drone and a rising swell.");
  parts.push("- Do not write lyrics, a title, or an explanation.");
  parts.push("- Do not add a bpm tag; the tempo is set by the channel.");
  if (Number(bpm) > 0) parts.push(`- The song is sung at ${Number(bpm)} bpm.`);
  if (String(engine ?? "").trim()) parts.push(`- The voice is: ${String(engine).trim()}.`);
  parts.push("");
  parts.push("BASE STYLE (already applied — do not repeat it):");
  parts.push(String(baseStyle ?? "").trim());
  parts.push("");
  parts.push("THE SONG'S WORDS:");
  parts.push(String(sheet ?? "").trim());
  return parts.join("\n");
}
