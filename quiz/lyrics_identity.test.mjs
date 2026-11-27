// The identity of a song's words.
//
// A song is its words. These quizzes hold the rule the producer must not break:
// the same words arriving twice is not a new song, and the render that would
// prove it must not be spent.

import test from "node:test";
import assert from "node:assert/strict";

import {
  SAME_SONG_OVERLAP,
  findReusedLyrics,
  findTakenTitle,
  lyricsFingerprint,
  lyricsOverlap,
  titleFingerprint
} from "../program/library/lyrics_identity.mjs";

const SHEET = [
  "[Verse]",
  "We wash the guilty mind with forgiveness flowing deep.",
  "The heavy karma breaks beneath this holy peace we keep.",
  "",
  "[Chorus]",
  "Forgiveness lets karma die now to free the soul from guilt and pain."
].join("\n");

test("the fingerprint is what a listener hears, not how it is laid out", () => {
  const a = lyricsFingerprint(SHEET);
  const b = lyricsFingerprint(SHEET.replace(/\n+/gu, "\n").replace("[Chorus]", "[chorus]"));
  assert.equal(a, b, "layout and the case of a section mark are not the song");
  assert.match(a, /^we wash the guilty mind/);
  assert.doesNotMatch(a, /\[|verse|chorus|\n/u, "no marks, no line breaks, no capitals");
  assert.notEqual(a, lyricsFingerprint(SHEET.replace("guilty", "weary")), "a word changes the song");
});

test("two sheets of the same reading are the same song", () => {
  const one = "[Verse]\nWe sit in quiet stillness. Our hearts open wide.\n[Chorus]\nLove is the answer now.";
  const two = "[Verse]\nWe sit in quiet stillness, our hearts open wide!\n[Chorus]\nLove is the answer now";
  assert.equal(lyricsFingerprint(one), lyricsFingerprint(two), "punctuation and tight layout do not fork a song");
});

test("a sheet rewritten from the same lines still counts as the same song", () => {
  const a = "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away.\nGentle faith turns every shadow into light we see today.\nOur hearts open wide to love that flows from wellsprings deep inside.\nWith patient trust we find the peace where all our true purpose hide.";
  const b = "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away.\nGentle faith turns every shadow into light we see today.\nOur hearts open wide to love that flows from wellsprings deep inside.\nWith patient trust we find the peace where all our true purpose hides.";
  assert.ok(lyricsOverlap(a, b) >= SAME_SONG_OVERLAP, "one word does not make a new song");
});

test("unrelated songs are not the same song", () => {
  const a = "[Verse]\nWe wash the guilty mind with forgiveness flowing deep.";
  const b = "[Verse]\nBright light expands within the quiet of a garden.";
  assert.ok(lyricsOverlap(a, b) < SAME_SONG_OVERLAP);
});

test("the catalogue is checked before a render is spent", () => {
  const songs = [
    { filename: "ace-step-peace.mp3", folder: "day", lyrics: SHEET, fingerprint: lyricsFingerprint(SHEET) }
  ];
  const hit = findReusedLyrics({ lyrics: SHEET, songs });
  assert.ok(hit, "the same words are found");
  assert.equal(hit.reason, "identical");
  assert.equal(hit.filename, "ace-step-peace.mp3");

  const near = findReusedLyrics({ lyrics: SHEET.replace("deep", "deeply"), songs });
  assert.ok(near, "a lightly edited copy is still the same song");

  const fresh = findReusedLyrics({ lyrics: "[Verse]\nA garden wakes beneath a golden morning sun.", songs });
  assert.equal(fresh, null, "a new song is allowed through");
});

test("a song can be ignored when it is the one being rewritten", () => {
  const songs = [
    { filename: "ace-step-peace.mp3", folder: "day", lyrics: SHEET, fingerprint: lyricsFingerprint(SHEET) }
  ];
  // The producer ignores the file the lane is about to publish, otherwise every
  // rebuild would find itself and be refused.
  assert.equal(findReusedLyrics({ lyrics: SHEET, songs, ignore: "ace-step-peace.mp3" }), null);
});

test("empty words have no identity and match nothing", () => {
  const songs = [{ filename: "a.mp3", folder: "day", lyrics: "", fingerprint: "" }];
  assert.equal(findReusedLyrics({ lyrics: "", songs }), null);
  assert.equal(lyricsFingerprint(""), "");
  assert.equal(lyricsOverlap("", SHEET), 0);
});

test("a title is compared as a listener reads it", () => {
  assert.equal(titleFingerprint("Hold the Center Steady"), "hold the center steady");
  assert.equal(titleFingerprint("Hold the Center, Steady!"), "hold the center steady");
  assert.equal(titleFingerprint("  hold  the  CENTER  steady "), "hold the center steady");
  assert.notEqual(titleFingerprint("Hold the Center Steady"), titleFingerprint("Hold the Center"));
});

test("a title belongs to the words, not to the catalogue", () => {
  const words = "[Verse]\nAll things are one spirit where love flows\n";
  const other = "[Verse]\nA completely different song about a garden waking\n";
  const titles = [
    { filename: "christian-love.mp3", folder: "christian", title: "All Things Are One Spirit", key: titleFingerprint("All Things Are One Spirit") }
  ];
  const songs = [{ filename: "christian-love.mp3", folder: "christian", lyrics: words }];

  // The same words under the same title are one song, so nothing is taken.
  assert.equal(findTakenTitle({ title: "All Things Are One Spirit", lyrics: words, titles, songs }), null,
    "the same words keep the same title");

  // Different words under that title are a different song wearing a borrowed name.
  const taken = findTakenTitle({ title: "all things are one spirit!", lyrics: other, titles, songs });
  assert.ok(taken, "a different song may not borrow the title");
  assert.equal(taken.filename, "christian-love.mp3");
  assert.equal(taken.reason, "different words");
});

test("a song being sung again may keep its own title", () => {
  const words = "[Verse]\nAll things are one spirit where love flows\n";
  const titles = [
    { filename: "christian-love.mp3", folder: "christian", title: "All Things Are One Spirit", key: titleFingerprint("All Things Are One Spirit") }
  ];
  const songs = [{ filename: "christian-love.mp3", folder: "christian", lyrics: words }];
  assert.equal(findTakenTitle({ title: "All Things Are One Spirit", lyrics: words, titles, songs, ignore: "christian-love.mp3" }), null);
});

test("a song's name is scoped to the voice that sings it", async () => {
  // The day name of "balance" was being read as the Christian song's name, so
  // every Christian song carried the day song's title.
  const { songNamePath } = await import("../command/yiniana_producer.mjs");
  assert.match(songNamePath("/r", "balance"), /name-balance\.txt$/u);
  assert.match(songNamePath("/r", "balance", "christian"), /name-christian-balance\.txt$/u);
  assert.notEqual(songNamePath("/r", "balance"), songNamePath("/r", "balance", "christian"));
});
