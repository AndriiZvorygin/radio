// The station's settings are facts, and a fact that does not parse is a
// setting that does not exist.
//
// The style-per-song switch was written as `radio producer style from mind`.
// `from` is a word of the language, so the line did not become a fact at all,
// and the producer's `?? false` quietly turned the feature off. Nothing failed:
// the station simply never chose a style. A reader of the config saw a switch
// that was on and a station that behaved as though it were off.
//
// These quizzes load the real default config the way the producer does, and ask
// for the settings by name. A name that does not survive parsing is a name that
// has to change.

import test from "node:test";
import assert from "node:assert/strict";

import { interpret } from "../../../../program/bridge/index.mjs";
import { resolveConfigBool, resolveConfigNum } from "../../../../program/configure/env.mjs";
import { loadDefaultConfig } from "../../../../command/run_pya_helpers.mjs";
import { PYASH_ROOT } from "../program/library/roots.mjs";
import { chooseSongStyle, styleDeciderFromConfig } from "../command/yiniana_producer.mjs";

test("the default config loads the station's settings", async () => {
  await loadDefaultConfig({ cwd: PYASH_ROOT, interpretFn: interpret });
  assert.equal(resolveConfigNum("radio rebuild count"), 0, "filled lanes are not automatically replaced");
});

test("the style of a song is chosen per song, by default", () => {
  // The station's voice now: every channel keeps its own style, and each song
  // moves within it. This is the fact the producer reads to decide.
  assert.equal(
    resolveConfigBool("radio producer song style"),
    true,
    "a switch the producer reads by this name has to be a fact the config made"
  );
});

test("the producer is wired to the mind that chooses the style", () => {
  // No song was made and no style was chosen above: this reads the same wiring
  // the producer reads, so a switch that is on but not connected still fails.
  assert.equal(styleDeciderFromConfig(), chooseSongStyle);
});
