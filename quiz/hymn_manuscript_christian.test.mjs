import test from "node:test";
import assert from "node:assert/strict";

import { parse } from "../../../../program/understand/index.mjs";
import { interpret } from "../../../../program/bridge/index.mjs";
import { forget } from "../../../../program/remember/index.mjs";

const IMPORT = 'from filename "./world/house/radio/module/hymn_manuscript_christian.pya" to name hymn manuscript be import do';

async function gate(line) {
  const call = `su name faith pass from text ${JSON.stringify(line)} to name text out be hymn christian faith do`;
  const result = await interpret(parse(call));
  return String(result?.result?.text ?? "").trim();
}

test("a Christian hook may name God, not only Jesus or Christ", async () => {
  // The channel's promise is "names Jesus, Christ or God, or carries a
  // scripture reference". The gate listed Jesus, Christ, messiah and lord but
  // not God, so a worship line that said "God" was thrown out by a channel
  // that had asked for exactly that word.
  forget();
  await interpret(parse(IMPORT));
  assert.equal(await gate("God remembers every prayer we pray"), "true");
  assert.equal(await gate("Christ walks beside us in the quiet light"), "true");
  assert.equal(await gate("Jesus is the love that holds us near"), "true");
});

test("a Christian hook still needs to say whose song it is", async () => {
  forget();
  await interpret(parse(IMPORT));
  assert.equal(await gate("All is one great Being within you"), "false");
});

test("a Christian hook may carry a scripture reference instead", async () => {
  forget();
  await interpret(parse(IMPORT));
  assert.equal(await gate("Psalm 23 leads me to the quiet water"), "true");
  assert.equal(await gate("John 3:16 holds the whole world"), "true");
});
