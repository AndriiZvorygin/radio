// A thinking model must be asked to answer, not only to think.
//
// `qwen3.5:9b` reasons before it answers. Ollama puts that reasoning in a field
// of its own, `thinking`, and when the reasoning fills the token budget it
// returns `response` empty with `done_reason: "length"`. A caller that reads only
// `response` gets nothing: the answer arrived, and it was all reasoning.
//
// That is what happened to the learn pass. Every stage sat on an empty answer
// for an hour, and the only evidence was an idle process at no CPU. The decision
// now lives in one place, because two callers were reading it differently and
// neither defaulted to answering.

import test from "node:test";
import assert from "node:assert/strict";

import { describeThink } from "../../../../program/motor/ollama_think.mjs";

test("a caller that has not asked for reasoning is answered without it", () => {
  assert.equal(describeThink({}), false);
  assert.equal(describeThink({ env: {} }), false, "no setting means no reasoning");
});

test("an explicit setting is honoured", () => {
  assert.equal(describeThink({ think: true }), true);
  assert.equal(describeThink({ think: false }), false);
});

test("the house setting is read from its own words", () => {
  assert.equal(describeThink({ env: { PYA_MIND_THINK: "truth" } }), true);
  assert.equal(describeThink({ env: { PYA_MIND_THINK: "lie" } }), false);
  assert.equal(describeThink({ env: { PYA_MIND_THINK: "1" } }), true);
  assert.equal(describeThink({ env: { PYA_MIND_THINK: "0" } }), false);
});

test("the caller wins over the house", () => {
  assert.equal(describeThink({ think: true, env: { PYA_MIND_THINK: "0" } }), true);
  assert.equal(describeThink({ think: false, env: { PYA_MIND_THINK: "1" } }), false);
});
