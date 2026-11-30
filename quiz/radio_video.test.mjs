import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parse } from "../../../../program/understand/index.mjs";

import {
  buildComfyInputUploadSpec,
  buildCharacterEditPrompt,
  buildFlux2KleinImageEditPromptGraph,
  compileComfySetGetNodes,
  buildDenseMotionPromptInstruction,
  buildDenseScenePromptInstruction,
  buildLtxScenePrompt,
  buildLtxScenePromptGraph,
  buildQwenImageEditPromptGraph,
  buildVideoTimeline,
  chooseProofCuts,
  collectComfyMedia,
  expandHomePath,
  MAX_LTX_SEGMENT_SECONDS,
  managedGpuWaitTimeoutMs,
  missingModelFiles,
  namedSupportingCharacterDesigns,
  restoreComfyWidgetInputs,
  resolveVideoNegativePrompt,
  validateMotionPrompt
} from "../program/library/radio_video.mjs";
import {
  assignStorySectionsToCuts,
  buildNarrativeStoryRefineryFeedback,
  buildNarrativeStoryPrompts,
  buildNarrativeStorySchema,
  parseNarrativeStoryReply,
  parseLyricSections,
  selectAcceptedStoryRefineryCandidate,
  selectLatestStoryRefineryHistory,
  validateNarrativeStoryPlan
} from "../program/library/radio_video_story.mjs";

const HOUSE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WARDROBE = "structured pearlescent white gown with a high architectural collar, long fitted sheer nano-mesh sleeves, and a sheer structured nano-mesh cape";

function qwenWorkflow({ saver = false } = {}) {
  const graph = {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "old-model.safetensors" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: "old-clip.safetensors" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "old-vae.safetensors" } },
    "4": { class_type: "FluxKontextImageScale", inputs: {} },
    "5": { class_type: "TextEncodeQwenImageEditPlus", inputs: { prompt: "old positive" } },
    "6": { class_type: "TextEncodeQwenImageEditPlus", inputs: { prompt: "old negative" } },
    "7": {
      class_type: "KSampler",
      inputs: {
        positive: ["5", 0],
        negative: ["6", 0],
        seed: 3,
        steps: 4,
        cfg: 1,
        sampler_name: "randomize",
        scheduler: "normal",
        denoise: 0.5
      }
    },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0] } }
  };
  if (saver) graph["9"] = { class_type: "SaveImageAdvanced", inputs: { images: ["8", 0], filename_prefix: "old" } };
  return graph;
}

test("the lyric timeline preserves aligned starts and ends at the song duration", () => {
  const timeline = buildVideoTimeline([
    { index: 2, since: 1.5, until: 3, obText: "First line" },
    { index: 3, since: 4, until: 5, obText: "Second line" }
  ], 7);
  assert.deepEqual(timeline.map(cut => [cut.index, cut.sourceStart, cut.sourceDuration]), [
    [2, 1.5, 2.5],
    [3, 4, 3]
  ]);
  assert.equal(MAX_LTX_SEGMENT_SECONDS, 12);
  assert.throws(() => buildVideoTimeline([{ index: 1, since: 0, until: 1, obText: "Long cut" }], 13), /at most 12 seconds/u);
});

test("story sections retain repeated chorus occurrences and map timed cuts", () => {
  const sections = parseLyricSections([
    "[Verse]",
    "A wall stands cold.",
    "[Chorus]",
    "Hands open, barrier fades.",
    "[Chorus]",
    "Hands open, barrier fades.",
    "[Outro]",
    "Stone turns soft as hands open wide,",
    "Love lets the neighbors through."
  ].join("\n"));
  assert.deepEqual(sections.map(section => [section.id, section.displayName]), [
    ["verse-1", "Verse"],
    ["chorus-1", "Chorus"],
    ["chorus-2", "Chorus 2"],
    ["outro-1", "Outro"]
  ]);
  const cuts = assignStorySectionsToCuts([
    { index: 1, text: "A wall stands cold." },
    { index: 2, text: "Hands open, barrier fades." },
    { index: 3, text: "Hands open, barrier fades." },
    { index: 4, text: "Stone turns soft as hands open wide, Love lets the neighbors through." }
  ], sections);
  assert.deepEqual(cuts.map(cut => cut.sectionId), ["verse-1", "chorus-1", "chorus-2", "outro-1"]);
});

test("story plan gates require a clear lesson, mapped beats, and final-chorus escalation", () => {
  const sections = parseLyricSections([
    "[Verse]", "A wall stands cold.",
    "[Chorus]", "Hands open, barrier fades.",
    "[Chorus]", "Hands open, barrier fades."
  ].join("\n"));
  const cuts = assignStorySectionsToCuts([
    { index: 1, text: "A wall stands cold." },
    { index: 2, text: "Hands open, barrier fades." },
    { index: 3, text: "Hands open, barrier fades." }
  ], sections);
  const plan = {
    lesson: "Listening and helping can make frightened neighbors feel safe enough to trust again.",
    logline: "Yiniana helps one guarded neighbor reopen a divided courtyard, and the neighbors rebuild it together.",
    fearCause: "Elias is new to the building and carries moving boxes through an unfamiliar lobby.",
    cast: [
      { role: "Yiniana", design: "adult woman with black hair, one green streak, blue clip, and headset" },
      { role: "Elias (Supporting)", design: "adult man with curly brown hair wearing a yellow coat" },
      { role: "Mara (Newcomer)", design: "older woman with silver braided hair wearing a blue cardigan" }
    ],
    motifs: ["the stone courtyard wall", "the blue lantern", "the shared path"],
    sections: [
      { sectionId: "verse-1", setting: "apartment lobby", dramaticJob: "introduce isolation", entryState: "Elias, a new neighbor, carries moving boxes through the unfamiliar lobby", turn: "Yiniana offers help", exitState: "Elias pauses", visualPayoff: "Yiniana waits beside the moving boxes without crowding him" },
      { sectionId: "chorus-1", setting: "community garden", dramaticJob: "show the first response", entryState: "one opening", turn: "the neighbor accepts help", exitState: "they cross together", visualPayoff: "two people share the opening" },
      { sectionId: "chorus-2", setting: "community center", dramaticJob: "resolve the whole community", entryState: "Mara, a newcomer, waits near the courtyard gate", turn: "the frightened neighbor welcomes Mara and offers help repairing a lantern", exitState: "Mara joins them at the shared table", visualPayoff: "the whole group walks the new path together" }
    ],
    finalChorusPayoff: "The frightened neighbor welcomes Mara through the gate and leads her into the open courtyard.",
    beats: cuts.map((cut, index) => ({
      cutIndex: cut.index,
      sectionId: cut.sectionId,
      action: cut.sectionId === "chorus-2"
        ? "The neighbor welcomes Mara and offers water at the courtyard gate."
        : index === 0
          ? "Elias carries moving boxes into the lobby as Yiniana waits nearby."
          : `Yiniana ${"continues the shared repair with the same neighbor as the opening widens"}.`,
      meaning: "The visible choice shows compassion replacing fear without judging the neighbor.",
      consequence: "The neighbor responds with trust and the same community space becomes more open.",
      setting: ["apartment lobby", "community garden", "community center"][index],
      composition: ["wide establishing shot", "over-the-shoulder shot", "high-angle wide shot"][index],
      staging: [
        "Yiniana left foreground, supporting person right midground",
        "Yiniana foreground, supporting person deep background",
        "Yiniana and supporting person side by side facing the same direction"
      ][index]
    }))
  };
  assert.deepEqual(validateNarrativeStoryPlan(plan, cuts), []);
  const vagueCause = structuredClone(plan);
  vagueCause.fearCause = "Elias is new to the neighborhood and worries that neighbors will judge him.";
  assert.ok(validateNarrativeStoryPlan(vagueCause, cuts).some(error => /opening verse must visibly establish/u.test(error)));
  const undesignedNewcomer = structuredClone(plan);
  undesignedNewcomer.cast.pop();
  assert.ok(validateNarrativeStoryPlan(undesignedNewcomer, cuts).some(error => /newcomer needs a stable cast entry/u.test(error)));
  const unnamedNewcomer = structuredClone(plan);
  unnamedNewcomer.cast[2].role = "newcomer";
  assert.ok(validateNarrativeStoryPlan(unnamedNewcomer, cuts).some(error => /personal name/u.test(error)));
  const minorNewcomer = structuredClone(plan);
  minorNewcomer.cast[2].design = "lost boy with curly brown hair wearing a blue coat";
  assert.ok(validateNarrativeStoryPlan(minorNewcomer, cuts).some(error => /newcomer must be an adult/u.test(error)));
  const conciseSupportDesign = structuredClone(plan);
  conciseSupportDesign.cast[1].design = "Brunette bob haircut wearing mustard-yellow raincoat";
  assert.deepEqual(validateNarrativeStoryPlan(conciseSupportDesign, cuts), []);
  const repeatedShots = structuredClone(plan);
  repeatedShots.beats.forEach(beat => {
    beat.setting = "same garden gate";
    beat.composition = "wide eye-level shot";
    beat.staging = "Yiniana left foreground, supporting person right midground";
  });
  assert.ok(validateNarrativeStoryPlan(repeatedShots, cuts).some(error => /distinct everyday settings/u.test(error)));
  assert.ok(validateNarrativeStoryPlan(repeatedShots, cuts).some(error => /distinct camera compositions/u.test(error)));
  assert.ok(validateNarrativeStoryPlan(repeatedShots, cuts).some(error => /distinct character staging layouts/u.test(error)));
  const repeatedRecent = structuredClone(plan);
  repeatedRecent.beats[2].composition = repeatedRecent.beats[0].composition;
  assert.ok(validateNarrativeStoryPlan(repeatedRecent, cuts).some(error => /previous two cuts/u.test(error)));
  const repeatedAction = structuredClone(plan);
  repeatedAction.beats[2].action = repeatedAction.beats[0].action;
  assert.ok(validateNarrativeStoryPlan(repeatedAction, cuts).some(error => /action not repeated in either of the previous two cuts/u.test(error)));
  const mismatchedSectionSetting = structuredClone(plan);
  mismatchedSectionSetting.sections[0].setting = "community center";
  assert.ok(validateNarrativeStoryPlan(mismatchedSectionSetting, cuts).some(error => /declared section setting/u.test(error)));
  const repeatedStaging = structuredClone(plan);
  repeatedStaging.beats[2].staging = repeatedStaging.beats[0].staging;
  assert.ok(validateNarrativeStoryPlan(repeatedStaging, cuts).some(error => /staging not used in either of the previous two cuts/u.test(error)));
  assert.equal(selectAcceptedStoryRefineryCandidate({
    attempts: [{ verdict: "PASS", errors: [], candidate: structuredClone(plan) }]
  }, cuts)?.lesson, plan.lesson);
  const invalidHistory = { attempts: [{ verdict: "PASS", errors: [], candidate: structuredClone(plan) }] };
  invalidHistory.attempts[0].candidate.sections.at(-1).turn = "Everyone sits peacefully together.";
  assert.equal(selectAcceptedStoryRefineryCandidate(invalidHistory, cuts), null);
  plan.beats[2].action = "The whole group shares a quiet moment by the courtyard gate.";
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /final chorus beat must show/u.test(error)));
  plan.beats[2].action = "The neighbor welcomes Mara and offers water at the courtyard gate.";
  plan.sections[2].turn = "The neighbor leads Mara, a new mother, inside and offers water.";
  assert.deepEqual(validateNarrativeStoryPlan(plan, cuts), []);
  const newResidentStory = structuredClone(plan);
  newResidentStory.sections[2].entryState = "Mara, a new resident, waits outside the courtyard with two grocery bags.";
  newResidentStory.sections[2].turn = "The neighbor takes Mara's grocery bag and guides her inside.";
  newResidentStory.sections[2].exitState = "Mara enters safely with the neighbor, no longer alone.";
  newResidentStory.beats[2].action = "The neighbor takes Mara's grocery bag and guides her toward the shared table.";
  newResidentStory.finalChorusPayoff = "The neighbor takes Mara's grocery bag and guides her inside, carrying compassion forward.";
  assert.deepEqual(validateNarrativeStoryPlan(newResidentStory, cuts), []);
  const youngMotherStory = structuredClone(newResidentStory);
  youngMotherStory.sections[2].entryState = "Mara, a young mother, arrives alone with a stroller and no free hands.";
  youngMotherStory.sections[2].turn = "The neighbor takes Mara's hand and guides her inside.";
  youngMotherStory.sections[2].exitState = "Mara enters safely with the neighbor, no longer alone.";
  youngMotherStory.beats[2].action = "The neighbor takes Mara's hand and guides her toward the shared table.";
  youngMotherStory.finalChorusPayoff = "The neighbor takes Mara's hand and guides her inside, carrying compassion forward.";
  assert.deepEqual(validateNarrativeStoryPlan(youngMotherStory, cuts), []);
  const mismatchedNewcomer = structuredClone(newResidentStory);
  mismatchedNewcomer.beats[2].action = "The neighbor guides the lost child toward a nearby bench.";
  mismatchedNewcomer.finalChorusPayoff = "The neighbor guides the lost child toward a nearby bench, carrying compassion forward.";
  assert.ok(validateNarrativeStoryPlan(mismatchedNewcomer, cuts).some(error => /same named newcomer/u.test(error)));
  assert.equal(buildNarrativeStoryRefineryFeedback({
    candidate: newResidentStory,
    errors: ["old recipient wording gate"],
    review: "old recipient wording gate"
  }, cuts), "");
  const repairCandidate = structuredClone(newResidentStory);
  repairCandidate.beats[1].action = repairCandidate.beats[0].action;
  const repairFeedback = buildNarrativeStoryRefineryFeedback({
    candidate: repairCandidate,
    errors: ["stale validator wording"],
    review: "stale validator wording"
  }, cuts);
  assert.match(repairFeedback, /Preserve its lesson, logline, cast/u);
  assert.match(repairFeedback, /PREVIOUS CANDIDATE TO REPAIR/u);
  assert.match(repairFeedback, /each story beat must use an action not repeated/u);
  plan.sections[2].turn = "the frightened neighbor welcomes Mara, the newcomer, and offers help repairing a lantern";
  plan.beats[0].action = "Yiniana explains why the neighbor should trust her now.";
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /stay nonverbal/u.test(error)));
  plan.beats[0].action = "Yiniana approaches the divided courtyard and notices the same hidden neighbor.";
  plan.sections[2].turn = "The neighbor feels more confident in the open courtyard";
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /concrete compassionate action/u.test(error)));
  plan.sections[2].turn = "the frightened neighbor welcomes Mara, the newcomer, and offers help repairing a lantern";
  plan.sections[1].visualPayoff = "The stone wall shrinks into golden light";
  assert.ok(validateNarrativeStoryPlan(plan, cuts, { forbiddenVisuals: ["stone wall", "wall shrinks"] }).some(error => /literalizes a forbidden image/u.test(error)));
  plan.sections[1].visualPayoff = "Two people share the opening";
  plan.cast[0].design = "12-year-old girl with black hair and a green streak";
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /adult woman/u.test(error)));
  plan.cast[0].design = "adult woman with black hair, one green streak, blue clip, and headset";
  plan.sections[2].visualPayoff = plan.sections[1].visualPayoff;
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /final chorus visualPayoff/u.test(error)));
});

test("story refinery prompts require child-clear teaching and a non-performing protagonist", () => {
  const prompts = buildNarrativeStoryPrompts({
    character: "Yiniana",
    style: "simple hand-drawn cartoon",
    sectionIds: ["verse-1", "chorus-1", "chorus-2"],
    identityLocks: ["green hair streak", "blue eye-shaped clip"],
    cutIndexes: [1, 2, 3],
    interpretation: "Stone walls and angels are metaphors, not props.",
    forbiddenVisuals: ["stone wall", "glowing angel"]
  });
  assert.match(prompts.draft, /same adult woman/u);
  assert.match(prompts.draft, /supporting person is the only guarded person/u);
  assert.match(prompts.draft, /Use exactly one adult newcomer/u);
  assert.match(prompts.draft, /bridge introduces this named person's visible need but does not solve it/u);
  assert.match(prompts.draft, /Choose one canonical setting for each song section first/u);
  assert.match(prompts.draft, /final chorus shows that person initiating compassion/u);
  assert.match(prompts.draft, /exactly 3 timed cuts/u);
  assert.match(prompts.draft, /exactly 3 unique song sections/u);
  assert.match(prompts.draft, /Stone walls and angels are metaphors/u);
  assert.match(prompts.draft, /The profile forbids these literal visuals/u);
  assert.match(prompts.draft, /glowing angel/u);
  assert.match(prompts.draft, /Treat lyric imagery as figurative language/u);
  assert.match(prompts.draft, /Do not make one beat per lyric line/u);
  assert.match(prompts.draft, /the first chorus earns only a small change in trust/u);
  assert.match(prompts.draft, /through \d+ to \d+ distinct, plausible everyday locations/u);
  assert.match(prompts.draft, /Let adjacent sections share a location when the story action continues/u);
  assert.match(prompts.draft, /Use previous prompts only as novelty guards/u);
  assert.match(prompts.draft, /never performs or lip-syncs/u);
  assert.match(prompts.draft, /stable hair and clothing cues/u);
  assert.match(prompts.draft, /welcoming a new mother/u);
  assert.match(prompts.draft, /Finale contract for chorus-2/u);
  assert.match(prompts.verify, /supporting person must independently show compassion/u);
  assert.match(prompts.verify, /same newcomer must appear in the bridge and final chorus/u);
  assert.match(prompts.verify, /specify both hair and a clothing item/u);
  assert.match(prompts.verify, /act that happened only in the bridge/u);
  assert.match(prompts.verify, /child should be able to explain/u);
  assert.match(prompts.verify, /bridge causes a decisive turn/u);
  assert.match(prompts.verify, /Reject one repeated tableau/u);
});

test("story refinery JSON schema fixes the section and timed-cut counts", () => {
  const sections = parseLyricSections([
    "[Verse]", "A wall stands cold.",
    "[Chorus]", "Hands open, barrier fades.",
    "[Chorus]", "Hands open, barrier fades."
  ].join("\n"));
  const cuts = assignStorySectionsToCuts([
    { index: 1, text: "A wall stands cold." },
    { index: 2, text: "Hands open, barrier fades." },
    { index: 3, text: "Hands open, barrier fades." }
  ], sections);
  const schema = buildNarrativeStorySchema(cuts);
  assert.equal(schema.properties.sections.minItems, 3);
  assert.equal(schema.properties.sections.maxItems, 3);
  assert.deepEqual(schema.properties.sections.items.properties.sectionId.enum, ["verse-1", "chorus-1", "chorus-2"]);
  assert.ok(schema.properties.sections.items.properties.setting.enum.includes("community garden"));
  assert.ok(schema.properties.sections.items.required.includes("setting"));
  assert.equal(schema.properties.beats.minItems, 3);
  assert.equal(schema.properties.beats.maxItems, 3);
  assert.deepEqual(schema.properties.beats.items.properties.cutIndex.enum, [1, 2, 3]);
  assert.deepEqual(schema.properties.beats.items.required, ["cutIndex", "sectionId", "action", "meaning", "consequence", "setting", "composition", "staging"]);
  assert.ok(schema.properties.beats.items.properties.setting.enum.includes("community garden"));
  assert.ok(schema.properties.beats.items.properties.composition.enum.includes("wide establishing shot"));
  assert.ok(schema.properties.beats.items.properties.staging.enum.includes("Yiniana left foreground, supporting person right midground"));
});

test("story refinery resumes the newest attempts for the same lyric source", () => {
  const first = { sourceSignature: "source-a", attempts: [{ attempt: 1 }] };
  const newest = { sourceSignature: "source-a", attempts: [{ attempt: 1 }, { attempt: 2 }] };
  const unrelated = { sourceSignature: "source-b", attempts: [{ attempt: 1 }, { attempt: 2 }, { attempt: 3 }] };
  assert.equal(selectLatestStoryRefineryHistory([
    { document: first, lastModifiedMs: 1 },
    { document: unrelated, lastModifiedMs: 9 },
    { document: newest, lastModifiedMs: 5 }
  ], "source-a"), newest);
  assert.equal(selectLatestStoryRefineryHistory([{ document: first, lastModifiedMs: 1 }], "missing"), null);
});

test("story refinery parses one complete JSON plan and ignores trailing model chatter", () => {
  const source = 'preface {"story":{"quote":"a } stays inside a string"}} trailing note';
  assert.deepEqual(parseNarrativeStoryReply(source), { story: { quote: "a } stays inside a string" } });
  assert.deepEqual(parseNarrativeStoryReply('```json\n{"beats":[]}\n```'), { beats: [] });
  assert.throws(() => parseNarrativeStoryReply('{"beats":['), /incomplete JSON object/u);
  assert.throws(() => parseNarrativeStoryReply("no json here"), /did not return a JSON object/u);
});

test("the timeline refuses missing, unordered, and out-of-range lyrics", () => {
  assert.throws(() => buildVideoTimeline([], 10), /at least one/u);
  assert.throws(() => buildVideoTimeline([{ since: 2, until: 3, text: "late" }, { since: 1, until: 2, text: "early" }], 10), /ordered/u);
  assert.throws(() => buildVideoTimeline([{ since: 10, until: 11, text: "late" }], 10), /song ends/u);
});

test("proof selection chooses representative lyric cuts without duplicates", () => {
  const cuts = Array.from({ length: 5 }, (_, index) => ({ index: index + 1 }));
  assert.deepEqual(chooseProofCuts(cuts, [0, 0.5, 1, 1]), [{ index: 1 }, { index: 3 }, { index: 5 }]);
});

test("edit prompts anchor the illustrated character design, wardrobe, lyric, and story scene", () => {
  const prompt = buildCharacterEditPrompt({
    lyric: "Mercy turns the night to light",
    sceneDescription: "Yiniana opens a lantern beside a rain-dark garden gate. She wears a black gown. The path shines after rain. Warm light rises through the mist.",
    identityLocks: ["the exact face and facial proportions from the source image", "long black hair with the neon green streak"],
    wardrobe: WARDROBE,
    imageStyle: "hand-drawn storybook cartoon",
    hasIdentityReference: true
  });
  assert.match(prompt, /Mercy turns the night/u);
  assert.match(prompt, /opens a lantern/u);
  assert.match(prompt, /Image 1 controls the character placement and pose/u);
  assert.match(prompt, /Image 2 is the identity-design reference/u);
  assert.match(prompt, /simple illustrated character rather than a detailed portrait/u);
  assert.match(prompt, /same simplified illustrated face design/u);
  assert.match(prompt, /green streak, blue eye-shaped clip, headset/u);
  assert.match(prompt, /clean facial shapes/u);
  assert.match(prompt, /Keep hands and props away from the face/u);
  assert.match(prompt, /high architectural collar/u);
  assert.match(prompt, /sheer structured nano-mesh cape/u);
  assert.match(prompt, /wardrobe lock overrides any conflicting clothing detail/u);
  assert.match(prompt, /Follow each named action and prop owner exactly/u);
  assert.match(prompt, /hand-drawn storybook cartoon/u);
  assert.doesNotMatch(prompt, /photorealistic music-video still/u);
  assert.throws(() => buildCharacterEditPrompt(), /lyric or scene/u);
});

test("Klein edit prompt makes image one the sole identity source and image two a blank canvas", () => {
  const prompt = buildCharacterEditPrompt({
    lyric: "The neighbor offers the child a warm scarf.",
    sceneDescription: "Yiniana waits beside a quiet garden gate while the neighbor comforts a child.",
    identityLocks: ["the exact face from the source image", "long black hair with the neon green streak"],
    wardrobe: WARDROBE,
    imageStyle: "hand-drawn 2D storybook cartoon",
    supportingCharacterDesigns: [{ role: "Neighbor", design: "short curly red hair and a grey coat" }],
    hasIdentityReference: true,
    imageReferenceMode: "character-first"
  });
  assert.match(prompt, /Image 1 is Yiniana's sole character identity source/u);
  assert.match(prompt, /Image 2 is a neutral blank canvas with no character/u);
  assert.match(prompt, /only the named people required by the written story moment, one figure per role/u);
  assert.match(prompt, /do not add clones, duplicates, or twins/u);
  assert.match(prompt, /identity cues from Image 1/u);
  assert.match(prompt, /invent the setting and objects from the story prompt/u);
  assert.match(prompt, /exact face from Image 1/u);
  assert.match(prompt, /identity markers and her white pearlescent gown belong only to Yiniana/u);
  assert.match(prompt, /Neighbor: short curly red hair and a grey coat/u);
  assert.match(prompt, /Keep these established supporting character designs consistent and distinct/u);
  assert.doesNotMatch(prompt, /The current lyric moment/u);
  assert.match(prompt, /no visible text or writing anywhere/u);
  assert.throws(() => buildCharacterEditPrompt({
    lyric: "A lyric without a visual description",
    hasIdentityReference: true,
    imageReferenceMode: "character-first"
  }), /visual story description/u);
});

test("dense scene prompts build one continuous illustrated story with a final-chorus payoff", () => {
  const prompt = buildDenseScenePromptInstruction({
    character: "Yiniana",
    identityLocks: ["long black hair with a neon green streak", "the indigo eye-shaped hair clip"],
    wardrobe: WARDROBE,
    imageStyle: "hand-drawn storybook cartoon",
    interpretation: "Lyric walls are metaphors, never physical objects.",
    forbiddenVisuals: ["stone wall", "glowing angel"]
  });
  assert.match(prompt, /exactly four concise sentences/u);
  assert.match(prompt, /names every person who must appear/u);
  assert.match(prompt, /including the person receiving help, once and clearly in frame/u);
  assert.match(prompt, /never turn a lyric metaphor into a literal prop/u);
  assert.match(prompt, /Keep every named story object with the person the current beat assigns it to/u);
  assert.match(prompt, /Describe every supporting person who appears with their own distinct hair and clothing/u);
  assert.match(prompt, /Yiniana alone has the black hair with green streak/u);
  assert.match(prompt, /Lyric walls are metaphors/u);
  assert.match(prompt, /stone wall, glowing angel/u);
  assert.match(prompt, /current lyric cut and its accepted story beat are the visual anchor/u);
  assert.match(prompt, /never preview an action before the cut that names it/u);
  assert.match(prompt, /cast design defines stable appearance, not a permanent emotion or pose/u);
  assert.match(prompt, /Do not make the protagonist act by default/u);
  assert.match(prompt, /previous_prompt_1 and previous_prompt_2 only as novelty guards/u);
  assert.match(prompt, /story props from an earlier scene do not travel with a character/u);
  assert.match(prompt, /exact setting, composition, and staging named in the current story beat/u);
  assert.match(prompt, /exact setting, composition, and staging named in the current story beat/u);
  assert.match(prompt, /Her black headset does not mean that her gown or clothing is black/u);
  assert.match(prompt, /neon green streak/u);
  assert.match(prompt, /sheer structured nano-mesh cape/u);
  assert.match(prompt, /same visual motif changing meaning across repeated choruses/u);
  assert.match(prompt, /final chorus pay off the established story/u);
  assert.match(prompt, /Do not make her sing, lip-sync/u);
});

test("vision motion prompt choreographs an image-grounded story action", () => {
  const prompt = buildDenseMotionPromptInstruction({
    character: "Yiniana",
    identityLocks: ["the exact face", "long black hair with the neon green streak"],
    wardrobe: WARDROBE
  });
  assert.match(prompt, /Inspect the attached edited still/u);
  assert.match(prompt, /attached still as the authoritative source for the current shot/u);
  assert.match(prompt, /never preview or complete an action before the beat that names it/u);
  assert.match(prompt, /earlier_motion_prompts only as novelty guards/u);
  assert.match(prompt, /accepted story beat/u);
  assert.match(prompt, /opening through middle to ending/u);
  assert.match(prompt, /make the result of the action visible/u);
  assert.match(prompt, /Do not give a menu/u);
  assert.match(prompt, /pearlescent white gown/u);
});

test("scene edits include only supporting characters named in the current scene prompt", () => {
  const cast = [
    { role: "Yiniana", design: "same identity" },
    { role: "Elena (Supporting)", design: "short brown bob and beige coat" },
    { role: "Marcus (Newcomer)", design: "curly dark hair and blue jacket" }
  ];
  assert.deepEqual(
    namedSupportingCharacterDesigns(cast, "Marcus studies a map while Yiniana watches.").map(person => person.role),
    ["Marcus (Newcomer)"]
  );
  assert.deepEqual(
    namedSupportingCharacterDesigns(cast, "Elena welcomes Marcus beside Yiniana.").map(person => person.role),
    ["Elena (Supporting)", "Marcus (Newcomer)"]
  );
});

test("vision motion prompt guard rejects weak or singing-conflicting directions", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  assert.equal(validateMotionPrompt(motion), motion);
  assert.throws(() => validateMotionPrompt("She moves around."), /20 to 100 words/u);
  assert.throws(() => validateMotionPrompt(`${motion} She smiles toward the opening.`), /singing cue/u);
});

test("LTX story prompt uses image-specific choreography without lip-sync direction", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  const prompt = buildLtxScenePrompt({
    cut: { text: "Fear turns into light" },
    sceneDescription: "Yiniana gives a closed-mouth smile. She walks through a lantern-lit garden and reaches toward a small flame.",
    motionDescription: motion,
    identityLocks: ["long black hair with a neon green streak", "the indigo eye-shaped hair clip"],
    wardrobe: WARDROBE
  });
  assert.match(prompt, /The song is a soundtrack to this story/u);
  assert.doesNotMatch(prompt, /mouth|lips|teeth|singing|lip-sync/iu);
  assert.match(prompt, /Animate this image-specific action sequence/u);
  assert.match(prompt, /fracture widens as she leans forward/u);
  assert.match(prompt, /camera tracks beside her/u);
  assert.doesNotMatch(prompt, /vary gaze direction, walking, turning/u);
  assert.match(prompt, /supplied first frame/u);
  const instrumentalPrompt = buildLtxScenePrompt({
    cut: {},
    sceneDescription: "Yiniana waits in a cavern as golden motes drift past the stone walls.",
    identityLocks: ["long black hair with a neon green streak"],
    includeSingingCue: false
  });
  assert.doesNotMatch(instrumentalPrompt, /mouth|sings/u);
  const performancePrompt = buildLtxScenePrompt({
    cut: { text: "Fear turns into light" },
    motionDescription: motion,
    includeSingingCue: true
  });
  assert.match(performancePrompt, /The woman opens her mouth and sings in sync/u);
});

test("Qwen graph wiring replaces the image, prompts, model files, and sampler settings", () => {
  const graph = buildQwenImageEditPromptGraph(qwenWorkflow(), {
    imageName: "slopcannon/source.png",
    identityImageName: "slopcannon/yiniana-identity.png",
    prompt: "A woman carries a candle through an old stone passage.",
    negativePrompt: "changed face",
    filenamePrefix: "slopcannon/test/scene-001",
    seed: 42,
    steps: 28,
    cfg: 3.5,
    sampler: "euler",
    scheduler: "simple",
    modelFile: "qwen-edit-int8.safetensors",
    clipFile: "qwen-clip.safetensors",
    vaeFile: "qwen-vae.safetensors"
  });
  assert.equal(graph["1"].inputs.unet_name, "qwen-edit-int8.safetensors");
  assert.equal(graph["2"].inputs.clip_name, "qwen-clip.safetensors");
  assert.equal(graph["3"].inputs.vae_name, "qwen-vae.safetensors");
  assert.equal(graph["5"].inputs.prompt, "A woman carries a candle through an old stone passage.");
  assert.equal(graph["6"].inputs.prompt, "changed face");
  assert.deepEqual(graph["4"].inputs.image, ["9", 0]);
  assert.deepEqual(graph["5"].inputs.image2, ["10", 0]);
  assert.deepEqual(graph["6"].inputs.image2, ["10", 0]);
  assert.equal(graph["10"].class_type, "LoadImage");
  assert.equal(graph["10"].inputs.image, "slopcannon/yiniana-identity.png");
  assert.equal(graph["7"].inputs.seed, 42);
  assert.equal(graph["7"].inputs.steps, 28);
  assert.equal(graph["7"].inputs.cfg, 3.5);
  assert.equal(graph["7"].inputs.sampler_name, "euler");
  assert.equal(graph["7"].inputs.scheduler, "simple");
  assert.equal(graph["7"].inputs.denoise, 1);
  assert.equal(graph["11"].class_type, "SaveImage");
});

test("Qwen graph reuses the workflow saver and reports incomplete edit requests", () => {
  const graph = buildQwenImageEditPromptGraph(qwenWorkflow({ saver: true }), {
    imageName: "source.png",
    prompt: "A clear visual scene.",
    filenamePrefix: "radio-video/scene",
    seed: 1
  });
  assert.equal(graph["9"].inputs.filename_prefix, "radio-video/scene");
  assert.equal(Object.values(graph).filter(node => node.class_type === "SaveImage").length, 0);
  assert.throws(() => buildQwenImageEditPromptGraph(qwenWorkflow(), { prompt: "scene", filenamePrefix: "out" }), /source image/u);
  assert.throws(() => buildQwenImageEditPromptGraph(qwenWorkflow(), { imageName: "source", filenamePrefix: "out" }), /edit prompt/u);
});

test("Qwen graph bypasses the Lightning LoRA for the standard high-quality sampler pass", () => {
  const workflow = qwenWorkflow();
  workflow["9"] = {
    class_type: "LoraLoaderModelOnly",
    inputs: { model: ["1", 0], lora_name: "lightning.safetensors", strength_model: 1 }
  };
  workflow["7"].inputs.model = ["9", 0];
  const graph = buildQwenImageEditPromptGraph(workflow, {
    imageName: "source.png",
    prompt: "Keep the same woman's face and replace only the background.",
    filenamePrefix: "radio-video/scene",
    steps: 40,
    cfg: 4,
    loraStrength: 0
  });
  assert.deepEqual(graph["7"].inputs.model, ["1", 0]);
  assert.equal(Object.values(graph).some(node => node.class_type === "LoraLoaderModelOnly"), false);
});

test("Flux 2 Klein edit graph replaces both identity references and uses the distilled sampler", () => {
  const base = {
    "1": { class_type: "LoadImage", inputs: { image: "old-scene.png", upload: "image" } },
    "2": { class_type: "LoadImage", inputs: { image: "old-identity.png", upload: "image" } },
    "3": { class_type: "UNETLoader", inputs: { unet_name: "old-model.safetensors", weight_dtype: "default" } },
    "4": { class_type: "CLIPLoader", inputs: { clip_name: "old-clip.safetensors", type: "flux2", device: "default" } },
    "5": { class_type: "VAELoader", inputs: { vae_name: "old-vae.safetensors" } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: "old prompt" } },
    "7": { class_type: "RandomNoise", inputs: { noise_seed: 1 } },
    "8": { class_type: "Flux2Scheduler", inputs: { steps: 20 } },
    "9": { class_type: "CFGGuider", inputs: { cfg: 5 } },
    "10": { class_type: "KSamplerSelect", inputs: { sampler_name: "heun" } },
    "11": { class_type: "SaveImage", inputs: { filename_prefix: "old" } }
  };
  const graph = buildFlux2KleinImageEditPromptGraph(base, {
    characterImageName: "proof/yiniana.png",
    sceneReferenceImageName: "proof/scene.png",
    prompt: "Preserve Yiniana's face and hair while illustrating the accepted story beat.",
    filenamePrefix: "slopcannon/proof/scene-001",
    seed: 73
  });
  assert.equal(graph["1"].inputs.image, "proof/yiniana.png");
  assert.equal(graph["2"].inputs.image, "proof/scene.png");
  assert.equal(graph["3"].inputs.unet_name, "flux-2-klein-4b-fp8.safetensors");
  assert.equal(graph["4"].inputs.clip_name, "qwen_3_4b.safetensors");
  assert.equal(graph["5"].inputs.vae_name, "flux2-vae.safetensors");
  assert.match(graph["6"].inputs.text, /Preserve Yiniana/u);
  assert.equal(graph["7"].inputs.noise_seed, 73);
  assert.equal(graph["8"].inputs.steps, 4);
  assert.equal(graph["9"].inputs.cfg, 1);
  assert.equal(graph["10"].inputs.sampler_name, "euler");
  assert.equal(graph["11"].inputs.filename_prefix, "slopcannon/proof/scene-001");
  assert.throws(() => buildFlux2KleinImageEditPromptGraph(base, {
    characterImageName: "yiniana.png", prompt: "Edit", filenamePrefix: "out"
  }), /scene reference image/u);
});

test("LTX widget-only values are restored into the API graph", () => {
  const workflow = {
    nodes: [
      { id: 1, type: "UNETLoader", widgets_values: ["ltx.safetensors", "default"] },
      { id: 2, type: "ResolutionSelector", widgets_values: ["16:9 (Widescreen)", 1, 32] },
      { id: 3, type: "ComfyMathExpression", widgets_values: ["a * b + 1"] },
      { id: 4, type: "ManualSigmas", widgets_values: ["1, 0.5, 0"] },
      {
        id: 5,
        type: "ResizeImageMaskNode",
        widgets_values: ["scale longer dimension", 1536, "lanczos"],
        widgets_values_named: {
          resize_type: "scale longer dimension",
          "resize_type.longer_size": 1536,
          scale_method: "lanczos"
        }
      }
    ]
  };
  const graph = restoreComfyWidgetInputs({
    "1": { class_type: "UNETLoader", inputs: { weight_dtype: "default" } },
    "2": { class_type: "ResolutionSelector", inputs: {} },
    "3": { class_type: "ComfyMathExpression", inputs: { "values.a": ["2", 0] } },
    "4": { class_type: "ManualSigmas", inputs: {} },
    "5": { class_type: "ResizeImageMaskNode", inputs: { input: ["7", 0] } }
  }, workflow);
  assert.equal(graph["1"].inputs.unet_name, "ltx.safetensors");
  assert.deepEqual(graph["2"].inputs, { aspect_ratio: "16:9 (Widescreen)", megapixels: 1, multiple: 32 });
  assert.equal(graph["3"].inputs.expression, "a * b + 1");
  assert.deepEqual(graph["3"].inputs["values.a"], ["2", 0]);
  assert.deepEqual(graph["4"].inputs, { sigmas: "1, 0.5, 0" });
  assert.equal(graph["5"].inputs.resize_type, "scale longer dimension");
  assert.equal(graph["5"].inputs["resize_type.longer_size"], 1536);
  assert.equal(graph["5"].inputs.scale_method, "lanczos");
  assert.deepEqual(graph["3"].inputs["values.a"], ["2", 0], "linked values remain connected");
});

test("LTX scene graph takes the aligned audio interval and first frame", () => {
  const base = {
    "411": { inputs: { text: "" } },
    "419": { inputs: { text: "" } },
    "452": { inputs: { image: "", upload: "" } },
    "451": { inputs: { images: ["449", 0], audio: ["460", 0], fps: ["431", 0] } },
    "453": { inputs: { filename_prefix: "" } },
    "460": { inputs: {} },
    "465": { class_type: "LTXVAudioVAEEncode", inputs: { audio: ["460", 0], audio_vae: ["416", 0] } },
    "474": { inputs: {} }
  };
  const graph = buildLtxScenePromptGraph(base, {
    audioName: "song.mp3",
    latentAudioName: "silence.wav",
    imageName: "scene.png",
    startTimeSeconds: 12.5,
    durationSeconds: 6,
    positivePrompt: "Yiniana crosses the stone bridge.",
    negativePrompt: "captions",
    filenamePrefix: "radio-video/clip-001"
  });
  assert.deepEqual(graph["460"].inputs, { audio: "song.mp3", start_time: 12.5, duration: 6 });
  assert.deepEqual(graph["465"].inputs.audio, ["475", 0]);
  assert.deepEqual(graph["475"], {
    class_type: "VHS_LoadAudioUpload",
    inputs: { audio: "silence.wav", start_time: 0, duration: 6 }
  });
  assert.deepEqual(graph["451"].inputs.audio, ["460", 0], "the song remains attached to the rendered clip");
  assert.equal(graph["452"].inputs.image, "scene.png");
  assert.equal(graph["411"].inputs.text, "Yiniana crosses the stone bridge.");
  assert.equal(graph["419"].inputs.text, "captions");
  assert.equal(graph["453"].inputs.format, "mp4");
  assert.throws(() => buildLtxScenePromptGraph(base, { audioName: "song.mp3", imageName: "", startTimeSeconds: 0, durationSeconds: 1, positivePrompt: "scene", filenamePrefix: "out" }), /audio and first-frame/u);
});

test("LTX video negative prompt prefers its own override and falls back to the profile lock list", () => {
  assert.equal(resolveVideoNegativePrompt({
    video: { negativePrompt: "video override" },
    negativePrompt: "shared profile prompt"
  }), "video override");
  assert.equal(resolveVideoNegativePrompt({ negativePrompt: "extra fingers, malformed hands" }), "extra fingers, malformed hands");
  assert.equal(resolveVideoNegativePrompt({}), "");
});

test("model file checks reject missing and empty downloads", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "radio-video-models-"));
  await fs.mkdir(path.join(root, "diffusion_models"), { recursive: true });
  await fs.mkdir(path.join(root, "clip"), { recursive: true });
  await fs.writeFile(path.join(root, "diffusion_models", "ready.safetensors"), Buffer.from([1, 2, 3]));
  await fs.writeFile(path.join(root, "clip", "downloading.safetensors"), "");
  assert.deepEqual(await missingModelFiles(root, {
    diffusion_models: "ready.safetensors",
    clip: "downloading.safetensors",
    vae: "missing.safetensors"
  }), ["clip/downloading.safetensors", "vae/missing.safetensors"]);
});

test("Comfy media collection finds nested outputs once", () => {
  const result = {
    outputs: {
      "1": { images: [{ filename: "scene.png", subfolder: "run", type: "output" }] },
      "2": { images: [{ filename: "scene.png", subfolder: "run", type: "output" }, { filename: "other.png" }] }
    }
  };
  assert.deepEqual(collectComfyMedia(result), [
    { filename: "scene.png", subfolder: "run", type: "output" },
    { filename: "other.png", subfolder: "", type: "output" }
  ]);
});

test("Comfy SaveVideo outputs stored under images are recognized as videos", () => {
  const result = {
    outputs: {
      "453": {
        images: [{
          filename: "clip-intro_00001_.mp4",
          subfolder: "run",
          type: "output",
          metadata: { kind: "video" }
        }]
      }
    }
  };
  assert.deepEqual(collectComfyMedia(result, "videos"), [
    { filename: "clip-intro_00001_.mp4", subfolder: "run", type: "output" }
  ]);
});

test("home-relative configuration paths are expanded", () => {
  assert.equal(expandHomePath("~/Downloads/yiniana.png", "/home/example"), "/home/example/Downloads/yiniana.png");
  assert.equal(expandHomePath("/tmp/yiniana.png", "/home/example"), "/tmp/yiniana.png");
});

test("managed GPU polling leaves time for queued work beyond its execution timeout", () => {
  assert.equal(managedGpuWaitTimeoutMs(900), 3600000);
  assert.equal(managedGpuWaitTimeoutMs(5400), 5520000);
  assert.throws(() => managedGpuWaitTimeoutMs(0), /positive job timeout/u);
  assert.throws(() => managedGpuWaitTimeoutMs(Number.NaN), /positive job timeout/u);
});

test("ComfyUI audio uploads use the supported image-input endpoint and field", () => {
  assert.deepEqual(buildComfyInputUploadSpec("audio", "slopcannon/run-1"), {
    endpoint: "/upload/image",
    field: "image",
    contentType: "audio/mpeg",
    subfolder: ""
  });
  assert.deepEqual(buildComfyInputUploadSpec("image", "/slopcannon/run-1/"), {
    endpoint: "/upload/image",
    field: "image",
    contentType: "image/png",
    subfolder: "slopcannon/run-1"
  });
  assert.throws(() => buildComfyInputUploadSpec("video"), /unsupported ComfyUI input upload kind/u);
});

test("ComfyUI SetNode and GetNode variables compile into direct API links", () => {
  const workflow = {
    nodes: [
      { id: 10, type: "SetNode", widgets_values: ["audio"] },
      { id: 11, type: "GetNode", widgets_values: ["audio"] },
      { id: 12, type: "GetNode", widgets_values: ["audio"] }
    ]
  };
  const graph = {
    "10": { class_type: "SetNode", inputs: { AUDIO: ["1", 0] } },
    "11": { class_type: "GetNode", inputs: {} },
    "12": { class_type: "GetNode", inputs: {} },
    "20": { class_type: "Consumer", inputs: { audio: ["11", 0], secondary: ["12", 0] } }
  };
  assert.deepEqual(compileComfySetGetNodes(graph, workflow), {
    "20": { class_type: "Consumer", inputs: { audio: ["1", 0], secondary: ["1", 0] } }
  });
  assert.throws(() => compileComfySetGetNodes({ "2": { class_type: "GetNode", inputs: {} } }, {
    nodes: [{ id: 2, type: "GetNode", widgets_values: ["missing"] }]
  }), /without a SetNode/u);
});

test("Yiniana's Klein profile matches the recent four-step identity-reference workflow", async () => {
  const profile = JSON.parse(await fs.readFile(path.join(HOUSE_ROOT, "video", "yiniana.json"), "utf8"));
  assert.equal(profile.imageEdit.backend, "flux2-klein-4b");
  assert.equal(profile.imageEdit.steps, 4);
  assert.equal(profile.imageEdit.cfg, 1);
  assert.equal(profile.imageEdit.timeoutSeconds, 600);
  assert.match(profile.imageEdit.modelFile, /flux-2-klein-4b-fp8/u);
  assert.equal(profile.imageEdit.clipFile, "qwen_3_4b.safetensors");
  assert.match(profile.imageEdit.workflowFile, /image_flux2_klein_image_edit_4b_distilled/u);
  assert.match(profile.identityImage, /Yiniana_1360x752\.png/u);
  assert.equal(profile.sceneCanvasImage, undefined);
  assert.deepEqual(profile.proofCutPositions, [0, 0.72, 0.86]);
  assert.equal(profile.presentationMode, "illustrated-story");
  assert.equal(profile.video.lipSync, false);
  assert.equal(profile.video.audioConditioning, "silent");
  assert.equal(profile.video.segmentTimeoutSeconds, 900);
  assert.equal(profile.promptVersion, 41);
  assert.equal(profile.story.model, "qwen3.5:27b");
  assert.equal(profile.motionModel, "qwen3.5:9b");
  assert.equal(profile.story.maxAttempts, 16);
  assert.equal(profile.story.vramRequiredMb, 24000);
  assert.equal(profile.story.deviceId, "apple0");
  assert.match(profile.negativePrompt, /missing neon green hair streak/u);
  assert.match(profile.imageStyle, /hand-drawn 2D storybook cartoon/iu);
  assert.match(profile.wardrobe, /white iridescent high-collar gown with sheer mesh sleeves/u);
  assert.match(profile.story.interpretation, /metaphors, never physical props/iu);
  assert.ok(profile.story.forbiddenVisuals.includes("stone wall"));
});

test("story, proof, and render examples are Pyash refineries that call the shared video module", async () => {
  const moduleText = await fs.readFile(path.join(HOUSE_ROOT, "module", "radio_video.pya"), "utf8");
  const commandText = await fs.readFile(path.join(HOUSE_ROOT, "command", "yiniana_video.mjs"), "utf8");
  assert.match(moduleText, /radio\/command\/yiniana_video\.mjs/u);
  assert.match(commandText, /profile\.story\?\.sceneModel \|\| profile\.motionModel/u);
  for (const [filename, operation] of [
    ["yiniana-radio-video-story.pya", "story plan"],
    ["yiniana-radio-video-proof.pya", "preview"],
    ["yiniana-radio-video.pya", "create"]
  ]) {
    const source = await fs.readFile(path.join(HOUSE_ROOT, "examples", filename), "utf8");
    const sentences = source.split(/\r?\n/u).map(sentence => sentence.trim()).filter(Boolean);
    assert.ok(sentences.length > 0, `${filename} contains a Pyash program`);
    for (const sentence of sentences) assert.doesNotThrow(() => parse(sentence), `${filename} sentence parses`);
    assert.match(moduleText, new RegExp(`su name radio video ${operation} be ceremony def`, "u"));
    assert.match(source, /be refinery def/u);
    assert.match(source, new RegExp(`be radio video ${operation} do`, "u"));
    assert.match(source, /be refinery do/u);
    assert.match(source, /\.\.\/module\/radio_video\.pya/u);
  }
});
