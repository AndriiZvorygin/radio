// Clipping the dead tail from a song.
//
// The decision is where to cut, and these quizzes hold it: a song is allowed an
// ending, a song that is alive to the last second is left alone, and a cut that
// would leave a fragment is refused rather than taken.

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_DEAD_SECONDS,
  DEFAULT_RING_OUT_SECONDS,
  MINIMUM_SONG_SECONDS,
  headPoint,
  lastAliveSecond,
  trimPoint
} from "../command/yiniana_trim_tails.mjs";

test("the last live second is the last one with movement in either band", () => {
  // The vocal band stops at 20 s; the low band carries the chord to 24 s. The
  // song is alive as long as either is.
  const vocal = [...Array(20).fill(1), ...Array(10).fill(0)];
  const low = [...Array(24).fill(1), ...Array(6).fill(0)];
  assert.equal(lastAliveSecond({ vocal, low }), 24);
});

test("a quiet ending is measured against the song's own level", () => {
  // A quiet song is not a dead song: the bar is relative, not absolute.
  const vocal = [...Array(30).fill(0.001), ...Array(10).fill(0)];
  const low = [...Array(30).fill(0.0005), ...Array(10).fill(0)];
  assert.equal(lastAliveSecond({ vocal, low }), 30, "the quiet part still counts as alive");
});

test("a song that is alive to the last second is not cut", () => {
  const point = trimPoint({ durationSeconds: 175, lastAlive: 175 });
  assert.equal(point.cut, false);
  assert.equal(point.dead, 0);
});

test("a dead tail shorter than the bar is left alone", () => {
  // Songs are allowed to ring out; only a stretch that has clearly stopped is
  // worth removing.
  const point = trimPoint({ durationSeconds: 175, lastAlive: 175 - (DEFAULT_DEAD_SECONDS - 1) });
  assert.equal(point.cut, false);
});

test("a long dead tail is cut, with a ring-out kept", () => {
  const point = trimPoint({ durationSeconds: 203, lastAlive: 177 });
  assert.equal(point.cut, true);
  assert.equal(point.dead, 26);
  assert.equal(point.keepSeconds, 177 + DEFAULT_RING_OUT_SECONDS, "the last sound keeps its ring-out");
});

test("a cut that would leave a fragment is refused", () => {
  // If the detector says a 90 s song is dead after 20 s, the detector is wrong
  // and the song is left whole.
  const point = trimPoint({ durationSeconds: 90, lastAlive: 20 });
  assert.equal(point.cut, false);
  assert.equal(point.reason, "too short to cut");
  assert.ok(MINIMUM_SONG_SECONDS >= 60);
});

test("a song with no duration is never cut", () => {
  assert.equal(trimPoint({ durationSeconds: 0, lastAlive: 0 }).cut, false);
});

test("a song's head is cut only for silence, never for quiet", () => {
  // An intro is quiet music, not a fault. Only a head that is actually silent
  // is removed, and it is measured absolutely rather than against the song.
  const quietIntro = [-40, -38, -35, -30, -25, -20];
  assert.equal(headPoint({ durationSeconds: 200, silentSeconds: quietIntro }).cut, false,
    "a quiet intro is still music");
  const silentHead = [-70, -68, -66, -20, -18, -16];
  const point = headPoint({ durationSeconds: 200, silentSeconds: silentHead });
  assert.equal(point.cut, true);
  assert.equal(point.silent, 3);
  assert.equal(point.keepFrom, 2.5, "a little silence is kept as the lead-in");
});

test("a fraction of a second of silence is the player, not the song", () => {
  assert.equal(headPoint({ durationSeconds: 200, silentSeconds: [-70, -20, -18] }).cut, false);
});

test("a silent head is never cut past the whole song", () => {
  const silentSeconds = Array(190).fill(-70);
  const point = headPoint({ durationSeconds: 200, silentSeconds });
  assert.equal(point.cut, false);
  assert.equal(point.reason, "too short to cut");
});

test("a song is allowed to fade out", () => {
  // A fade is the song ending, not a fault. The bar is long enough that a
  // normal fade-out stays; only a stretch that is nothing at all is removed.
  const fade = trimPoint({ durationSeconds: 206, lastAlive: 206 - 11 });
  assert.equal(fade.cut, false, "an eleven second fade is an ending");
  const dead = trimPoint({ durationSeconds: 206, lastAlive: 206 - 20 });
  assert.equal(dead.cut, true, "twenty seconds of nothing is a tail");
  assert.ok(DEFAULT_DEAD_SECONDS >= 12, "the bar clears a usual fade");
});

test("trimming is available to the producer as one call", async () => {
  const { trimSong } = await import("../command/yiniana_trim_tails.mjs");
  assert.equal(typeof trimSong, "function");
});
