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
