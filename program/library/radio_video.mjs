import fs from "node:fs/promises";
import path from "node:path";

export const VIDEO_PROFILE_PATH = "video/yiniana.json";
export const MAX_LTX_SEGMENT_SECONDS = 12;

export function expandHomePath(value, home = process.env.HOME || "") {
  const input = String(value ?? "").trim();
  if (input === "~") return home;
  if (input.startsWith("~/")) return path.join(home, input.slice(2));
  return input;
}

export function buildComfyInputUploadSpec(kind = "image", subfolder = "radio-video") {
  const normalizedKind = String(kind ?? "image").trim().toLowerCase();
  if (normalizedKind !== "image" && normalizedKind !== "audio") {
    throw new Error(`unsupported ComfyUI input upload kind: ${normalizedKind || "empty"}`);
  }
  const normalizedSubfolder = String(subfolder ?? "").trim().replace(/^\/+|\/+$/gu, "");
  return {
    endpoint: "/upload/image",
    field: "image",
    contentType: normalizedKind === "audio" ? "audio/mpeg" : "image/png",
    subfolder: normalizedKind === "audio" ? "" : normalizedSubfolder
  };
}

export function managedGpuWaitTimeoutMs(timeoutSec) {
  const duration = Number(timeoutSec);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("managed GPU wait timeout requires a positive job timeout in seconds");
  }
  return Math.max(3600000, Math.ceil(duration + 120) * 1000);
}

export function buildVideoTimeline(cuts = [], durationSeconds) {
  const duration = Number(durationSeconds);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("video timeline requires a positive song duration");
  }
  if (!Array.isArray(cuts) || cuts.length === 0) {
    throw new Error("video timeline requires at least one aligned lyric cut");
  }

  const rows = cuts.map((cut, index) => ({
    index: Number(cut?.index ?? index + 1),
    since: Number(cut?.since),
    until: Number(cut?.until),
    text: String(cut?.obText ?? cut?.text ?? "").trim()
  }));
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Number.isFinite(row.since) || !Number.isFinite(row.until) || row.since < 0 || row.until <= row.since) {
      throw new Error(`video timeline has invalid cut timing at row ${i + 1}`);
    }
    if (!row.text) throw new Error(`video timeline has empty lyric text at row ${i + 1}`);
    if (row.since >= duration) throw new Error(`video timeline cut ${row.index} begins after the song ends`);
    if (i > 0 && row.since <= rows[i - 1].since) {
      throw new Error("video timeline lyric cuts must be ordered by start time");
    }
  }

  return rows.map((row, index) => {
    const since = row.since;
    const until = index + 1 < rows.length ? rows[index + 1].since : duration;
    if (until <= since) throw new Error(`video timeline has no playable duration at cut ${row.index}`);
    if (until - since > MAX_LTX_SEGMENT_SECONDS) {
      throw new Error(`video timeline cut ${row.index} is ${(until - since).toFixed(2)} seconds; LTX segments must be at most ${MAX_LTX_SEGMENT_SECONDS} seconds`);
    }
    return {
      ...row,
      sourceStart: since,
      sourceDuration: until - since,
      timelineStart: since,
      timelineEnd: until
    };
  });
}

export function chooseProofCuts(cuts = [], positions = [0, 0.36, 0.72]) {
  if (!Array.isArray(cuts) || cuts.length === 0) throw new Error("proof selection requires lyric cuts");
  const selected = new Set();
  for (const position of positions) {
    const ratio = Math.max(0, Math.min(1, Number(position)));
    if (!Number.isFinite(ratio)) continue;
    selected.add(Math.round(ratio * (cuts.length - 1)));
  }
  return [...selected].sort((a, b) => a - b).map(index => cuts[index]);
}

export function buildVideoIntroSegments(durationSeconds) {
  const duration = Number(durationSeconds);
  if (!Number.isFinite(duration) || duration < 0) throw new Error("video intro duration must be a non-negative number");
  const segments = [];
  for (let start = 0; start < duration - 0.001; start += MAX_LTX_SEGMENT_SECONDS) {
    segments.push({
      index: segments.length + 1,
      sourceStart: start,
      sourceDuration: Math.min(MAX_LTX_SEGMENT_SECONDS, duration - start)
    });
  }
  return segments;
}

export function buildCharacterEditPrompt({ lyric = "", sceneDescription = "", identityLocks = [], wardrobe = "", imageStyle = "", supportingCharacterDesigns = [], hasIdentityReference = false, imageReferenceMode = "identity-second", yinianaVisible = true } = {}) {
  return buildPhotorealCharacterEditPrompt({ lyric, sceneDescription, identityLocks, wardrobe, imageStyle, supportingCharacterDesigns, hasIdentityReference, imageReferenceMode, yinianaVisible });
  const identityImageLabel = imageReferenceMode === "character-first" ? "Image 1" : "Image 2";
  const lockText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ")
    .replace(/\bfrom the source image\b/giu, hasIdentityReference ? `from ${identityImageLabel}` : "from the input image")
    .replace(/\bsource image\b/giu, hasIdentityReference ? identityImageLabel : "input image");
  const lyricText = String(lyric ?? "").replace(/\s+/g, " ").trim();
  const sceneText = String(sceneDescription ?? "").replace(/\s+/g, " ").trim();
  if (!lyricText && !sceneText) throw new Error("character edit prompt requires a lyric or scene description");
  if (imageReferenceMode === "character-first" && !sceneText) {
    throw new Error("character-first image edit requires a visual story description");
  }
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  const supportingCastText = (Array.isArray(supportingCharacterDesigns) ? supportingCharacterDesigns : [])
    .map(person => `${String(person?.role ?? "").trim()}: ${String(person?.design ?? "").trim()}`)
    .filter(value => value !== ":")
    .join("; ");
  return [
    hasIdentityReference && imageReferenceMode === "character-first"
      ? "Create a new 16:9 frame for a hand-drawn animated story. Image 1 is Yiniana's sole character identity source and controls her face, hairstyle, green streak, blue eye-shaped clip, headset, and skin tone. Image 2 is a neutral blank canvas with no character or scene to copy; use it only as the background canvas and follow the written setting and action. Show only the named people required by the written story moment, one figure per role, with no background crowd or extra people. Depict Yiniana exactly once; do not add clones, duplicates, or twins. Any supporting people must look clearly different from Yiniana."
      : hasIdentityReference
        ? "Create a 16:9 landscape frame from a hand-drawn animated story. Image 1 controls the character placement and pose; Image 2 is the identity-design reference. Stylize the woman as a simple illustrated character rather than a detailed portrait. Keep her recognizable silhouette, hairstyle, green streak, blue eye-shaped clip, headset, and skin tone consistent. Depict her once."
      : "Edit the input image into a 16:9 landscape illustrated story frame.",
    lyricText && imageReferenceMode !== "character-first" ? `The current lyric moment is: ${lyricText}.` : "",
    sceneText ? `Use this story moment and setting: ${sceneText}` : "",
    hasIdentityReference && imageReferenceMode === "character-first"
      ? `Keep the same simplified illustrated face design and identity cues from ${identityImageLabel}: ${lockText || "same face silhouette, long black hair, green streak, blue eye-shaped clip, and headset"}. These identity markers and her white pearlescent gown belong only to Yiniana: never give another character her black hair, green streak, blue eye-shaped clip, headset, or gown. ${supportingCastText ? `Keep these established supporting character designs consistent and distinct: ${supportingCastText}.` : "Give every supporting character a clearly different face, hair color, accessories, and outfit, following the scene description."} Use Image 2 only as a blank background canvas; invent the setting and objects from the story prompt. Use clean facial shapes and consistent colors; do not redesign or duplicate her. `
      : hasIdentityReference
        ? `Keep the same simplified illustrated face design and stable identity cues from both references: ${lockText || "same face silhouette, long black hair, green streak, blue eye-shaped clip, and headset"}. Use a small number of clean facial shapes and consistent colors; do not invent jewelry, markings, or a different character. `
      : "Use the input image as the single character-design reference. Keep the same illustrated silhouette, palette, and signature details: " + (lockText || "all visible identity cues from the input image") + ".",
    wardrobeText ? `Dress her in this established outfit: ${wardrobeText}. This wardrobe lock overrides any conflicting clothing detail in the scene description; do not infer her outfit from her black headset.` : "Keep her established outfit consistent with the input image.",
    "Follow each named action and prop owner exactly. If a supporting character is assigned an object, keep it with that person; Yiniana must not take or hold it unless the story moment explicitly assigns it to her.",
    "Use a readable medium or wide story frame with a clear action and uncluttered staging. Keep the green hair streak, eye-shaped clip, headset, and costume silhouette recognizable; simplify facial details instead of rendering photorealistic skin. Keep hands and props away from the face. Leave room for the environment and supporting character to show what is happening.",
    "Show no visible text or writing anywhere: no letters, words, lyrics, captions, signs, labels, logos, or watermarks.",
    String(imageStyle ?? "").trim()
  ].filter(Boolean).join(" ");
}

export function buildPhotorealCharacterEditPrompt({ lyric = "", sceneDescription = "", identityLocks = [], wardrobe = "", imageStyle = "", supportingCharacterDesigns = [], hasIdentityReference = false, imageReferenceMode = "identity-second", yinianaVisible = true } = {}) {
  const lyricText = String(lyric ?? "").replace(/\s+/gu, " ").trim();
  const sceneText = String(sceneDescription ?? "").replace(/\s+/gu, " ").trim();
  if (!lyricText && !sceneText) throw new Error("character edit prompt requires a lyric or scene description");
  if (imageReferenceMode === "character-first" && !sceneText) throw new Error("character-first image edit requires a visual story description");
  const characterName = "Yiniana";
  const identityImage = imageReferenceMode === "character-first" ? "Image 1" : "Image 2";
  const blankImage = imageReferenceMode === "character-first" ? "Image 2" : "Image 1";
  const locks = (yinianaVisible ? identityLocks : []).map(value => String(value ?? "").trim()).filter(Boolean).join("; ");
  const outfit = yinianaVisible ? String(wardrobe ?? "").replace(/\s+/gu, " ").trim() : "";
  const cast = (Array.isArray(supportingCharacterDesigns) ? supportingCharacterDesigns : [])
    .map(person => String(person?.role ?? "").trim() + ": " + String(person?.design ?? "").trim()).filter(value => value !== ":");
  const style = String(imageStyle ?? "").trim() || "cinematic photorealism, natural skin texture, realistic locations and practical light";
  const identityLine = yinianaVisible
    ? (hasIdentityReference
      ? identityImage + " is the identity reference for the one adult woman " + characterName + ". Preserve her exact recognizable face and these signature cues: " + (locks || "long black hair with a neon-green streak, an indigo-blue eye-shaped clip, and a black headset microphone") + ". Do not copy her identity onto anyone else."
      : "Use the adult woman in the input as Yiniana and preserve her recognizable face, hairstyle and signature accessories.")
    : characterName + " is absent from this scene. Do not show her, her portrait, her reflection, a duplicate, or a visual echo.";
  const sceneReferenceLine = hasIdentityReference && yinianaVisible
    ? blankImage + " is a neutral scene canvas; create the setting and composition from the direction."
    : "";
  return [
    "Create a 16:9 cinematic photorealistic music-video still with realistic adults, natural skin and hair, photographic lighting, and a single readable moment.",
    lyricText ? "Lyric passage: " + lyricText + "." : "",
    sceneText ? "Scene direction: " + sceneText : "",
    identityLine,
    sceneReferenceLine,
    cast.length ? "Keep these named participants distinct and consistent: " + cast.join("; ") + "." : "",
    outfit ? "Yiniana wears this selected look: " + outfit + "." : "",
    "Follow the named participants, action, camera composition and staging. Keep each person present once, avoid accidental background duplicates, and keep props with their assigned owner.",
    "Make the visual action and its connection to the lyric easy to read. Leave room for the environment and other participants.",
    "Do not draw letters, lyrics, labels, signs, captions, logos or watermarks.",
    style
  ].filter(Boolean).join(" ");
}

export function namedSupportingCharacterDesigns(cast = [], sceneDescription = "", character = "Yiniana") {
  const normalizedScene = String(sceneDescription ?? "").toLocaleLowerCase("en-CA");
  const sceneNames = new Set(normalizedScene.match(/[\p{L}][\p{L}'’-]*/gu) ?? []);
  const leadName = String(character ?? "Yiniana").trim().toLocaleLowerCase("en-CA");
  return (Array.isArray(cast) ? cast : []).filter(person => {
    const displayName = String(person?.role ?? "").split("(")[0].trim().replace(/^(?:the|a|an)\s+/iu, "");
    const name = displayName.match(/^([\p{Lu}][\p{L}'’-]*)/u)?.[1] ?? "";
    const normalizedName = displayName.toLocaleLowerCase("en-CA");
    const first = name.toLocaleLowerCase("en-CA");
    const mentionedByRole = normalizedName && normalizedScene.includes(normalizedName);
    return first && first !== leadName && (mentionedByRole || sceneNames.has(first));
  });
}

export function buildFibo2EditSceneDescription(beat = {}) {
  const action = String(beat?.action ?? "").replace(/\s+/gu, " ").trim();
  if (!action) throw new Error("FIBO 2 edit scene requires the accepted story beat action");
  return [
    `Action: ${action}`,
    beat?.setting ? `setting ${String(beat.setting).replace(/\s+/gu, " ").trim()}` : "",
    beat?.composition ? `composition ${String(beat.composition).replace(/\s+/gu, " ").trim()}` : "",
    beat?.staging ? `staging ${String(beat.staging).replace(/\s+/gu, " ").trim()}` : ""
  ].filter(Boolean).join("; ");
}

export function buildDenseScenePromptInstruction({ character = "Yiniana", identityLocks = [], wardrobe = "", imageStyle = "", interpretation = "", forbiddenVisuals = [] } = {}) {
  const identityText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  const styleText = String(imageStyle ?? "").replace(/\s+/g, " ").trim();
  const interpretationText = String(interpretation ?? "").replace(/\s+/g, " ").trim();
  const forbiddenText = (Array.isArray(forbiddenVisuals) ? forbiddenVisuals : [])
    .map(value => String(value ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(", ");
  return [
    "Write one visual-only keyframe prompt for a cinematic music-video scene. The accepted story beat decides who leads this image; do not make Yiniana the protagonist by default.",
    "Return exactly four concise sentences, 35 to 75 words total: first sentence advances the accepted story beat with a concrete action and names every person who must appear; second describes the active character and recurring cast designs; third gives the beat's specific setting and any story object; fourth gives the exact camera composition and staging, mood, and lighting.",
    "The current lyric cut and its accepted story beat are the visual anchor. Use previous_cut, next_cut, and full_script only to resolve names or references; if the current beat changes event or place, hard-switch to it. Use previous_prompt_1 and previous_prompt_2 only as novelty guards, never as scene content to copy. Make this image visibly different from the previous two in action, shot scale/angle, character placement, and visible story details while keeping the story's cause and effect clear.",
    "Show only the action and story state assigned to this exact cut. The section turn, exit state, next beat, and later chorus are continuity context only; never preview an action before the cut that names it.",
    "The cast design defines stable appearance, not a permanent emotion or pose. Let posture and expression change with the current beat; never keep someone guarded after the story shows them opening up.",
    "Do not make the protagonist act by default. Animate only actions assigned to characters by this cut; if Yiniana is an observer, keep her observing with her hands free.",
    "The current beat and section are the only source for this cut's story props and action. Ordinary background elements intrinsic to the setting are fine, but story props from an earlier scene do not travel with a character across a hard event or place change; include one only when the current beat or section names it. Carry character identity, not old set dressing.",
    "Keep every named story object with the person the current beat assigns it to. Do not transfer a map, bag, box, or other object to Yiniana or another character just to put it in the foreground.",
    "Use the exact setting, composition, and staging named in the current story beat. A location may continue across a planned story episode, but every shot must have a new action and staging; never repeat the same tableau. Change location only when the current beat advances the story. Keep the cast and character designs stable while moving through the planned everyday locations.",
    "Show every person named by the current beat once and clearly in frame. Do not add duplicates or unmentioned plot-central roles. Background people are allowed when the setting needs them. A prop may appear for its ordinary use; do not turn a lyric metaphor into a literal object or magic effect. Follow the song and accepted beat if they differ from a broad interpretive note.",
    "Describe each visible recurring character with their own distinct design and state where they stand and what they do. When Yiniana appears, she alone has the black hair with green streak, blue eye-shaped clip, headset, and white gown; do not copy these identity cues onto another person.",
    "Apply Yiniana's wardrobe exactly as stated in the wardrobe lock. Her black headset does not mean that her gown or clothing is black; never change the outfit color or design.",
    interpretationText ? `Interpretation rules: ${interpretationText}` : "Treat abstract lyric images as metaphors for human choices and actions.",
    forbiddenText ? `Never depict these forbidden lyric images literally: ${forbiddenText}.` : "Never visualize abstract lyric images as physical objects or supernatural events.",
    `Keep these character details stable: ${identityText || "the exact identity in the reference image"}.`,
    wardrobeText ? `Keep this wardrobe consistent: ${wardrobeText}.` : "Keep the wardrobe consistent with the reference image.",
    styleText ? `Visual style: ${styleText}.` : "Use a simple 2D storybook cartoon with bold outlines, flat colors, and soft cel shading.",
    "Keep faces simple and consistent; carry character identity through silhouette and stable design cues. Show the current beat as a genuinely new composition rather than a small pose variation. Let a visual idea return when it helps explain a repeated chorus, and make the final chorus pay off the established story.",
    "Do not force singing, lip-sync, camera address, or a performance pose; use the beat's optional performance choice. Avoid unrelated symbolic tableaux, fine hand choreography, close-up fingers, visible text, titles, logos, and watermarks. Output only the four-sentence prompt."
  ].join(" ");
}

export function buildDenseMotionPromptInstruction({ character = "Yiniana", identityLocks = [], wardrobe = "", yinianaVisible = true } = {}) {
  const identityText = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = String(wardrobe ?? "").replace(/\s+/g, " ").trim();
  return [
    "You are the animation director for one image-grounded shot in a cinematic music video. Inspect the attached edited still before planning motion; follow the accepted story beat for who acts.",
    "Use the attached still as the authoritative source for the current shot. Use the accepted story beat to decide what changes and the still to decide how that action can physically happen. Carry character identity forward, but do not import props, actions, or set details from another cut unless they are visible in this still or named in this beat.",
    "The current_story_beat.action is a hard boundary for the main action. Do not add contact between characters, move toward another character, take or transfer a prop, begin helping, or resolve a problem unless that action is explicitly named in this beat. The image provides positions and objects, not permission to advance the story. When the beat describes observing or standing, animate only that assigned person's small posture or weight shift and a motivated camera move.",
    "If the current beat names a supporting person as the active actor and does not assign an action to Yiniana, make that supporting person the only moving character. Keep Yiniana still as an observer; do not animate her walking past, approaching, pausing beside, or helping that person.",
    "Animate only the action assigned to this exact cut. Section turns, next cuts, and later choruses are context only; never preview or complete an action before the beat that names it.",
    "Use earlier_motion_prompts only as novelty guards: this shot must have a different body action and camera move from the previous two. Do not copy their action, object use, or camera motion.",
    "Do not make the protagonist act by default. Animate only actions assigned to actors by the current beat; if Yiniana is observing, keep her observing with her hands free.",
    ...(yinianaVisible ? [] : [`${String(character || "Yiniana").trim()} is absent from this scene. Keep her out of the shot and do not add her reflection or visual echo.`]),
    "Write one specific continuous action sequence in 35 to 70 words. Show a readable change from opening through middle to ending, and make the result of the action visible. Add one motivated camera move that reveals or follows the story event. If the accepted beat explicitly marks performance=true, describe body movement and camera motion only; a separate fixed instruction supplies the singing cue.",
    "Do not give a menu of possible movements, generic advice, a static pose, a scene change, or new props, people, wardrobe, or locations. Keep the lead's illustrated identity and clothing stable; use these locks: " + (identityText || "the exact character design in the attached still") + ".",
    wardrobeText ? `Preserve this wardrobe: ${wardrobeText}.` : "Preserve the wardrobe visible in the attached still.",
    "Prefer clear body movement, gaze, walking, a simple open-hand gesture, clothing, and environmental motion. Avoid delicate finger actions, close-up hands, and performance gestures.",
    "Return only the motion direction. Do not describe facial features, facial expressions, singing, lip-sync, dialogue, titles, or visible text. Performance is permitted only when the accepted beat explicitly marks it true; it is optional across the video.",
    "Make the action and its consequence specific to the lyric, the accepted story beat, and the visible image."
  ].join(" ");
}

export function validateMotionPrompt(value) {
  const prompt = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!prompt) throw new Error("vision motion prompt is empty");
  const words = prompt.match(/[\p{L}\p{N}'’-]+/gu) ?? [];
  if (words.length < 20 || words.length > 100) {
    throw new Error(`vision motion prompt must contain 20 to 100 words, received ${words.length}`);
  }
  if (/\b(?:mouth|lips|teeth|smiles?|smiling|grins?|grinning|laughs?|laughing|expression|sing|sings|singing|lip[ -]?sync)\b/iu.test(prompt)) {
    throw new Error("vision motion prompt includes facial or vocal direction reserved for the fixed optional singing cue");
  }
  return prompt;
}

export function validateMotionPromptForBeat(value, {
  storyBeat = {},
  cast = [],
  character = "Yiniana",
  earlierMotionPrompts = []
} = {}) {
  const prompt = validateMotionPrompt(value);
  const action = String(storyBeat?.action ?? "");
  if (!action.trim()) throw new Error("vision motion prompt validation requires the accepted story beat action");
  const escapeRegExp = text => String(text).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const leadName = String(character || "Yiniana").trim();
  const leadInAction = new RegExp(`\\b${escapeRegExp(leadName)}\\b`, "iu").test(action);
  const supportingNames = (Array.isArray(cast) ? cast : [])
    .map(person => String(person?.role ?? "").split("(")[0].trim().replace(/^(?:the|a|an)\s+/iu, "").match(/^([\p{Lu}][\p{L}'’-]*)/u)?.[1] ?? "")
    .filter(name => name && name.toLocaleLowerCase("en-CA") !== leadName.toLocaleLowerCase("en-CA"))
    .filter(name => new RegExp(`\\b${escapeRegExp(name)}\\b`, "iu").test(action));
  const missingActors = supportingNames.filter(name => !new RegExp(`\\b${escapeRegExp(name)}\\b`, "iu").test(prompt));
  if (missingActors.length) {
    throw new Error(`motion prompt omits the active story actor${missingActors.length === 1 ? "" : "s"}: ${missingActors.join(", ")}`);
  }
  if (!leadInAction) {
    const leadAction = new RegExp(`\\b${escapeRegExp(leadName)}\\b[^.!?]{0,100}\\b(?:walk(?:s|ed|ing)?|steps?|moves?|approaches|pauses?|reaches?|takes?|lifts?|carries|offers?|joins?|passes?|leans?|picks? up|puts? down)\\b`, "iu");
    if (leadAction.test(prompt)) throw new Error(`${leadName} moves even though the current story beat does not assign her an action`);
  }
  const normalizedPrompt = prompt.toLocaleLowerCase("en-CA").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const earlier of Array.isArray(earlierMotionPrompts) ? earlierMotionPrompts : []) {
    const normalizedEarlier = String(earlier ?? "").toLocaleLowerCase("en-CA").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (normalizedEarlier && normalizedPrompt === normalizedEarlier) {
      throw new Error("motion prompt repeats an earlier cut instead of following this cut's action");
    }
  }
  return prompt;
}

export function buildLtxScenePrompt({ cut = {}, sceneDescription = "", motionDescription = "", identityLocks = [], wardrobe = "", includeSingingCue = false, yinianaVisible = true } = {}) {
  const identityText = (yinianaVisible ? Array.isArray(identityLocks) ? identityLocks : [] : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const wardrobeText = yinianaVisible ? String(wardrobe ?? "").replace(/\s+/g, " ").trim() : "";
  const lyric = String(cut?.text ?? cut?.obText ?? "").replace(/\s+/g, " ").trim();
  const sceneText = String(sceneDescription ?? "")
    .split(/(?<=[.!?])\s+/u)
    .map(sentence => sentence.trim())
    .filter(sentence => !includeSingingCue || !/\b(?:mouth|lips|teeth|smile|smiling|grin|grinning|laugh|laughing|expression)\b/iu.test(sentence))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const motionText = String(motionDescription ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const identityCue = yinianaVisible
    ? identityText ? `Preserve her face, facial proportions, age, skin tone, hairstyle and accessories: ${identityText}.` : "Preserve her face, appearance, and identity from the supplied first frame."
    : "";
  return [
    "Create one cinematic photorealistic music-video shot matching the supplied first frame's exact cast, wardrobe, lighting, and location. Keep each person present only once; never clone Yiniana or transfer her identity cues to another person.",
    lyric ? `Show the meaning of this lyric moment through the accepted visual action: ${lyric}.` : "Continue the music-video moment shown in the supplied first frame.",
    motionText
      ? `Animate this image-specific action sequence: ${motionText}`
      : (sceneText ? `Continue the planned scene: ${sceneText}` : "Continue the visual moment shown in the supplied first frame."),
    ...(includeSingingCue ? ["The woman opens her mouth and sings in sync with the supplied song audio."] : []),
    ...(yinianaVisible ? [] : ["Yiniana is absent from this shot; do not introduce her or a visual echo."]),
    identityCue,
    wardrobeText ? `Keep her established wardrobe stable: ${wardrobeText}.` : "Keep her established wardrobe stable.",
    "Keep this as one continuous shot with coherent natural body motion. Do not add dialogue, titles, or lyrics as visible text."
  ].join(" ");
}

function graphNode(graph, id, expectedType = "") {
  const node = graph[String(id)];
  if (!node) throw new Error(`image edit workflow is missing node ${id}`);
  if (expectedType && node.class_type !== expectedType) {
    throw new Error(`image edit workflow node ${id} must be ${expectedType}, found ${node.class_type || "unknown"}`);
  }
  return node;
}

function findAncestorNode(graph, nodeId, classType, visited = new Set()) {
  const id = String(nodeId ?? "");
  if (!id || visited.has(id)) return "";
  visited.add(id);
  const node = graph[id];
  if (!node) return "";
  if (node.class_type === classType) return id;
  for (const value of Object.values(node.inputs ?? {})) {
    if (!Array.isArray(value) || value.length < 2 || typeof value[0] !== "string") continue;
    const found = findAncestorNode(graph, value[0], classType, visited);
    if (found) return found;
  }
  return "";
}

function nextGraphId(graph) {
  return String(Math.max(0, ...Object.keys(graph).map(value => Number(value)).filter(Number.isFinite)) + 1);
}

export function buildQwenImageEditPromptGraph(workflowPrompt, {
  imageName,
  identityImageName = "",
  prompt,
  negativePrompt = "",
  filenamePrefix,
  seed = 1,
  steps = 20,
  cfg = 4,
  loraStrength = 1,
  sampler = "euler",
  scheduler = "simple",
  modelFile = "qwen_image_edit_2511_int8_convrot.safetensors",
  clipFile = "qwen_2.5_vl_7b_fp8_scaled.safetensors",
  vaeFile = "qwen_image_vae.safetensors"
} = {}) {
  if (!String(imageName ?? "").trim()) throw new Error("Qwen image edit requires an uploaded source image");
  if (!String(prompt ?? "").trim()) throw new Error("Qwen image edit requires an edit prompt");
  if (!String(filenamePrefix ?? "").trim()) throw new Error("Qwen image edit requires an output prefix");
  for (const [name, value] of Object.entries({ steps, cfg })) {
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) throw new Error(`Qwen image edit ${name} must be positive`);
  }
  if (!Number.isFinite(Number(loraStrength)) || Number(loraStrength) < 0) {
    throw new Error("Qwen image edit LoRA strength must be zero or positive");
  }

  const graph = structuredClone(workflowPrompt ?? {});
  if (!Object.keys(graph).length) throw new Error("Qwen image edit workflow prompt graph is empty");
  const samplerId = Object.keys(graph).find(id => graph[id]?.class_type === "KSampler");
  const scaleId = Object.keys(graph).find(id => graph[id]?.class_type === "FluxKontextImageScale");
  const decodeId = Object.keys(graph).find(id => graph[id]?.class_type === "VAEDecode");
  const loadModelId = Object.keys(graph).find(id => graph[id]?.class_type === "UNETLoader");
  const loadClipId = Object.keys(graph).find(id => graph[id]?.class_type === "CLIPLoader");
  const loadVaeId = Object.keys(graph).find(id => graph[id]?.class_type === "VAELoader");
  if (!samplerId || !scaleId || !decodeId || !loadModelId || !loadClipId || !loadVaeId) {
    throw new Error("Qwen image edit workflow is missing a required loader, scale, sampler, or decoder node");
  }

  const samplerNode = graphNode(graph, samplerId, "KSampler");
  const positiveId = findAncestorNode(graph, samplerNode.inputs?.positive?.[0], "TextEncodeQwenImageEditPlus");
  const negativeId = findAncestorNode(graph, samplerNode.inputs?.negative?.[0], "TextEncodeQwenImageEditPlus");
  if (!positiveId || !negativeId) throw new Error("Qwen image edit workflow could not resolve positive and negative prompt nodes");
  const positiveNode = graphNode(graph, positiveId, "TextEncodeQwenImageEditPlus");
  const negativeNode = graphNode(graph, negativeId, "TextEncodeQwenImageEditPlus");
  positiveNode.inputs.prompt = String(prompt);
  negativeNode.inputs.prompt = String(negativePrompt ?? "");

  const imageNodeId = nextGraphId(graph);
  graph[imageNodeId] = { class_type: "LoadImage", inputs: { image: String(imageName) } };
  graphNode(graph, scaleId, "FluxKontextImageScale").inputs.image = [imageNodeId, 0];
  if (String(identityImageName ?? "").trim()) {
    const identityNodeId = nextGraphId(graph);
    graph[identityNodeId] = { class_type: "LoadImage", inputs: { image: String(identityImageName) } };
    positiveNode.inputs.image2 = [identityNodeId, 0];
    negativeNode.inputs.image2 = [identityNodeId, 0];
  }
  graphNode(graph, loadModelId, "UNETLoader").inputs.unet_name = String(modelFile);
  graphNode(graph, loadClipId, "CLIPLoader").inputs.clip_name = String(clipFile);
  graphNode(graph, loadVaeId, "VAELoader").inputs.vae_name = String(vaeFile);
  for (const [loraId, loraNode] of Object.entries(graph)) {
    if (loraNode?.class_type !== "LoraLoaderModelOnly") continue;
    if (Number(loraStrength) > 0) {
      loraNode.inputs.strength_model = Number(loraStrength);
      continue;
    }
    const modelInput = loraNode.inputs?.model;
    if (!Array.isArray(modelInput) || modelInput.length < 2 || typeof modelInput[0] !== "string") {
      throw new Error(`Qwen image edit LoRA node ${loraId} is missing its upstream model`);
    }
    for (const node of Object.values(graph)) {
      if (node === loraNode) continue;
      for (const [name, value] of Object.entries(node?.inputs ?? {})) {
        if (Array.isArray(value) && value.length >= 2 && value[0] === loraId) {
          node.inputs[name] = [...modelInput];
        }
      }
    }
    delete graph[loraId];
  }
  samplerNode.inputs.seed = Math.max(0, Math.floor(Number(seed)));
  samplerNode.inputs.steps = Math.floor(Number(steps));
  samplerNode.inputs.cfg = Number(cfg);
  samplerNode.inputs.sampler_name = String(sampler);
  samplerNode.inputs.scheduler = String(scheduler);
  samplerNode.inputs.denoise = 1;

  const saveNodes = Object.entries(graph).filter(([, node]) => ["SaveImage", "SaveImageAdvanced"].includes(node?.class_type));
  if (saveNodes.length) {
    for (const [, node] of saveNodes) node.inputs.filename_prefix = String(filenamePrefix);
  } else {
    const saveId = nextGraphId(graph);
    graph[saveId] = {
      class_type: "SaveImage",
      inputs: { images: [decodeId, 0], filename_prefix: String(filenamePrefix) }
    };
  }
  return graph;
}

export function buildFlux2KleinImageEditPromptGraph(workflowPrompt, {
  characterImageName,
  sceneReferenceImageName,
  prompt,
  filenamePrefix,
  seed = 1,
  steps = 4,
  cfg = 1,
  sampler = "euler",
  modelFile = "flux-2-klein-4b-fp8.safetensors",
  clipFile = "qwen_3_4b.safetensors",
  vaeFile = "flux2-vae.safetensors"
} = {}) {
  if (!String(characterImageName ?? "").trim()) throw new Error("Flux 2 Klein image edit requires an uploaded character identity image");
  if (!String(sceneReferenceImageName ?? "").trim()) throw new Error("Flux 2 Klein image edit requires an uploaded scene reference image");
  if (!String(prompt ?? "").trim()) throw new Error("Flux 2 Klein image edit requires an edit prompt");
  if (!String(filenamePrefix ?? "").trim()) throw new Error("Flux 2 Klein image edit requires an output prefix");
  for (const [name, value] of Object.entries({ steps, cfg })) {
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) throw new Error(`Flux 2 Klein image edit ${name} must be positive`);
  }

  const graph = structuredClone(workflowPrompt ?? {});
  if (!Object.keys(graph).length) throw new Error("Flux 2 Klein image edit workflow prompt graph is empty");
  const byType = classType => Object.entries(graph).find(([, node]) => node?.class_type === classType)?.[0] ?? "";
  const modelId = byType("UNETLoader");
  const clipId = byType("CLIPLoader");
  const vaeId = byType("VAELoader");
  const textNode = Object.values(graph).find(node =>
    node?.class_type === "CLIPTextEncode" && Object.prototype.hasOwnProperty.call(node.inputs ?? {}, "text")
  );
  const noiseId = byType("RandomNoise");
  const schedulerId = byType("Flux2Scheduler");
  const guiderId = byType("CFGGuider");
  const samplerId = byType("KSamplerSelect");
  const images = Object.entries(graph).filter(([, node]) => node?.class_type === "LoadImage");
  const savers = Object.entries(graph).filter(([, node]) => ["SaveImage", "SaveImageAdvanced"].includes(node?.class_type));
  if (!modelId || !clipId || !vaeId || !textNode || !noiseId || !schedulerId || !guiderId || !samplerId || images.length < 2 || !savers.length) {
    throw new Error("Flux 2 Klein image edit workflow is missing its image references, prompt, loader, sampler, or saver nodes");
  }

  graph[modelId].inputs.unet_name = String(modelFile);
  graph[clipId].inputs.clip_name = String(clipFile);
  graph[vaeId].inputs.vae_name = String(vaeFile);
  textNode.inputs.text = String(prompt);
  graph[noiseId].inputs.noise_seed = Math.max(0, Math.floor(Number(seed)));
  graph[schedulerId].inputs.steps = Math.floor(Number(steps));
  graph[guiderId].inputs.cfg = Number(cfg);
  graph[samplerId].inputs.sampler_name = String(sampler);
  graph[images[0][0]].inputs.image = String(characterImageName);
  graph[images[1][0]].inputs.image = String(sceneReferenceImageName);
  for (const [, saver] of savers) saver.inputs.filename_prefix = String(filenamePrefix);
  return graph;
}

export function buildFibo2EditPrompt({
  sceneDescription = "",
  identityLocks = [],
  wardrobe = "",
  imageStyle = "",
  supportingCharacterDesigns = [],
  yinianaVisible = true,
  hasIdentityReference = true
} = {}) {
  return buildPhotorealFibo2EditPrompt({ sceneDescription, identityLocks, wardrobe, imageStyle, supportingCharacterDesigns, yinianaVisible, hasIdentityReference });
}

export function buildPhotorealFibo2EditPrompt({
  sceneDescription = "",
  identityLocks = [],
  wardrobe = "",
  imageStyle = "",
  supportingCharacterDesigns = [],
  yinianaVisible = true,
  hasIdentityReference = true
} = {}) {
  const scene = String(sceneDescription ?? "").replace(/\s+/gu, " ").trim();
  if (!scene) throw new Error("FIBO 2 edit requires a story scene description");
  const identity = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const costume = String(wardrobe ?? "").replace(/\s+/gu, " ").trim();
  const style = String(imageStyle ?? "").replace(/\s+/gu, " ").trim();
  const cast = (Array.isArray(supportingCharacterDesigns) ? supportingCharacterDesigns : [])
    .map(person => `${String(person?.role ?? "").trim()}: ${String(person?.design ?? "").trim()}`)
    .filter(value => value !== ":");
  const objects = [];
  if (yinianaVisible) objects.push({
    description: [
      "Yiniana, the same adult woman shown in <image_2>",
      identity || "long black hair with a neon-green streak, indigo-blue eye-shaped hair clip, black headset microphone",
      costume ? `wearing ${costume}` : "wearing her established white pearlescent outfit"
    ].join("; "),
    location: "Place her according to the action and staging in the scene description.",
    relative_size: "A clearly readable figure in a wide cinematic frame."
  });
  for (const design of cast) {
    objects.push({
      description: `${design}; this named person is not Yiniana and must keep only their own described appearance. Never copy Yiniana's face, long black hair, neon-green streak, indigo-blue eye clip, black headset, or white gown onto this person.`,
      location: "Place this supporting character only where the described action requires.",
      relative_size: "One distinct supporting figure, clearly different from Yiniana and shown only once."
    });
  }
  const identityReference = yinianaVisible && hasIdentityReference
    ? " <image_2> is identity guidance exclusively for the single named character Yiniana; it is not a person in this scene and must not be rendered as an extra portrait or figure."
    : "";
  const identityGuard = yinianaVisible
    ? " Preserve Yiniana's exact recognizable face and signature identity cues. Do not transfer them to another person."
    : " Yiniana is absent from this scene; do not show her, her portrait, her reflection, or a visual echo.";
  const expectedPeople = objects.length;
  return JSON.stringify({
    edit_instruction: `Create one cinematic photorealistic 16:9 music-video still from this scene: ${scene} Use <image_1> as the blank scene canvas.${identityReference}${identityGuard} Show exactly ${expectedPeople} distinct people total, one instance of each listed role. This is one continuous moment, not a collage or sequence. Do not add background people, duplicates, clones, or visual echoes. Draw each supporting person only from that person's own object description. Show the named action clearly through staging and body language. Include no letters, signs, captions, logos, or watermarks.`,
    short_description: [style, scene].filter(Boolean).join(" "),
    objects,
    background_setting: scene,
    lighting: {
      conditions: "Photographic practical light appropriate to the described setting.",
      direction: "Motivated natural or practical lighting with believable falloff.",
      shadows: "Physically plausible shadows that preserve faces, hands, and the scene action."
    },
    aesthetics: {
      composition: "A single continuous 16:9 photorealistic scene following the specified shot size, camera angle, staging, and action; no collage, split frame, or duplicated figure.",
      color_scheme: "Cinematic natural color with distinct, believable materials and skin tones; reserve Yiniana's neon-green accent for her hair streak and her white pearlescent costume only for her.",
      mood_atmosphere: "Emotion communicated through human choices, posture, spacing, light, and the visible consequence of the action."
    }
  });
}

export function buildFibo2EditPromptGraph(workflowPrompt, {
  sceneImageName,
  identityImageName,
  prompt,
  filenamePrefix,
  seed = 1,
  steps = 4,
  cfg = 1,
  sampler = "euler",
  scheduler = "simple",
  width = 1280,
  height = 720,
  modelFile = "fibo2_edit_turbo_int8_convrot.safetensors",
  clipFile = "qwen3vl_4b_int8_convrot.safetensors",
  vaeFile = "flux2-vae.safetensors"
} = {}) {
  for (const [name, value] of Object.entries({ sceneImageName, prompt, filenamePrefix })) {
    if (!String(value ?? "").trim()) throw new Error(`FIBO 2 edit requires ${name}`);
  }
  for (const [name, value] of Object.entries({ steps, cfg, width, height })) {
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) throw new Error(`FIBO 2 edit ${name} must be positive`);
  }

  const graph = structuredClone(workflowPrompt ?? {});
  if (!Object.keys(graph).length) throw new Error("FIBO 2 edit workflow prompt graph is empty");
  const fiboId = Object.keys(graph).find(id => graph[id]?.class_type === "TextEncodeFibo2");
  const samplerId = Object.keys(graph).find(id => graph[id]?.class_type === "KSampler");
  const modelId = Object.keys(graph).find(id => graph[id]?.class_type === "UNETLoader");
  const fiboNode = fiboId ? graphNode(graph, fiboId, "TextEncodeFibo2") : null;
  const clipId = fiboNode ? findAncestorNode(graph, fiboNode.inputs?.clip?.[0], "CLIPLoader") : "";
  const vaeId = fiboNode ? findAncestorNode(graph, fiboNode.inputs?.vae?.[0], "VAELoader") : "";
  const firstImageLink = fiboNode?.inputs?.["images.image_1"];
  const sceneImageId = Array.isArray(firstImageLink) ? String(firstImageLink[0]) : "";
  const saveNodes = Object.entries(graph).filter(([, node]) => ["SaveImage", "SaveImageAdvanced"].includes(node?.class_type));
  if (!fiboId || !samplerId || !modelId || !clipId || !vaeId || !sceneImageId || !saveNodes.length) {
    throw new Error("FIBO 2 edit workflow is missing its references, encoder, loaders, sampler, or saver");
  }

  graph[sceneImageId].inputs.image = String(sceneImageName);
  if (String(identityImageName ?? "").trim()) {
    const identityNodeId = nextGraphId(graph);
    graph[identityNodeId] = { class_type: "LoadImage", inputs: { image: String(identityImageName) } };
    fiboNode.inputs["images.image_2"] = [identityNodeId, 0];
  } else {
    delete fiboNode.inputs["images.image_2"];
  }
  fiboNode.inputs.prompt = String(prompt);
  fiboNode.inputs.negative_prompt = "";
  fiboNode.inputs.width = Math.floor(Number(width) / 16) * 16;
  fiboNode.inputs.height = Math.floor(Number(height) / 16) * 16;
  fiboNode.inputs.batch_size = 1;
  graph[modelId].inputs.unet_name = String(modelFile);
  graph[clipId].inputs.clip_name = String(clipFile);
  graph[vaeId].inputs.vae_name = String(vaeFile);
  const samplerNode = graphNode(graph, samplerId, "KSampler");
  samplerNode.inputs.seed = Math.max(0, Math.floor(Number(seed)));
  samplerNode.inputs.steps = Math.floor(Number(steps));
  samplerNode.inputs.cfg = Number(cfg);
  samplerNode.inputs.sampler_name = String(sampler);
  samplerNode.inputs.scheduler = String(scheduler);
  samplerNode.inputs.denoise = 1;
  for (const [, saver] of saveNodes) saver.inputs.filename_prefix = String(filenamePrefix);

  const required = new Set();
  const retainDependencies = id => {
    const key = String(id);
    if (!graph[key] || required.has(key)) return;
    required.add(key);
    for (const value of Object.values(graph[key].inputs ?? {})) {
      if (Array.isArray(value) && typeof value[0] === "string" && graph[value[0]]) {
        retainDependencies(value[0]);
      }
    }
  };
  for (const [id, node] of Object.entries(graph)) {
    if (["SaveImage", "SaveImageAdvanced"].includes(node?.class_type)) retainDependencies(id);
  }
  for (const id of Object.keys(graph)) {
    if (!required.has(id)) delete graph[id];
  }
  if (!Object.keys(graph).some(id => graph[id]?.class_type === "SaveImage" || graph[id]?.class_type === "SaveImageAdvanced")) {
    throw new Error("FIBO 2 edit workflow has no connected image saver after removing unused template nodes");
  }
  return graph;
}

const COMFY_WIDGET_FIELDS = {
  UNETLoader: ["unet_name", "weight_dtype"],
  VAELoader: ["vae_name"],
  CLIPLoader: ["clip_name", "type", "device"],
  LatentUpscaleModelLoader: ["model_name"],
  ResolutionSelector: ["aspect_ratio", "megapixels", "multiple"],
  PrimitiveInt: ["value", "control_after_generate"],
  PrimitiveFloat: ["value"],
  PrimitiveBoolean: ["value"],
  ComfyMathExpression: ["expression"],
  ManualSigmas: ["sigmas"],
  SolidMask: ["value", "width", "height"],
  LTXVPreprocess: ["img_compression"],
  LTXVImgToVideoInplace: ["strength", "bypass"],
  EmptyLTXVLatentVideo: ["width", "height", "length", "batch_size"],
  VAEDecodeTiled: ["tile_size", "overlap", "temporal_size", "temporal_overlap"],
  LTXVDualCFGGuider: ["video_cfg", "audio_cfg"]
};

export function restoreComfyWidgetInputs(promptGraph, workflow) {
  const graph = structuredClone(promptGraph ?? {});
  for (const source of Array.isArray(workflow?.nodes) ? workflow.nodes : []) {
    const id = String(source?.id ?? "");
    const target = graph[id];
    const fields = COMFY_WIDGET_FIELDS[String(source?.type ?? "")];
    const values = Array.isArray(source?.widgets_values) ? source.widgets_values : [];
    if (!target || values.length === 0) continue;
    if (source.type === "ResizeImageMaskNode") {
      const named = source.widgets_values_named && typeof source.widgets_values_named === "object"
        ? source.widgets_values_named
        : {};
      const resizeType = String(named.resize_type ?? values[0] ?? "");
      target.inputs.resize_type = resizeType;
      const dynamicFields = Object.keys(named).filter(name => name.startsWith("resize_type."));
      for (const name of dynamicFields) target.inputs[name] = named[name];
      if (!dynamicFields.length && values.length >= 2) {
        const fieldByType = {
          "scale dimensions": ["resize_type.width", "resize_type.height", "resize_type.crop"],
          "scale by multiplier": ["resize_type.multiplier"],
          "scale longer dimension": ["resize_type.longer_size"],
          "scale shorter dimension": ["resize_type.shorter_size"],
          "scale width": ["resize_type.width"],
          "scale height": ["resize_type.height"],
          "scale total pixels": ["resize_type.megapixels"],
          "match size": ["resize_type.match", "resize_type.crop"],
          "scale to multiple": ["resize_type.multiple"]
        };
        for (const [index, field] of (fieldByType[resizeType] ?? []).entries()) {
          if (values[index + 1] !== undefined) target.inputs[field] = values[index + 1];
        }
      }
      const scaleMethod = named.scale_method ?? values[2];
      if (scaleMethod !== undefined) target.inputs.scale_method = scaleMethod;
      continue;
    }
    if (!fields) continue;
    for (let index = 0; index < fields.length && index < values.length; index += 1) {
      const field = fields[index];
      if (target.inputs[field] === undefined) target.inputs[field] = values[index];
    }
  }
  return graph;
}

export function compileComfySetGetNodes(promptGraph, workflow) {
  const graph = structuredClone(promptGraph ?? {});
  const variables = new Map();
  const getters = [];
  const variableNodeIds = new Set();
  for (const node of Array.isArray(workflow?.nodes) ? workflow.nodes : []) {
    const type = String(node?.type ?? "");
    if (type !== "SetNode" && type !== "GetNode") continue;
    const id = String(node?.id ?? "");
    const name = String(node?.widgets_values?.[0] ?? "").trim();
    if (!id || !name || !graph[id]) throw new Error(`ComfyUI ${type} node is missing its id, name, or API graph entry`);
    variableNodeIds.add(id);
    if (type === "GetNode") {
      getters.push({ id, name });
      continue;
    }
    if (variables.has(name)) throw new Error(`ComfyUI variable ${name} has more than one SetNode`);
    const sources = Object.values(graph[id].inputs ?? {}).filter(value => Array.isArray(value) && value.length >= 2);
    if (sources.length !== 1) throw new Error(`ComfyUI variable ${name} must have exactly one linked SetNode input`);
    variables.set(name, [String(sources[0][0]), Number(sources[0][1])]);
  }

  const getterSources = new Map();
  for (const getter of getters) {
    const source = variables.get(getter.name);
    if (!source) throw new Error(`ComfyUI GetNode ${getter.id} refers to variable ${getter.name} without a SetNode`);
    getterSources.set(getter.id, source);
  }
  for (const [id, node] of Object.entries(graph)) {
    if (variableNodeIds.has(id)) continue;
    for (const [name, value] of Object.entries(node?.inputs ?? {})) {
      if (!Array.isArray(value) || value.length < 2) continue;
      const source = getterSources.get(String(value[0]));
      if (source) node.inputs[name] = [...source];
    }
  }
  for (const id of variableNodeIds) delete graph[id];
  return graph;
}

export function buildLtxScenePromptGraph(workflowPrompt, {
  nodeIds = {},
  audioName,
  latentAudioName = "",
  imageName,
  startTimeSeconds,
  durationSeconds,
  positivePrompt,
  negativePrompt,
  filenamePrefix
} = {}) {
  const graph = structuredClone(workflowPrompt ?? {});
  const resolve = (key, fallback) => String(nodeIds[key] ?? fallback);
  const audioId = resolve("audio", "460");
  const audioEncodeId = resolve("audioVaeEncode", "465");
  const imageId = resolve("image", "452");
  const positiveId = resolve("positivePrompt", "411");
  const negativeId = resolve("negativePrompt", "419");
  const saveId = resolve("saveVideo", "453");
  for (const id of [audioId, imageId, positiveId, negativeId, saveId]) {
    if (!graph[id]) throw new Error(`LTX workflow is missing configured node ${id}`);
  }
  const start = Number(startTimeSeconds);
  const duration = Number(durationSeconds);
  if (!String(audioName ?? "").trim() || !String(imageName ?? "").trim()) throw new Error("LTX scene requires uploaded audio and first-frame images");
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(duration) || duration <= 0) throw new Error("LTX scene has invalid audio bounds");
  if (!String(positivePrompt ?? "").trim() || !String(filenamePrefix ?? "").trim()) throw new Error("LTX scene requires a prompt and output prefix");

  graph[audioId].inputs = { audio: String(audioName), start_time: start, duration };
  if (String(latentAudioName ?? "").trim()) {
    const audioEncoder = graphNode(graph, audioEncodeId, "LTXVAudioVAEEncode");
    const silentAudioId = nextGraphId(graph);
    graph[silentAudioId] = {
      class_type: "VHS_LoadAudioUpload",
      inputs: { audio: String(latentAudioName), start_time: 0, duration }
    };
    audioEncoder.inputs.audio = [silentAudioId, 0];
  }
  graph[imageId].inputs.image = String(imageName);
  graph[imageId].inputs.upload = "image";
  graph[positiveId].inputs.text = String(positivePrompt);
  graph[negativeId].inputs.text = String(negativePrompt ?? "");
  graph[saveId].inputs.filename_prefix = String(filenamePrefix);
  graph[saveId].inputs.format = "mp4";
  graph[saveId].inputs.codec = { codec: "h264" };
  return graph;
}

export function resolveVideoNegativePrompt(profile = {}) {
  return String(profile?.video?.negativePrompt ?? profile?.negativePrompt ?? "").trim();
}

export async function missingModelFiles(modelRoot, required = {}) {
  const missing = [];
  for (const [folder, names] of Object.entries(required)) {
    for (const name of Array.isArray(names) ? names : [names]) {
      if (!name) continue;
      try {
        const info = await fs.stat(path.join(modelRoot, folder, String(name)));
        if (!info.isFile() || info.size <= 0) missing.push(`${folder}/${name}`);
      } catch {
        missing.push(`${folder}/${name}`);
      }
    }
  }
  return missing;
}

export function collectComfyMedia(result, mediaKind = "images") {
  const found = [];
  const seen = new Set();
  const visit = value => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }
    const entries = mediaKind === "videos"
      ? [
        ...(Array.isArray(value.videos) ? value.videos : []),
        ...(Array.isArray(value.images) ? value.images.filter(entry =>
          String(entry?.metadata?.kind ?? "").toLowerCase() === "video" || /\.(?:mp4|webm|mov|mkv)$/iu.test(String(entry?.filename ?? ""))
        ) : [])
      ]
      : Array.isArray(value[mediaKind]) ? value[mediaKind] : [];
    for (const entry of entries) {
      const filename = String(entry?.filename ?? "").trim();
      if (!filename) continue;
      const key = `${filename}\u0000${entry?.subfolder ?? ""}\u0000${entry?.type ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ filename, subfolder: String(entry?.subfolder ?? ""), type: String(entry?.type ?? "output") });
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === mediaKind) continue;
      visit(child);
    }
  };
  visit(result);
  return found;
}
