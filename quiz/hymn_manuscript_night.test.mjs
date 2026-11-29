import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

import { parse } from "../../../../program/understand/index.mjs";
import { interpret } from "../../../../program/bridge/index.mjs";
import { forget, remember } from "../../../../program/remember/index.mjs";
import { deriveSignatureFromCall, joinSignatureWords, lookupSignature } from "../../../../program/bridge/signature.mjs";

const NIGHT_IMPORT = 'from filename "./world/house/radio/module/hymn_manuscript_night.pya" to name hymn manuscript be import do';

async function run(line) {
  return interpret(parse(line));
}

async function assembleNightSheet() {
  forget();
  await run(NIGHT_IMPORT);
  await run('ob text "We rest beneath the quiet stars" to name text hook out be text do');
  await run('ob text "The first verse settles into silence" to name text verse one out be text do');
  await run('ob text "The second verse opens another window" to name text verse two out be text do');
  await run('ob text "We rest beneath the quiet stars\nOur hands keep the kettle warm\nWe listen as the old house settles\nThe room grows still as we listen" to name text chorus out be text do');
  await run('ob text "Our hands remain warm through the long night" to name text bridge out be text do');
  await run('ob text "We rest beneath the quiet stars\nOur hands keep the kettle warm\nWe listen as the old house settles\nThe room grows still as morning approaches" to name text final chorus out be text do');
  await run('ob text "The teaching rests inside our breathing" to name text outro out be text do');
  await run("su name sheet stage to name text sheet out be night sheet assemble do");
  return String(remember("sheet out")?.ob?.text ?? "");
}

test("the day, Christian, and night refiners share their section verification core", async () => {
  for (const file of [
    "world/house/radio/module/hymn_manuscript.pya",
    "world/house/radio/module/hymn_manuscript_christian.pya",
    "world/house/radio/module/hymn_manuscript_night.pya"
  ]) {
    const text = await fs.readFile(file, "utf8");
    assert.match(text, /from filename "\.\/hymn_manuscript_core\.pya" to name core be import do/u, file);
    assert.match(text, /to name text .* out be core section verify do/u, file);
  }
});

test("the night refinery registers text and filename source signatures", async () => {
  forget();
  await run(NIGHT_IMPORT);

  for (const line of [
    'su name demo from text "A quiet source" to name text song be hymn manuscript do',
    'su name demo from filename "quiz/fixtures/ramblings.txt" to name text song be hymn manuscript do',
    'su name demo from text "A quiet source" with text "A hook" to name text section be night hook stage do',
    'su name demo from text "A quiet source" with text "A hook\\nVerse one" to name text section be night verse two stage do',
    'su name demo from text "A quiet source" with text "Verse one\\nVerse two\\nA chorus" to name text section be night bridge stage do',
    'su name demo from text "A chorus" with text "A quiet source" to name text section be night final chorus build do',
    'su name demo from text "A source" with text "A lyric" to name text pass be core source thrust checked do'
  ]) {
    const signature = joinSignatureWords(deriveSignatureFromCall(parse(line)));
    assert.ok(lookupSignature(signature), `missing signature: ${signature}`);
  }
});

test("the night lyric example parses without running its model calls", async () => {
  const source = await fs.readFile("world/house/radio/examples/yiniana-radio-hymn-night.pya", "utf8");
  assert.doesNotThrow(() => parse(source));
  const declaration = source.split(/\r?\n/u).find((line) => line.includes("be input ya"));
  assert.match(declaration, /^ob ve text text topic text text radio_dir text text teaching_name text text song_name text text word_budget be input ya$/u,
    "the night example declares each input through the standard text transport");
  assert.match(source, /ob name text word_budget to name radio verify command be plus do/u);
});

test("the night refinery reaches the shared deterministic lyric gates", async () => {
  forget();
  await run(NIGHT_IMPORT);
  await run('su name pass stage from text "We rest with the teaching" to name text pass be core positive language do');
  assert.equal(String(remember("pass")?.ob?.text ?? ""), "true");

  const sourceThrust = 'su name review from text "the source" with text "the lyric" to name text pass be core source thrust checked do';
  const signature = joinSignatureWords(deriveSignatureFromCall(parse(sourceThrust)));
  assert.ok(lookupSignature(signature), `missing shared source-thrust signature: ${signature}`);
});

test("the night assembler writes its short form with exact section tags", async () => {
  const sheet = await assembleNightSheet();
  const tags = sheet.split("\n").filter((line) => /^\[(?:Verse|Chorus|Bridge|Outro)\]$/u.test(line));

  assert.deepEqual(tags, ["[Verse]", "[Verse]", "[Chorus]", "[Bridge]", "[Chorus]", "[Outro]"]);
  assert.match(sheet, /^\[Verse\]\n/u);
  assert.match(sheet, /\n\n\[Bridge\]\n/u);
  assert.doesNotMatch(sheet, /\[(?:Verse|Chorus|Bridge|Outro)\]\S/u);

  const choruses = sheet.split("\n\n")
    .filter((block) => block.startsWith("[Chorus]"))
    .map((block) => block.replace(/^\[Chorus\]\n/u, ""));
  assert.equal(choruses.length, 2);
  assert.deepEqual(choruses[0].split("\n").slice(0, 3), choruses[1].split("\n").slice(0, 3));
  assert.notEqual(choruses[0].split("\n")[3], choruses[1].split("\n")[3]);
});

test("the night prompts call for short, breath-length sections", async () => {
  const text = await fs.readFile("world/house/radio/module/hymn_manuscript_night.pya", "utf8");

  assert.match(text, /exactly six lyric lines\. Each line must contain exactly six words, for exactly 36 words total/u);
  assert.match(text, /TARGET_LINE_WORDS: 6/u);
  assert.match(text, /su name max tokens ob num 64 ya/u);
  assert.match(text, /exactly four lines and exactly 39 words/u);
  assert.match(text, /exactly eleven words on each of lines 2, 3, and 4/u);
  assert.match(text, /exactly four lines of eight words each, 32 words total/u);
  assert.match(text, /exactly three lines of six words each, 18 words total/u);
  assert.match(text, /su name night hook checks be series def[\s\S]*?su name word_min ob num 6 ya[\s\S]*?su name word_max ob num 6 ya/u);
  assert.match(text, /su name night verse checks be series def[\s\S]*?su name word_min ob num 36 ya[\s\S]*?su name word_max ob num 42 ya/u);
  assert.match(text, /su name night chorus checks be series def[\s\S]*?su name word_min ob num 36 ya[\s\S]*?su name word_max ob num 42 ya/u);
  assert.match(text, /su name night outro checks be series def[\s\S]*?su name word_min ob num 16 ya[\s\S]*?su name word_max ob num 20 ya/u);
});

test("night stages combine earlier sections into a single typed context", async () => {
  const text = await fs.readFile("world/house/radio/module/hymn_manuscript_night.pya", "utf8");

  assert.match(text, /su name night verse two stage from text source with text context/u);
  assert.match(text, /su name night bridge stage from text source with text context/u);
  assert.doesNotMatch(text, /with text[^\n]*and text/u);
});
