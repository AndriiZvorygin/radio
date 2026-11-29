import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import {
  buildSongPath,
  buildSourcePath,
  buildTeachingPath,
  buildTopicPattern,
  collectTopicExcerpts,
  DEFAULT_MAX_SOURCE_BYTES,
  readCardFromResult,
  runLyricsChain,
  slugifyTopic,
  verifySongStructure,
  writeFileAtomic
} from "../command/yiniana_lyrics_chain.mjs";

const VALID_CARD = [
  "SEED CONCEPT",
  "Dignity is the honour that resides inside your own reality.",
  "",
  "CARDINAL TRAINING SENTENCE",
  "Dignity is the honour you carry regardless of the weather outside.",
  "",
  "TEACHING PROGRESSION",
  "We recognise the gates that guard the inner temple.",
  "",
  "ORTHOGONAL FEATURES",
  "The dignity of reality feels sacred.",
  "",
  "SURPRISES AND MISUNDERSTANDINGS",
  "It is often necessary to be undignified in order to be spontaneous.",
  "",
  "AFFAIRS OR ACTIVITIES",
  "We take pride in ourselves and trust our guidance.",
  "",
  "CAUSATIVE AND CONSEQUENCE",
  "When we judge ourselves on intentions, wholeness enters our life.",
  "",
  "CARDINAL SCENES AND IDIOMS",
  "The lions guarding the gate mark the process of transformation.",
  "",
  "BRIEF MEMORY PHRASES",
  "- Feet on the right track",
  "- Remember who you are",
  "- Dignity of your reality",
  "- Judge on intentions",
  "",
  "CONCEPT RELATIONS",
  "Dignity connects directly to free will."
].join("\n");

async function makeCorpus(root) {
  await fs.mkdir(path.join(root, "1999"), { recursive: true });
  await fs.writeFile(
    path.join(root, "1999", "0101.txt"),
    [
      "A line about peace and quiet.",
      "Another line that never mentions the topic.",
      "Peace is the quiet after the storm."
    ].join("\n"),
    "utf8"
  );
  await fs.writeFile(
    path.join(root, "1999", "0102.txt"),
    "Nothing here at all.\n",
    "utf8"
  );
  await fs.mkdir(path.join(root, "2000"), { recursive: true });
  await fs.writeFile(
    path.join(root, "2000", "0202.txt"),
    "Peace peace peace is the only word that matters here.\n",
    "utf8"
  );
}


// The artifacts folder is gitignored, so a fresh checkout does not have it.
// The tests create their own scratch space; they should not depend on it.
async function makeTempDir(prefix) {
  const parent = path.join(process.cwd(), "artifacts");
  await fs.mkdir(parent, { recursive: true });
  return fs.mkdtemp(path.join(parent, prefix));
}

test("slugifyTopic keeps single words and refuses multi-word topics", () => {
  assert.equal(slugifyTopic("dignity"), "dignity");
  assert.throws(() => slugifyTopic("two words"), /single word/u);
  assert.throws(() => slugifyTopic(""), /single word/u);
});

test("topic paths land under the radio lyrics folder", () => {
  assert.equal(buildSourcePath("/radio", "dignity"), "/radio/lyrics/source-dignity.txt");
  assert.equal(buildTeachingPath("/radio", "dignity"), "/radio/lyrics/teaching-dignity.txt");
  assert.equal(buildSongPath("/radio", "dignity"), "/radio/lyrics/song-dignity.txt");
});

test("buildTopicPattern matches the word and not its neighbours", () => {
  const pattern = buildTopicPattern("peace");
  assert.equal(pattern.test("peace and quiet"), true);
  assert.equal(pattern.test("peaceful noise"), false);
  assert.equal(pattern.test("dispeace"), false);
});

test("collectTopicExcerpts finds the lines and their context", async () => {
  const root = await makeTempDir("lyrics-chain-");
  await makeCorpus(root);

  const result = await collectTopicExcerpts({ corpusDir: root, topic: "peace" });

  assert.ok(result.matches >= 3);
  assert.ok(result.text.includes("1999/0101.txt:1:"));
  assert.ok(result.text.includes("2000/0202.txt:1:"));
  assert.equal(result.files.length, 2);

  await fs.rm(root, { recursive: true, force: true });
});

test("collectTopicExcerpts follows linked corpus directories", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const real = path.join(root, "real");
  await fs.mkdir(real, { recursive: true });
  await fs.writeFile(path.join(real, "0303.txt"), "Healing arrives quietly.\n", "utf8");
  await fs.symlink(real, path.join(root, "linked"), "dir");

  const result = await collectTopicExcerpts({ corpusDir: path.join(root, "linked"), topic: "healing" });

  assert.equal(result.matches, 1);
  assert.ok(result.text.includes("0303.txt:1:Healing arrives quietly."));

  await fs.rm(root, { recursive: true, force: true });
});

test("collectTopicExcerpts stays inside its bounds", async () => {
  const root = await makeTempDir("lyrics-chain-");
  await makeCorpus(root);

  const result = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxFiles: 1 });

  assert.equal(result.files.length, 1);

  await fs.rm(root, { recursive: true, force: true });
});

test("collectTopicExcerpts skips an oversized random file and keeps searching", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const small = path.join(root, "small.txt");
  const large = path.join(root, "large.txt");
  await fs.writeFile(small, "Love rests quietly here.\n", "utf8");
  await fs.writeFile(large, `Love ${"gentle ".repeat(50)}\n`, "utf8");

  const result = await collectTopicExcerpts({
    corpusDir: root,
    topic: "love",
    files: [small, large],
    random: () => 0,
    contextLines: 0,
    maxSourceBytes: 64
  });

  assert.deepEqual(result.files, ["small.txt"], "an oversized draw does not starve a valid excerpt");
  assert.match(result.text, /Love rests quietly here/u);
  assert.ok(Buffer.byteLength(result.text, "utf8") <= 64, "the source budget remains enforced");

  await fs.rm(root, { recursive: true, force: true });
});

test("writeFileAtomic leaves the target in place and no temp file behind", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const target = path.join(root, "nested", "song.txt");

  await writeFileAtomic(target, "the song\n");

  assert.equal(await fs.readFile(target, "utf8"), "the song\n");
  const entries = await fs.readdir(path.dirname(target));
  assert.deepEqual(entries, ["song.txt"]);

  await fs.rm(root, { recursive: true, force: true });
});

test("readCardFromResult follows the verbose result file", async () => {
  assert.equal(readCardFromResult("SEED CONCEPT\nsomething\n"), "SEED CONCEPT\nsomething");
  const root = await makeTempDir("lyrics-chain-");
  const cardPath = path.join(root, "card.txt");
  await fs.writeFile(cardPath, "SEED CONCEPT\nfrom the file\n", "utf8");
  assert.equal(readCardFromResult(`FINAL_RESULT_FILE: ${cardPath}\n`), "SEED CONCEPT\nfrom the file");
  await fs.rm(root, { recursive: true, force: true });
});

test("runLyricsChain writes the source and the teaching, and refuses a broken card", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  const radio = path.join(root, "radio");
  await makeCorpus(corpus);

  const result = await runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    runLearn: async () => ({ card: VALID_CARD, stderr: "" })
  });

  assert.equal(result.teachingPath, buildTeachingPath(radio, "peace"));
  assert.ok((await fs.readFile(result.sourcePath, "utf8")).includes("1999/0101.txt:1:"));
  assert.equal(await fs.readFile(result.teachingPath, "utf8"), VALID_CARD);

  await assert.rejects(() => runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    runLearn: async () => ({ card: "SEED CONCEPT\nnothing else\n", stderr: "" })
  }), /learn card defective/u);

  await fs.rm(root, { recursive: true, force: true });
});

test("runLyricsChain fails loudly when the corpus has nothing on the topic", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  await makeCorpus(corpus);

  await assert.rejects(() => runLyricsChain({
    topic: "nowhere",
    radioDir: path.join(root, "radio"),
    corpusDir: corpus
  }), /no channeling excerpts/u);

  await fs.rm(root, { recursive: true, force: true });
});

test("verifySongStructure reads the bracketed section tags", () => {
  const full = [
    "[Verse]",
    "Walking in our sovereign light,",
    "[Verse]",
    "We sew honor where broken fabric meets,",
    "[Chorus]",
    "We recognise stately dignity",
    "[Verse]",
    "The loom runs steady as the morning rises,",
    "[Chorus]",
    "We recognise stately dignity",
    "[Bridge]",
    "Accept sorrow, watch the dark weave gold,",
    "[Chorus]",
    "We recognise stately dignity",
    "[Outro]",
    "Bright beauty lives inside us always."
  ].join("\n");

  const verdict = verifySongStructure(full);
  assert.equal(verdict.ok, true);
  assert.equal(verdict.ordered, true);
  assert.deepEqual(verdict.tags, [
    "verse",
    "verse",
    "chorus",
    "verse",
    "chorus",
    "bridge",
    "chorus",
    "outro"
  ]);

  const partial = verifySongStructure("[Verse]One\n[Chorus]Two\n");
  assert.equal(partial.ok, false);
  assert.ok(partial.missing.includes("verse"));
  assert.ok(partial.missing.includes("chorus"));
  assert.ok(partial.missing.includes("bridge"));
  assert.ok(partial.missing.includes("outro"));
});

test("verifySongStructure rejects a sheet whose sections are out of the reference order", () => {
  const shuffled = [
    "[Verse]",
    "One",
    "[Verse]",
    "Two",
    "[Verse]",
    "Three",
    "[Chorus]",
    "Four",
    "[Bridge]",
    "Five",
    "[Chorus]",
    "Six",
    "[Chorus]",
    "Seven",
    "[Outro]",
    "Eight"
  ].join("\n");

  const verdict = verifySongStructure(shuffled);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.ordered, false);
  assert.deepEqual(verdict.missing, []);
});

function nightSheet() {
  const lineOf = (count, start) => {
    const words = start.split(/\s+/u);
    while (words.length < count) words.push("quietly");
    return words.slice(0, count).join(" ");
  };
  const verse = [7, 7, 7, 7, 7, 7].map((count) => lineOf(count, "We rest")).join("\n");
  const hook = "We rest beneath the quiet stars";
  const chorus = [hook, lineOf(11, "Our hands"), lineOf(11, "We listen"), lineOf(11, "The room")].join("\n");
  const closing = [hook, lineOf(11, "Our hands"), lineOf(11, "We listen"), lineOf(9, "The dawn")].join("\n");
  const bridge = [8, 8, 8, 8].map((count) => lineOf(count, "The still room")).join("\n");
  const outro = [6, 6, 6].map((count) => lineOf(count, "We carry" )).join("\n");
  return [
    `[Verse]\n${verse}`,
    `[Verse]\n${verse}`,
    `[Chorus]\n${chorus}`,
    `[Bridge]\n${bridge}`,
    `[Chorus]\n${closing}`,
    `[Outro]\n${outro}`
  ].join("\n\n");
}

test("verifySongStructure accepts the night form, refrain turn and word target", () => {
  const sheet = nightSheet();
  const verdict = verifySongStructure(sheet, { profile: "night", maxWords: 220 });

  assert.equal(verdict.ok, true);
  assert.equal(verdict.words, 210);
  assert.equal(verdict.wordCountValid, true);
  assert.equal(verdict.nightChorusValid, true);
  assert.deepEqual(verdict.tags, ["verse", "verse", "chorus", "bridge", "chorus", "outro"]);
});

test("verifySongStructure accepts the 36-word night verse and rejects overlong breaths", () => {
  const shortVerse = [
    "We rest beneath the quiet stars",
    "Our hands keep the kettle warm",
    "We hear the old house settle",
    "The room grows still around us",
    "Night folds gently over our room",
    "Our quiet breath moves at dawn"
  ].join("\n");
  const blocks = nightSheet().split("\n\n");
  blocks[0] = `[Verse]\n${shortVerse}`;
  blocks[1] = `[Verse]\n${shortVerse}`;
  const shortVerdict = verifySongStructure(blocks.join("\n\n"), { profile: "night", maxWords: 220 });
  assert.equal(shortVerdict.ok, true);
  assert.equal(shortVerdict.words, 198);

  const longBreath = nightSheet().split("\n\n");
  const verseLines = longBreath[0].split("\n");
  verseLines[1] = "We rest beneath every quiet silver star tonight";
  verseLines[2] = "We rest beneath the quiet stars";
  longBreath[0] = verseLines.join("\n");
  const breathVerdict = verifySongStructure(longBreath.join("\n\n"), { profile: "night", maxWords: 220 });
  assert.equal(breathVerdict.nightSectionsValid, false);
  assert.equal(breathVerdict.ok, false);
});

test("verifySongStructure refuses an over-budget or malformed night chorus", () => {
  const sheet = nightSheet();
  assert.equal(verifySongStructure(sheet, { profile: "night", maxWords: 209 }).wordCountValid, false);

  const parts = sheet.split("\n\n");
  const firstChorus = parts[2].split("\n");
  const closingChorus = parts[4].split("\n");
  closingChorus[4] = firstChorus[4];
  parts[4] = closingChorus.join("\n");
  const malformed = parts.join("\n\n");
  const verdict = verifySongStructure(malformed, { profile: "night", maxWords: 220 });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.nightChorusValid, false);
});

test("verifySongStructure requires the night tags to use the exact vocabulary", () => {
  const sheet = nightSheet().replace("[Verse]", "[Verse 1]");
  const verdict = verifySongStructure(sheet, { profile: "night", maxWords: 220 });

  assert.equal(verdict.ordered, true, "the normalized arrangement is still recognizable");
  assert.equal(verdict.nightTagVocabularyValid, false);
  assert.equal(verdict.ok, false);
});

const RADIO_CARD = [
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
].join("\n");

test("the chain keeps a card the radio already wants and never writes it twice", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  const radio = path.join(root, "radio");
  await makeCorpus(corpus);
  await fs.mkdir(path.join(radio, "lyrics"), { recursive: true });
  await fs.writeFile(buildTeachingPath(radio, "peace"), RADIO_CARD, "utf8");

  let learned = 0;
  const result = await runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    cardDepth: "radio",
    runLearn: async () => {
      learned += 1;
      return { card: RADIO_CARD, stderr: "" };
    }
  });

  assert.equal(learned, 0, "the card was written again although the radio already had it");
  assert.equal(result.reused, true);
  assert.equal(await fs.readFile(result.teachingPath, "utf8"), RADIO_CARD);

  await fs.rm(root, { recursive: true, force: true });
});

test("the chain writes a card of another depth again", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  const radio = path.join(root, "radio");
  await makeCorpus(corpus);
  await fs.mkdir(path.join(radio, "lyrics"), { recursive: true });
  await fs.writeFile(buildTeachingPath(radio, "peace"), VALID_CARD, "utf8");

  let learned = 0;
  const result = await runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    cardDepth: "radio",
    runLearn: async () => {
      learned += 1;
      return { card: RADIO_CARD, stderr: "" };
    }
  });

  assert.equal(learned, 1, "the full card is not the card the radio wants");
  assert.equal(result.reused, false);
  assert.equal(await fs.readFile(result.teachingPath, "utf8"), RADIO_CARD);

  await fs.rm(root, { recursive: true, force: true });
});

test("a rebuild reads a different part of the corpus", async () => {
  // The corpus is walked in sorted order, so a topic with more to say than the
  // source can hold used to be read from the same first files every time: the
  // same song came out of every rebuild. A rebuild researches again, so which
  // files are read is a draw, not the alphabet.
  const root = await makeTempDir("lyrics-chain-");
  const year = path.join(root, "1999");
  await fs.mkdir(year, { recursive: true });
  for (let index = 0; index < 12; index += 1) {
    await fs.writeFile(path.join(year, `00${String(index).padStart(2, "0")}.txt`),
      `Peace arrives in the quiet hour number ${index}.\n`, "utf8");
  }

  const first = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxFiles: 3 });
  let varied = false;
  for (let draw = 0; draw < 20 && !varied; draw += 1) {
    const again = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxFiles: 3 });
    if (again.text !== first.text) varied = true;
  }
  assert.ok(varied, "two readings of the same topic are not the same reading");
  assert.equal(first.files.length, 3, "the bounds still hold");

  await fs.rm(root, { recursive: true, force: true });
});

test("the draw given decides the reading, so a test can pin it", async () => {
  const root = await makeTempDir("lyrics-chain-");
  const year = path.join(root, "1999");
  await fs.mkdir(year, { recursive: true });
  for (let index = 0; index < 12; index += 1) {
    await fs.writeFile(path.join(year, `00${String(index).padStart(2, "0")}.txt`),
      `Peace arrives in the quiet hour number ${index}.\n`, "utf8");
  }

  const a = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxFiles: 3, random: () => 0 });
  const b = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxFiles: 3, random: () => 0 });
  assert.equal(a.text, b.text, "the same draw is the same reading");

  await fs.rm(root, { recursive: true, force: true });
});

test("a rebuild learns the teaching again instead of keeping the card", async () => {
  // A card on disk describes the last reading. A rebuild read a different
  // subset, so keeping the card would give new source with old teaching.
  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  const radioDir = path.join(root, "radio");
  await makeCorpus(corpus);
  await fs.mkdir(path.join(radioDir, "lyrics"), { recursive: true });
  await fs.writeFile(path.join(radioDir, "lyrics", "teaching-peace.txt"), VALID_CARD, "utf8");

  const runs = [];
  const result = await runLyricsChain({
    topic: "peace",
    radioDir,
    corpusDir: corpus,
    fresh: true,
    runLearn: async () => {
      runs.push(1);
      return { card: VALID_CARD, stderr: "" };
    }
  });

  assert.equal(runs.length, 1, "the learn pass ran rather than reusing the card");
  assert.equal(result.reused, false);

  await fs.rm(root, { recursive: true, force: true });
});

test("a chain that is not a rebuild keeps the card it already has", async () => {
  // A card of the radio's own depth, so the reuse the producer relies on can
  // happen at all: a card of another shape is not kept, by design.
  const usable = await fs.readFile("/home/htaf/pyac/pyash/radio/lyrics/teaching-stillness.txt", "utf8").catch(() => "");
  if (!usable.trim()) return; // the station's cards are not in this checkout

  const root = await makeTempDir("lyrics-chain-");
  const corpus = path.join(root, "corpus");
  const radio = path.join(root, "radio");
  await makeCorpus(corpus);

  // The first pass learns the teaching and writes the card.
  const first = await runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    runLearn: async () => ({ card: usable, stderr: "" })
  });
  assert.equal(first.reused, false);

  // A later pass finds a card that fits and does not run the slow part again.
  const runs = [];
  const second = await runLyricsChain({
    topic: "peace",
    radioDir: radio,
    corpusDir: corpus,
    runLearn: async () => {
      runs.push(1);
      return { card: usable, stderr: "" };
    }
  });
  assert.equal(runs.length, 0, "the slow part is not run again for a card that fits");
  assert.equal(second.reused, true);

  await fs.rm(root, { recursive: true, force: true });
});

test("a source never grows past its cap", async () => {
  // The cap was checked before the last file was added, so the last file always
  // went over: a 96 KB cap produced a 98 KB source. The cap is what bounds the
  // learn pass, which reads the source in fixed chunks, so an overshoot is
  // minutes of reading.
  const root = await makeTempDir("lyrics-chain-");
  const year = path.join(root, "1999");
  await fs.mkdir(year, { recursive: true });
  for (let index = 0; index < 40; index += 1) {
    const body = Array.from({ length: 40 }, (_, line) => `Peace is here in line ${line} of file ${index}.`).join("\n");
    await fs.writeFile(path.join(year, `00${String(index).padStart(2, "0")}.txt`), `${body}\n`, "utf8");
  }

  const result = await collectTopicExcerpts({ corpusDir: root, topic: "peace", maxSourceBytes: 4096 });
  assert.ok(result.bytes <= 4096, `the source stays inside its cap, got ${result.bytes}`);

  await fs.rm(root, { recursive: true, force: true });
});

test("one song's teaching is read from a source a song can afford", () => {
  // A song is about 250 words. The default was 96 KB, which the learn pass reads
  // in 8 KB chunks — seventeen of them, and the better part of an hour.
  assert.ok(DEFAULT_MAX_SOURCE_BYTES <= 32 * 1024, "the default source is small enough for one song");
  assert.ok(DEFAULT_MAX_SOURCE_BYTES >= 8 * 1024, "and still enough to ground a teaching");
});

test("each voice's song of a lane keeps its own source, card and words", () => {
  // Each song gathers its own source, learns its own card and writes its own
  // words. A channel's scope names whose reading it is, so the night song of
  // "peace" cannot reuse the day song's research, its card or its words.
  assert.equal(buildSourcePath("/r", "peace"), "/r/lyrics/source-peace.txt");
  assert.equal(buildTeachingPath("/r", "peace"), "/r/lyrics/teaching-peace.txt");
  assert.equal(buildSongPath("/r", "peace"), "/r/lyrics/song-peace.txt");

  assert.equal(buildSourcePath("/r", "peace", "night"), "/r/lyrics/source-night-peace.txt");
  assert.equal(buildTeachingPath("/r", "peace", "night"), "/r/lyrics/teaching-night-peace.txt");
  assert.equal(buildSongPath("/r", "peace", "night"), "/r/lyrics/song-night-peace.txt");

  assert.equal(buildTeachingPath("/r", "peace", "christian"), "/r/lyrics/teaching-christian-peace.txt");
});

test("a scope must be a slug, so it cannot leave the lyrics folder", () => {
  assert.throws(() => buildTeachingPath("/r", "peace", "../secrets"), /scope must be a slug/u);
  assert.throws(() => buildSongPath("/r", "peace", "a/b"), /scope must be a slug/u);
});
