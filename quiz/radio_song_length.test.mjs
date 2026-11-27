// How many words a channel can sing, and what to do when a sheet has more.
//
// The night programme sings the day density stretched over a slower tempo, so
// it carries far fewer words in the same time. A sheet longer than its channel
// can hold is not a longer song: the length is clamped to the ceiling and the
// words arrive too fast, which is why a night song can stop feeling slow.
//
// These quizzes pin the arithmetic and the shortening. The arithmetic is what
// makes the problem visible; the shortening is what fixes it without asking a
// model to say the same thing again.

import test from "node:test";
import assert from "node:assert/strict";

import { BASE_BPM, BASE_WORDS_PER_SECOND, MAXIMUM_SECONDS, channelDensity, countSheetWords, lyricCapacity, sheetFits } from "../program/library/length.mjs";
import { SHEET_SHAPES, sectionsForShape, sheetSections, shortenSheet, writeSheet } from "../program/library/shape.mjs";

const FULL_SHEET = [
  "[Verse]", "one two three four", "[Verse]", "five six seven eight",
  "[Chorus]", "nine ten eleven twelve", "[Verse]", "a b c d",
  "[Chorus]", "e f g h", "[Bridge]", "i j k l",
  "[Chorus]", "m n o p", "[Outro]", "q r"
].join("\n");

test("the day channel sings more words a second than the night one", () => {
  assert.equal(channelDensity({ bpm: BASE_BPM }), BASE_WORDS_PER_SECOND);
  assert.equal(Math.round(channelDensity({ bpm: 75 }) * 1000) / 1000, 1.055);
});

test("a slow channel carries fewer words in the longest song", () => {
  const day = lyricCapacity({ bpm: 128 });
  const night = lyricCapacity({ bpm: 75 });
  assert.ok(night < day, "the night channel carries fewer words than the day channel");
  assert.equal(night, Math.floor(MAXIMUM_SECONDS * BASE_WORDS_PER_SECOND * 75 / BASE_BPM));
});

test("a sheet longer than its channel is reported, not quietly crammed", () => {
  const fit = sheetFits({ words: 339, bpm: 75 });
  assert.equal(fit.fits, false, "a 339 word sheet does not fit a 75 bpm channel");
  assert.equal(fit.capacity, 253);
  assert.ok(fit.wordsPerSecondSung > fit.density, "sung, it would be faster than the channel's pace");

  const roomy = sheetFits({ words: 220, bpm: 75 });
  assert.equal(roomy.fits, true, "a 220 word sheet has room");
});

test("a sheet that already fits is never shortened", () => {
  const result = shortenSheet(FULL_SHEET, { capacity: 999 });
  assert.equal(result.shortened, false);
  assert.equal(result.text, FULL_SHEET);
  assert.equal(result.shape, "full");
});

test("a long sheet is shortened by taking sections away, not by rewriting lines", () => {
  const result = shortenSheet(FULL_SHEET, { capacity: 20 });
  assert.equal(result.shortened, true);
  assert.equal(result.fit, true);
  assert.ok(result.words <= 20);
  // Every line kept is a line that was written: nothing is paraphrased.
  for (const section of sheetSections(result.text)) {
    for (const line of section.lines) {
      assert.ok(FULL_SHEET.includes(line), `the line "${line}" came from the sheet`);
    }
  }
});

test("the short shape keeps the chorus that closes the song", () => {
  const sections = sheetSections(FULL_SHEET);
  const taken = sectionsForShape(sections, "short");
  assert.deepEqual(
    taken.map((section) => section.lines[0]),
    ["one two three four", "five six seven eight", "nine ten eleven twelve", "i j k l", "m n o p", "q r"],
    "two verses in order, the first chorus, the bridge, the LAST chorus, the outro"
  );
  assert.deepEqual(taken.map((section) => section.name), SHEET_SHAPES.short);
});

test("the briefest shape is used when the short one is still too long", () => {
  const result = shortenSheet(FULL_SHEET, { capacity: 15 });
  assert.equal(result.shape, "brief");
  assert.ok(result.words <= 15);
});

test("a sheet that cannot be made short enough is refused, not crammed", () => {
  // Even a verse, a chorus and a close is more than nothing.
  const result = shortenSheet(FULL_SHEET, { capacity: 1 });
  assert.equal(result.fit, false, "the caller is told, so it can refuse the song");
  assert.equal(result.text, FULL_SHEET, "the sheet is handed back as it was");
});

test("the shapes are orders of the sections the ceremony writes", () => {
  for (const [name, shape] of Object.entries(SHEET_SHAPES)) {
    assert.ok(shape.length > 0, `${name} has sections`);
    assert.equal(shape[0], "verse", `${name} opens on a verse`);
    assert.equal(shape[shape.length - 1], "outro", `${name} closes on the outro`);
    assert.ok(shape.includes("chorus"), `${name} has a chorus to remember`);
  }
});

test("a sheet is counted the way a singer counts it", () => {
  assert.equal(countSheetWords("[Verse]\none two three\n[Chorus]\nfour five\n"), 5);
});
