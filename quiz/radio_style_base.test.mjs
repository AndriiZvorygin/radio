// The base style a song starts from.
//
// A channel may name its style, or say "-" and mean the style the workflow
// already sings in. The mind is asked to keep the base style's voice and change
// only what this song needs, so the base has to be the real voice: an empty base
// is an invitation to invent a new singer.
//
// These quizzes pin the two halves of that: a channel that names a style keeps
// it, and a channel that says "-" is given the workflow's own caption.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { baseStyleFor, workflowStyle } from "../program/library/workflow_style.mjs";

const DAY_STYLE = "electronic symphony, electroclash techno, 128 bpm, D minor, mature adult European female vocals";

async function songWorkflow(style) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-style-"));
  await fs.mkdir(path.join(root, "comfyui"), { recursive: true });
  await fs.writeFile(path.join(root, "comfyui", "audio_test.json"), JSON.stringify({
    prompt: {
      "3": { inputs: { seed: 1 }, class_type: "KSampler" },
      "94": { inputs: { tags: style }, class_type: "TextEncodeAceStepAudio1.5" }
    }
  }), "utf8");
  return root;
}

test("a channel's own style is the base", async () => {
  const root = await songWorkflow(DAY_STYLE);
  const style = await baseStyleFor({ channelStyle: "plain Mennonite hymn, 75 bpm", root, workflow: "audio_test" });
  assert.equal(style, "plain Mennonite hymn, 75 bpm");
});

test("a channel that says '-' starts from the workflow's own caption", async () => {
  const root = await songWorkflow(DAY_STYLE);
  const style = await baseStyleFor({ channelStyle: "", root, workflow: "audio_test" });
  assert.equal(style, DAY_STYLE, "the mind must be given a real voice to keep");
});

test("the style is found wherever the workflow keeps it", async () => {
  const root = await songWorkflow(DAY_STYLE);
  assert.equal(await workflowStyle({ root, workflow: "audio_test" }), DAY_STYLE);
});

test("a workflow with no caption leaves the base empty, not undefined", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-style-"));
  await fs.mkdir(path.join(root, "comfyui"), { recursive: true });
  await fs.writeFile(path.join(root, "comfyui", "audio_plain.json"),
    JSON.stringify({ prompt: { "3": { inputs: { seed: 1 } } } }), "utf8");
  assert.equal(await workflowStyle({ root, workflow: "audio_plain" }), "");
});

test("a workflow that is not there leaves the base empty, not a crash", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-style-"));
  assert.equal(await workflowStyle({ root, workflow: "audio_missing" }), "");
  assert.equal(await baseStyleFor({ channelStyle: "", root, workflow: "audio_missing" }), "");
});

test("the real day workflow carries a caption to start from", async () => {
  // The day channel says "-", so this is the voice the day songs must keep.
  const root = "/home/htaf/pyac/pyash-dev/music";
  const style = await workflowStyle({ root, workflow: "audio_ace_step_1_5_xl_turbo" }).catch(() => "");
  if (!style) return; // the workflow is not in this checkout
  assert.match(style, /electroclash|electronic symphony/u);
  assert.ok(style.length > 100, "the caption is a real style, not a stub");
});
