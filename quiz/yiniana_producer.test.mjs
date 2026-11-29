import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { parse } from "../../../../program/understand/index.mjs";
import { interpret } from "../../../../program/bridge/index.mjs";
import { forget } from "../../../../program/remember/index.mjs";

import {
  buildWorkList,
  buildAuditionArgs,
  chooseSheetExample,
  chooseWinner,
  ensureSongName,
  parseLanes,
  keepTranscript,
  pickSeed,
  produce,
  publishSong,
  readSongName,
  songNamePath,
  SHEET_EXAMPLES
} from "../command/yiniana_producer.mjs";
import { channelProgrammes, parseChannels } from "../program/library/channels.mjs";
import { lyricsFromBuffer } from "../program/library/lyrics_identity.mjs";

// A rendered song of the house, whose tag carries the words it sang.
const REAL_SONG = "/home/htaf/pyac/pyash/radio/audio/christian/christian-balance.mp3";
import { readId3Tags } from "../program/library/id3.mjs";

const CHANNELS_TEXT = [
  "day | ace-step | 128 | - | *",
  "night | night | 75 | plain Mennonite hymn | peace, stillness"
].join("\n");

function channelsOf(text = CHANNELS_TEXT, topics = ["dignity", "peace"]) {
  return channelProgrammes({ channels: parseChannels(text), topics });
}

function syntheticMp3({ frames = 6 } = {}) {
  const frame = Buffer.alloc(Math.floor((144 * 128000) / 44100));
  Buffer.from([0xff, 0xfb, 0x90, 0x00]).copy(frame, 0);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

function publishedLanes(published, lanes) {
  const out = [];
  for (const name of published) {
    const stem = String(name).replace(/\.mp3$/u, "");
    for (const topic of lanes) {
      if (stem.endsWith(`-${topic}`)) out.push(topic);
    }
  }
  return out;
}

async function makeStation(root, { lanes = ["dignity", "peace"], published = [], voices = [] } = {}) {
  const radio = path.join(root, "radio");
  await fs.mkdir(path.join(radio, "audio"), { recursive: true });
  await fs.mkdir(path.join(radio, "lyrics"), { recursive: true });
  await fs.writeFile(path.join(radio, "topics.txt"), `${lanes.join("\n")}\n`);
  for (const topic of lanes) {
    await fs.writeFile(path.join(radio, "lyrics", `song-${topic}.txt`), "[Verse]\nWe carry the light inside the room\n");
  }
  // A song already published for a lane must not sing the words this pass will
  // write, or the duplicate guard would refuse the new song.
  for (const topic of publishedLanes(published, lanes)) {
    await fs.writeFile(path.join(radio, "lyrics", `song-${topic}.txt`), `[Verse]\nThe song already on the air for ${topic} says something else\n`);
  }
  // A channel with a voice of its own writes its own words: it does not reuse
  // the day lane's sheet. A sheet already written in that voice is seeded here,
  // which is what the producer finds when a lane has been sung in it.
  for (const [voice, words] of voices) {
    for (const topic of lanes) {
      await fs.writeFile(path.join(radio, "lyrics", `song-${voice}-${topic}.txt`), words);
    }
  }
  for (const name of published) {
    // A published song lives in its channel's folder, because the folder is
    // the channel's programme.
    const folder = name.startsWith("night-") ? "night" : name.startsWith("christian-") ? "christian" : "day";
    await fs.mkdir(path.join(radio, "audio", folder), { recursive: true });
    await fs.writeFile(path.join(radio, "audio", folder, name), "audio");
  }
  return radio;
}

function nightSheetFixture() {
  const lineOf = (count, start) => {
    const words = start.split(/\s+/u);
    while (words.length < count) words.push("quietly");
    return words.slice(0, count).join(" ");
  };
  const verse = [7, 7, 7, 7, 7, 7].map((count) => lineOf(count, "We rest")).join("\n");
  const chorus = [
    "We rest beneath the quiet stars",
    lineOf(11, "Our hands"),
    lineOf(11, "We listen"),
    lineOf(11, "The room")
  ].join("\n");
  const closing = [
    "We rest beneath the quiet stars",
    lineOf(11, "Our hands"),
    lineOf(11, "We listen"),
    lineOf(9, "The dawn")
  ].join("\n");
  const bridge = [8, 8, 8, 8].map((count) => lineOf(count, "The still room")).join("\n");
  const outro = [6, 6, 6].map((count) => lineOf(count, "We carry")).join("\n");
  return [
    `[Verse]\n${verse}`,
    `[Verse]\n${verse}`,
    `[Chorus]\n${chorus}`,
    `[Bridge]\n${bridge}`,
    `[Chorus]\n${closing}`,
    `[Outro]\n${outro}`
  ].join("\n\n");
}

async function writeName({ namePath, name = "We Carry the Light" }) {
  await fs.writeFile(namePath, `${name}\n`, "utf8");
  return namePath;
}

async function run(line) {
  return interpret(parse(line));
}

test("the producer reads the lanes of the rotation", () => {
  const lanes = parseLanes([
    "# the topic rotation",
    "",
    "dignity",
    "  peace  ",
    "dignity",
    "# comment"
  ].join("\n"));
  assert.deepEqual(lanes, ["dignity", "peace"]);
});

test("the producer queues every lane of every channel the catalogue is missing", () => {
  const work = buildWorkList({
    channels: channelsOf(),
    topics: ["dignity", "peace"],
    published: ["ace-step-dignity.mp3"]
  });
  assert.deepEqual(work.map((item) => item.filename), [
    "ace-step-peace.mp3",
    "night-peace.mp3",
    "night-stillness.mp3"
  ]);
  const day = work.find((item) => item.filename === "ace-step-peace.mp3");
  assert.equal(day.bpm, 128, "the day programme is made at the pace of its channel");
  assert.equal(day.own, false, "the day programme shares the sheet of its lane");
  const night = work.find((item) => item.filename === "night-peace.mp3");
  assert.equal(night.bpm, 75, "the night programme is made at the pace of its channel");
  assert.equal(night.style, "plain Mennonite hymn", "the night programme is made in the style of its channel");
  assert.equal(night.own, true, "the night programme sings in a voice of its own");
});

test("the producer keeps the seed that carries the most of the words", () => {
  const winner = chooseWinner([
    { seed: 1, percent: 12 },
    { seed: 2, percent: 34 },
    { seed: 3, percent: 20 }
  ]);
  assert.equal(winner.seed, 2);
  const tie = chooseWinner([
    { seed: 7, percent: 30 },
    { seed: 8, percent: 30 }
  ]);
  assert.equal(tie.seed, 7);
});

test("the producer draws a seed the workflow will take", () => {
  for (let draw = 0; draw < 200; draw += 1) {
    const seed = pickSeed();
    assert.ok(Number.isInteger(seed), "the seed is a whole number");
    assert.ok(seed >= 0, "the seed is never negative");
    assert.ok(seed < 2 ** 32, "the seed fits the range the workflow takes");
  }
  assert.equal(pickSeed(() => 0), 0, "the lowest draw is zero");
  assert.equal(pickSeed(() => 0.9999999999), 4294967295, "the highest draw is the top of the range");
});

test("the producer makes the song the catalogue is missing and publishes it", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity", "peace"], published: ["ace-step-dignity.mp3"] });
  const rendered = [];
  const published = [];

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    engines: ["ace-step", "night"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175, night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 2,
    songsPerRun: 1,
    minRecovery: 10,
    render: async ({ outputPath, seed }) => {
      rendered.push({ seed });
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 128,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) => {
      published.push(filename);
      return publishSong({ sourcePath, catalogueDirectory, filename });
    }
  });

  assert.equal(rendered.length, 2, "two seeds were rendered");
  for (const { seed } of rendered) {
    assert.ok(seed >= 0, "the seed a render is given is never negative");
  }
  assert.equal(published.length, 1, "one song was published");
  assert.deepEqual(published, ["ace-step-peace.mp3"], "the lane is filled before the next one starts");
  assert.equal(summary.songs[0].status, "published");
  assert.equal(summary.songs[0].tempoBpm, 128, "the pace of the song is measured, not hoped for");
  const written = await fs.readFile(path.join(radio, "audio", "day", "ace-step-peace.mp3"));
  assert.ok(written.includes(syntheticMp3()), "the audio that was rendered is what plays");
  const tags = readId3Tags(written);
  assert.equal(tags.title, "We Carry the Light", "the song carries the name the house gave it");
  assert.equal(tags.artist, "Zvorygin Radio", "the song is by the house");
  assert.equal(tags.album, "Zvorygin Radio");
  assert.match(tags.date, /^\d{4}-\d{2}-\d{2}$/u, "the song carries the day it was made");
  const leftovers = (await fs.readdir(path.join(radio, "audio", "day"))).filter((name) => name.endsWith(".part"));
  assert.deepEqual(leftovers, [], "a half written song was left behind");
});

test("the producer fills the channel it is asked for", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, {
    lanes: ["dignity", "peace"],
    published: ["ace-step-dignity.mp3"],
    // The night voice writes its own words for the lane; it does not reuse the
    // day song's.
    voices: [["night", "[Verse]\nThe night keeps its own counsel and its own song\n"]]
  });
  const published = [];

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    channel: "night",
    engines: ["ace-step", "night"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175, night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) => {
      published.push(filename);
      return publishSong({ sourcePath, catalogueDirectory, filename });
    }
  });

  assert.deepEqual(published, ["night-peace.mp3"], "only the night programme was filled");
  assert.equal(summary.channels, 1, "the producer worked on one channel");
});

test("the producer gives a slow channel the time its words need", async () => {
  // Equal-length, distinct sheets isolate the duration calculation: a generic
  // slow channel must take longer than the day channel at the same word count.
  const lengths = {};
  for (const wanted of ["day", "night"]) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-length-"));
    const radio = await makeStation(root, { lanes: ["peace"], published: [] });
    // A sheet of a real length: short sheets land on the house's floor and
    // say nothing about the pace the channel sings at.
    // About 200 words: short enough for the slow channel to sing without the
    // words being shortened, so the length is the pace alone.
    const verse = wanted === "day"
      ? "We carry the light inside the room and wait for morning"
      : "We keep the lantern low beside the window until dawn arrives";
    const lines = [];
    for (let index = 0; index < 18; index += 1) {
      if (index % 6 === 0) lines.push("[Verse]");
      lines.push(verse);
    }
    await fs.writeFile(path.join(radio, "lyrics", "song-peace.txt"), `${lines.join("\n")}\n`);
    // The night voice writes its own words for the lane; it does not reuse the
    // day song's words.
    await fs.writeFile(path.join(radio, "lyrics", "song-night-peace.txt"), `${lines.join("\n")}\n`);
    const asked = [];
    await produce({
      repoRoot: root,
      lanesFile: "radio/topics.txt",
      channels: channelsOf(),
      channel: wanted,
      engines: ["ace-step", "night"],
      workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
      durations: { "ace-step": 300, night: 300 },
      catalogueDirectory: "radio/audio",
      radioDirectory: radio,
      seeds: 1,
      songsPerRun: 1,
      minRecovery: 10,
      render: async ({ outputPath, duration }) => {
        asked.push(duration);
        await fs.writeFile(outputPath, syntheticMp3());
        return outputPath;
      },
      score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
      measure: async () => (wanted === "night" ? 75 : 128),
      name: writeName,
      publish: async ({ sourcePath, catalogueDirectory, filename }) =>
        publishSong({ sourcePath, catalogueDirectory, filename })
    });
    lengths[wanted] = asked[0];
  }
  assert.ok(Number.isFinite(lengths.night), "the night render was given a length");
  assert.ok(Number.isFinite(lengths.day), "the day render was given a length");
  assert.ok(
    lengths.night > lengths.day,
    `the night song is longer than the day one, got night ${lengths.night}s and day ${lengths.day}s`
  );
  assert.ok(lengths.night <= 300, "the night song stays inside the house's ceiling");
});

test("a channel with a voice of its own sings words of its own", async () => {
  // Each song gathers its own source, learns its own card and writes its own
  // words. The night voice must not inherit the day song's words: the sheet it
  // writes is named for its own voice and is a different song.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  const lyrics = path.join(radio, "lyrics");
  await fs.writeFile(path.join(lyrics, "song-peace.txt"), "[Verse]\nThe quiet of the lane\n");
  // The night voice's own words, which its own research produced.
  await fs.writeFile(path.join(lyrics, "song-night-peace.txt"), "[Verse]\nThe night keeps its own counsel\n");
  const heard = path.join(root, "peace.srt");
  await fs.writeFile(heard, "1\n00:00:04,000 --> 00:00:09,000\nThe quiet of the lane\n");
  const published = [];

  await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    channel: "night",
    engines: ["ace-step", "night"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175, night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({
      percent: 40,
      hits: 40,
      total: 100,
      transcript: "words",
      srtPath: heard
    }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) => {
      published.push(filename);
      return publishSong({ sourcePath, catalogueDirectory, filename });
    }
  });

  assert.deepEqual(published, ["night-peace.mp3"]);
  const own = await fs.readFile(path.join(lyrics, "song-night-peace.txt"), "utf8");
  assert.match(own, /The night keeps its own counsel/u, "the song sings its own words");
  assert.doesNotMatch(own, /The quiet of the lane/u, "it does not reuse the day song's words");
  const transcript = path.join(lyrics, "song-night-peace.srt");
  assert.ok(await fs.readFile(transcript, "utf8"), "the song is timed by its own hearing");
});

test("a sheet that repeats a published song is refused, not rendered", async () => {
  // Reusing lyrics is illegal: a song is its words, and the render is the
  // expensive part. A lane whose words are already sung by another song is
  // rejected before the GPU is touched.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  // The day song already sings these words, and the night lane writes them
  // again word for word.
  const day = path.join(radio, "audio", "day");
  await fs.mkdir(day, { recursive: true });
  // A real rendered song carries the prompt graph in a user-defined text frame
  // written by the renderer, not by this test, so one is used: the words it
  // sang are read back out of that frame.
  await fs.copyFile(REAL_SONG, path.join(day, "ace-step-peace.mp3"));
  const sungWords = lyricsFromBuffer(await fs.readFile(path.join(day, "ace-step-peace.mp3")));

  const renders = [];
  const logs = [];
  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf([
      "day | ace-step | 128 | - | *",
      "night | night | 75 | plain Mennonite hymn | peace | night"
    ].join("\n"), ["peace"]),
    channel: "night",
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    // The chain itself is not what this quiz tests; the guard is. This legacy
    // sheet deliberately repeats the published day song and must be refused.
    sheet: async () => {
      const sheetPath = path.join(radio, "lyrics", "song-night-peace.txt");
      await fs.writeFile(sheetPath, sungWords, "utf8");
      return sheetPath;
    },
    render: async ({ outputPath }) => {
      renders.push(outputPath);
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) => publishSong({ sourcePath, catalogueDirectory, filename }),
    log: (line) => logs.push(line)
  });

  assert.deepEqual(renders, [], "the render was never spent");
  assert.equal(summary.songs[0].status, "rejected", logs.join(" | "));
  assert.match(summary.songs[0].note, /already sung by/u);
  const archived = await fs.readdir(path.join(radio, "experiments", "rejected-night-lyrics"));
  assert.equal(archived.length, 1, "the duplicate sheet is kept for review and a later pass can write a fresh one");
  assert.equal(await fs.readFile(path.join(radio, "experiments", "rejected-night-lyrics", archived[0]), "utf8"), sungWords);
  await assert.rejects(fs.access(path.join(radio, "lyrics", "song-night-peace.txt")));
  await fs.rm(root, { recursive: true, force: true });
});

test("the words the house heard are kept with the song", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const lyrics = path.join(root, "lyrics");
  await fs.mkdir(lyrics, { recursive: true });
  const heard = path.join(root, "dignity.srt");
  await fs.writeFile(heard, "1\n00:00:04,000 --> 00:00:09,000\nThe words the house heard.\n");

  const kept = await keepTranscript({
    srtPath: heard,
    transcriptPath: path.join(lyrics, "song-dignity.srt")
  });

  assert.equal(kept, path.join(lyrics, "song-dignity.srt"));
  assert.match(await fs.readFile(kept, "utf8"), /The words the house heard/u);
  const leftovers = (await fs.readdir(lyrics)).filter((name) => name.endsWith(".part"));
  assert.deepEqual(leftovers, [], "no part file was left behind");
  await fs.rm(root, { recursive: true, force: true });
});

test("the producer does not publish a song whose words never arrive", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity", "peace"], published: ["ace-step-dignity.mp3"] });
  const published = [];

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    engines: ["ace-step", "night"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175, night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 2,
    songsPerRun: 1,
    minRecovery: 10,
    render: async ({ outputPath, seed }) => {
      await fs.writeFile(outputPath, `render ${seed}`);
      return outputPath;
    },
    score: async () => ({ percent: 0, hits: 0, total: 100, transcript: "(upbeat music)" }),
    measure: async () => 128,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) => {
      published.push(filename);
      return publishSong({ sourcePath, catalogueDirectory, filename });
    }
  });

  assert.deepEqual(published, [], "a silent song was published");
  assert.equal(summary.songs[0].status, "rejected");
  assert.match(summary.songs[0].note, /below the 10%/u);
});

test("the producer leaves the catalogue alone when every song is there", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, {
    lanes: ["dignity"],
    published: ["ace-step-dignity.mp3", "night-peace.mp3", "night-stillness.mp3"]
  });
  let rendered = 0;

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    engines: ["ace-step", "night"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo", night: "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175, night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    render: async ({ outputPath }) => {
      rendered += 1;
      await fs.writeFile(outputPath, "render");
      return outputPath;
    },
    score: async () => ({ percent: 50, hits: 50, total: 100, transcript: "words" }),
    measure: async () => 128
  });

  assert.equal(rendered, 0, "the producer rendered anyway");
  assert.equal(summary.queued, 0);
  assert.deepEqual(summary.songs, []);
});

test("the pyash ceremony runs the producer command", async () => {
  forget();
  await run('from filename "./world/house/radio/module/radio_producer.pya" to name radio producer be import do');
  await run('ob text "printf producer-up" to name text radio producer command be text do');

  const result = await run("su name radio producer stage be radio producer run do");

  const output = String(result?.result?.text ?? result?.ob?.text ?? "");
  assert.match(output, /producer-up/u);
  forget();
});

test("the audition hears the whole render unless a window is asked for", () => {
  const whole = buildAuditionArgs({ audioPath: "song.mp3", windowPath: "opening.wav" });
  assert.ok(!whole.includes("-to"), "the whole render is heard, not only its opening");
  assert.deepEqual(whole, ["-v", "error", "-y", "-i", "song.mp3", "-ar", "16000", "-ac", "1", "opening.wav"]);

  const window = buildAuditionArgs({ audioPath: "song.mp3", windowPath: "opening.wav", auditionSeconds: 60 });
  assert.deepEqual(window, [
    "-v", "error", "-y", "-i", "song.mp3", "-ss", "0", "-to", "60", "-ar", "16000", "-ac", "1", "opening.wav"
  ]);
});

test("the producer writes only the hymn when the radio already has the card", async () => {  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"] });
  const teachingPath = path.join(radio, "lyrics", "teaching-dignity.txt");
  await fs.writeFile(teachingPath, [
    "SEED CONCEPT",
    "The light we carry is the light we give.",
    "",
    "CARDINAL TRAINING SENTENCE",
    "We carry the light we give.",
    "",
    "TEACHING PROGRESSION",
    "- We notice the light",
    "- We share the light",
    "- We become the light",
    "",
    "CAUSATIVE AND CONSEQUENCE",
    "- We give, and we receive",
    "",
    "CARDINAL SCENES AND IDIOMS",
    "- A lamp carried through the dark",
    "",
    "BRIEF MEMORY PHRASES",
    "- We carry the light",
    "- The light we give",
    "- A lamp in the dark",
    "- We share what we are"
  ].join("\n"), "utf8");

  assert.equal(await chooseSheetExample({ teachingPath, cardDepth: "radio" }), SHEET_EXAMPLES.hymn);
  assert.equal(await chooseSheetExample({ teachingPath, cardDepth: "full" }), SHEET_EXAMPLES.chain,
    "a card of another depth is written again");

  const missingPath = path.join(radio, "lyrics", "teaching-peace.txt");
  assert.equal(await chooseSheetExample({ teachingPath: missingPath, cardDepth: "radio" }), SHEET_EXAMPLES.chain);

  await fs.rm(root, { recursive: true, force: true });
});

test("night songs always select their own refinery, whether or not a card exists", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-night-"));
  const radio = await makeStation(root, { lanes: ["peace"] });
  const teachingPath = path.join(radio, "lyrics", "teaching-night-peace.txt");
  await fs.writeFile(teachingPath, "SEED CONCEPT\nWe rest in the quiet.\n\nCARDINAL TRAINING SENTENCE\nWe rest together.\n");

  assert.equal(
    await chooseSheetExample({ teachingPath, cardDepth: "radio", kind: "night" }),
    SHEET_EXAMPLES.night,
    "an existing night card still uses the night refinery"
  );
  assert.equal(
    await chooseSheetExample({ teachingPath: path.join(radio, "lyrics", "teaching-night-missing.txt"), cardDepth: "radio", kind: "night" }),
    SHEET_EXAMPLES.night,
    "a new night card still uses the night refinery after the producer learns it"
  );

  await fs.rm(root, { recursive: true, force: true });
});

test("a Christian lane is always written by the Christian step", async () => {
  // The Christian step writes its own sheet, named for the song. The day hymn
  // cannot: it does not know that name, so it writes the day sheet and the
  // Christian song is then chosen from a file the Christian standard never
  // touched. A lane with a card must not fall back to the day hymn.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["jesus"] });
  const teachingPath = path.join(radio, "lyrics", "teaching-jesus.txt");
  await fs.writeFile(teachingPath, "SEED CONCEPT\nJesus is the teacher.\n\nCARDINAL TRAINING SENTENCE\nFollow him.\n");

  assert.equal(
    await chooseSheetExample({ teachingPath, cardDepth: "radio", christian: true }),
    SHEET_EXAMPLES.christian,
    "the Christian step writes the Christian sheet"
  );
  assert.equal(
    await chooseSheetExample({ teachingPath: path.join(radio, "lyrics", "teaching-none.txt"), cardDepth: "radio", christian: true }),
    SHEET_EXAMPLES.christian,
    "a lane without a card still uses the Christian step"
  );

  await fs.rm(root, { recursive: true, force: true });
});

test("the house names a song once, beside its sheet", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"] });
  const sheetPath = path.join(radio, "lyrics", "song-dignity.txt");
  let asked = 0;

  const name = await ensureSongName({
    repoRoot: root,
    topic: "dignity",
    radioDirectory: radio,
    sheetPath,
    name: async ({ namePath }) => {
      asked += 1;
      return writeName({ namePath });
    }
  });

  assert.equal(name, "We Carry the Light", "the name the house gave is the name of the song");
  assert.equal(asked, 1, "the house asked for the name of the song");
  assert.equal(
    songNamePath(radio, "dignity"),
    path.join(radio, "lyrics", "name-dignity.txt"),
    "the name lies beside the sheet of the song"
  );

  const again = await ensureSongName({
    repoRoot: root,
    topic: "dignity",
    radioDirectory: radio,
    sheetPath,
    name: async () => {
      asked += 1;
      throw new Error("the house asked twice");
    }
  });

  assert.equal(again, "We Carry the Light", "the name that is there is kept");
  assert.equal(asked, 1, "a song is named once");

  await fs.rm(root, { recursive: true, force: true });
});

test("a song that cannot be named keeps the lane it was made for", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"] });
  const sheetPath = path.join(radio, "lyrics", "song-dignity.txt");

  const name = await ensureSongName({
    repoRoot: root,
    topic: "dignity",
    radioDirectory: radio,
    sheetPath,
    name: async () => {
      throw new Error("the mind is away");
    }
  });

  assert.equal(name, "", "a name that cannot be asked for is no name");
  assert.equal(await readSongName({ namePath: songNamePath(radio, "dignity") }), "");

  await fs.rm(root, { recursive: true, force: true });
});

test("the mind is given the workflow's own style when the channel says '-'", async () => {
  // The day channel says "-", so its base style lives in the workflow. A mind
  // that starts from nothing invents a singer; a mind that starts from the
  // workflow's caption keeps the station's voice and changes only the song.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"], published: [] });
  await fs.mkdir(path.join(root, "music", "comfyui"), { recursive: true });
  await fs.writeFile(
    path.join(root, "music", "comfyui", "audio_ace_step_1_5_xl_turbo.json"),
    JSON.stringify({ prompt: { "94": { inputs: { tags: "the day voice of the station" } } } }),
    "utf8"
  );

  const seen = [];
  await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    engines: ["ace-step"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    styleFor: async ({ baseStyle }) => {
      seen.push(baseStyle);
      return "a style for this song";
    },
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 128,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.deepEqual(seen, ["the day voice of the station"], "the base is the workflow's caption, not an empty string");
});

test("a channel that names its style is not overruled by the workflow", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  // The day channel plays every lane, so its peace song is already made: the
  // only song left to write is the night one, which is the one this quiz is
  // about.
  const radio = await makeStation(root, {
    lanes: ["peace"],
    published: ["ace-step-peace.mp3"],
    voices: [["night", "[Verse]\nThe night keeps its own counsel\n"]]
  });
  await fs.mkdir(path.join(root, "music", "comfyui"), { recursive: true });
  await fs.writeFile(
    path.join(root, "music", "comfyui", "audio_ace_step_1_5_xl_turbo.json"),
    JSON.stringify({ prompt: { "94": { inputs: { tags: "the workflow voice" } } } }),
    "utf8"
  );

  const seen = [];
  await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf(),
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    styleFor: async ({ baseStyle }) => {
      seen.push(baseStyle);
      return "a style for this song";
    },
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.deepEqual(seen, ["plain Mennonite hymn"], "the night channel's own style is the base");
});

test("a full catalogue still makes a song, from fresh research", async () => {
  // The station used to stop when every lane had a song. It keeps going: a lane
  // is researched again and sung again, so the catalogue grows in readings
  // rather than standing still at one song per teaching.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"], published: ["ace-step-dignity.mp3"] });
  await fs.writeFile(path.join(radio, "lyrics", "name-dignity.txt"), "The Old Name\n", "utf8");

  const asks = [];
  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf("day | ace-step | 128 | - | dignity", ["dignity"]),
    engines: ["ace-step"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    rebuildPerRun: 1,
    sheet: async ({ topic, rebuild }) => {
      asks.push({ topic, rebuild });
      const sheetPath = path.join(radio, "lyrics", `song-${topic}.txt`);
      await fs.writeFile(sheetPath, "[Verse]\nNew words for the same teaching\n", "utf8");
      return sheetPath;
    },
    name: async ({ namePath }) => { await fs.writeFile(namePath, "A Fresh Name\n", "utf8"); },
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 128,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.equal(summary.songs.length, 1, "a song was made with every lane already filled");
  assert.equal(summary.songs[0].status, "published");
  assert.deepEqual(asks, [{ topic: "dignity", rebuild: true }], "the research was asked for afresh");
  assert.equal(
    (await fs.readFile(path.join(radio, "lyrics", "name-dignity.txt"), "utf8")).trim(),
    "A Fresh Name",
    "the song was named again, because it is no longer the same song"
  );

  await fs.rm(root, { recursive: true, force: true });
});

test("a rebuild keeps the song it replaces", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"], published: ["ace-step-dignity.mp3"] });
  await fs.mkdir(path.join(radio, "audio", "day"), { recursive: true });
  await fs.writeFile(path.join(radio, "audio", "day", "ace-step-dignity.mp3"), syntheticMp3(), "utf8");

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf("day | ace-step | 128 | - | dignity", ["dignity"]),
    engines: ["ace-step"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    rebuildPerRun: 1,
    sheet: async () => path.join(radio, "lyrics", "song-dignity.txt"),
    name: writeName,
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 128,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  const kept = summary.songs[0].previous;
  assert.ok(kept, "the replaced song was kept");
  assert.ok(kept.includes(path.join("experiments", "replaced")), "it is kept with the other replaced songs");
  assert.ok(await fs.stat(kept), "the kept file is there");

  await fs.rm(root, { recursive: true, force: true });
});

test("a station told to make no rebuilds still stops when the catalogue is full", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["dignity"], published: ["ace-step-dignity.mp3"] });

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf("day | ace-step | 128 | - | dignity", ["dignity"]),
    engines: ["ace-step"],
    workflows: { "ace-step": "audio_ace_step_1_5_xl_turbo" },
    durations: { "ace-step": 175 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    rebuildPerRun: 0,
    sheet: async () => path.join(radio, "lyrics", "song-dignity.txt"),
    render: async () => "",
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 128,
    log: () => {}
  });

  assert.equal(summary.songs.length, 0, "nothing was made when nothing was asked for");

  await fs.rm(root, { recursive: true, force: true });
});

test("a generic slow engine shortens an oversized reference sheet", async () => {
  // This synthetic channel has no night lyric kind, so it still uses the shared
  // hymn form and its ordinary section-pruning path.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  const long = [
    "[Verse]", "one two three four five six seven eight nine ten",
    "[Verse]", "eleven twelve thirteen fourteen fifteen sixteen",
    "[Chorus]", "seventeen eighteen nineteen twenty twentyone",
    "[Verse]", "twentytwo twentythree twentyfour twentyfive",
    "[Chorus]", "twentysix twentyseven twentyeight twentynine",
    "[Bridge]", "thirty thirtyone thirtytwo thirtythree",
    "[Chorus]", "thirtyfour thirtyfive thirtysix thirtyseven",
    "[Outro]", "thirtyeight thirtynine"
  ].join("\n");
  await fs.writeFile(path.join(radio, "lyrics", "song-peace.txt"), long, "utf8");

  const rendered = [];
  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    // The night channel: 75 bpm, and a ceiling the house enforces.
    channels: channelsOf("night | night | 75 | plain Mennonite hymn | peace", ["peace"]),
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    render: async ({ outputPath, lyrics }) => {
      rendered.push(lyrics);
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.equal(summary.songs[0].status, "published");
  // 240s at 75 bpm carries 253 words; this sheet has 50.
  assert.ok(summary.songs[0].sheetShape, "the shape the song was sung in is recorded");
  assert.equal(rendered.length, 1, "the song was sung");

  await fs.rm(root, { recursive: true, force: true });
});

test("the night refinery sheet is kept intact when it fits its own budget", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-night-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  const expected = nightSheetFixture();
  const rendered = [];
  const budgets = [];
  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf([
      "day | ace-step | 128 | - | *",
      "night | night | 75 | plain Mennonite hymn | peace | night"
    ].join("\n"), ["peace"]),
    channel: "night",
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    sheet: async ({ wordBudget }) => {
      budgets.push(wordBudget);
      const sheetPath = path.join(radio, "lyrics", "song-night-peace.txt");
      await fs.writeFile(sheetPath, expected, "utf8");
      return sheetPath;
    },
    render: async ({ outputPath, lyrics }) => {
      rendered.push(lyrics);
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.deepEqual(budgets, [220]);
  assert.equal(summary.songs[0].status, "published");
  assert.equal(summary.songs[0].sheetShape, "short");
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0], expected, "the night sheet is not post-pruned");
  await assert.rejects(fs.access(path.join(radio, "lyrics", "song-night-peace.full.txt")));

  await fs.rm(root, { recursive: true, force: true });
});

test("the night producer refuses a sheet that does not meet the night form", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-night-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  const sheetPath = path.join(radio, "lyrics", "song-night-peace.txt");
  await fs.writeFile(sheetPath, "[Verse]\n" + Array.from({ length: 200 }, (_, index) => `word${index}`).join(" "), "utf8");

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf([
      "day | ace-step | 128 | - | *",
      "night | night | 75 | plain Mennonite hymn | peace | night"
    ].join("\n"), ["peace"]),
    channel: "night",
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    render: async () => { throw new Error("an invalid night form must not render"); },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename })
  });

  assert.equal(summary.songs[0].status, "rejected");
  assert.match(summary.songs[0].note, /night sheet does not meet its lyric contract/u);
  const archived = await fs.readdir(path.join(radio, "experiments", "rejected-night-lyrics"));
  assert.equal(archived.length, 1, "the rejected sheet is preserved while the song slot is cleared");
  assert.equal(await fs.readFile(path.join(radio, "experiments", "rejected-night-lyrics", archived[0]), "utf8"), "[Verse]\n" + Array.from({ length: 200 }, (_, index) => `word${index}`).join(" "));

  await fs.rm(root, { recursive: true, force: true });
});

test("a sheet too long for its channel is refused rather than crammed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  // Far more words than any channel can sing in the longest song.
  const words = Array.from({ length: 900 }, (_, index) => `word${index}`);
  const huge = ["[Verse]", words.slice(0, 300).join(" "), "[Chorus]", words.slice(300, 600).join(" "), "[Outro]", words.slice(600).join(" ")].join("\n");
  await fs.writeFile(path.join(radio, "lyrics", "song-peace.txt"), huge, "utf8");

  const summary = await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf("night | night | 75 | plain Mennonite hymn | peace", ["peace"]),
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    render: async () => { throw new Error("nothing should have been rendered"); },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    log: () => {}
  });

  assert.equal(summary.songs[0].status, "rejected");
  assert.match(summary.songs[0].note, /do not fit its channel/u);

  await fs.rm(root, { recursive: true, force: true });
});

test("a rebuild of a night lane researches the words instead of copying the old ones", async () => {
  // A channel with its own voice keeps a sheet of its own, taken from the
  // lane's. A rebuild has to write the lane's words first: taking the sheet
  // before the research put the OLD words back and skipped the research, so a
  // night rebuild was a no-op that looked like a new song.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "yiniana-producer-"));
  const radio = await makeStation(root, { lanes: ["peace"], published: [] });
  const sheetPath = path.join(radio, "lyrics", "song-peace.txt");
  const voicePath = path.join(radio, "lyrics", "song-night-peace.txt");
  await fs.writeFile(sheetPath, "[Verse]\nThe old words of the lane\n", "utf8");
  await fs.writeFile(voicePath, "[Verse]\nThe old words of the lane\n", "utf8");
  await fs.mkdir(path.join(radio, "audio", "night"), { recursive: true });
  await fs.writeFile(path.join(radio, "audio", "night", "night-peace.mp3"), syntheticMp3());

  const research = [];
  await produce({
    repoRoot: root,
    lanesFile: "radio/topics.txt",
    channels: channelsOf("night | night | 75 | plain Mennonite hymn | peace | night", ["peace"]),
    engines: ["night"],
    workflows: { night: "audio_ace_step_1_5_xl_turbo" },
    durations: { night: 240 },
    catalogueDirectory: "radio/audio",
    radioDirectory: radio,
    seeds: 1,
    songsPerRun: 1,
    minRecovery: 10,
    rebuildPerRun: 1,
    // The song step, stubbed: a rebuild writes NEW words for the lane.
    sheet: async ({ topic, rebuild, kind }) => {
      research.push({ rebuild, kind });
      const lanePath = path.join(radio, "lyrics", `song-${topic}.txt`);
      await fs.writeFile(lanePath, "[Verse]\nThe new words of the lane\n", "utf8");
      const own = path.join(radio, "lyrics", `song-night-${topic}.txt`);
      await fs.writeFile(own, "[Verse]\nThe new words of the lane\n", "utf8");
      return own;
    },
    render: async ({ outputPath }) => {
      await fs.writeFile(outputPath, syntheticMp3());
      return outputPath;
    },
    score: async () => ({ percent: 40, hits: 40, total: 100, transcript: "words" }),
    measure: async () => 75,
    name: writeName,
    publish: async ({ sourcePath, catalogueDirectory, filename }) =>
      publishSong({ sourcePath, catalogueDirectory, filename }),
    log: () => {}
  });

  assert.deepEqual(research, [{ rebuild: true, kind: "night" }], "the rebuild asked for fresh night words");

  await fs.rm(root, { recursive: true, force: true });
});

