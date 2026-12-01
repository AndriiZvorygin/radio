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
  buildFibo2EditSceneDescription,
  buildFibo2EditPrompt,
  buildFibo2EditPromptGraph,
  buildLtxScenePrompt,
  buildLtxScenePromptGraph,
  buildQwenImageEditPromptGraph,
  buildVideoTimeline,
  buildVideoIntroSegments,
  chooseProofCuts,
  collectComfyMedia,
  expandHomePath,
  MAX_LTX_SEGMENT_SECONDS,
  managedGpuWaitTimeoutMs,
  missingModelFiles,
  namedSupportingCharacterDesigns,
  restoreComfyWidgetInputs,
  resolveVideoNegativePrompt,
  validateMotionPrompt,
  validateMotionPromptForBeat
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
import { resetRejectedLyricEssayStoryDraft, retainStableStoryCast } from "../command/yiniana_video.mjs";
import {
  buildLyricEssayMeaningPrompt,
  buildLyricEssayMeaningSchema,
  buildRejectedLyricEssayConceptFeedback,
  buildLyricEssayStoryConceptPrompt,
  buildLyricEssayStoryConceptSchema,
  buildLyricEssayStoryConceptSelectionPrompt,
  buildLyricEssayStoryConceptSelectionSchema,
  normalizeLyricEssayStoryConcept,
  lyricEssayStoryConceptRefreshCount,
  isUsableLyricEssayStoryConcept,
  selectAcceptedLyricEssayStoryConceptAttempt,
  extractLyricTeachingContext,
  buildLyricEssayDeterministicRepairFeedback,
  buildLyricEssayRefineryFeedback,
  buildLyricEssaySceneDescription,
  buildLyricEssaySceneManifest,
  buildLyricEssaySectionBeatPrompt,
  buildLyricEssaySectionBeatSchema,
  buildLyricEssaySectionTreatmentPrompt,
  buildLyricEssaySectionTreatmentSchema,
  buildLyricEssayStoryArcSectionPrompt,
  buildLyricEssayStoryArcSectionSchema,
  buildLyricEssayStoryPrompts,
  buildLyricEssayStorySchema,
  buildLyricEssayStoryFoundationSchema,
  buildLyricEssayStorySkeletonPrompt,
  buildLyricEssayStorySkeletonSchema,
  buildLyricEssayTreatmentReviewPrompt,
  buildLyricEssayTreatmentReviewSchema,
  buildLyricEssayTreatmentPrompt,
  buildLyricEssayTreatmentSchema,
  selectAcceptedLyricEssayCandidate,
  translateLyricMetaphorsInMeaning,
  validateLyricEssayMeaning,
  validateLyricEssayStoryConceptOption,
  shouldReplaceLyricEssayStoryConcept,
  validateLyricEssayStoryConcepts,
  validateLyricEssaySectionNovelty,
  validateLyricEssaySectionBeats,
  validateLyricEssaySectionTreatment,
  validateLyricEssayStoryArcSection,
  validateLyricEssayStorySkeleton,
  sanitizeLyricEssayStoryMotifs,
  validateLyricEssayTreatmentReview,
  validateLyricEssayTreatment,
  validateLyricEssayStoryPlan
} from "../program/library/radio_video_essay.mjs";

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

function fiboWorkflow() {
  return {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "old-fibo.safetensors" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: "old-qwen3vl.safetensors" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "old-vae.safetensors" } },
    "4": { class_type: "LoadImage", inputs: { image: "old-scene.png" } },
    "5": { class_type: "LoadImage", inputs: { image: "old-identity.png" } },
    "6": { class_type: "TextEncodeFibo2", inputs: { clip: ["2", 0], vae: ["3", 0], "images.image_1": ["4", 0], "images.image_2": ["5", 0], prompt: "old prompt", negative_prompt: "", width: 1280, height: 720, batch_size: 1 } },
    "7": { class_type: "KSampler", inputs: { model: ["1", 0], positive: ["6", 0], seed: 1, steps: 4, cfg: 1, sampler_name: "euler", scheduler: "simple", denoise: 1 } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["3", 0] } },
    "9": { class_type: "SaveImage", inputs: { images: ["8", 0], filename_prefix: "old" } }
  };
}

function lyricEssayFixture({ durations = [2, 2, 3, 2, 3, 2] } = {}) {
  const sectionIds = ["verse-1", "verse-1", "chorus-1", "bridge-1", "chorus-2", "outro-1"];
  let since = 0;
  const cuts = durations.map((duration, index) => {
    const cut = { index: index + 1, sectionId: sectionIds[index], sectionName: sectionIds[index], text: `Lyric cut ${index + 1}`, sourceStart: since, sourceDuration: duration, timelineEnd: since + duration };
    since += duration;
    return cut;
  });
  const sectionType = setting => /apartment lobby/iu.test(setting) ? "home or residential interior"
    : /bus stop/iu.test(setting) ? "street or transit space"
      : /community kitchen/iu.test(setting) ? "civic or commercial interior"
        : "outdoor public space";
  const section = (sectionId, setting, lyricIdea, action, change, motifState) => ({ sectionId, setting, settingType: sectionType(setting), lyricIdea, action, change, motifState });
  const plan = {
    lesson: "Patient attention can interrupt fear and turn exclusion into a practical welcome for someone new.",
    visualProposition: "A lonely newcomer receives patient help, then becomes the person who opens the same doorway for another stranger.",
    humanProblem: "Ari wrongly assumes Mara took the misplaced parcel after seeing her carry it away from the lobby desk.",
    triggerEvent: "Ari finds Mara returning the still-sealed parcel after she learns the label belongs to an elderly tenant.",
    newUnderstanding: "Ari realizes Mara protected another resident's delivery rather than stealing it, and his accusation ignored the evidence.",
    responseChoice: "Ari withdraws his public accusation, tells the residents what he got wrong, and asks Mara to help sort deliveries.",
    earnedOutcome: "Ari and Mara create a delivery check with the building manager, preventing another misplaced parcel the next evening.",
    cast: [
      { role: "Yiniana (Spirit Guide)", design: "adult woman with long black hair, neon-green streak, blue eye-shaped clip, and black headset" },
      { role: "Ari (Newcomer)", design: "adult man with close-cropped hair and a rust-colored jacket" },
      { role: "Mara (Neighbor)", design: "adult woman with silver braids and a navy cardigan" }
    ],
    motifs: ["shared blue scarf", "shared bench", "basket of apples"],
    sections: [
      section("verse-1", "shared apartment lobby", "fear makes people misread and avoid one another", "Ari sets down a box and accepts Yiniana's patient attention", "Ari turns toward Mara and starts a conversation", "a seat becomes an invitation"),
      section("chorus-1", "rainy sheltered bus stop", "compassion interrupts the habit of judging", "Ari shifts across the bench to make room for Mara", "Mara joins them instead of waiting alone", "space is shared instead of guarded"),
      section("bridge-1", "neighborhood community kitchen", "the practice becomes mutual rather than ceremonial", "Ari listens as Mara describes the work and carries a chair to the table", "they prepare the room together", "a place is held open"),
      section("chorus-2", "shared apartment courtyard", "the lesson spreads through an ordinary welcome", "Ari greets Mara and carries her grocery bag through the gate", "Mara enters and joins the shared task", "the open gate becomes an invitation"),
      section("outro-1", "riverside pedestrian bridge", "compassion changes how the group sees strangers", "Ari and Mara recover a dropped shopping bag for a newcomer and return the groceries", "their welcome continues beyond this meeting", "the path remains open")
    ],
    finalChorusPayoff: "Ari later returns a new resident's package himself, extending the patience Mara showed him instead of making another accusation.",
    beats: [
      { cutIndex: 1, sectionId: "verse-1", sceneId: "S01", participants: ["Yiniana", "Ari"], yinianaVisible: true, performance: false, visualPurpose: "Establish Ari's uncertainty and Yiniana's attentive presence.", action: "Ari sets one box down while Yiniana leaves an open seat beside him.", meaning: "Respectful space makes a first conversation feel possible.", consequence: "Ari accepts the seat and turns toward her.", setting: "apartment lobby", composition: "wide establishing shot", staging: "Ari sits on the lobby bench while Yiniana waits near the open doorway.", motif: "shared bench" },
      { cutIndex: 2, sectionId: "verse-1", sceneId: "S01", participants: ["Yiniana", "Ari"], yinianaVisible: true, performance: false, visualPurpose: "Let trust begin through a small choice.", action: "Yiniana listens as Ari points toward the unopened box and explains his worry.", meaning: "Attention can soften fear without forcing a confession.", consequence: "Ari relaxes and keeps the seat beside him open.", setting: "apartment lobby", composition: "wide establishing shot", staging: "Ari sits on the lobby bench while Yiniana waits near the open doorway.", motif: "shared bench" },
      { cutIndex: 3, sectionId: "chorus-1", sceneId: "S02", participants: ["Yiniana", "Ari", "Mara"], yinianaVisible: true, performance: true, visualPurpose: "Turn private listening into shared shelter.", action: "Yiniana offers Ari a basket of apples as Ari shifts across the bus-stop bench to make room for Mara.", meaning: "Compassion makes room for the person others might overlook.", consequence: "Mara sits and draws the blue scarf around her shoulders.", setting: "sheltered bus stop", composition: "medium two-shot", staging: "Yiniana stands beside the bench while Ari and Mara sit beneath the shelter.", motif: "basket of apples" },
      { cutIndex: 4, sectionId: "bridge-1", sceneId: "S03", participants: ["Ari", "Mara"], yinianaVisible: false, performance: false, visualPurpose: "Show help becoming mutual rather than ceremonial.", action: "Ari carries a chair into the kitchen while Mara clears space at the table.", meaning: "Someone who was welcomed can learn to welcome through action.", consequence: "They sit down with a place left open for a third person.", setting: "community kitchen", composition: "top-down detail shot", staging: "The open chair bridges Ari at the table and Mara by the counter.", motif: "shared blue scarf" },
      { cutIndex: 5, sectionId: "chorus-2", sceneId: "S04", participants: ["Ari", "Mara"], yinianaVisible: false, performance: false, visualPurpose: "Deliver the clearest visible spread of the lesson.", action: "Ari opens the courtyard door and greets the second newcomer while Mara welcomes them from the table.", meaning: "A received welcome becomes a chosen welcome for someone else.", consequence: "The newcomer steps through and joins the shared table.", setting: "apartment courtyard", composition: "over-the-shoulder shot", staging: "The newcomer crosses the open doorway toward Ari, with Mara at the table.", motif: "shared bench" },
      { cutIndex: 6, sectionId: "outro-1", sceneId: "S05", participants: ["Ari", "Mara"], yinianaVisible: false, performance: false, visualPurpose: "Let the new pattern continue beyond this one story.", action: "Ari and Mara recover a newcomer's dropped bag and return the groceries before continuing across the bridge.", meaning: "Belonging grows when welcome becomes a habit.", consequence: "Their group continues together in the open evening light.", setting: "riverside pedestrian bridge", composition: "rear follow shot", staging: "Ari and Mara walk side by side while the newcomer catches up behind them.", motif: "basket of apples" }
    ]
  };
  return { cuts, plan };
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
      { sectionId: "chorus-2", setting: "community center", dramaticJob: "resolve the whole community", entryState: "Mara, a newcomer, waits near the courtyard gate", turn: "Elias carries Mara's grocery bag through the courtyard gate while Yiniana watches", exitState: "Mara joins them at the shared table", visualPayoff: "the whole group walks the new path together" }
    ],
    finalChorusPayoff: "Elias carries Mara's grocery bag through the gate while Yiniana watches the welcoming act.",
    beats: cuts.map((cut, index) => ({
      cutIndex: cut.index,
      sectionId: cut.sectionId,
      action: cut.sectionId === "chorus-2"
        ? "Yiniana watches as Elias carries Mara's grocery bag through the courtyard gate."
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
  const genericLeadRole = structuredClone(plan);
  genericLeadRole.cast[0].role = "Lead Protagonist";
  assert.deepEqual(validateNarrativeStoryPlan(genericLeadRole, cuts), []);
  const singularBoxClue = structuredClone(plan);
  singularBoxClue.fearCause = "Elias has just moved into the building, carries many boxes, and does not know whether the neighbors will welcome him.";
  singularBoxClue.sections[0].entryState = "Elias stands by the unfamiliar lobby door clutching one cardboard box.";
  singularBoxClue.beats[0].action = "Elias carries one cardboard box into the unfamiliar lobby while Yiniana waits.";
  assert.ok(!validateNarrativeStoryPlan(singularBoxClue, cuts).some(error => /opening verse must visibly establish/u.test(error)));
  const separateFinalWitness = structuredClone(plan);
  separateFinalWitness.beats[2].action = "Elias carries Mara's grocery bag through the courtyard gate.";
  separateFinalWitness.beats[2].consequence = "Mara joins the shared table after Elias carries the bag.";
  separateFinalWitness.beats.push({
    ...separateFinalWitness.beats[2],
    cutIndex: 4,
    action: "Yiniana watches Elias help Mara with a proud smile.",
    consequence: "The newcomer is welcomed as the group makes room at the table.",
    composition: "long shot through doorway",
    staging: "Yiniana seen from behind, supporting person facing camera"
  });
  assert.deepEqual(validateNarrativeStoryPlan(separateFinalWitness, [
    ...cuts,
    { index: 4, sectionId: "chorus-2" }
  ]), []);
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
  assert.ok(validateNarrativeStoryPlan(plan, cuts).some(error => /final chorus beat must name/u.test(error)));
  plan.beats[2].action = "Yiniana watches as Elias carries Mara's grocery bag through the courtyard gate.";
  plan.sections[2].turn = "Elias carries Mara's grocery bag inside while Yiniana watches.";
  assert.deepEqual(validateNarrativeStoryPlan(plan, cuts), []);
  const newResidentStory = structuredClone(plan);
  newResidentStory.sections[2].entryState = "Mara, a new resident, waits outside the courtyard with two grocery bags.";
  newResidentStory.sections[2].turn = "Elias takes Mara's grocery bag and guides her inside while Yiniana watches.";
  newResidentStory.sections[2].exitState = "Mara enters safely with the neighbor, no longer alone.";
  newResidentStory.beats[2].action = "Yiniana watches as Elias takes Mara's grocery bag and guides her toward the shared table.";
  newResidentStory.finalChorusPayoff = "Later, Elias takes Mara's grocery bag and guides her inside while Yiniana watches, carrying compassion forward.";
  assert.deepEqual(validateNarrativeStoryPlan(newResidentStory, cuts), []);
  const youngMotherStory = structuredClone(newResidentStory);
  youngMotherStory.sections[2].entryState = "Mara, a young mother, arrives alone with a stroller and no free hands.";
  youngMotherStory.sections[2].turn = "Elias carries Mara's baby bag inside while Yiniana watches.";
  youngMotherStory.sections[2].exitState = "Mara enters safely with the neighbor, no longer alone.";
  youngMotherStory.beats[2].action = "Yiniana watches as Elias carries Mara's baby bag toward the shared table.";
  youngMotherStory.finalChorusPayoff = "Later, Elias carries Mara's baby bag inside while Yiniana watches, carrying compassion forward.";
  assert.deepEqual(validateNarrativeStoryPlan(youngMotherStory, cuts), []);
  const mismatchedNewcomer = structuredClone(newResidentStory);
  mismatchedNewcomer.beats[2].action = "The neighbor guides the lost child toward a nearby bench.";
  mismatchedNewcomer.finalChorusPayoff = "Later, the neighbor guides the lost child toward a nearby bench, carrying compassion forward.";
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
  assert.match(prompts.draft, /Yiniana \(Lead Protagonist\)/u);
  assert.match(prompts.draft, /supporting person is the only guarded person/u);
  assert.match(prompts.draft, /Use exactly one adult newcomer/u);
  assert.match(prompts.draft, /bridge introduces this named person's visible need but leaves it completely unresolved/u);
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
  assert.match(prompts.verify, /separate timed beat in that same chorus may show Yiniana watching/u);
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

test("a rejected treatment clears its foundation so the next attempt can use another concept", () => {
  const record = {
    treatment: { lesson: "old" }, treatmentReview: { pass: false }, storySkeleton: { lesson: "old" },
    storyCast: [{ role: "Mara" }], storyFoundation: { lesson: "old" },
    storyArcSections: { "verse-1": {} }, storyArcAttempts: { "verse-1": [{}] },
    sectionTreatments: { "verse-1": {} }, sectionTreatmentAttempts: { "verse-1": [{}] },
    sectionBeats: { "verse-1": [{}] }, sectionAttempts: { "verse-1": {} },
    treatmentAttempts: [{ attempt: 1, errors: ["dialogue-only story arc"] }],
    storyConceptOptions: { recommendedIndex: 0, options: [{ form: "single-throughline" }] }
  };
  const reset = resetRejectedLyricEssayStoryDraft(record);
  assert.equal(reset.treatment, null);
  assert.equal(reset.storyFoundation, null);
  assert.equal(reset.storySkeleton, null);
  assert.equal(reset.storyCast, null);
  assert.deepEqual(reset.storyArcSections, {});
  assert.deepEqual(reset.storyArcAttempts, {});
  assert.deepEqual(reset.sectionTreatments, {});
  assert.deepEqual(reset.sectionTreatmentAttempts, {});
  assert.deepEqual(reset.sectionBeats, {});
  assert.deepEqual(reset.sectionAttempts, {});
  assert.equal(reset.treatmentAttempts.length, 1);
  assert.equal(reset.rejectedStoryDrafts.length, 1);
  assert.deepEqual(reset.rejectedStoryDrafts[0].arcSections, { "verse-1": {} });
  assert.equal(reset.storyConceptOptions.recommendedIndex, 0);
});

test("a cast retry preserves named story leads and removes an unqualified optional guide", () => {
  const cast = [
    { role: "Elara", design: "Adult woman whose choices carry the story." },
    { role: "Yiniana", design: "A calm stranger in a station." }
  ];
  assert.deepEqual(retainStableStoryCast(cast, { primaryFocus: "self" }), [cast[0]]);
  assert.deepEqual(retainStableStoryCast(cast.map(person => ({ ...person, design: "Adult woman with a clear supporting action." })), { primaryFocus: "self" }), cast.map(person => ({ ...person, design: "Adult woman with a clear supporting action." })));
  assert.equal(retainStableStoryCast([{ role: "Yiniana", design: "Adult woman" }], { primaryFocus: "self" }), null);
  assert.equal(retainStableStoryCast([{ role: "Unknown", design: "Adult person" }], { primaryFocus: "self" }), null);
});

test("story refinery parses one complete JSON plan and ignores trailing model chatter", () => {
  const source = 'preface {"story":{"quote":"a } stays inside a string"}} trailing note';
  assert.deepEqual(parseNarrativeStoryReply(source), { story: { quote: "a } stays inside a string" } });
  assert.deepEqual(parseNarrativeStoryReply('```json\n{"beats":[]}\n```'), { beats: [] });
  assert.throws(() => parseNarrativeStoryReply('{"beats":['), /incomplete JSON object/u);
  assert.throws(() => parseNarrativeStoryReply("no json here"), /did not return a JSON object/u);
});

test("song comprehension leads framing, with optional performance and guide cameos", () => {
  const { cuts, plan } = lyricEssayFixture();
  assert.deepEqual(validateLyricEssayStoryPlan(plan, cuts), []);
  const comprehensionFirst = lyricEssayFixture({ durations: [2, 2, 3, 2, 3, 3] });
  for (const index of [2, 4]) comprehensionFirst.plan.beats[index] = {
    ...comprehensionFirst.plan.beats[index],
    participants: ["Ari", "Mara"],
    yinianaVisible: false,
    performance: false
  };
  assert.deepEqual(validateLyricEssayStoryPlan(comprehensionFirst.plan, comprehensionFirst.cuts), []);
  const noGuide = structuredClone(comprehensionFirst.plan);
  noGuide.cast = noGuide.cast.filter(person => !person.role.startsWith("Yiniana"));
  noGuide.beats = noGuide.beats.map(beat => ({
    ...beat,
    participants: beat.participants.filter(name => name !== "Yiniana"),
    yinianaVisible: false,
    performance: false
  }));
  assert.deepEqual(validateLyricEssayStoryPlan(noGuide, comprehensionFirst.cuts), []);
  const legacyPrompts = buildLyricEssayStoryPrompts({ sectionedCuts: cuts });
  assert.match(legacyPrompts.draft, /Yiniana may be omitted/u);
  assert.match(legacyPrompts.draft, /optional supporting participant/u);
  assert.doesNotMatch(legacyPrompts.draft, /JSON shape with Yiniana and named adult supporting characters/u);
  const scenes = buildLyricEssaySceneManifest(cuts, plan);
  assert.equal(scenes.length, 5);
  assert.equal(scenes[0].sourceDuration, 4);
  assert.deepEqual(scenes[0].cutIndexes, [1, 2]);
  assert.match(scenes[0].text, /Lyric cut 1 Lyric cut 2/u);
  assert.equal(scenes[1].yinianaVisible, true);
  assert.equal(scenes[1].performance, true);
  assert.equal(scenes[2].yinianaVisible, false);
  assert.equal(scenes[3].yinianaVisible, false);
  assert.match(buildLyricEssaySceneDescription(scenes[1]), /Action progression/u);
  assert.match(buildLyricEssaySceneDescription(scenes[1]), /basket of apples/u);
  assert.equal(selectAcceptedLyricEssayCandidate({ attempts: [{ candidate: plan }] }, cuts), plan);
  assert.match(buildLyricEssayRefineryFeedback({ review: "REVISE", errors: ["vary the bridge"] }), /vary the bridge/u);
  const rejectedFeedback = buildLyricEssayRefineryFeedback({ candidate: plan, errors: ["avoid this premise"] });
  assert.match(rejectedFeedback, /Rejected details for reference while fixing deterministic checks/u);
  assert.match(rejectedFeedback, /shared apartment lobby/u);
  const rejectedOutline = buildLyricEssayRefineryFeedback({
    candidate: {
      lesson: "Fear-driven assumptions keep people from understanding one another.",
      visualProposition: "Neighbors revise a mistaken belief through an unexpected encounter.",
      humanProblem: "A commuter believes distance is the only safe response to unfamiliar people.",
      triggerEvent: "Ari witnesses Mara return the unopened parcel after finding its owner.",
      motifs: ["The Wall of Suspicion"]
    },
    errors: ["motifs must not turn the song's lyric images into recurring props"]
  });
  assert.match(rejectedOutline, /The Wall of Suspicion/u);
  assert.match(rejectedOutline, /Fear-driven assumptions/u);
  assert.match(rejectedOutline, /Ari witnesses Mara return/u);
  const rejectedArc = buildLyricEssayRefineryFeedback({
    candidate: {
      visualProposition: "Ari repeats one craft task through the whole song.",
      sectionArc: [{ sectionId: "verse-1", storyAction: "Ari repairs a chair.", visibleConsequence: "The chair stands." }]
    },
    errors: ["the arc is repetitive"]
  });
  assert.match(rejectedArc, /Ari repairs a chair/u);
  assert.match(rejectedArc, /visibleConsequence/u);
  const rejectHistory = buildLyricEssayRefineryFeedback([
    { candidate: { visualProposition: "First rejected premise." }, errors: ["first check"] },
    { candidate: { visualProposition: "Second rejected premise." }, errors: ["second check"] }
  ]);
  assert.match(rejectHistory, /First rejected premise/u);
  assert.match(rejectHistory, /Second rejected premise/u);
  const rejectedWholeStory = buildLyricEssayRefineryFeedback({
    candidate: { visualProposition: "A workplace story with an email and a project meeting." },
    reviewResult: { pass: false },
    review: "REVISE: the plot depends on professional approval."
  });
  assert.match(rejectedWholeStory, /Start a materially different story; do not repair or continue it/u);
  assert.doesNotMatch(rejectedWholeStory, /workplace story with an email/u);
});

test("meaning analysis translates lyrics before visual planning", () => {
  const { cuts } = lyricEssayFixture();
  const schema = buildLyricEssayMeaningSchema(cuts);
  assert.equal(schema.properties.sections.minItems, 5);
  const teachingContext = extractLyricTeachingContext("SEED CONCEPT\nRaw introductory context.\n\nCARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment.\n\nTEACHING PROGRESSION\n- Notice emotions without judging them.\n\nCAUSATIVE AND CONSEQUENCE\nJudgment intensifies perceived separation; compassion reveals love already present.\n\nCARDINAL SCENES AND IDIOMS\nA rose opens under a storm cloud.");
  assert.match(teachingContext, /Meet fear with compassion/u);
  assert.match(teachingContext, /Notice emotions without judging/u);
  assert.match(teachingContext, /CAUSATIVE AND CONSEQUENCE/u);
  assert.match(teachingContext, /Judgment intensifies perceived separation/u);
  assert.doesNotMatch(teachingContext, /rose opens|Raw introductory context/u);
  assert.deepEqual(schema.properties.sections.items.required, ["sectionId", "focus", "meaning"]);
  const analysis = {
    lesson: "Patient care interrupts fearful assumptions, helps people recognize one another, and makes belonging easier to share.",
    sections: ["verse-1", "chorus-1", "bridge-1", "chorus-2", "outro-1"].map(sectionId => ({
      sectionId, focus: "self", meaning: "A person who expects rejection can learn to trust through considerate attention."
    }))
  };
  assert.deepEqual(validateLyricEssayMeaning(analysis, cuts), []);
  const missingFocus = structuredClone(analysis);
  delete missingFocus.sections[0].focus;
  assert.ok(validateLyricEssayMeaning(missingFocus, cuts).some(error => /focus label/u.test(error)));
  const literal = structuredClone(analysis);
  literal.sections[0].meaning = "Fear turns to light when the stone wall breaks apart.";
  assert.ok(validateLyricEssayMeaning(literal, cuts).some(error => /translate figurative lyric nouns/u.test(error)));
  const translated = translateLyricMetaphorsInMeaning(literal);
  assert.deepEqual(validateLyricEssayMeaning(translated, cuts), []);
  assert.match(translated.sections[0].meaning, /clear recognition/u);
  const awkwardMetaphors = translateLyricMetaphorsInMeaning({
    lesson: "Fear melts away when love warms our feelings.",
    sections: [{ sectionId: "verse-1", meaning: "A clear path forward helps us find the path of healing blue." }]
  });
  assert.doesNotMatch(awkwardMetaphors.lesson, /melts|warms/u);
  assert.doesNotMatch(awkwardMetaphors.sections[0].meaning, /a clear a way|healing blue|path of healing/u);
  const translatedMeaning = translateLyricMetaphorsInMeaning({
    lesson: "Kindness breaks down these social barriers and reveals the good feelings inside.",
    sections: [{ sectionId: "verse-1", meaning: "The clear path forward shows inner clear recognition." }]
  });
  assert.doesNotMatch(translatedMeaning.lesson, /these perceived separation|social distance|good feelings/u);
  assert.match(translatedMeaning.lesson, /reduces perceived separation/u);
  assert.doesNotMatch(translatedMeaning.sections[0].meaning, /a way forward forward|inner clear recognition/u);
  const missingSection = structuredClone(analysis);
  missingSection.sections.pop();
  assert.ok(validateLyricEssayMeaning(missingSection, cuts).some(error => /cover every song section/u.test(error)));
  const visualMeaning = structuredClone(analysis);
  visualMeaning.lesson = "This video uses light and scenes to teach people to care for each other.";
  assert.ok(validateLyricEssayMeaning(visualMeaning, cuts).some(error => /meaning only/u.test(error)));
  const prompt = buildLyricEssayMeaningPrompt({
    sections: parseLyricSections("[Verse]\nWe break armor made of fear to find the light inside.\n[Chorus]\nCompassion dissolves the barrier as fear turns into light."),
    interpretation: "Fear can give way to recognition and compassion.",
    teachingCard: "Practice compassion toward arising emotions instead of judging them.",
    primaryFocus: "self"
  });
  assert.match(prompt, /comprehension pass only/u);
  assert.match(prompt, /translate the lyrics into exactly one plain-language sentence/u);
  assert.match(prompt, /do not plan a story, setting, prop, motif, image, or camera shot/u);
  assert.match(prompt, /do not flatten the whole song into private anxiety management or generic kindness/u);
  assert.match(prompt, /judging or fighting an arising fear makes separation feel solid/u);
  assert.match(prompt, /meeting the feeling with compassion instead reveals the Creator's love/u);
  assert.match(prompt, /actual shifts among 'we', 'our', and 'you'/u);
  assert.match(prompt, /Pronouns are evidence, not decoration/u);
  assert.match(prompt, /'we\/us\/our' can be inclusive language for a shared inner practice/u);
  assert.match(prompt, /Use community only when the lyric describes interaction among distinct people/u);
  assert.match(prompt, /Primary interpretive focus supplied for this song/u);
  assert.doesNotMatch(prompt, /Do not label a section self-focused/u);
  assert.match(prompt, /Creator's love and goodness already present/u);
  assert.match(prompt, /Practice compassion toward arising emotions/u);
  assert.match(prompt, /We break armor made of fear/u);
  const pronounCuts = [
    { sectionId: "verse-1", text: "We break armor made of fear and watch small judgments fall." },
    { sectionId: "chorus-1", text: "Compassion dissolves the barrier as fear turns into light inside you." }
  ];
  const pronounAnalysis = {
    lesson: "Compassionate attention changes fearful judgment and reveals divine goodness already present.",
    sections: [
      { sectionId: "verse-1", focus: "self", meaning: "A person meets private fear with self-compassion and discovers inner love." },
      { sectionId: "chorus-1", focus: "self", meaning: "A person can use compassion to overcome fear and recognize inner goodness." }
    ]
  };
  assert.deepEqual(validateLyricEssayMeaning(pronounAnalysis, pronounCuts, { primaryFocus: "self" }), []);
  pronounAnalysis.sections[0].focus = "community";
  pronounAnalysis.sections[1].focus = "another-person";
  assert.equal(validateLyricEssayMeaning(pronounAnalysis, pronounCuts, { primaryFocus: "self" }).length, 2);
  assert.deepEqual(validateLyricEssayMeaning({
    lesson: pronounAnalysis.lesson,
    sections: [{ sectionId: "outro-1", focus: "self", meaning: "A listener releases defensive judgment and recognizes divine goodness." }]
  }, [{ sectionId: "outro-1", text: "Why hold the wall? Love lets angels shine through." }], { primaryFocus: "self" }), []);
});

test("story concept shortlist compares distinct forms using lyric meaning first", () => {
  const schema = buildLyricEssayStoryConceptSchema();
  assert.deepEqual(schema.properties.form.enum, ["single-throughline", "linked-vignettes", "ensemble"]);
  assert.deepEqual(schema.required, ["form", "firstSituation", "selfJudgment", "firstAction", "firstConsequence", "laterSituation", "laterAction", "laterConsequence", "teachingMeaning"]);
  assert.equal(schema.properties.firstAction.maxLength, 180);
  assert.deepEqual(buildLyricEssayStoryConceptSchema("ensemble").properties.form.enum, ["ensemble"]);
  assert.deepEqual(buildLyricEssayStoryConceptSelectionSchema().required, ["recommendedIndex", "selectionReason"]);
  assert.equal(buildLyricEssayStoryConceptSelectionSchema(2).properties.recommendedIndex.maximum, 1);
  assert.equal(buildLyricEssayStoryConceptSelectionSchema(1).properties.recommendedIndex.maximum, 0);
  const shortlist = {
    options: [
      { form: "single-throughline", premise: "Mara snaps at her sister during a family visit when her sister chooses to leave early. Mara reads her own loneliness as proof that she is unlovable and accuses her sister of not caring. She recognizes the hurt without condemning herself for feeling it, then asks for a goodbye instead of demanding that her sister stay. They part kindly; later Mara gives another relative the same freedom to leave." },
      { form: "linked-vignettes", premise: "At a bus stop, Ari accuses another passenger of slowing the line when she asks the driver to wait. Ari notices his fear of missing a transfer and stops treating that frustration as proof the passenger is selfish. He steps aside, signals the driver to hold briefly, and catches the next bus without blame. Later, when another commuter hesitates, Ari waits before judging them." },
      { form: "ensemble", premise: "At a family gathering, siblings argue after Mara says the teasing about her mistake has gone too far. She feels ashamed of being hurt, then treats that feeling with patience instead of scorn. She asks the jokes to stop and leaves until the group changes its tone. Later, she rejoins the others, and a sibling chooses not to tease the next person who slips up." }
    ],
    recommendedIndex: 1,
    selectionReason: "Linked vignettes fit the lyrics' shifts among self, other people, and community while allowing varied visible choices."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(shortlist.options[0], "single-throughline"), []);
  assert.deepEqual(validateLyricEssayStoryConcepts(shortlist), []);
  assert.deepEqual(selectAcceptedLyricEssayStoryConceptAttempt([{ candidate: shortlist, errors: ["old maximum word count"] }]), shortlist);
  const repeatedForms = structuredClone(shortlist);
  repeatedForms.options[2].form = "single-throughline";
  assert.ok(validateLyricEssayStoryConcepts(repeatedForms).some(error => /different valid forms/u.test(error)));
  const twoConcepts = { options: shortlist.options.slice(0, 2), recommendedIndex: 1, selectionReason: "These two valid concepts explain the lyric progression through distinct choices and consequences." };
  assert.deepEqual(validateLyricEssayStoryConcepts(twoConcepts), []);
  const oneConcept = { options: shortlist.options.slice(0, 1), recommendedIndex: 0, selectionReason: "This concept is the only one that passed the song-specific story checks." };
  assert.deepEqual(validateLyricEssayStoryConcepts(oneConcept), []);
  const structuredConcept = normalizeLyricEssayStoryConcept({
    form: "single-throughline",
    firstSituation: "At a family visit, a sister criticizes the lead's late arrival.",
    selfJudgment: "The lead judges their own fear as proof they are unworthy of belonging.",
    firstAction: "withdraws the accusation and asks the sister to explain what upset her",
    firstConsequence: "The sister explains her frustration, and the lead takes responsibility instead of leaving.",
    laterSituation: "Later, at a neighborhood gathering, a friend interrupts the lead while she describes a mistake.",
    laterAction: "admits the embarrassment and rejoins the discussion instead of abandoning the friend to defend alone",
    laterConsequence: "The friend continues sharing, and the lead listens without attacking herself or demanding reassurance.",
    teachingMeaning: "Compassion reveals the Creator's love was already present before either response."
  });
  assert.match(structuredConcept.premise, /Later situation/u);
  assert.doesNotMatch(structuredConcept.premise, /\.\./u);
  assert.deepEqual(validateLyricEssayStoryConceptOption(structuredConcept, "single-throughline", { primaryFocus: "self" }), []);
  const situationWithoutLocationMarker = {
    ...structuredConcept,
    firstSituation: "The lead receives a blunt correction and judges their fear as proof they are unworthy.",
    laterSituation: "A close friend cancels the planned visit, and the lead reads the change as rejection."
  };
  assert.ok(!validateLyricEssayStoryConceptOption(situationWithoutLocationMarker, "single-throughline", { primaryFocus: "self" }).some(error => /specific human situation/u.test(error)));
  const snappedTrigger = { ...structuredConcept, firstSituation: "At a family visit, the lead snaps at a sister's suggestion." };
  assert.ok(!validateLyricEssayStoryConceptOption(snappedTrigger, "single-throughline", { primaryFocus: "self" }).some(error => /firstSituation must name a concrete event/u.test(error)));
  const postureConcept = {
    ...structuredConcept,
    firstSituation: "The lead freezes in a crowded subway, terrified of being judged for visible anxiety.",
    firstAction: "speaks kindly to their own trembling hands instead of hiding them",
    firstConsequence: "Their defensive tension dissolves, letting them breathe and remain present.",
    laterSituation: "Later, the lead waits in an office, afraid of another judgment.",
    laterAction: "asks a gentle question instead of attacking the colleague",
    laterConsequence: "The conversation shifts from blame to collaboration."
  };
  const postureErrors = validateLyricEssayStoryConceptOption(postureConcept, "single-throughline", { primaryFocus: "self" });
  assert.ok(postureErrors.some(error => /firstSituation must name a concrete event/u.test(error)));
  assert.ok(postureErrors.some(error => /firstAction must show an enacted choice/u.test(error)));
  assert.ok(postureErrors.some(error => /firstConsequence must name a visible human consequence/u.test(error)));
  assert.ok(postureErrors.some(error => /laterSituation must name a concrete event/u.test(error)));
  assert.ok(postureErrors.some(error => /laterAction must show an enacted choice/u.test(error)));
  const routineMishapConcept = {
    ...structuredConcept,
    firstSituation: "The person breaks a shared ceramic bowl and feels shame about being clumsy and unsafe to trust.",
    firstAction: "The person carefully gathers the broken shards into a box without blaming themselves.",
    firstConsequence: "They place the box in recycling and stop hiding their mistake from the family.",
    laterSituation: "The person realizes they missed a crucial deadline and fears they are permanently failing.",
    laterAction: "They open their calendar to schedule a realistic recovery plan and choose trust over panic.",
    laterConsequence: "They begin working calmly and demonstrate that their worth remains intact despite the mistake."
  };
  const routineMishapErrors = validateLyricEssayStoryConceptOption(routineMishapConcept, "single-throughline", { primaryFocus: "self" });
  assert.ok(routineMishapErrors.some(error => /routine bump, dropped item, spill/u.test(error)));
  assert.ok(routineMishapErrors.some(error => /rejected low-stakes task or mishap plot/u.test(error)));
  const boundaryChoice = {
    ...structuredConcept,
    firstAction: "The lead steps back, lowers their voice, and asks the sister for time to process."
  };
  assert.ok(!validateLyricEssayStoryConceptOption(boundaryChoice, "single-throughline", { primaryFocus: "self" }).some(error => /firstAction must show an enacted choice/u.test(error)));
  const accountableChoice = {
    ...structuredConcept,
    firstAction: "The lead enters the next room, accepts responsibility, and asks how to repair the trust."
  };
  assert.ok(!validateLyricEssayStoryConceptOption(accountableChoice, "single-throughline", { primaryFocus: "self" }).some(error => /firstAction must show an enacted choice/u.test(error)));
  const deniedChoice = {
    ...structuredConcept,
    laterSituation: "Later, a family member denies the lead's right to choose their career, triggering fear of permanent rejection."
  };
  assert.ok(!validateLyricEssayStoryConceptOption(deniedChoice, "single-throughline", { primaryFocus: "self" }).some(error => /laterSituation must name a concrete event/u.test(error)));
  const relationshipChoice = {
    ...structuredConcept,
    firstSituation: "The lead's partner packs a bag during an argument, triggering fear that the lead is unlovable.",
    selfJudgment: "The lead believes their fear of abandonment proves they are inherently unworthy of love or belonging.",
    firstAction: "The lead withdraws a harsh accusation and asks the partner to listen before leaving.",
    firstConsequence: "The partner pauses packing, lowers their bag, and sits down to listen; they continue without blame.",
    laterSituation: "Later, a close friend rejects the lead's invitation during a visit, triggering fear that the lead is unwanted.",
    laterAction: "The lead withdraws their resentment, accepts the change, and invites the friend to reconnect when ready.",
    laterConsequence: "The friend relaxes, smiles, and agrees to meet next week, visibly choosing to keep their friendship."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(relationshipChoice, "single-throughline", { primaryFocus: "self" }), []);
  const relationalApology = {
    ...relationshipChoice,
    firstSituation: "The lead watches a sibling leave a shared room, triggering fear that anger makes the lead permanently unlovable.",
    firstAction: "The lead stops their retreat, turns toward their sibling, and apologizes for the harsh accusation."
  };
  assert.ok(!validateLyricEssayStoryConceptOption(relationalApology, "single-throughline", { primaryFocus: "self" }).some(error => /firstAction must show an enacted choice/u.test(error)));
  const rewordedExitStory = {
    ...relationalApology,
    firstSituation: "A partner leaves the shared apartment abruptly, triggering the lead's fear that their presence poisons intimacy.",
    firstAction: "The lead stops retreating into silence, walks to the door, and apologizes for previous defensiveness."
  };
  assert.ok(validateLyricEssayStoryConceptOption(rewordedExitStory, "single-throughline", {
    primaryFocus: "self",
    priorCandidates: [relationalApology]
  }).some(error => /repeats a rejected incident and action pattern/u.test(error)));
  const rejectedCreativeProposal = {
    form: "single-throughline",
    firstSituation: "A partner dismisses the lead's creative proposal, triggering fear that their voice is fundamentally worthless.",
    firstAction: "The lead stops defending, gently names their fear, and asks to hear the partner's perspective."
  };
  const freshRelationalStory = {
    ...relationshipChoice,
    firstSituation: "A partner dismisses the lead's sincere effort, triggering fear that their presence poisons the relationship.",
    selfJudgment: "They believe being mocked proves they are fundamentally unworthy of love.",
    firstAction: "The lead withdraws a retaliatory comment, names their shame, and leaves the room peacefully.",
    firstConsequence: "The partner stops defending, follows the lead, and offers a gentle embrace.",
    laterSituation: "Later, a close friend publicly mocks the lead's vulnerability, triggering fear their openness will be rejected.",
    laterAction: "The lead refuses to counterattack, acknowledges the friend's pain, and invites them to share their struggle.",
    laterConsequence: "The friend apologizes for the cruelty and changes from mocking to tenderly supporting the lead."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(freshRelationalStory, "single-throughline", {
    primaryFocus: "self",
    priorCandidates: [rejectedCreativeProposal]
  }), []);
  const responsibilityChoice = {
    ...freshRelationalStory,
    laterSituation: "Later, the lead discovers a serious error in a shared project, triggering fear of permanent rejection.",
    laterAction: "The lead halts their defense, openly accepts full responsibility for the mistake, and proposes a concrete fix.",
    laterConsequence: "The colleague returns to the project, and the lead continues the correction without seeking praise."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(responsibilityChoice, "single-throughline", { primaryFocus: "self" }), []);
  const canceledCelebration = {
    ...relationshipChoice,
    laterSituation: "Later, a close friend cancels a major gathering, triggering fear that the lead is unwanted."
  };
  assert.ok(validateLyricEssayStoryConceptOption(canceledCelebration, "single-throughline", { primaryFocus: "self" }).some(error => /rejected low-stakes task or mishap plot/u.test(error)));
  const selfFocusedPrompt = buildLyricEssayStoryConceptPrompt({ form: "single-throughline", primaryFocus: "self" });
  assert.match(selfFocusedPrompt, /broken dishes, missed deadlines or appointments/u);
  assert.match(selfFocusedPrompt, /meaningful human consequence/u);
  const failedConceptRefreshes = [
    { rejectedPremises: [structuredConcept.premise], errors: ["one"] },
    { rejectedPremises: [structuredConcept.premise], errors: ["two"] },
    { rejectedPremises: ["another story"], errors: ["other"] }
  ];
  assert.equal(lyricEssayStoryConceptRefreshCount(failedConceptRefreshes, structuredConcept.premise), 2);
  assert.equal(lyricEssayStoryConceptRefreshCount(failedConceptRefreshes, "unseen story"), 0);
  const rejectedFeedback = buildRejectedLyricEssayConceptFeedback([
    { candidate: structuredConcept, errors: ["gesture-only action"] },
    { candidate: postureConcept, errors: ["gesture-only action"] }
  ], [{ ...structuredConcept, firstSituation: "At a station, the lead misses the train and blames their worth." }]);
  assert.match(rejectedFeedback, /do not reuse or lightly reword/u);
  assert.match(rejectedFeedback, /misses the train/u);
  assert.match(rejectedFeedback, /sister criticizes/u);
  const performanceReviewConcept = {
    ...structuredConcept,
    laterSituation: "Later, during a performance review, the lead fears criticism about their work."
  };
  assert.ok(validateLyricEssayStoryConceptOption(performanceReviewConcept, "single-throughline", { primaryFocus: "self" }).some(error => /story concept repeats a plot engine/u.test(error)));
  const vagueStructuredLater = { ...structuredConcept, laterAction: "remains open and feels calmer" };
  assert.ok(validateLyricEssayStoryConceptOption(vagueStructuredLater, "single-throughline", { primaryFocus: "self" }).some(error => /laterAction must name/u.test(error)));
  const performancePlot = structuredClone(shortlist);
  performancePlot.options[2].premise = "A neighborhood choir rehearses for a concert, while its members judge one another's mistakes and hide their fear of rejection. Their conductor asks them to listen to each person's concern, and the group chooses a new arrangement that lets everyone take part. The performance succeeds, and the audience applauds their shared courage.";
  performancePlot.recommendedIndex = 0;
  assert.ok(validateLyricEssayStoryConcepts(performancePlot).some(error => /story concept 3/u.test(error)));
  assert.equal(isUsableLyricEssayStoryConcept(performancePlot.options[2]), false);
  const literalMetaphor = structuredClone(shortlist);
  literalMetaphor.options[0].premise = "An apartment tenant sees a stone wall crack open during a tense meeting, then walks through the opening to apologize to her neighbor. They repair the wall together and promise to stay kind, discovering that even hard feelings can disappear when people decide to forgive one another.";
  literalMetaphor.recommendedIndex = 0;
  assert.ok(validateLyricEssayStoryConcepts(literalMetaphor).some(error => /lyric metaphor into a physical prop/u.test(error)));
  assert.equal(isUsableLyricEssayStoryConcept({ premise: "A neighbor judges a quiet resident as hostile based on closed curtains. The resident opens the door to share fresh bread, revealing loneliness rather than anger. The neighbor invites them to share a meal, breaking the wall of suspicion. This act reveals shared love that was already present." }), false);
  assert.equal(isUsableLyricEssayStoryConcept({ premise: "A neighbor shouts across a fence line and then apologizes after learning the other person is afraid." }), false);
  assert.equal(isUsableLyricEssayStoryConcept({ premise: "A shop owner snaps at a customer who returns a broken item, then offers a refund after the customer shares a story of loss." }), false);
  assert.equal(isUsableLyricEssayStoryConcept({ form: "single-throughline", premise: "Ari argues with a neighbor over a delayed delivery, then leaves an anonymous gift after learning the neighbor has lost a loved one. This gesture proves Ari's compassion and restores their bond." }), false);
  assert.equal(isUsableLyricEssayStoryConcept({ premise: "A retired cartographer judges her worth by an unfinished map, then turns the blank page into a shared drawing project." }), false);
  assert.equal(isUsableLyricEssayStoryConcept({ premise: "A community potluck organizer judges herself while preparing for guests, then feels compassion as the room fills." }), false);
  const dialogueCircle = structuredClone(shortlist);
  dialogueCircle.options[2].premise = "A community council debates a zoning law until a widow asks everyone to share their private fears. The group then forms a care protocol and resolves to be kinder to one another.";
  dialogueCircle.recommendedIndex = 2;
  assert.ok(validateLyricEssayStoryConcepts(dialogueCircle).some(error => /story concept 3/u.test(error)));
  const groupProject = structuredClone(shortlist);
  groupProject.options[0].premise = "A diverse group of adults gathers for a communal cleaning project in a public park, initially divided by unspoken tensions and judgments about who is responsible for the mess. A volunteer makes a mistake, and another neighbor notices the shared stress behind the group's frustration. Someone proposes a practical solution and the team works together efficiently. The project is completed as a testament to restored connection, collective care, and shared goodness.";
  groupProject.recommendedIndex = 1;
  assert.ok(validateLyricEssayStoryConcepts(groupProject).some(error => /story concept 1/u.test(error)));
  assert.equal(isUsableLyricEssayStoryConcept(groupProject.options[0]), false);
  assert.equal(isUsableLyricEssayStoryConcept(groupProject.options[1]), true);
  const incompletePremise = structuredClone(shortlist);
  incompletePremise.options[2].premise = incompletePremise.options[2].premise.replace(/\.$/u, ", revealing the song's lesson through us");
  assert.ok(validateLyricEssayStoryConcepts(incompletePremise).some(error => /premise must end with a complete sentence/u.test(error)));
  const symptomOnlyPremise = structuredClone(shortlist);
  symptomOnlyPremise.options[0].premise = "A retired teacher feels shame when her hands tremble during prayer. She breathes into the trembling and recognizes the fear as temporary. This softens her posture and allows her to sit with a neighbor who is also anxious. The divine presence is revealed as steady warmth that remains as fear dissolves into trust.";
  symptomOnlyPremise.recommendedIndex = 0;
  assert.ok(validateLyricEssayStoryConcepts(symptomOnlyPremise).some(error => /needs a consequential visible choice/u.test(error)));
  const inwardPractice = {
    form: "single-throughline",
    premise: "During a crowded morning, Ravi snaps at himself for losing his place in a familiar routine. He notices the shame without treating it as proof that he is failing. Ravi responds with patient attention, returns to the task at his own pace, and makes room for another person's slower start. Later, he visits a neighbor and asks for directions without apologizing for needing help, recognizing the Creator's love was already present."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(inwardPractice, "single-throughline", { primaryFocus: "self" }), []);
  assert.deepEqual(validateLyricEssayStoryConceptOption({
    form: "single-throughline",
    premise: "Before sending an accusatory message to a friend, Ari catches his self-judgment and rewrites it with a direct, curious question. He sends the revised message instead of hiding from the exchange. Later, when a friend hesitates at a community event, Ari asks whether they want company instead of assuming rejection, seeing that the Creator's love was present before either response."
  }, "single-throughline", { primaryFocus: "self" }), []);
  const dangerousFear = {
    form: "single-throughline",
    premise: "At the edge of a high balcony, Ravi freezes, terrified he will fall. He breathes, softens his posture, and steps back from the railing. He sees the Creator's love as a warm presence that makes the height feel safe again, then stays near the edge instead of retreating. Later he remembers that fear need not control him."
  };
  assert.ok(validateLyricEssayStoryConceptOption(dangerousFear, "single-throughline", { primaryFocus: "self" }).some(error => /real physical hazard/u.test(error)));
  assert.ok(validateLyricEssayStoryConceptOption(dangerousFear, "single-throughline", { primaryFocus: "self" }).some(error => /must name what the person judges/u.test(error)));
  const driverNearMiss = {
    form: "single-throughline",
    premise: "A driver grips the wheel, judging their own panic as weakness after a near-miss. Instead of accelerating to prove control, they consciously release the grip and let the car coast, choosing trust over force. This physical yielding dissolves the internal battle, revealing that the Creator's steady presence was already supporting them, turning their fear into a quiet, open recognition of safety."
  };
  const driverErrors = validateLyricEssayStoryConceptOption(driverNearMiss, "single-throughline", { primaryFocus: "self" });
  assert.ok(driverErrors.some(error => /real physical hazard/u.test(error)));
  assert.doesNotMatch(driverErrors.join(" "), /consequential visible choice|concrete changed behavior/u);
  const smileOnlyStory = {
    form: "single-throughline",
    premise: "A young man stands frozen in a crowded train car, paralyzed by the fear that his visible anxiety marks him as broken and unworthy. He judges this rising panic as proof of his failure, tightening his grip on his bag and pulling away from others. Instead of fleeing or hiding, he consciously softens his posture and offers a gentle, open smile to a stranger nearby, choosing connection over isolation. This compassionate act reveals that the Creator's love is already present in the shared humanity around him."
  };
  const smileErrors = validateLyricEssayStoryConceptOption(smileOnlyStory, "single-throughline", { primaryFocus: "self" });
  assert.doesNotMatch(smileErrors.join(" "), /specific human situation/u);
  assert.ok(smileErrors.some(error => /outward action that changes what happens/u.test(error)));
  const safeCrosswalk = {
    form: "linked-vignettes",
    premise: "A woman freezes at a crosswalk, paralyzed by the fear that her hesitation makes her a burden to the driver behind her. She judges her own stillness as weakness, then consciously meets that fear with compassion, allowing her to step forward calmly. Later, she sees a stranger hesitate at a different intersection; instead of honking, she waits, recognizing the same inner struggle and the Creator's presence within both, dissolving the illusion of separation."
  };
  assert.deepEqual(validateLyricEssayStoryConceptOption(safeCrosswalk, "linked-vignettes", { primaryFocus: "self" }), []);
  assert.equal(shouldReplaceLyricEssayStoryConcept([], inwardPractice), false);
  assert.equal(shouldReplaceLyricEssayStoryConcept([
    { selectedConcept: inwardPractice, errors: ["first treatment attempt failed"] }
  ], inwardPractice), false);
  assert.equal(shouldReplaceLyricEssayStoryConcept([], inwardPractice, { errors: ["story concept changed the selected premise"] }), true);
  assert.equal(shouldReplaceLyricEssayStoryConcept([], inwardPractice, { errors: ["selected concept does not fit the lyric meaning"] }), true);
  assert.equal(shouldReplaceLyricEssayStoryConcept([], inwardPractice, { reviewRejected: true }), true);
  const vagueSocialSlip = {
    form: "linked-vignettes",
    premise: "The lead feels shame about a clumsy social slip and judges herself as fundamentally flawed. Instead of retreating, she re-engages warmly with the group and dissolves the tension. Later, she faces a similar moment of self-doubt in a new setting, responds with gentle openness, and recognizes divine presence."
  };
  assert.ok(validateLyricEssayStoryConceptOption(vagueSocialSlip, "linked-vignettes", { primaryFocus: "self" }).some(error => /concrete outward action in both/u.test(error)));
  const vagueLaterAction = {
    form: "single-throughline",
    premise: "During a family visit, Mara apologizes for snapping at her sister and stops judging her irritation as proof she is cruel. Later, at a public gathering, she feels the same fear rise but responds with open curiosity, recognizing the Creator's love."
  };
  assert.ok(validateLyricEssayStoryConceptOption(vagueLaterAction, "single-throughline", { primaryFocus: "self" }).some(error => /after its later-situation turn/u.test(error)));
  assert.ok(validateLyricEssayStoryConceptOption({
    form: "single-throughline",
    premise: "A baker realizes her bread has failed and judges herself as a failure. Instead of discarding it, she pauses, meets her shame with compassion, and serves the imperfect loaf to a neighbor. The act reveals that her worth is not defined by a perfect result, but by the Creator's love already present in her imperfect hands."
  }, "single-throughline", { primaryFocus: "self" }).some(error => /food preparation or serving/u.test(error)));
  const vagueRole = {
    form: "single-throughline",
    premise: "A woman freezes, terrified she has failed a critical community role. She judges her fear as weakness, nearly abandoning her duty. Instead, she meets the panic with gentle self-compassion, choosing to stay and continue serving with open hands. This visible shift reveals the Creator's love already present in her steady action, showing that her worth does not depend on her role."
  };
  assert.ok(validateLyricEssayStoryConceptOption(vagueRole, "single-throughline", { primaryFocus: "self" }).some(error => /specific human situation/u.test(error)));
  assert.ok(validateLyricEssayStoryConceptOption({
    form: "ensemble",
    premise: "Three neighbors observe a stray dog. One initially recoils in fear, judging it a threat. Another offers water, modeling compassionate attention. The third watches the dog drink and realizes the group's fear has passed. Later, the neighbors leave the animal in peace and carry a less judgmental view of their own fear into another situation."
  }, "ensemble", { primaryFocus: "self" }).some(error => /not make an animal the care recipient/u.test(error)));
  const medicalHelperPlot = {
    form: "single-throughline",
    premise: "A night-shift nurse watches a patient's family argue over a diagnosis, then calms the room with her quiet presence. The family stops blaming one another and sees the divine safety already in their shared breath."
  };
  assert.ok(validateLyricEssayStoryConceptOption(medicalHelperPlot, "single-throughline").some(error => /clinician or caregiver manage someone else's medical crisis/u.test(error)));
  const screenDrivenPlot = {
    form: "single-throughline",
    premise: "Ari freezes while writing a harsh email to her colleague, judging anxiety as weakness. She deletes the message and drafts an honest question instead. Later, they meet to resolve the conflict, and Ari starts a new project with more trust. Compassion helps her recognize the Creator's love was already present before she received any reply or approval."
  };
  assert.ok(validateLyricEssayStoryConceptOption(screenDrivenPlot, "single-throughline", { primaryFocus: "self" }).some(error => /not an email, message, letter, note, or screen/u.test(error)));
  const oneMomentOnly = {
    form: "single-throughline",
    premise: "A woman fears that a stumble during a crowded dance proves she is foolish. She meets the shame with compassion, returns to the circle, and chooses to dance freely instead of leaving. Her change reveals the Creator's love already present within the moment."
  };
  assert.ok(validateLyricEssayStoryConceptOption(oneMomentOnly, "single-throughline", { primaryFocus: "self" }).some(error => /later, distinct circumstance/u.test(error)));
  const internalOnlyConcept = {
    form: "single-throughline",
    premise: "Elena freezes during a heated meeting, judging her voice as weak and unworthy. She chooses to stay present with her fear rather than retreating, letting compassion soften the room's tension. Later, she walks home and applies the same gentle attention to her own worthiness, recognizing the Creator's love as the steady ground beneath her emotions."
  };
  assert.ok(validateLyricEssayStoryConceptOption(internalOnlyConcept, "single-throughline", { primaryFocus: "self" }).some(error => /outward action that changes what happens/u.test(error)));
  const trivialMarketPlot = {
    form: "linked-vignettes",
    premise: "A woman freezes when a stranger bumps her in a crowded market, judging her awkwardness as proof she is unworthy. She pauses, gathers her dropped items, and meets the fear with compassion. Later, she helps a child untangle a toy in a park, extending her new understanding to another person and recognizing the Creator's love already present."
  };
  assert.ok(validateLyricEssayStoryConceptOption(trivialMarketPlot, "linked-vignettes", { primaryFocus: "self" }).some(error => /routine bump, dropped item/u.test(error)));
  assert.ok(validateLyricEssayStoryConceptOption(trivialMarketPlot, "linked-vignettes", { primaryFocus: "self" }).some(error => /helper for a child, stranger, or neighbor/u.test(error)));
  assert.ok(validateLyricEssayStoryConceptOption({
    form: "single-throughline",
    premise: "During a difficult rehearsal, a singer freezes and doubts her worth. She returns to the song after accepting her fear without judgment."
  }, "single-throughline").some(error => /must not make rehearsal, music-making, or performance the plot/u.test(error)));
  const prompt = buildLyricEssayStoryConceptPrompt({
    form: "single-throughline",
    sections: parseLyricSections("[Verse]\nWe break armor made of fear to find the light inside.\n[Chorus]\nCompassion dissolves the barrier as fear turns into light."),
    sectionMeanings: [{ sectionId: "verse-1", focus: "self", meaning: "Fear changes how a person sees their own feelings." }, { sectionId: "chorus-1", focus: "community", meaning: "Compassion helps people recognize divine goodness across perceived separation." }],
    lesson: "Compassionate attention reveals divine love and changes how people act.",
    teachingCard: "CARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment.",
    primaryFocus: "self"
  });
  assert.match(prompt, /Let this song's meaning determine the people, situation, and visual form/u);
  assert.match(prompt, /one short song-story concept in this form: single-throughline/u);
  assert.match(prompt, /Do not give anyone a proper name yet/u);
  assert.match(prompt, /a later, distinct circumstance/u);
  assert.match(prompt, /Do not repeat the familiar driveway dispute or tea invitation/u);
  assert.match(prompt, /an outward action that changes what happens/u);
  assert.match(prompt, /a new compassionate choice/u);
  assert.match(prompt, /The song's teaching is self-compassion/u);
  assert.match(prompt, /One event must arise from the lead's own consequential choice or judgment/u);
  assert.match(prompt, /instant forgiveness, affection, or approval cannot prove the lead's worth/u);
  assert.match(prompt, /event that triggers the person's self-judgment/u);
  assert.match(prompt, /Do not mistake a real physical hazard for an illusion/u);
  assert.match(prompt, /A performance, task success, manager approval, praise, rescue, hidden hardship, or gift cannot prove worth/u);
  assert.match(prompt, /Keep the premise filmable without readable text or magical effects/u);
  assert.match(prompt, /broken dishes, missed deadlines or appointments/u);
  assert.match(prompt, /meaningful human consequence/u);
  assert.match(prompt, /food and household chores, gardening or craft projects/u);
  assert.match(prompt, /care crises, music performance, job evaluations/u);
  assert.match(prompt, /Each action must change what someone does next/u);
  assert.match(prompt, /If speech matters, pair it with an enacted choice/u);
  assert.match(prompt, /A gift, rescue, or helping task cannot be the compassionate action/u);
  assert.match(prompt, /vague glances, animals, and body symptoms are not enough/u);
  assert.match(prompt, /concrete observable event in different real-life circumstances/u);
  const retryPrompt = buildLyricEssayStoryConceptPrompt({
    form: "single-throughline",
    feedback: "Earlier rejected story seeds: the lead shatters a glass, then helps a stranger."
  });
  assert.match(retryPrompt, /avoid every earlier rejected incident and action pattern quoted below/u);
  assert.match(retryPrompt, /changing only names, relatives, or locations/u);
  assert.ok(prompt.length < 5000);
  const linkedPrompt = buildLyricEssayStoryConceptPrompt({ form: "linked-vignettes" });
  assert.match(linkedPrompt, /connect at least two distinct situations/u);
  assert.doesNotMatch(prompt, /Yiniana/u);
  const discussionOnly = structuredClone(shortlist);
  discussionOnly.options[2].premise = "A group of friends gathers to discuss a controversial local issue. Initial reactions are sharp, with each person defending their perspective aggressively. One friend suggests taking a moment to listen without interrupting. This pause allows the group to hear the underlying fears in each other's arguments. The conversation ends with a mutual agreement to support each other's concerns, showing how compassion bridges perceived divisions.";
  discussionOnly.recommendedIndex = 2;
  assert.ok(validateLyricEssayStoryConcepts(discussionOnly).some(error => /consequential visible choice/u.test(error)));
  const selectionPrompt = buildLyricEssayStoryConceptSelectionPrompt({ options: shortlist.options.slice(0, 2), sectionMeanings: [{ sectionId: "verse-1", focus: "community", meaning: "Fear and compassion change how people act together." }], lesson: "Compassionate attention reveals divine love.", primaryFocus: "self", teachingCard: "CARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment." });
  assert.match(selectionPrompt, /make this song's teaching easiest to understand/u);
  assert.match(selectionPrompt, /one consequential choice made by the person experiencing fear/u);
  assert.match(selectionPrompt, /instant forgiveness or approval/u);
  assert.match(selectionPrompt, /Concepts in index order/u);
  assert.match(selectionPrompt, /Choose recommendedIndex from \[0,1\]/u);
  assert.doesNotMatch(prompt, /We break armor made of fear/u);
  assert.doesNotMatch(prompt, /identity image tells the story/u);
  const repairFeedback = buildLyricEssayDeterministicRepairFeedback([
    "story triggerEvent must be a concrete, observable event that changes what the character can understand",
    "story earnedOutcome must show a consequential action or outcome, not a change in posture or feeling alone"
  ]);
  assert.match(repairFeedback, /specific situation and an on-screen event or decision/u);
  assert.match(repairFeedback, /name what a person does differently/u);
});

test("lyric-essay schema and validator reject missing coverage, identity drift, and overlong grouped segments", () => {
  const { cuts, plan } = lyricEssayFixture();
  const schema = buildLyricEssayStorySchema(cuts);
  assert.equal(schema.properties.beats.minItems, cuts.length);
  assert.equal(schema.properties.sections.minItems, 5);
  const missingCut = structuredClone(plan);
  missingCut.beats[0].cutIndex = 99;
  assert.ok(validateLyricEssayStoryPlan(missingCut, cuts).some(error => /cutIndex 1/u.test(error)));
  const absentSinger = structuredClone(plan);
  absentSinger.beats[2].yinianaVisible = false;
  absentSinger.beats[2].participants = ["Ari", "Mara"];
  assert.ok(validateLyricEssayStoryPlan(absentSinger, cuts).some(error => /cannot lip-sync/u.test(error)));
  const genericCast = structuredClone(plan);
  genericCast.cast[1].role = "The Helper";
  assert.ok(validateLyricEssayStoryPlan(genericCast, cuts).some(error => /one given name/u.test(error)));
  const lyricQuoteAsMeaning = structuredClone(plan);
  lyricQuoteAsMeaning.beats[0].meaning = "Fear turns into light when the stone wall breaks apart.";
  assert.ok(validateLyricEssayStoryPlan(lyricQuoteAsMeaning, cuts).some(error => /translate lyric imagery into plain human terms/u.test(error)));
  const literalMotif = structuredClone(plan);
  literalMotif.motifs[0] = "Open doorway";
  assert.ok(validateLyricEssayStoryPlan(literalMotif, cuts).some(error => /must not turn the song's lyric images/u.test(error)));
  const longScene = structuredClone(plan);
  longScene.beats[1].sceneId = "S01";
  const longCuts = cuts.map((cut, index) => index < 2 ? { ...cut, sourceDuration: 7 } : cut);
  assert.ok(validateLyricEssayStoryPlan(longScene, longCuts).some(error => /exceeds the 12 second segment limit/u.test(error)));
  const nonAdjacent = structuredClone(plan);
  nonAdjacent.beats[3].sceneId = "S01";
  assert.ok(validateLyricEssayStoryPlan(nonAdjacent, cuts).some(error => /adjacent cuts only/u.test(error)));
});

test("sectional lyric-essay prompts separate the story treatment from short timed-beat batches", () => {
  const { cuts, plan } = lyricEssayFixture();
  assert.deepEqual(validateLyricEssayStoryPlan(plan, cuts), []);
  const repetitivePlanSettings = structuredClone(plan);
  repetitivePlanSettings.sections = repetitivePlanSettings.sections.map(section => ({ ...section, setting: "quiet office meeting room" }));
  assert.ok(validateLyricEssayStoryPlan(repetitivePlanSettings, cuts).some(error => /at least three story-relevant settings/u.test(error)));
  const treatment = structuredClone(plan);
  delete treatment.beats;
  treatment.sections[1].action = "Ari invites Mara to sit beside him, making room on the crowded bench.";
  treatment.sections[3].action = "Ari, who received help earlier, carries Mara's grocery bags through the courtyard and welcomes her inside.";
  treatment.sections[3].change = "Mara steps through the open doorway and joins Ari at the shared table.";
  treatment.finalChorusPayoff = "Ari, who received help earlier, now welcomes Mara by carrying her grocery bags through the open courtyard door.";
  const treatmentSchema = buildLyricEssayTreatmentSchema(cuts);
  assert.equal(treatmentSchema.properties.sections.minItems, 5);
  assert.equal(treatmentSchema.properties.sections.maxItems, 5);
  assert.deepEqual(treatmentSchema.properties.sections.items.required, ["sectionId", "setting", "lyricIdea", "action", "change"]);
  assert.equal(treatmentSchema.properties.sections.items.properties.setting.minLength, 5);
  assert.ok(treatmentSchema.required.includes("cast"));
  assert.equal(treatmentSchema.properties.cast.minItems, 1);
  assert.equal(treatmentSchema.properties.cast.maxItems, 4);
  assert.ok(treatmentSchema.properties.cast.items.properties.role.enum.includes("Mara"));
  assert.ok(treatmentSchema.properties.cast.items.properties.role.enum.includes("Yiniana"));
  assert.ok(!treatmentSchema.properties.cast.items.properties.role.enum.includes("Neighbor"));
  assert.equal(treatmentSchema.properties.motifs.minItems, 0);
  assert.equal(treatmentSchema.properties.motifs.maxItems, 3);
  assert.equal(treatmentSchema.properties.finalChorusPayoff.type, "string");
  assert.deepEqual(validateLyricEssayTreatment(treatment, cuts), []);
  const treatmentPrompt = buildLyricEssayTreatmentPrompt({
    character: "Yiniana",
    style: "cinematic photorealism",
    identityLocks: ["long black hair with green streak"],
    cast: [],
    sectionMeanings: [{ sectionId: "verse-1", meaning: "Fear makes people misread one another." }]
  });
  assert.match(treatmentPrompt, /separate comprehension analysis/u);
  assert.match(treatmentPrompt, /observable action/u);
  assert.match(treatmentPrompt, /Section-by-section human meaning/u);
  assert.doesNotMatch(treatmentPrompt, /A careful welcome changes a guarded heart/u);
  assert.doesNotMatch(treatmentPrompt, /long black hair with green streak/u);
  assert.match(treatmentPrompt, /role field, use one given name from this list/u);
  assert.match(treatmentPrompt, /Never put a role or description there/u);
  assert.match(treatmentPrompt, /Yiniana is optional/u);
  assert.match(treatmentPrompt, /below two-thirds/u);
  assert.doesNotMatch(treatmentPrompt, /set a screen-time target/u);
  assert.match(treatmentPrompt, /Use up to three recurring visual motifs only if they strengthen comprehension/u);
  assert.match(treatmentPrompt, /at least three story-relevant settings/u);
  assert.match(treatmentPrompt, /do not force a particular helper-recipient pattern/u);
  assert.match(treatmentPrompt, /do not make gates, doors, walls, stones, armor, lanterns/u);
  assert.doesNotMatch(treatmentPrompt, /at least five distinct/u);
  assert.doesNotMatch(treatmentPrompt, /four broad setting types/u);
  const overlongMotif = structuredClone(treatment);
  overlongMotif.motifs[0] = "Stone walls start intact and gradually break";
  assert.ok(validateLyricEssayTreatment(overlongMotif, cuts).some(error => /one to four words/u.test(error)));
  const textureMotif = structuredClone(treatment);
  textureMotif.motifs[0] = "Hardened grey texture";
  assert.ok(validateLyricEssayTreatment(textureMotif, cuts).some(error => /not appearance or abstract barriers/u.test(error)));
  const noMotifs = structuredClone(treatment);
  noMotifs.motifs = [];
  assert.deepEqual(validateLyricEssayTreatment(noMotifs, cuts), []);
  const repetitiveSettings = structuredClone(noMotifs);
  repetitiveSettings.sections = repetitiveSettings.sections.map(section => ({ ...section, setting: "quiet office meeting room" }));
  assert.ok(validateLyricEssayTreatment(repetitiveSettings, cuts).some(error => /at least three story-relevant settings/u.test(error)));
  const guideOptional = structuredClone(treatment);
  guideOptional.cast = guideOptional.cast.filter(person => !person.role.startsWith("Yiniana"));
  assert.deepEqual(validateLyricEssayTreatment(guideOptional, cuts), []);
  const genericSetting = structuredClone(treatment);
  genericSetting.sections[0].setting = "home";
  assert.ok(validateLyricEssayTreatment(genericSetting, cuts).some(error => /short place name of 2 to 12 words/u.test(error)));
  const genericRole = structuredClone(treatment);
  genericRole.cast[1].role = "Protagonist";
  assert.ok(validateLyricEssayTreatment(genericRole, cuts).some(error => /one given name/u.test(error)));
  const magicalBarrier = structuredClone(treatment);
  magicalBarrier.sections[0].change = "A grey barrier cracks open and golden light spills from inside the coat.";
  assert.ok(validateLyricEssayTreatment(magicalBarrier, cuts).some(error => /human choices, not physical wall/u.test(error)));
  const literalGate = structuredClone(treatment);
  literalGate.sections[0].setting = "quiet street with a locked front door";
  assert.ok(validateLyricEssayTreatment(literalGate, cuts).length);
  assert.ok(validateLyricEssayTreatment(treatment, cuts, { forbiddenMotifs: ["blue scarf"] }).some(error => /rejected recurring motif/u.test(error)));
  const unlistedRecipient = structuredClone(treatment);
  unlistedRecipient.sections[3].action = "Ari welcomes Mara back and carries her grocery bags inside.";
  unlistedRecipient.sections[3].change = "Mara follows Ari through the open courtyard door.";
  unlistedRecipient.finalChorusPayoff = "Ari welcomes Jordan, who was not part of the earlier story, by carrying groceries inside.";
  assert.deepEqual(validateLyricEssayTreatment(unlistedRecipient, cuts), []);
  const unnamedRecipient = structuredClone(treatment);
  unnamedRecipient.sections[3].action = "Ari welcomes a stranger and carries the shared groceries inside.";
  unnamedRecipient.sections[3].change = "Mara makes room for the stranger at the courtyard table.";
  unnamedRecipient.finalChorusPayoff = "Later, Ari welcomes a stranger by carrying the groceries inside, while Mara sets a place at the table.";
  assert.deepEqual(validateLyricEssayTreatment(unnamedRecipient, cuts), []);
  const pouringClimax = structuredClone(treatment);
  pouringClimax.sections[3].action = "Ari, helped by Mara in Chorus 1, pours tea for Mara and invites her to sit beside him.";
  pouringClimax.sections[3].change = "Mara accepts the chair as Ari sets down the teapot, completing the welcome.";
  pouringClimax.finalChorusPayoff = "Ari, who received help earlier, pours tea for Mara in Chorus 3 and invites her to sit, showing welcome passed forward.";
  assert.deepEqual(validateLyricEssayTreatment(pouringClimax, cuts), []);
  const yinianaRecipient = structuredClone(treatment);
  yinianaRecipient.sections[3].action = "Ari welcomes Yiniana by carrying her groceries inside and making room at the courtyard table.";
  yinianaRecipient.sections[3].change = "Yiniana sits with Ari and Mara in the shared courtyard.";
  yinianaRecipient.finalChorusPayoff = "Ari, who received help earlier, welcomes Yiniana by carrying her groceries inside.";
  assert.deepEqual(validateLyricEssayTreatment(yinianaRecipient, cuts), []);
  const flatClimax = structuredClone(treatment);
  flatClimax.sections[3].action = "Everyone sits calmly and smiles together.";
  flatClimax.sections[3].change = "The whole group is relaxed around the shared table.";
  flatClimax.finalChorusPayoff = "Ari returns another package to its new owner and checks the label with Mara before leaving.";
  assert.ok(validateLyricEssayTreatment(flatClimax, cuts).some(error => /observable event/u.test(error)));
  const homeHeavy = structuredClone(treatment);
  const longSections = ["verse-1", "verse-2", "chorus-1", "verse-3", "chorus-2", "bridge-1", "chorus-3", "outro-1"];
  const storySectionCuts = longSections.map((sectionId, index) => ({ index: index + 1, sectionId }));
  const settings = ["Apartment kitchen", "Apartment lobby", "Apartment doorway", "Neighborhood street", "Apartment courtyard", "Apartment living room", "Apartment entry hall", "Apartment den"];
  homeHeavy.sections = longSections.map((sectionId, index) => ({
    sectionId,
    setting: settings[index],
    settingType: /street/iu.test(settings[index]) ? "street or transit space" : "home or residential interior",
    lyricIdea: `show the song's idea through ${sectionId}`,
    action: [
      "Mara sets aside a missed delivery and asks Ari to help check its destination.",
      "Ari brings a sealed parcel upstairs and gives it to the waiting resident.",
      "Mara calls the building manager and reports the delivery mix-up.",
      "Ari carries folding chairs into the street for the residents meeting.",
      "Mara prepares tea while Ari organizes the returned parcels by unit.",
      "Ari meets a new tenant and helps carry a heavy box to the courtyard.",
      "Ari welcomes Mara by carrying her groceries inside and making room at the table.",
      "Mara invites a late arrival to join the meeting and hands them a chair."
    ][index],
    change: [
      "Mara gives Ari a real delivery to investigate instead of accepting a rumor.",
      "The resident receives the parcel before the evening rain begins.",
      "The manager agrees to check the building's delivery process.",
      "Residents arrive and begin setting up the shared meeting space.",
      "The parcels are sorted and ready for their owners to collect.",
      "The new tenant joins the residents already gathered outside.",
      "Mara accepts the welcome and sets her basket beside Ari.",
      "The newcomer takes a seat and contributes to the discussion."
    ][index],
    motifState: `the motif changes meaning again during ${sectionId}`
  }));
  assert.deepEqual(validateLyricEssayTreatment(homeHeavy, storySectionCuts), []);
  const uncastMinor = structuredClone(treatment);
  uncastMinor.sections[2].action = "A young teen steps into the garden shed and joins the table.";
  assert.deepEqual(validateLyricEssayTreatment(uncastMinor, cuts), []);

  const reviewSchema = buildLyricEssayTreatmentReviewSchema();
  assert.deepEqual(reviewSchema.required, ["pass", "notes"]);
  const reviewPrompt = buildLyricEssayTreatmentReviewPrompt({
    sections: [{ id: "verse-1", lines: ["Fear makes neighbors judge each other."] }],
    sectionMeanings: [{ sectionId: "verse-1", meaning: "Fear leads people to judge before they understand." }],
    teachingCard: "Fear should be met with compassion instead of self-judgment.",
    treatment
  });
  assert.match(reviewPrompt, /viewer has not read the lyrics/u);
  assert.match(reviewPrompt, /song's own ideas/u);
  assert.match(reviewPrompt, /Follow the meaning map instead of forcing an interpersonal misunderstanding/u);
  assert.match(reviewPrompt, /Fear should be met with compassion/u);
  assert.match(reviewPrompt, /optional guide or singer is never the subject by default/u);
  assert.match(reviewPrompt, /Judge lyric comprehension and progression first/u);
  assert.match(reviewPrompt, /do not approve a whole song that repeats one task/u);
  assert.match(reviewPrompt, /emotional lesson must remain true even if the practical outcome is uncertain or disappointing/u);
  assert.match(reviewPrompt, /independently of outside success or approval/u);
  assert.match(reviewPrompt, /the character notices an arising fear or feeling without condemning it/u);
  assert.match(reviewPrompt, /loosens the felt separation before compassion widens toward others/u);
  assert.match(reviewPrompt, /turns the song into a debate about doctrine/u);
  assert.match(reviewPrompt, /hidden generosity, rescue, documents, or helpful deeds prove worth/u);
  assert.match(reviewPrompt, /small spill, dropped object, broken dish, completed meal/u);
  assert.deepEqual(validateLyricEssayTreatmentReview({ pass: true, notes: [] }), []);
  assert.ok(validateLyricEssayTreatmentReview({ pass: true, notes: ["The final change is not clear."] }).length);
  assert.deepEqual(validateLyricEssayTreatmentReview({ pass: false, notes: ["The final change is not visible."] }), []);
  assert.ok(validateLyricEssayTreatmentReview({ pass: false, notes: [] }).length);

  const skeletonSchema = buildLyricEssayStorySkeletonSchema([], cuts.map(cut => cut.sectionId).filter((value, index, all) => all.indexOf(value) === index));
  assert.ok(skeletonSchema.required.includes("humanProblem"));
  assert.ok(skeletonSchema.required.includes("triggerEvent"));
  assert.ok(skeletonSchema.required.includes("newUnderstanding"));
  assert.ok(skeletonSchema.required.includes("sectionArc"));
  assert.ok(!skeletonSchema.required.includes("sections"));
  assert.equal(skeletonSchema.properties.sectionArc.minItems, 5);
  assert.equal(skeletonSchema.properties.sectionArc.maxItems, 5);
  assert.equal(skeletonSchema.properties.cast.minItems, 1);
  assert.equal(skeletonSchema.properties.cast.maxItems, 4);
  assert.equal(skeletonSchema.properties.motifs.maxItems, 3);
  const fixedCastSchema = buildLyricEssayStorySkeletonSchema([{ role: "Elias" }, { role: "Ari" }], ["verse-1", "chorus-1"]);
  assert.deepEqual(fixedCastSchema.properties.cast.items.properties.role.enum, ["Elias", "Ari"]);
  assert.equal(fixedCastSchema.properties.cast.minItems, 2);
  const foundationSchema = buildLyricEssayStoryFoundationSchema();
  assert.ok(!foundationSchema.required.includes("sectionArc"));
  assert.ok(!Object.hasOwn(foundationSchema.properties, "sectionArc"));
  const arcSectionSchema = buildLyricEssayStoryArcSectionSchema("verse-1");
  assert.deepEqual(arcSectionSchema.required, ["sectionId", "storyFunction", "storyAction", "visibleConsequence"]);
  const arcSectionPrompt = buildLyricEssayStoryArcSectionPrompt({
    sectionId: "verse-1",
    sectionLyrics: ["When fighting stops the heart blooms open soft and wide."],
    sectionMeaning: "Compassion lets someone stay present with difficult emotions.",
    teachingCard: "CARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment.\n\nCAUSATIVE AND CONSEQUENCE\nJudgment intensifies perceived separation; compassion reveals love already present.",
    foundation: { lesson: "Fear is not a verdict on worth." },
    previousSections: [{ sectionId: "verse-2", storyAction: "Ari asks the conductor for a route after missing his stop." }]
  });
  assert.match(arcSectionPrompt, /Plan one lyric section/u);
  assert.match(arcSectionPrompt, /Meet fear with compassion rather than judgment/u);
  assert.match(arcSectionPrompt, /Judgment intensifies perceived separation/u);
  assert.doesNotMatch(arcSectionPrompt, /CARDINAL SCENES AND IDIOMS|rose with brilliant light/u);
  assert.match(arcSectionPrompt, /do not merely show another step in the same task/u);
  assert.match(arcSectionPrompt, /song's meaning is the priority/u);
  assert.match(arcSectionPrompt, /practical result may remain uncertain/u);
  assert.match(arcSectionPrompt, /visibleConsequence must show a named person from the accepted cast/u);
  assert.match(arcSectionPrompt, /If dialogue is the main action, pair it with an observable choice/u);
  assert.match(arcSectionPrompt, /Asking, confessing, sharing feelings, taking a pose, or forming a circle cannot be the whole action or consequence/u);
  assert.match(arcSectionPrompt, /A conversation can count when the interaction itself visibly changes/u);
  assert.match(arcSectionPrompt, /do not default to a helper-recipient plot/u);
  assert.match(arcSectionPrompt, /Across all lyric sections, use at least three story-relevant settings/u);
  assert.match(arcSectionPrompt, /without viewers reading text or hearing explanatory dialogue/u);
  assert.doesNotMatch(arcSectionPrompt, /Yiniana/u);
  const acceptedArcSection = {
    sectionId: "verse-1",
    storyFunction: "Show the cost of judging a feeling.",
    storyAction: "Ari misses his train after deciding that asking for help would prove he cannot manage alone.",
    visibleConsequence: "Ari arrives late but enters the meeting instead of abandoning the commitment he chose."
  };
  assert.deepEqual(validateLyricEssayStoryArcSection(acceptedArcSection, "verse-1", [], { cast: [{ role: "Ari" }] }), []);
  const conversationOnly = {
    ...acceptedArcSection,
    storyAction: "Mara interrupts Elias's rant to ask what loss he is protecting against.",
    visibleConsequence: "Elias stops shouting and admits that he fears losing his home."
  };
  assert.ok(validateLyricEssayStoryArcSection(conversationOnly, "verse-1", [], { cast: [{ role: "Mara" }, { role: "Elias" }] }).some(error => /go beyond (?:dialogue|conversation)/u.test(error)));
  const changedDialogueWithChoice = {
    sectionId: "verse-1",
    storyFunction: "Turn defensive withdrawal into a chosen exchange.",
    storyAction: "Jordan stops preparing a counter-argument, turns back from the door, and asks Imani to explain the concern.",
    visibleConsequence: "The conversation shifts from defensive tension to mutual inquiry, and Jordan and Imani choose one next step together."
  };
  assert.deepEqual(validateLyricEssayStoryArcSection(changedDialogueWithChoice, "verse-1", [], { cast: [{ role: "Jordan" }, { role: "Imani" }] }), []);
  const changedConversation = {
    ...acceptedArcSection,
    storyAction: "Mara changes the conversation from accusation to open inquiry, asking Elias what fear is beneath his words.",
    visibleConsequence: "Their conversation shifts from defensive debate to mutual listening, and Mara and Elias continue speaking without demanding agreement."
  };
  assert.deepEqual(validateLyricEssayStoryArcSection(changedConversation, "verse-1", [], { cast: [{ role: "Mara" }, { role: "Elias" }] }), []);
  const concreteHandoff = {
    sectionId: "verse-1",
    storyFunction: "Turn a defensive exchange toward a shared choice.",
    storyAction: "Tessa stops mid-sentence, turns toward Elara, and hands her the pen she was using to gesture.",
    visibleConsequence: "Elara takes the pen, sketches a new approach, and continues the exchange with Tessa."
  };
  assert.deepEqual(validateLyricEssayStoryArcSection(concreteHandoff, "verse-1", [], { cast: [{ role: "Tessa" }, { role: "Elara" }] }), []);
  assert.ok(validateLyricEssayStoryArcSection({
    ...acceptedArcSection,
    storyAction: "Ari reads the note taped beside the rehearsal door before entering."
  }, "verse-1", [], { cast: [{ role: "Ari" }] }).some(error => /must not depend on viewers reading/u.test(error)));
  assert.ok(validateLyricEssayStoryArcSection({
    ...acceptedArcSection,
    visibleConsequence: "The finished letter sits on the table, providing a tangible record of her self-acceptance."
  }, "verse-1", [], { cast: [{ role: "Ari" }] }).some(error => /must name a person from the cast/u.test(error)));
  assert.ok(validateLyricEssayStoryArcSection({
    ...acceptedArcSection,
    storyAction: "Nadia places her hand over Maya's wrist to acknowledge the request."
  }, "verse-1").some(error => /concrete human event or decision/u.test(error)));
  assert.ok(validateLyricEssayStoryArcSection({
    ...acceptedArcSection,
    storyAction: "Ari closes his eyes and takes a slow breath.",
    visibleConsequence: "Ari's shoulders relax and his expression softens."
  }, "verse-1").some(error => /concrete human event or decision/u.test(error)));
  assert.ok(validateLyricEssayStoryArcSection({
    ...acceptedArcSection,
    storyAction: "Ari asks the conductor for another route after the missed stop."
  }, "verse-1", [{ sectionId: "verse-2", storyAction: "Ari asks the conductor for a route after missing his stop." }]).some(error => /repeats the core action/u.test(error)));
  const skeleton = {
    lesson: "A frightening emotion is not proof of failure; meeting it with compassion can restore perspective and make loving action possible.",
    visualProposition: "Ari meets stage fright without condemning himself, then returns to the choir and welcomes another nervous singer.",
    humanProblem: "Ari mistakenly judges his own anxiety before a solo as proof that he is weak and unworthy to sing.",
    triggerEvent: "During rehearsal, Ari loses his place, hears the choir continue without ridicule, and notices his anxiety rise and fall.",
    newUnderstanding: "Ari realizes his anxiety is a temporary feeling that needs care, not evidence that he is incapable or separate.",
    responseChoice: "Ari asks the choir director for one slower rehearsal and returns to practice instead of punishing himself by leaving.",
    earnedOutcome: "Ari completes the next run with the choir and learns he can take part while fear is still present.",
    cast: [{ role: "Ari", design: "An adult singer who is learning to treat anxious feelings with patience." }],
    motifs: [],
    finalChorusPayoff: "At the later concert, Ari takes his solo with the choir and welcomes another nervous singer into the warmup."
  };
  assert.deepEqual(validateLyricEssayStorySkeleton(skeleton), []);
  const acceptedInvitation = structuredClone(skeleton);
  acceptedInvitation.earnedOutcome = "Imani accepts Mara's invitation, and they walk together to the station rather than parting in guarded silence.";
  assert.equal(validateLyricEssayStorySkeleton(acceptedInvitation).filter(error => /earnedOutcome must show a consequential/u.test(error)).length, 0);
  const describedIntent = structuredClone(skeleton);
  describedIntent.earnedOutcome = "Elara returns to the project, describes her intent, and Ari proposes one collaborative next step.";
  assert.equal(validateLyricEssayStorySkeleton(describedIntent).filter(error => /earnedOutcome must show a consequential/u.test(error)).length, 0);
  assert.deepEqual(validateLyricEssayStorySkeleton(skeleton, { primaryFocus: "self" }), []);
  const unsafeFearStory = structuredClone(skeleton);
  unsafeFearStory.humanProblem = "Ari drives through traffic after a near-miss, judging his panic as weakness and trying to prove control by speeding up.";
  assert.ok(validateLyricEssayStorySkeleton(unsafeFearStory, { primaryFocus: "self" }).some(error => /real physical hazard/u.test(error)));
  const householdPlotStory = structuredClone(skeleton);
  householdPlotStory.humanProblem = "Ari judges himself as a failure after ruining the bread in the oven, then prepares to discard it.";
  assert.ok(validateLyricEssayStorySkeleton(householdPlotStory, { primaryFocus: "self" }).some(error => /food preparation or serving/u.test(error)));
  const yinianaLead = structuredClone(skeleton);
  yinianaLead.cast = [{ role: "Yiniana", design: "An adult woman who guides the lead." }];
  assert.ok(validateLyricEssayStorySkeleton(yinianaLead, { primaryFocus: "self" }).some(error => /Yiniana cannot be the lead/u.test(error)));
  const observedForgetting = structuredClone(skeleton);
  observedForgetting.triggerEvent = "During a conversation, Ari forgets a common word and watches Jordan repeat it without irritation.";
  assert.deepEqual(validateLyricEssayStorySkeleton(observedForgetting).filter(error => /triggerEvent must be a concrete/u.test(error)), []);
  const askedQuestion = structuredClone(skeleton);
  askedQuestion.triggerEvent = "During a tense conversation, Imani asks Mara why she doubts their relationship and listens to the answer.";
  assert.deepEqual(validateLyricEssayStorySkeleton(askedQuestion).filter(error => /triggerEvent must be a concrete/u.test(error)), []);
  const visibleConflict = structuredClone(skeleton);
  visibleConflict.triggerEvent = "Mara confronts Ari after he refuses to let her move through the shared driveway.";
  assert.deepEqual(validateLyricEssayStorySkeleton(visibleConflict).filter(error => /triggerEvent must be a concrete/u.test(error)), []);
  const changedInteraction = structuredClone(skeleton);
  changedInteraction.earnedOutcome = "Their conversation shifts from defensive debate to mutual listening, and Mara and Imani continue speaking without demanding agreement.";
  assert.equal(validateLyricEssayStorySkeleton(changedInteraction).filter(error => /earnedOutcome must show a consequential/u.test(error)).length, 0);
  const alignedConcept = { form: "single-throughline", premise: "Ari, a singer facing stage fright, returns to the choir after noticing a nervous student." };
  assert.deepEqual(validateLyricEssayStorySkeleton(skeleton, { selectedConcept: alignedConcept }), []);
  const unpreservedFirstEvent = {
    ...alignedConcept,
    firstSituation: "At a family visit, Mara's sister criticizes her late arrival."
  };
  assert.ok(validateLyricEssayStorySkeleton(skeleton, { selectedConcept: unpreservedFirstEvent }).some(error => /carry the selected concept's concrete first-situation event/u.test(error)));
  const retiredJudgeConcept = {
    form: "single-throughline",
    premise: "A retired judge haunted by harsh rulings encounters a former defendant struggling with debt. The judge listens to the defendant's fear without judgment and recognizes their shared vulnerability. Compassionate attention changes the judge's perspective, so he secures a fairer payment plan that improves the defendant's financial safety. Later, the judge acknowledges his past errors and invites his peers to examine the court's punitive culture."
  };
  assert.ok(validateLyricEssayStorySkeleton(skeleton, { selectedConcept: retiredJudgeConcept }).some(error => /changed the selected concept's human situation/u.test(error)));
  const mismatchedConcept = { form: "single-throughline", premise: "Three apartment neighbors contest a shared fence after one files a property complaint." };
  assert.ok(validateLyricEssayStorySkeleton(skeleton, { selectedConcept: mismatchedConcept }).some(error => /changed the selected concept's human situation/u.test(error)));
  assert.deepEqual(validateLyricEssayStorySkeleton(skeleton, { selectedConcept: { ...alignedConcept, form: "linked-vignettes" } }), []);
  const revealingEvidence = structuredClone(skeleton);
  revealingEvidence.newUnderstanding = "The neighbor's calm action reveals that Ari mistook quietness for indifference, not proof of danger.";
  assert.deepEqual(validateLyricEssayStorySkeleton(revealingEvidence), []);
  const perceivedEvidence = structuredClone(skeleton);
  perceivedEvidence.newUnderstanding = "Ari perceives the neighbor's hesitation as caution, not proof of indifference.";
  assert.deepEqual(validateLyricEssayStorySkeleton(perceivedEvidence), []);
  const textDependentTurningEvent = structuredClone(skeleton);
  textDependentTurningEvent.triggerEvent = "Ravi shows Tessa a handwritten note explaining why he needs an accessible parking space.";
  assert.ok(validateLyricEssayStorySkeleton(textDependentTurningEvent).some(error => /not information viewers would have to read/u.test(error)));
  textDependentTurningEvent.triggerEvent = "Tessa discovers unsigned donation receipts that reveal Elias gave away his inheritance share.";
  assert.ok(validateLyricEssayStorySkeleton(textDependentTurningEvent).some(error => /not information viewers would have to read/u.test(error)));
  const concreteFinancialOutcome = structuredClone(skeleton);
  concreteFinancialOutcome.earnedOutcome = "Imani gains immediate financial safety while Elias recognizes that compassion matters more than punitive habit.";
  assert.equal(validateLyricEssayStorySkeleton(concreteFinancialOutcome).filter(error => /earnedOutcome must show/u.test(error)).length, 0);
  const nearMissName = structuredClone(skeleton);
  nearMissName.cast.push({ role: "Imani", design: "An adult neighbor who helps Ari." });
  nearMissName.finalChorusPayoff = "Later, Iani mentors a younger singer and welcomes another student into the choir.";
  assert.ok(validateLyricEssayStorySkeleton(nearMissName).some(error => /near-miss cast name Iani/u.test(error)));
  const selfJudgment = structuredClone(skeleton);
  selfJudgment.humanProblem = "Ari freezes during rehearsal as rigid self-judgment convinces him his fear means he cannot continue.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.humanProblem = "Ari mistakenly judges his racing heart as proof of failure before singing.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.humanProblem = "Ari freezes before an exhibition, convinced his trembling hands prove he is not ready.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.humanProblem = "Ari stops mid-stride, interpreting his fatigue as personal failure and shame.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.humanProblem = "Ari feels unworthy of speaking after a mistake, even though the fear is temporary.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.humanProblem = "Ari believes his recurring imposter syndrome proves he is fundamentally fraudulent and unworthy of any community belonging.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.responseChoice = "Ari stops fighting his anxiety, placing a hand on his chest and breathing with gentle awareness.";
  assert.ok(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }).some(error => /consequential action or outcome/u.test(error)));
  selfJudgment.responseChoice = "Ari asks the conductor for one slower rehearsal and returns to practice instead of punishing himself by leaving.";
  selfJudgment.responseChoice = "Ari chooses to acknowledge his fear and calls the conductor to request a second chance to sing the difficult passage.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  selfJudgment.responseChoice = "Ari asks the conductor for one slower rehearsal and returns to practice instead of punishing himself by leaving.";
  selfJudgment.newUnderstanding = "The trembling does not mean Ari is incapable; it is a passing sensation, not a verdict on his worth.";
  selfJudgment.finalChorusPayoff = "Later, Ari presents his completed work to the choir and invites another nervous singer to join the next rehearsal.";
  assert.deepEqual(validateLyricEssayStorySkeleton(selfJudgment, { primaryFocus: "self" }), []);
  const semanticBarrier = structuredClone(skeleton);
  semanticBarrier.triggerEvent = "During rehearsal, Ari notices the imagined social barrier is an assumption and asks the choir director to repeat the first line.";
  assert.deepEqual(validateLyricEssayStorySkeleton(semanticBarrier, {
    primaryFocus: "self",
    forbiddenMotifs: ["stone", "wall", "dust", "lantern", "crack", "armor", "coat", "jacket", "door", "doorway", "gate", "angel"]
  }), []);
  const consequentialCrisis = structuredClone(skeleton);
  consequentialCrisis.cast = [
    { role: "Mara", design: "A market vendor who shares responsibility." },
    { role: "Ravi", design: "A rival vendor who accepts practical cooperation." }
  ];
  consequentialCrisis.humanProblem = "Mara mistakenly believes sharing her market stall will let rival vendors displace her family.";
  consequentialCrisis.triggerEvent = "A water main ruptures across the market road, flooding stalls and forcing vendors into one narrow arcade.";
  consequentialCrisis.newUnderstanding = "Mara realizes the rival vendors have lost their stalls too, and shared responsibility can protect every family.";
  consequentialCrisis.responseChoice = "Mara opens her canopy to Ravi and offers half the dry display area to keep his produce from spoiling.";
  consequentialCrisis.earnedOutcome = "The shared market attracts enough customers for both families to reopen their stalls and pay their workers.";
  consequentialCrisis.finalChorusPayoff = "Later, Mara and Ravi establish a delivery route that lets the cooperative survive after the market dries.";
  assert.deepEqual(validateLyricEssayStorySkeleton(consequentialCrisis), []);
  assert.deepEqual(validateLyricEssayStoryArcSection({
    sectionId: "verse-1",
    storyFunction: "Show how shared danger changes a judgment.",
    storyAction: "A blackout plunges the building into darkness and traps Mara and Ravi on separate stairwells.",
    visibleConsequence: "Ravi evacuates Mara through the courtyard, then distributes flashlights to two elderly residents."
  }, "verse-1", [], { cast: [{ role: "Mara" }, { role: "Ravi" }] }), []);
  const trivialMishap = structuredClone(skeleton);
  trivialMishap.triggerEvent = "During rehearsal Ari drops his coffee cup, and the small spill sends him into panic about being unworthy.";
  assert.ok(validateLyricEssayStorySkeleton(trivialMishap, { primaryFocus: "self" }).some(error => /routine spill/u.test(error)));
  trivialMishap.triggerEvent = "During rehearsal Ari drops a glass, and the small break sends him into panic about being unworthy.";
  assert.ok(validateLyricEssayStorySkeleton(trivialMishap).some(error => /routine spill/u.test(error)));
  const postureTrigger = structuredClone(skeleton);
  postureTrigger.triggerEvent = "Ari freezes in the hospital waiting room as his fear rises and he believes he is unworthy.";
  assert.ok(validateLyricEssayStorySkeleton(postureTrigger, { primaryFocus: "self" }).some(error => /concrete, observable event/u.test(error)));
  const publicCorrectionTrigger = structuredClone(skeleton);
  publicCorrectionTrigger.triggerEvent = "A stranger criticizes Ari's public comment during a meeting, interrupting the exchange and drawing the room's attention.";
  assert.ok(!validateLyricEssayStorySkeleton(publicCorrectionTrigger).some(error => /triggerEvent must be a concrete, observable event/u.test(error)));
  const modeledAcceptance = structuredClone(skeleton);
  modeledAcceptance.cast.push({ role: "Nadia", design: "A choir member who shares an unfinished song without apology." });
  modeledAcceptance.triggerEvent = "Nadia shares an unfinished song aloud, and Ari notices the choir listens without interrupting or ridicule.";
  assert.ok(!validateLyricEssayStorySkeleton(modeledAcceptance, { primaryFocus: "self" }).some(error => /concrete, observable event/u.test(error)));
  const externalConflict = structuredClone(skeleton);
  externalConflict.humanProblem = "Ari mistakenly judges Mara's shaking as weakness and assumes it signals danger.";
  assert.deepEqual(validateLyricEssayStorySkeleton(externalConflict, { primaryFocus: "self" }), []);
  const helpingEvidence = structuredClone(skeleton);
  helpingEvidence.triggerEvent = "Ari helps Mara carry the fallen supplies while Ari sees that her first concern was another person's safety.";
  assert.ok(!validateLyricEssayStorySkeleton(helpingEvidence).some(error => /concrete, observable event/u.test(error)));
  const textDependentTurn = structuredClone(skeleton);
  textDependentTurn.triggerEvent = "Ari finds Mara's note and reads that she was protecting the tenant's delivery from the rain.";
  assert.ok(validateLyricEssayStorySkeleton(textDependentTurn).some(error => /would have to read/u.test(error)));
  const literalLyricProp = structuredClone(skeleton);
  literalLyricProp.triggerEvent = "Ari finds Mara repairing the garden gate to protect the seedlings from rain.";
  assert.ok(validateLyricEssayStorySkeleton(literalLyricProp, { forbiddenMotifs: ["gate"] }).some(error => /rejected image word: gate/u.test(error)));
  const posedPayoff = structuredClone(skeleton);
  posedPayoff.finalChorusPayoff = "Ari and Mara stand together, smiling warmly at the group and feeling a shared sense of connection.";
  assert.ok(validateLyricEssayStorySkeleton(posedPayoff).some(error => /consequential action/u.test(error)));
  const repeatedPayoff = structuredClone(skeleton);
  repeatedPayoff.earnedOutcome = "Ari completes the next choir run and invites another nervous singer to join rehearsal.";
  repeatedPayoff.finalChorusPayoff = "Later, Ari completes the next choir run and invites another nervous singer to join rehearsal.";
  assert.ok(validateLyricEssayStorySkeleton(repeatedPayoff).some(error => /new later choice or consequence beyond earnedOutcome/u.test(error)));
  const castNameDrift = structuredClone(skeleton);
  castNameDrift.humanProblem = "Nadia mistakenly believes the parcel was left outside after a tenant calls from upstairs.";
  assert.ok(validateLyricEssayStorySkeleton(castNameDrift).some(error => /accepted cast/u.test(error)));
  const skeletonPrompt = buildLyricEssayStorySkeletonPrompt({
    sectionMeanings: [{ sectionId: "verse-1", focus: "self", meaning: "Fear causes people to judge their own emotions before they understand." }],
    style: "cinematic photorealism",
    forbiddenMotifs: ["wall", "hands", "stone"],
    selectedConcept: { form: "single-throughline", premise: "Ari, a nervous choir singer, returns to practice after judging his fear as proof of failure." },
    feedback: "The previous idea was a generic kindness montage."
  });
  assert.match(skeletonPrompt, /clear, song-specific cause-and-consequence arc/u);
  assert.match(skeletonPrompt, /Self-compassion is central, and the story must teach the complete song/u);
  assert.match(skeletonPrompt, /one named lead at the center/u);
  assert.match(skeletonPrompt, /Do not portray a real physical hazard such as/u);
  assert.match(skeletonPrompt, /near-miss, driving danger, collision, cliff, or balcony/u);
  assert.match(skeletonPrompt, /Do not use food preparation, serving food, or a household task as the plot/u);
  assert.match(skeletonPrompt, /Show what the lead judges about their own fear/u);
  assert.match(skeletonPrompt, /inclusive 'we' and listener-addressed 'you'; neither requires a group scene/u);
  assert.match(skeletonPrompt, /song's teaching is the lead/u);
  assert.match(skeletonPrompt, /Plan the whole progression now/u);
  assert.match(skeletonPrompt, /Use distinct, causally connected situations and varied human choices so viewers can explain the song from what people do/u);
  assert.match(skeletonPrompt, /If the selected concept already names its lead/u);
  assert.match(skeletonPrompt, /Include every recurring person whose response changes a story event or consequence/u);
  assert.match(skeletonPrompt, /The premise must work without readable text/u);
  assert.match(skeletonPrompt, /Use physical movement only when it changes what the person does next/u);
  assert.match(skeletonPrompt, /Use one person's connected throughline or linked vignettes across distinct situations/u);
  assert.match(skeletonPrompt, /do not default to an ensemble/u);
  assert.match(skeletonPrompt, /inner practice is to meet an arising fear or feeling with compassion/u);
  assert.match(skeletonPrompt, /A person's own changing relationship with fear may be the story/u);
  assert.match(skeletonPrompt, /without inventing a group scene from pronouns alone/u);
  assert.match(skeletonPrompt, /Yiniana cannot be the lead/u);
  assert.match(skeletonPrompt, /she is optional support/u);
  assert.match(skeletonPrompt, /Begin the final chorus payoff with Later, Next, or Afterward/u);
  assert.match(skeletonPrompt, /add a new choice or consequence/u);
  assert.match(skeletonPrompt, /The responseChoice must enact the concept's firstAction/u);
  assert.match(skeletonPrompt, /turning moment must be a distinct observable event from the selected concept's firstSituation/u);
  assert.match(skeletonPrompt, /Linked vignettes and a connected story are both welcome/u);
  assert.match(skeletonPrompt, /Create a fresh story foundation from the song meaning/u);
  assert.match(skeletonPrompt, /Do not repair, continue, or preserve a plot rejected by the comprehension review/u);
  assert.match(skeletonPrompt, /wall, hands, stone/u);
  assert.match(skeletonPrompt, /Return an empty motifs array by default/u);
  assert.match(skeletonPrompt, /use it consistently in every causal field/u);
  assert.match(skeletonPrompt, /Choose one to four named people/u);
  assert.match(skeletonPrompt, /Preserve its human situation, character roles, and causal choices/u);
  assert.match(skeletonPrompt, /Do not rely on words viewers must read/u);
  assert.match(skeletonPrompt, /Do not use hidden hardship, rescue, a doctrinal debate, literal lyric props, or a magical effect/u);
  assert.match(skeletonPrompt, /A repeated chorus must deepen or apply the teaching/u);
  const preservedSkeletonPrompt = buildLyricEssayStorySkeletonPrompt({
    selectedConcept: { form: "single-throughline", premise: "A person meets their own fear with compassion." },
    feedback: "story triggerEvent must be an observable event",
    preserveSelectedConcept: true
  });
  assert.match(preservedSkeletonPrompt, /Repair only the deterministic validation failures/u);
  assert.match(preservedSkeletonPrompt, /Keep the selected concept's situation, people, and causal path intact/u);
  assert.doesNotMatch(preservedSkeletonPrompt, /choose a materially different situation/u);
  assert.match(skeletonPrompt, /one sectionArc entry for every section ID/u);
  assert.match(skeletonPrompt, /Begin the final chorus payoff with Later, Next, or Afterward/u);
  assert.match(skeletonPrompt, /the lesson holds if practical outcomes remain uncertain/u);
  assert.match(skeletonPrompt, /Keep the Christian teaching visible/u);
  assert.match(skeletonPrompt, /Include Yiniana only where a supporting action clarifies the teaching/u);
  assert.match(skeletonPrompt, /solely according to what makes the lyrics easiest to understand/u);
  const fixedCastPrompt = buildLyricEssayStorySkeletonPrompt({ fixedCast: [{ role: "Elias" }, { role: "Ari" }] });
  assert.match(fixedCastPrompt, /Use exactly this accepted cast/u);
  assert.match(fixedCastPrompt, /Use a name when it clarifies who acts/u);
  assert.doesNotMatch(skeletonPrompt, /long black hair with green streak/u);
  const cardPrompt = buildLyricEssayStorySkeletonPrompt({
    teachingCard: "CARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment.\n\nTEACHING PROGRESSION\n- Offer a gentle hug to your own thoughts and choose to stay present.\n\nCARDINAL SCENES AND IDIOMS\nA heart envisioned as a rose with brilliant light at its core."
  });
  assert.match(cardPrompt, /Meet fear with compassion/u);
  assert.match(cardPrompt, /relate to your thoughts with compassion/u);
  assert.doesNotMatch(cardPrompt, /gentle hug|rose with brilliant light/u);
  assert.deepEqual(sanitizeLyricEssayStoryMotifs(["soft breathing", "open hands", "spiritual practice", "a five word motif label"], ["door"]), ["spiritual practice"]);
  const sectionTreatment = {
    sectionId: "verse-1",
    setting: "crowded commuter platform",
    lyricIdea: "Fear can make a person misread an unfamiliar neighbor.",
    action: "Ari assumes the neighbor shoved a passenger, then notices the neighbor was pulling the child away from an arriving bicycle.",
    change: "Ari moves the bicycle away and escorts the child to the passenger, changing his accusation into practical help."
  };
  const sectionTreatmentSchema = buildLyricEssaySectionTreatmentSchema("verse-1");
  assert.deepEqual(sectionTreatmentSchema.required, ["sectionId", "setting", "lyricIdea", "action", "change"]);
  assert.deepEqual(validateLyricEssaySectionTreatment(sectionTreatment, "verse-1"), []);
  const gestureOnly = structuredClone(sectionTreatment);
  gestureOnly.action = "Mara uncrosses her arms and takes a slow breath.";
  assert.ok(validateLyricEssaySectionTreatment(gestureOnly, "verse-1").some(error => /observable event/u.test(error)));
  const sectionPrompt = buildLyricEssaySectionTreatmentPrompt({
    skeleton,
    section: { id: "verse-1", lines: ["We break armor made of fear to find the light inside."] },
    meaning: "Fear makes people misread one another.",
    teachingCard: "CARDINAL TRAINING SENTENCE\nMeet fear with compassion rather than judgment.\n\nCAUSATIVE AND CONSEQUENCE\nJudgment intensifies perceived separation; compassion reveals love already present.",
    previousSections: []
  });
  assert.match(sectionPrompt, /this one song section only/u);
  assert.match(sectionPrompt, /Meet fear with compassion rather than judgment/u);
  assert.match(sectionPrompt, /Judgment intensifies perceived separation/u);
  assert.match(sectionPrompt, /specific change in understanding or behavior/u);
  assert.doesNotMatch(sectionPrompt, /We break armor made of fear/u);
  assert.match(sectionPrompt, /lyric-derived human meaning/u);
  assert.match(sectionPrompt, /do not repeat an activity, task, or physical support gesture/u);
  assert.match(sectionPrompt, /Accepted whole-song arc for this section/u);
  assert.match(sectionPrompt, /A repeated chorus must show a new consequence/u);
  assert.match(sectionPrompt, /hand contact/u);
  const costumeMetaphor = structuredClone(sectionTreatment);
  costumeMetaphor.action = "Ari removes his coat to symbolize discarding his mistrust of the neighbor.";
  assert.ok(validateLyricEssaySectionTreatment(costumeMetaphor, "verse-1").length);

  const repeatedSelfGesture = [
    { sectionId: "verse-1", action: "Ari wraps his own arms around his shaking hands." },
    { sectionId: "verse-2", action: "Ari gently embraces his own trembling hands." }
  ];
  assert.deepEqual(validateLyricEssaySectionNovelty(repeatedSelfGesture[1], repeatedSelfGesture.slice(0, 1)), []);
  assert.deepEqual(validateLyricEssaySectionNovelty({ sectionId: "chorus-1", action: "Ari grips their tool tightly while facing the unfinished canvas." }, repeatedSelfGesture.slice(0, 1)), []);
  assert.deepEqual(validateLyricEssaySectionNovelty({ sectionId: "bridge-1", action: "Ari clutches his chest while shame rises." }, [{ sectionId: "verse-1", action: "Ari places his hand over his own chest." }]), []);
  assert.match(validateLyricEssaySectionNovelty({ sectionId: "bridge-1", action: repeatedSelfGesture[0].action }, repeatedSelfGesture.slice(0, 1)).join(" "), /repeats the core action/u);
  const distinctLaterAction = { sectionId: "chorus-1", action: "Ari asks the director for another rehearsal and returns to the choir." };
  assert.deepEqual(validateLyricEssaySectionNovelty(distinctLaterAction, repeatedSelfGesture), []);
  const wholeArc = [
    { sectionId: "verse-1", storyFunction: "Fear stops the first attempt.", storyAction: "Ari wraps his own arms around his hands before leaving rehearsal.", visibleConsequence: "The director continues rehearsal while Ari remains outside." },
    { sectionId: "chorus-1", storyFunction: "He makes a compassionate choice.", storyAction: "Ari asks for a slower practice and returns to sing with the group.", visibleConsequence: "He completes one phrase beside the other singers." }
  ];
  const arcErrors = validateLyricEssayStorySkeleton({ ...skeleton, sectionArc: wholeArc }, { primaryFocus: "self", sectionIds: ["verse-1", "chorus-1"] });
  assert.deepEqual(arcErrors, []);
  const repetitiveArc = structuredClone(wholeArc);
  repetitiveArc[1].storyAction = "Ari embraces his own trembling hands and waits for the fear to pass.";
  assert.ok(validateLyricEssayStorySkeleton({ ...skeleton, sectionArc: repetitiveArc }, { primaryFocus: "self", sectionIds: ["verse-1", "chorus-1"] }).some(error => /concrete human event or decision/u.test(error)));
  const arcReviewPrompt = buildLyricEssayTreatmentReviewPrompt({
    sections: [{ id: "verse-1", lines: ["Meet fear with compassion."] }],
    sectionMeanings: [{ sectionId: "verse-1", focus: "self", meaning: "Meet fear with self-compassion." }],
    treatment: { sectionArc: repetitiveArc }
  });
  assert.match(arcReviewPrompt, /repeats one task, object, support gesture/u);
  assert.match(arcReviewPrompt, /character, setting, prop, helper-recipient pattern/u);
  assert.match(arcReviewPrompt, /Judge lyric comprehension and progression first/u);
  assert.match(arcReviewPrompt, /Do not require the lead to rescue, comfort, advise, or serve another person/u);
  assert.match(arcReviewPrompt, /Reject a literal metaphor only when the proposed treatment actually uses it as a prop/u);
  const observerOnlyTurn = structuredClone(skeleton);
  observerOnlyTurn.triggerEvent = "An observer places a warm hand on Ari's shoulder during rehearsal.";
  assert.ok(validateLyricEssayStorySkeleton(observerOnlyTurn, { primaryFocus: "self" }).some(error => /concrete, observable event/u.test(error)));

  const overGuideLimit = lyricEssayFixture({ durations: [1, 1, 1, 1, 1, 1] });
  for (const index of [0, 1, 2, 3]) {
    overGuideLimit.plan.beats[index].participants = [...new Set([...overGuideLimit.plan.beats[index].participants, "Yiniana"])];
    overGuideLimit.plan.beats[index].yinianaVisible = true;
  }
  assert.ok(validateLyricEssayStoryPlan(overGuideLimit.plan, overGuideLimit.cuts).some(error => /less than two-thirds/u.test(error)));

  const verseCuts = cuts.slice(0, 2);
  const verseBeats = structuredClone(plan.beats.slice(0, 2));
  treatment.sections[0].setting = "apartment lobby";
  verseBeats[1].sceneId = "S02";
  verseBeats[1].participants = ["Ari"];
  verseBeats[1].yinianaVisible = false;
  verseBeats[1].composition = "medium shot";
  verseBeats[1].setting = "apartment lobby";
  verseBeats[1].staging = "Ari closes a box by the bench.";
  verseBeats[1].motif = "shared blue scarf";
  const beatSchema = buildLyricEssaySectionBeatSchema(verseCuts, treatment.motifs);
  assert.deepEqual(beatSchema.properties.beats.items.properties.cutIndex.enum, [1, 2]);
  assert.deepEqual(beatSchema.properties.beats.items.properties.motif.enum, [...treatment.motifs, "none"]);
  assert.equal(beatSchema.properties.beats.minItems, 2);
  assert.deepEqual(validateLyricEssaySectionBeats(verseBeats, verseCuts, treatment, { minGuideShare: 0.5, maxGuideShare: 0.8 }), []);
  const beatPrompt = buildLyricEssaySectionBeatPrompt({
    character: "Yiniana",
    treatment,
    section: { sectionId: "verse-1", lines: ["Ari waits alone.", "Yiniana offers a seat."] },
    cuts: verseCuts,
    previousScenes: [{ action: "A woman carries groceries indoors.", composition: "wide establishing shot" }]
  });
  assert.match(beatPrompt, /one song section only/u);
  assert.match(beatPrompt, /exact setting for every beat/u);
  assert.match(beatPrompt, /Previous scenes for novelty only/u);
  assert.match(beatPrompt, /less than two-thirds/u);
  assert.match(beatPrompt, /meaning field must translate the lyric into ordinary human terms/u);
  const noGuideTreatment = structuredClone(treatment);
  noGuideTreatment.cast = noGuideTreatment.cast.filter(person => !person.role.startsWith("Yiniana"));
  const noGuideBeatPrompt = buildLyricEssaySectionBeatPrompt({
    character: "Yiniana",
    identityLocks: ["private face identity lock"],
    treatment: noGuideTreatment,
    section: { sectionId: "verse-1", lines: ["Ari waits alone."] },
    cuts: verseCuts
  });
  assert.match(noGuideBeatPrompt, /Yiniana is not in this treatment's cast/u);
  assert.doesNotMatch(noGuideBeatPrompt, /private face identity lock/u);
  const duplicateScene = validateLyricEssaySectionBeats([verseBeats[1]], [verseCuts[1]], treatment, {
    previousScenes: [{ action: verseBeats[1].action, composition: verseBeats[1].composition }]
  });
  assert.ok(duplicateScene.some(error => /visual action repeats within the previous two scenes/u.test(error)));
  const settingDrift = structuredClone(verseBeats);
  settingDrift[1].setting = "a rain-soaked train platform";
  assert.ok(validateLyricEssaySectionBeats(settingDrift, verseCuts, treatment).some(error => /must use its treatment setting/u.test(error)));
  const overlongGroup = structuredClone(verseBeats);
  overlongGroup[1].sceneId = "S01";
  const longCuts = verseCuts.map(cut => ({ ...cut, sourceDuration: 7 }));
  assert.ok(validateLyricEssaySectionBeats(overlongGroup, longCuts, treatment).some(error => /exceeds the 12 second segment limit/u.test(error)));
});

test("the timeline refuses missing, unordered, and out-of-range lyrics", () => {
  assert.throws(() => buildVideoTimeline([], 10), /at least one/u);
  assert.throws(() => buildVideoTimeline([{ since: 2, until: 3, text: "late" }, { since: 1, until: 2, text: "early" }], 10), /ordered/u);
  assert.throws(() => buildVideoTimeline([{ since: 10, until: 11, text: "late" }], 10), /song ends/u);
});

test("instrumental prologues are also split into LTX-safe segments", () => {
  assert.deepEqual(buildVideoIntroSegments(0), []);
  assert.deepEqual(buildVideoIntroSegments(25), [
    { index: 1, sourceStart: 0, sourceDuration: 12 },
    { index: 2, sourceStart: 12, sourceDuration: 12 },
    { index: 3, sourceStart: 24, sourceDuration: 1 }
  ]);
  assert.throws(() => buildVideoIntroSegments(-1), /non-negative/u);
});

test("proof selection chooses representative lyric cuts without duplicates", () => {
  const cuts = Array.from({ length: 5 }, (_, index) => ({ index: index + 1 }));
  assert.deepEqual(chooseProofCuts(cuts, [0, 0.5, 1, 1]), [{ index: 1 }, { index: 3 }, { index: 5 }]);
});

test("edit prompts anchor the photographic character identity, wardrobe, lyric, and story scene", () => {
  const prompt = buildCharacterEditPrompt({
    lyric: "Mercy turns the night to light",
    sceneDescription: "Yiniana opens a lantern beside a rain-dark garden gate. She wears a black gown. The path shines after rain. Warm light rises through the mist.",
    identityLocks: ["the exact face and facial proportions from the source image", "long black hair with the neon green streak"],
    wardrobe: WARDROBE,
    imageStyle: "cinematic photorealism with natural skin texture",
    hasIdentityReference: true
  });
  assert.match(prompt, /Mercy turns the night/u);
  assert.match(prompt, /opens a lantern/u);
  assert.match(prompt, /cinematic photorealistic music-video still/u);
  assert.match(prompt, /Image 2 is the identity reference for the one adult woman Yiniana/u);
  assert.match(prompt, /Preserve her exact recognizable face/u);
  assert.match(prompt, /green streak/u);
  assert.match(prompt, /Image 1 is a neutral scene canvas/u);
  assert.match(prompt, /high architectural collar/u);
  assert.match(prompt, /sheer structured nano-mesh cape/u);
  assert.match(prompt, /keep props with their assigned owner/u);
  assert.match(prompt, /cinematic photorealism with natural skin texture/u);
  assert.throws(() => buildCharacterEditPrompt(), /lyric or scene/u);
});

test("Klein edit prompt makes image one the sole identity source and image two a blank canvas", () => {
  const prompt = buildCharacterEditPrompt({
    lyric: "The neighbor offers the child a warm scarf.",
    sceneDescription: "Yiniana waits beside a quiet garden gate while the neighbor comforts a child.",
    identityLocks: ["the exact face from the source image", "long black hair with the neon green streak"],
    wardrobe: WARDROBE,
    imageStyle: "cinematic photorealism",
    supportingCharacterDesigns: [{ role: "Neighbor", design: "short curly red hair and a grey coat" }],
    hasIdentityReference: true,
    imageReferenceMode: "character-first"
  });
  assert.match(prompt, /Image 1 is the identity reference for the one adult woman Yiniana/u);
  assert.match(prompt, /Image 2 is a neutral scene canvas/u);
  assert.match(prompt, /Keep these named participants distinct and consistent/u);
  assert.match(prompt, /Do not copy her identity onto anyone else/u);
  assert.match(prompt, /Neighbor: short curly red hair and a grey coat/u);
  assert.match(prompt, /Keep these named participants distinct and consistent/u);
  assert.doesNotMatch(prompt, /The current lyric moment/u);
  assert.match(prompt, /Do not draw letters/u);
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
  assert.match(prompt, /Show every person named by the current beat once and clearly in frame/u);
  assert.match(prompt, /do not turn a lyric metaphor into a literal object or magic effect/u);
  assert.match(prompt, /Keep every named story object with the person the current beat assigns it to/u);
  assert.match(prompt, /Describe each visible recurring character with their own distinct design/u);
  assert.match(prompt, /When Yiniana appears, she alone has the black hair with green streak/u);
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
  assert.match(prompt, /Let a visual idea return when it helps explain a repeated chorus/u);
  assert.match(prompt, /final chorus pay off the established story/u);
  assert.match(prompt, /Do not force singing, lip-sync/u);
  assert.doesNotMatch(prompt, /do not make her sing, lip-sync/u);
});

test("FIBO edit prompt binds Yiniana's photographic identity only to the lead", () => {
  const prompt = buildFibo2EditPrompt({
    sceneDescription: "Yiniana watches Elena help Marcus on a residential sidewalk.",
    identityLocks: ["long black hair with the neon green streak", "indigo-blue eye-shaped clip"],
    wardrobe: WARDROBE,
    imageStyle: "cinematic photorealism",
    supportingCharacterDesigns: [
      { role: "Elena (Supporting Person)", design: "short curly brown hair and a mustard-yellow cardigan" },
      { role: "Marcus (Newcomer)", design: "short dark hair and a navy-blue jacket" }
    ]
  });
  const structuredPrompt = JSON.parse(prompt);
  assert.match(structuredPrompt.edit_instruction, /identity guidance exclusively for the single named character Yiniana/u);
  assert.match(structuredPrompt.edit_instruction, /not a person in this scene and must not be rendered as an extra portrait or figure/u);
  assert.match(structuredPrompt.edit_instruction, /exactly 3 distinct people total/u);
  assert.match(structuredPrompt.edit_instruction, /one continuous moment, not a collage or sequence/u);
  assert.match(structuredPrompt.edit_instruction, /Do not add background people, duplicates/u);
  assert.match(prompt, /Never copy Yiniana's face, long black hair/u);
  assert.match(prompt, /reserve Yiniana's neon-green accent for her hair streak/u);
  const absentPrompt = JSON.parse(buildFibo2EditPrompt({
    sceneDescription: "Ari and Mara carry a table through the community hall.",
    yinianaVisible: false,
    hasIdentityReference: false,
    supportingCharacterDesigns: [
      { role: "Ari (Newcomer)", design: "adult man in a rust jacket" },
      { role: "Mara (Neighbor)", design: "adult woman with silver braids" }
    ]
  }));
  assert.match(absentPrompt.edit_instruction, /Yiniana is absent from this scene/u);
  assert.equal(absentPrompt.objects.length, 2);
});

test("FIBO graph supports guide cutaways without loading the identity portrait", () => {
  const visible = buildFibo2EditPromptGraph(fiboWorkflow(), {
    sceneImageName: "slopcannon/scene.png", identityImageName: "slopcannon/yiniana.png",
    prompt: "{}", filenamePrefix: "slopcannon/visible", modelFile: "fibo.safetensors", clipFile: "clip.safetensors", vaeFile: "vae.safetensors"
  });
  const visibleEncoder = Object.values(visible).find(node => node.class_type === "TextEncodeFibo2");
  assert.ok(Array.isArray(visibleEncoder.inputs["images.image_2"]));
  const absent = buildFibo2EditPromptGraph(fiboWorkflow(), {
    sceneImageName: "slopcannon/scene.png", identityImageName: "",
    prompt: "{}", filenamePrefix: "slopcannon/absent", modelFile: "fibo.safetensors", clipFile: "clip.safetensors", vaeFile: "vae.safetensors"
  });
  const absentEncoder = Object.values(absent).find(node => node.class_type === "TextEncodeFibo2");
  assert.equal(absentEncoder.inputs["images.image_2"], undefined);
  assert.equal(Object.values(absent).some(node => node.class_type === "LoadImage" && node.inputs.image === "old-identity.png"), false);
  assert.throws(() => buildFibo2EditPromptGraph(fiboWorkflow(), { prompt: "{}" }), /requires sceneImageName/u);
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
  assert.match(prompt, /current_story_beat.action is a hard boundary/u);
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

test("FIBO scene roster comes from the exact accepted beat, not the wider story cast", () => {
  const cast = [
    { role: "Yiniana (Lead Protagonist)", design: "identity" },
    { role: "Elena (Supporting Person)", design: "mustard cardigan" },
    { role: "Marcus (Newcomer)", design: "navy jacket" }
  ];
  const scene = buildFibo2EditSceneDescription({
    action: "Elena stands stiffly by the lobby door, clutching a cardboard box.",
    setting: "apartment lobby",
    composition: "wide establishing shot",
    staging: "Yiniana background, supporting person foreground"
  });
  assert.match(scene, /Elena stands stiffly/u);
  assert.match(scene, /apartment lobby/u);
  assert.doesNotMatch(scene, /Marcus/u);
  assert.deepEqual(
    namedSupportingCharacterDesigns(cast, scene).map(person => person.role),
    ["Elena (Supporting Person)"]
  );
});

test("vision motion prompt guard rejects weak or facially conflicting directions", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  assert.equal(validateMotionPrompt(motion), motion);
  assert.throws(() => validateMotionPrompt("She moves around."), /20 to 100 words/u);
  assert.throws(() => validateMotionPrompt(`${motion} She smiles toward the opening.`), /singing cue/u);
});

test("vision motion prompt guard holds each cut to its assigned actors and action", () => {
  const storyBeat = { action: "Marcus struggles with two heavy grocery bags on the sidewalk." };
  const cast = [
    { role: "Yiniana (Lead Protagonist)" },
    { role: "Elena (Supporting Person)" },
    { role: "Marcus (Newcomer)" }
  ];
  const repeatedMovement = "The camera tracks forward along the sidewalk as Yiniana walks past Marcus, her white cloak flowing behind her. She pauses beside him, turning her head slightly to acknowledge his struggle with the two heavy bags. Her posture shifts subtly, offering a quiet presence of support without stepping in yet.";
  assert.throws(() => validateMotionPromptForBeat(repeatedMovement, { storyBeat, cast }), /Yiniana moves even though/u);
  assert.throws(() => validateMotionPromptForBeat(
    "Yiniana observes Marcus beside the sidewalk. The camera moves forward slowly while the people remain still. The quiet scene holds on the open street as sunlight shifts across the pavement and a nearby tree sways gently.",
    { storyBeat: { action: "Marcus drops a bag; Elena moves quickly to lift it." }, cast }
  ), /omits the active story actor: Elena/u);
  assert.throws(() => validateMotionPromptForBeat(repeatedMovement, {
    storyBeat: { action: "Yiniana observes Marcus on the sidewalk." },
    cast: cast.filter(person => person.role !== "Yiniana (Lead Protagonist)"),
    earlierMotionPrompts: [repeatedMovement]
  }), /repeats an earlier cut/u);
  assert.equal(validateMotionPromptForBeat(
    "Marcus shifts under the heavy grocery bags, lowering one carefully to the sidewalk and regaining his balance. Yiniana stays planted in the background as the camera slowly tracks closer, holding on his effort.",
    { storyBeat, cast }
  ).startsWith("Marcus shifts"), true);
});

test("LTX story prompt uses image-specific choreography and only adds singing when selected", () => {
  const motion = "She presses both palms against the cracked stone. The fracture widens as she leans forward, then she steps through the opening. The camera tracks beside her and settles on the light beyond.";
  const prompt = buildLtxScenePrompt({
    cut: { text: "Fear turns into light" },
    sceneDescription: "Yiniana gives a closed-mouth smile. She walks through a lantern-lit garden and reaches toward a small flame.",
    motionDescription: motion,
    identityLocks: ["long black hair with a neon green streak", "the indigo eye-shaped hair clip"],
    wardrobe: WARDROBE
  });
  assert.doesNotMatch(prompt, /does not perform|must not sing/u);
  assert.doesNotMatch(prompt, /mouth|lips|teeth|singing|lip-sync/iu);
  assert.match(prompt, /Animate this image-specific action sequence/u);
  assert.match(prompt, /fracture widens as she leans forward/u);
  assert.match(prompt, /camera tracks beside her/u);
  assert.doesNotMatch(prompt, /vary gaze direction, walking, turning/u);
  assert.match(prompt, /supplied first frame/u);
  assert.match(prompt, /cinematic photorealistic music-video shot/u);
  assert.doesNotMatch(prompt, /hand-drawn 2D storybook/u);
  const instrumentalPrompt = buildLtxScenePrompt({
    cut: {},
    sceneDescription: "Yiniana waits in a cavern as golden motes drift past the stone walls.",
    identityLocks: ["long black hair with a neon green streak"],
    includeSingingCue: false
  });
  assert.doesNotMatch(instrumentalPrompt, /mouth|sings/u);
  const performancePrompt = buildLtxScenePrompt({
    cut: { text: "Fear turns into light" },
    sceneDescription: "Yiniana holds a closed-mouth smile while the lantern glows.",
    motionDescription: motion,
    includeSingingCue: true
  });
  assert.match(performancePrompt, /The woman opens her mouth and sings in sync/u);
  assert.doesNotMatch(performancePrompt, /closed-mouth smile/u);
  const absentPrompt = buildLtxScenePrompt({ sceneDescription: "Ari crosses the room.", yinianaVisible: false });
  assert.match(absentPrompt, /Yiniana is absent from this shot/u);
  assert.doesNotMatch(absentPrompt, /Preserve Yiniana|Keep Yiniana's established wardrobe/u);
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

test("Yiniana's FIBO profile matches the verified four-step edit workflow", async () => {
  const profile = JSON.parse(await fs.readFile(path.join(HOUSE_ROOT, "video", "yiniana.json"), "utf8"));
  assert.equal(profile.imageEdit.backend, "fibo2-edit-turbo");
  assert.equal(profile.imageEdit.steps, 4);
  assert.equal(profile.imageEdit.cfg, 1);
  assert.equal(profile.imageEdit.timeoutSeconds, 600);
  assert.equal(profile.imageEdit.modelFile, "fibo2_edit_turbo_bf16.safetensors");
  assert.equal(profile.imageEdit.clipFile, "qwen3vl_4b_int8_convrot.safetensors");
  assert.match(profile.imageEdit.workflowFile, /image_fibo2_edit_turbo_pe/u);
  assert.match(profile.identityImage, /Yiniana_1360x752\.png/u);
  assert.equal(profile.sceneCanvasImage, undefined);
  assert.deepEqual(profile.proofCutPositions, [0, 0.72, 0.86]);
  assert.equal(profile.presentationMode, "photoreal-lyric-essay");
  assert.equal(profile.video.lipSync, "optional-per-scene");
  assert.equal(profile.video.audioConditioning, "scene-selective");
  assert.equal(profile.video.segmentTimeoutSeconds, 900);
  assert.equal(profile.promptVersion, 151);
  assert.equal(profile.story.primaryFocus, "self");
  assert.equal(profile.story.model, "qwen3.8:27b");
  assert.equal(profile.story.deviceId, "apple0");
  assert.equal(profile.story.targetHostId, "macstudio");
  assert.equal(profile.story.vramRequiredMb, 20000);
  assert.equal(profile.motionModel, "qwen3.5:9b");
  assert.equal(profile.motionDeviceId, "gpu0");
  assert.equal(profile.motionVramRequiredMb, 10000);
  assert.equal(profile.story.maxAttempts, 5);
  assert.match(profile.negativePrompt, /missing neon-green hair streak/u);
  assert.match(profile.imageStyle, /cinematic photorealism/u);
  assert.match(profile.wardrobe, /structured pearlescent iridescent white gown/u);
  assert.match(profile.story.interpretation, /primary teaching is self-compassion/u);
  assert.match(profile.story.interpretation, /collective 'we' shares this inner practice/u);
  assert.match(profile.story.interpretation, /Choose the people, situations, and visual form for song comprehension/u);
  assert.match(profile.story.interpretation, /Yiniana is optional/u);
  assert.match(profile.story.interpretation, /compassion reveals the Creator's love already present/u);
  assert.doesNotMatch(profile.story.interpretation, /grief, embarrassment, a strained relationship/u);
  assert.deepEqual(profile.story.forbiddenVisuals, [
    "literal stone wall", "stone wall", "stone prop", "crumbling wall", "wall turning to dust", "stones turning to dust",
    "floating glowing angel", "glowing body", "arbitrary magical light effect", "magical materialization", "magical disappearance",
    "locked door", "locked front door", "rusted iron gate", "metal gate as a symbol", "lantern as a symbol"
  ]);
  assert.deepEqual(profile.story.forbiddenMotifs, ["stone", "wall", "dust", "lantern", "crack", "armor", "coat", "jacket", "door", "doorway", "gate", "angel"]);
});

test("story, proof, and render examples are Pyash refineries that call the shared video module", async () => {
  const moduleText = await fs.readFile(path.join(HOUSE_ROOT, "module", "radio_video.pya"), "utf8");
  const commandText = await fs.readFile(path.join(HOUSE_ROOT, "command", "yiniana_video.mjs"), "utf8");
  assert.match(moduleText, /radio\/command\/yiniana_video\.mjs/u);
  assert.match(commandText, /buildLyricEssaySceneManifest/u);
  assert.match(commandText, /profile\.story\?\.model \|\| profile\.motionModel/u);
  assert.match(commandText, /buildLyricEssayTreatmentReviewPrompt/u);
  assert.match(commandText, /validateLyricEssayTreatmentReview/u);
  assert.match(commandText, /buildLyricEssayStoryFoundationSchema/u);
  assert.match(commandText, /buildLyricEssayStoryArcSectionPrompt/u);
  assert.match(commandText, /storyArcAttempts/u);
  assert.match(commandText, /previousTreatmentAttempt\?\.replaceConcept !== true/u);
  assert.match(commandText, /preserveSelectedConcept/u);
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
