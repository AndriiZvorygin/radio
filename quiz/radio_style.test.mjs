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
  assert.match(request, /BASE STYLE:/u);
  assert.ok(request.includes(BASE), "the starting position is named");
  assert.match(request, /THE SONG'S WORDS:/u);
  assert.ok(request.includes("We walk in light"), "the song's own words are the argument");
  assert.match(request, /75 bpm/u, "the tempo the song is sung at is named");
});

test("the request asks for one line and forbids a bpm tag", () => {
  const request = styleRequest({ sheet: "words", baseStyle: BASE });
  assert.match(request, /One line only/u);
  assert.match(request, /Do not add a bpm tag/u);
});
