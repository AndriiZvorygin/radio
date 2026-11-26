// The style a workflow sings of its own.
//
// A channel may carry a style, or it may carry "-", meaning the style the
// workflow already has. A channel that says "-" is not a channel without a
// style: it is a channel whose style lives in the workflow, and the renderer
// reads it there when no style is given.
//
// That is fine for a render and useless for a choice. The mind is asked to keep
// the base style's voice and change only what this song needs, and "-" is not a
// voice it can keep: an empty base is an invitation to invent a new singer. So
// the base style of a song is the channel's style when it has one, and the
// workflow's own caption when it does not.

import fs from "node:fs/promises";
import path from "node:path";

// The input a music workflow keeps its style caption in. The runner looks for
// the same name when it decides where to write a style.
const STYLE_INPUT = "tags";

/**
 * The prompt graph of a workflow, whichever way the file wraps it.
 */
function promptGraph(document) {
  if (!document || typeof document !== "object") return {};
  if (document.prompt && typeof document.prompt === "object") return document.prompt;
  return document;
}

/**
 * The style the workflow carries of its own.
 *
 * Returns "" when the workflow has no caption, or the file is not there. A
 * channel whose style cannot be found is a channel that renders in whatever the
 * workflow does by default, which is what "-" meant in the first place.
 */
export async function workflowStyle({ root = "./music/", backend = "comfyui", workflow = "" } = {}) {
  const name = String(workflow ?? "").trim();
  if (!name) return "";
  const file = path.join(String(root), String(backend || "comfyui"), `${name}.json`);
  let document;
  try {
    document = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return "";
  }
  for (const entry of Object.values(promptGraph(document))) {
    const inputs = entry?.inputs;
    if (!inputs || typeof inputs !== "object") continue;
    const style = inputs[STYLE_INPUT];
    if (typeof style === "string" && style.trim()) return style.trim();
  }
  return "";
}

/**
 * The base style a song starts from: the channel's, when it has one, and the
 * workflow's own when the channel says "-".
 */
export async function baseStyleFor({ channelStyle = "", root = "./music/", backend = "comfyui", workflow = "" } = {}) {
  const own = String(channelStyle ?? "").trim();
  if (own) return own;
  return workflowStyle({ root, backend, workflow });
}
