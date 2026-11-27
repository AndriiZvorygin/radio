// The style of a song.
//
// A channel carries one style for every song it sings. These quizzes hold what
// turns that base style into a starting position: the mind answers with a
// caption, the answer is read as one, and a mind that says nothing leaves the
// song in the base style rather than in none.

import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_STYLE_CHARS,
  clampStyle,
  combineStyle,
  namesASinger,
  readStyle,
  styleFromAnswer,
  styleRequest
} from "../program/library/style.mjs";

const BASE = "plain Mennonite hymn, natural male lead, clear dry vocals";

test("the style is the caption the mind gave", () => {
  const reply = "plain Mennonite hymn, gentle piano, warm strings, serene atmosphere";
  assert.equal(readStyle(reply), reply);
});

test("a label in front of the style is not part of the style", () => {
  assert.equal(
    readStyle("Style: plain Mennonite hymn, gentle piano, warm strings"),
    "plain Mennonite hymn, gentle piano, warm strings"
  );
  assert.equal(
    readStyle("Here is the style: plain Mennonite hymn, warm strings, calm"),
    "plain Mennonite hymn, warm strings, calm"
  );
});

test("quotes and trailing punctuation are trimmed", () => {
  assert.equal(
    readStyle('"plain Mennonite hymn, warm strings, calm and slow."'),
    "plain Mennonite hymn, warm strings, calm and slow"
  );
});

test("a bullet is not part of the style", () => {
  assert.equal(
    readStyle("- plain Mennonite hymn, warm strings, calm"),
    "plain Mennonite hymn, warm strings, calm"
  );
});

test("a mind that talks about the answer is not the answer", () => {
  assert.equal(readStyle("Sure, here is a style for you."), "");
  assert.equal(readStyle("This style keeps the base voice."), "");
});

test("an empty or too short reply is no style", () => {
  assert.equal(readStyle(""), "");
  assert.equal(readStyle("   \n  "), "");
  assert.equal(readStyle("calm"), "", "a word is not a caption");
});

test("a heading the mind added is skipped, not read as the style", () => {
  const reply = "STYLE:\nplain Mennonite hymn, warm strings, calm";
  assert.equal(readStyle(reply), "plain Mennonite hymn, warm strings, calm");
});

test("an over long style is cut at a tag boundary", () => {
  const tags = Array.from({ length: 60 }, (_, i) => `tag number ${i}`);
  const long = clampStyle(tags.join(", "));
  assert.ok(long.length <= MAX_STYLE_CHARS, "the caption fits the renderer");
  assert.ok(!long.endsWith(","), "the cut is not left on a comma");
  assert.equal(long, long.trim());
});

test("the style is read out of the answer under its heading", () => {
  const answer = "THE STYLE THE MIND GAVE:\nplain Mennonite hymn, warm strings, calm\n";
  assert.deepEqual(styleFromAnswer(answer), {
    style: "plain Mennonite hymn, warm strings, calm",
    source: "mind"
  });
});

test("an answer with no style has no style", () => {
  assert.deepEqual(styleFromAnswer("THE STYLE THE MIND GAVE:\n"), { style: "", source: "none" });
  assert.deepEqual(styleFromAnswer(""), { style: "", source: "none" });
});

test("the request carries the base style and the song's own words", () => {
  const request = styleRequest({ sheet: "[Verse]\nWe walk in light\n", baseStyle: BASE, bpm: 75 });
  assert.match(request, /BASE STYLE/u);
  assert.ok(request.includes(BASE), "the starting position is named");
  assert.match(request, /already applied/u, "the base is named as applied, not as the answer");
  assert.match(request, /THE SONG'S WORDS:/u);
  assert.ok(request.includes("We walk in light"), "the song's own words are the argument");
  assert.match(request, /75 bpm/u, "the tempo the song is sung at is named");
});

test("the request asks for one line and forbids a bpm tag", () => {
  const request = styleRequest({ sheet: "words", baseStyle: BASE });
  assert.match(request, /One line only/u);
  assert.match(request, /Do not add a bpm tag/u);
});

test("the caption is the channel's voice plus this song's own tags", () => {
  const caption = combineStyle({
    baseStyle: "plain worship hymn, warm male lead, piano and strings, spacious reverb",
    variation: "fingerpicked acoustic guitar, brushed drums, rising swell, hopeful"
  });
  assert.equal(
    caption,
    "plain worship hymn, warm male lead, piano and strings, spacious reverb, fingerpicked acoustic guitar, brushed drums, rising swell, hopeful"
  );
  assert.ok(caption.startsWith("plain worship hymn"), "the channel's voice comes first");
});

test("a variation that repeats the base cannot flatten the song into it", () => {
  // The mind used to be asked for the whole caption and answered by copying the
  // base, so every song of a channel rendered in the same style. The base is
  // applied here now, and the mind's copy of it is dropped.
  const caption = combineStyle({
    baseStyle: "plain worship hymn, warm male lead, piano and strings",
    variation: "plain worship hymn, warm male lead, piano and strings, low drone"
  });
  assert.equal(caption, "plain worship hymn, warm male lead, piano and strings, low drone");
});

test("an empty variation still sings in the channel's voice", () => {
  assert.equal(combineStyle({ baseStyle: BASE, variation: "" }), BASE);
  assert.equal(combineStyle({ baseStyle: "", variation: "low drone" }), "low drone");
});

test("the day channel's base style fits the caption ceiling whole", async () => {
  // The day channel used to carry "-", which meant it inherited the workflow's
  // caption and had no base of its own. Written out, it is longer than the old
  // 400 character ceiling, which would have cut the base at a tag boundary.
  const fs = await import("node:fs/promises");
  const { parseChannels } = await import("../program/library/channels.mjs");
  const channels = parseChannels(await fs.readFile(new URL("../radio/channels.txt", import.meta.url), "utf8"));
  const day = channels.find((channel) => channel.name === "day");
  assert.ok(day, "the day channel is declared");
  assert.ok(day.style.length > 0, "the day channel carries a style of its own");
  assert.ok(day.style.length < MAX_STYLE_CHARS, "the day base is not cut");
  assert.equal(combineStyle({ baseStyle: day.style, variation: "" }), day.style);
});

test("a song may not hand itself to another singer", () => {
  // The base says who sings. A variation that answers "soft male baritone
  // harmony" puts a different voice on the song, and the render followed it: a
  // Christian channel with a female alto came back at 131 Hz.
  const caption = combineStyle({
    baseStyle: "contemporary worship hymn, mature adult female vocals, warm alto lead",
    variation: "felt piano, swelling strings, soft male baritone harmony doubling low, warm alto lead"
  });
  assert.equal(caption, "contemporary worship hymn, mature adult female vocals, warm alto lead, felt piano, swelling strings");
});

test("an instrument that carries a voice word is still an instrument", () => {
  assert.equal(namesASinger("bass guitar"), false);
  assert.equal(namesASinger("alto sax"), false);
  assert.equal(namesASinger("swelling cello drone"), false);
  assert.equal(namesASinger("quiet choir"), false, "a choir is arrangement, not a lead singer");
  assert.equal(namesASinger("soft male baritone harmony"), true);
  assert.equal(namesASinger("female lead vocals"), true);
  assert.equal(namesASinger("mezzo soprano"), true);
});
