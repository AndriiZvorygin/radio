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
    'su name demo from text "A quiet source" with text "A hook" and text "Verse one" to name text section be night verse two stage do',
    'su name demo from text "A quiet source" with text "Verse one" and text "Verse two" and text "A chorus" to name text section be night bridge stage do',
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

  assert.match(text, /Write exactly six short lines, about 38 to 42 words total/u);
  assert.match(text, /about 38 to 40 words in four short, breath-length lines/u);
  assert.match(text, /Write four short lines, about 30 to 34 words total/u);
  assert.match(text, /Write three short lines, 16 to 20 words total/u);
  assert.match(text, /su name night verse checks be series def[\s\S]*?su name word_min ob num 38 ya[\s\S]*?su name word_max ob num 42 ya/u);
  assert.match(text, /su name night outro checks be series def[\s\S]*?su name word_min ob num 16 ya[\s\S]*?su name word_max ob num 20 ya/u);
});
