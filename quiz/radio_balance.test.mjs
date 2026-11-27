// What the station makes next.
//
// A station that only fills gaps fills up and then stands still, and it is
// balanced however the filling happened to go. These quizzes pin the two
// decisions the station now makes: which lane is furthest below its share, and
// which lane to research again when every lane already has a song.

import test from "node:test";
import assert from "node:assert/strict";

import { catalogueBalance, channelForLane, laneTargets, pickRebuildLane, underfilledLanes } from "../program/library/balance.mjs";

const CHANNELS = [
  { name: "day", engine: "ace-step", lanes: ["peace", "anger"] },
  { name: "night", engine: "night", lanes: ["peace", "silence"] }
];

test("a lane with no song is the emptiest lane there is", () => {
  const balance = catalogueBalance({ published: ["ace-step-peace.mp3"], channels: CHANNELS });
  assert.equal(balance.lanes.get("peace"), 1);
  assert.equal(balance.lanes.get("anger"), 0, "a lane of the rotation with no song still counts");
  assert.equal(balance.voices.get("night"), 0);
});

test("a song belongs to its lane and to the channel that sang it", () => {
  const balance = catalogueBalance({
    published: ["ace-step-peace.mp3", "night-peace.mp3", "night-silence.mp3"],
    channels: CHANNELS
  });
  assert.equal(balance.lanes.get("peace"), 2, "one teaching, two voices");
  assert.equal(balance.voices.get("night"), 2);
  assert.equal(balance.voices.get("ace-step"), 1);
});

test("a small channel is compared with its own lanes, not the whole catalogue", () => {
  // Night holds two lanes and day holds two, so each lane wants the same share
  // of its channel: a lane of the small channel is not starved for being in a
  // channel that is small on purpose.
  const targets = laneTargets({ channels: CHANNELS, total: 40 });
  assert.equal(targets.get("peace"), 10, "a lane of day gets a quarter of day's half");
  assert.equal(targets.get("silence"), 10, "a lane of night gets the same share of night's half");
});

test("the lane furthest below its share comes first", () => {
  const rows = underfilledLanes({
    published: ["ace-step-peace.mp3", "ace-step-anger.mp3", "night-peace.mp3"],
    channels: CHANNELS
  });
  // silence holds nothing at all, and it is the whole of a small channel
  assert.equal(rows[0].lane, "silence");
  assert.ok(rows[0].short > 0, "the first row is short of its share");
});

test("a rebuild picks a lane that already has a song", () => {
  // A lane with no song is what the producer fills without being asked, so a
  // rebuild is always a second reading of a teaching the station sings.
  const published = ["ace-step-peace.mp3", "ace-step-anger.mp3", "night-peace.mp3", "night-silence.mp3"];
  for (let draw = 0; draw < 50; draw += 1) {
    const lane = pickRebuildLane({ published, channels: CHANNELS, random: () => draw / 50 });
    assert.ok(lane, "a lane is chosen");
    assert.ok(["peace", "anger", "silence"].includes(lane), `a sung lane was chosen, got ${lane}`);
  }
});

test("the emptiest sung lane comes up most often", () => {
  // anger and silence hold one song each, peace holds two, so peace should be
  // drawn less often: rebuilding is also how the station repairs its balance.
  const published = ["ace-step-peace.mp3", "night-peace.mp3", "ace-step-anger.mp3", "night-silence.mp3"];
  const counts = new Map();
  for (let draw = 0; draw < 400; draw += 1) {
    const lane = pickRebuildLane({ published, channels: CHANNELS, random: Math.random });
    counts.set(lane, (counts.get(lane) ?? 0) + 1);
  }
  assert.ok(counts.get("peace") < counts.get("anger"), "the fuller lane is rebuilt less");
});

test("a catalogue with nothing in it has no lane to rebuild", () => {
  assert.equal(pickRebuildLane({ published: [], channels: CHANNELS }), null);
});

test("a lane is found in the channel that sings it", () => {
  assert.equal(channelForLane("silence", CHANNELS)?.engine, "night");
  assert.equal(channelForLane("anger", CHANNELS)?.engine, "ace-step");
  assert.equal(channelForLane("nowhere", CHANNELS), null);
});

test("a rebuild never picks a lane of a channel this run is not filling", () => {
  // A producer filling only the night programme cannot sing a day lane: there
  // is no channel for it in this run, so the song would be abandoned after the
  // research had already been paid for.
  const nightOnly = [CHANNELS[1]];
  const published = [
    "ace-step-peace.mp3", "ace-step-anger.mp3",
    "night-peace.mp3", "night-silence.mp3"
  ];
  for (let draw = 0; draw < 200; draw += 1) {
    const lane = pickRebuildLane({ published, channels: nightOnly, random: () => draw / 200 });
    assert.ok(["peace", "silence"].includes(lane), `a lane of the night channel was chosen, got ${lane}`);
  }
});
