function normalizeWords(value) {
  return String(value ?? "")
    .toLocaleLowerCase("en-CA")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
}

function slugify(value) {
  return String(value ?? "")
    .toLocaleLowerCase("en-CA")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
}

function wordCount(value) {
  return String(value ?? "").trim().split(/\s+/u).filter(Boolean).length;
}

function storyRecipientKeys(value) {
  const text = normalizeWords(value);
  const kinds = [
    ["child", /\b(?:child|kid|boy|girl)\b/u],
    ["mother", /\bmother\b/u],
    ["resident", /\bresident\b/u],
    ["elder", /\b(?:elder|elderly|senior)\b/u],
    ["shopper", /\bshopper\b/u],
    ["woman", /\bwoman\b/u],
    ["man", /\bman\b/u],
    ["family", /\bfamily\b/u],
    ["neighbor", /\bneighbor\b/u],
    ["newcomer", /\b(?:newcomer|stranger|visitor|guest|new person|another person)\b/u]
  ];
  return new Set(kinds.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind));
}

function namedCastRole(plan, rolePattern) {
  return (Array.isArray(plan?.cast) ? plan.cast : [])
    .find(item => rolePattern.test(`${item?.role ?? ""} ${item?.design ?? ""}`)) ?? null;
}

function supportingCastMember(plan) {
  const cast = Array.isArray(plan?.cast) ? plan.cast : [];
  const lead = cast.find(item => normalizeWords(item?.role).includes("yiniana")) ?? cast[0];
  const newcomer = namedCastRole(plan, /\b(?:newcomer|visitor|guest|stranger)\b/iu);
  return cast.find(item => item !== lead && item !== newcomer) ?? null;
}

function castFirstName(person) {
  const role = String(person?.role ?? "").trim();
  const generic = new Set(["friend", "guarded", "guest", "lead", "neighbor", "newcomer", "person", "protagonist", "stranger", "supporting", "visitor"]);
  const first = role.match(/^([\p{Lu}][\p{L}'’-]+)\b/u)?.[1] ?? "";
  return first && !generic.has(normalizeWords(first)) ? normalizeWords(first) : "";
}

function textNamesPerson(value, firstName) {
  const name = normalizeWords(firstName);
  return Boolean(name && normalizeWords(value).split(" ").includes(name));
}

const STORY_SETTING_OPTIONS = Object.freeze([
  "apartment lobby", "apartment stairwell", "residential sidewalk", "street crossing",
  "bus shelter", "small grocery store", "corner shop", "public library",
  "community center", "shared kitchen", "community garden", "city park",
  "playground", "neighborhood porch", "apartment courtyard", "footbridge",
  "waterfront path", "community hall", "laundromat", "small cafe",
  "clinic waiting room", "market square", "school courtyard", "rooftop terrace",
  "garden path", "train platform"
]);

const STORY_COMPOSITION_OPTIONS = Object.freeze([
  "wide establishing shot", "medium two-shot", "over-the-shoulder shot", "side tracking shot",
  "low-angle wide shot", "high-angle wide shot", "profile two-shot", "close prop detail",
  "rear follow shot", "foreground-obstructed wide shot", "medium close two-shot",
  "top-down detail shot", "eye-level wide shot", "long shot through doorway",
  "waist-up side view", "low tracking shot", "high oblique two-shot"
]);

const STORY_STAGING_OPTIONS = Object.freeze([
  "Yiniana left foreground, supporting person right midground",
  "Yiniana right foreground, supporting person left midground",
  "Yiniana foreground, supporting person deep background",
  "Yiniana background, supporting person foreground",
  "Yiniana and supporting person in profile across a small gap",
  "Yiniana and supporting person side by side facing the same direction",
  "Yiniana seen from behind, supporting person facing camera",
  "Supporting person seen from behind, Yiniana facing camera",
  "Yiniana near frame edge, supporting person centered",
  "Both people small within a wide environment"
]);

const COMPASSION_ACTION = /\b(?:help(?:s|ed|ing)?|assist(?:s|ed|ing)?|offer(?:s|ed|ing)?|welcom(?:e|es|ed|ing)|invit(?:e|es|ed|ing)|listen(?:s|ed|ing)?|comfort(?:s|ed|ing)?|protect(?:s|ed|ing)?|guid(?:e|es|ed|ing)|lead(?:s|ed|ing)?|greet(?:s|ed|ing)?|pick(?:s|ed|ing)? up|repair(?:s|ed|ing)?|give(?:s|n|ing)?|take(?:s|n|ing)?|reach(?:es|ed|ing)? out|car(?:ry|ries|ried|rying)|bring(?:s|ing)?|lift(?:s|ed|ing)?|place(?:s|d|ing)?)\b/iu;
const PRACTICAL_HELP_ACTION = /\b(?:carry|carries|carried|carrying|lift|lifts|lifted|lifting|steady|steadies|steadied|steadying|catch|catches|caught|catching|hold|holds|held|holding|pick(?:s|ed|ing)? up|gather(?:s|ed|ing)?|hand(?:s|ed|ing)?|extend(?:s|ed|ing)?|push(?:es|ed|ing)?|pull(?:s|ed|ing)?|repair(?:s|ed|ing)?|fix(?:es|ed|ing)?|open(?:s|ed|ing)?|walk(?:s|ed|ing)? with)\b/iu;

function personPerformsPracticalHelp(value, firstName) {
  const name = String(firstName ?? "").trim().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  if (!name) return false;
  const actorAction = new RegExp(`\\b${name}\\b(?:\\s+[\\p{L}\\p{N}'’-]+){0,5}\\s+${PRACTICAL_HELP_ACTION.source}`, "iu");
  const takeTarget = new RegExp(`\\b${name}\\b(?:\\s+[\\p{L}\\p{N}'’-]+){0,5}\\s+\\b(?:take|takes|took|taking)\\b(?:\\s+[\\p{L}\\p{N}'’-]+){0,4}\\s+\\b(?:bag|bicycle|bike|wheel|groceries|box|boxes|cart|door|crate|suitcase|backpack|duffel|umbrella)\\b`, "iu");
  return String(value ?? "").split(/(?<=[.!?;])\s+|[\n;]/u).some(sentence => actorAction.test(sentence) || takeTarget.test(sentence));
}
const COMPASSION_RECIPIENT = /\b(?:newcomer|stranger|neighbor|another person|someone|others?|new (?:resident|neighbor|woman|man|person|mother|family)|young (?:woman|mother)|elder(?:ly)?(?: resident)?|resident|mother|child|kid|boy|girl|guest|visitor|lost person)\b/iu;

export function parseLyricSections(text = "") {
  const sections = [];
  const occurrences = new Map();
  let current = null;
  for (const rawLine of String(text ?? "").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) continue;
    const header = line.match(/^\[([^\]]+)\]$/u);
    if (header) {
      const name = header[1].trim();
      const normalized = slugify(name) || "section";
      const occurrence = (occurrences.get(normalized) ?? 0) + 1;
      occurrences.set(normalized, occurrence);
      current = {
        id: `${normalized}-${occurrence}`,
        name,
        occurrence,
        displayName: occurrence > 1 ? `${name} ${occurrence}` : name,
        lines: []
      };
      sections.push(current);
      continue;
    }
    if (!current) throw new Error(`lyric line appears before a section heading: ${line}`);
    current.lines.push(line);
  }
  if (!sections.length || sections.some(section => !section.lines.length)) {
    throw new Error("lyric sheet must contain named sections with at least one line each");
  }
  return sections;
}

export function assignStorySectionsToCuts(timeline = [], sections = []) {
  if (!Array.isArray(timeline) || !timeline.length) throw new Error("story section mapping requires lyric cuts");
  const lyricLines = sections.flatMap(section => section.lines.map(lyric => ({
    sectionId: section.id,
    sectionName: section.displayName,
    lyric,
    normalized: normalizeWords(lyric)
  })));
  if (!lyricLines.length) throw new Error("story section mapping requires lyric lines");

  let cursor = 0;
  return timeline.map((cut, index) => {
    const cutText = String(cut?.text ?? cut?.obText ?? "").trim();
    const normalizedCut = normalizeWords(cutText);
    if (!normalizedCut) throw new Error(`story section mapping has an empty lyric cut at index ${index + 1}`);
    const cutLead = normalizedCut.split(" ").slice(0, 5).join(" ");
    let match = -1;
    for (let candidate = cursor; candidate < lyricLines.length; candidate += 1) {
      const lyric = lyricLines[candidate].normalized;
      if (normalizedCut.startsWith(lyric) || lyric.startsWith(cutLead)) {
        match = candidate;
        break;
      }
    }
    if (match < 0) match = Math.min(index, lyricLines.length - 1);
    cursor = match + 1;
    const source = lyricLines[match];
    return {
      ...cut,
      text: cutText,
      sectionId: source.sectionId,
      sectionName: source.sectionName,
      storyLineIndex: match + 1
    };
  });
}

export function buildNarrativeStoryPrompts({ character = "Yiniana", style = "", identityLocks = [], sectionIds = [], cutIndexes = [], interpretation = "", forbiddenVisuals = [] } = {}) {
  const locks = (Array.isArray(identityLocks) ? identityLocks : [])
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .join("; ");
  const visualStyle = String(style ?? "").trim();
  const identity = locks || "the stable illustrated design of the lead character";
  const styleText = visualStyle || "a simple hand-drawn 2D storybook cartoon with clear shapes and gentle color";
  const storyInterpretation = String(interpretation ?? "").trim();
  const forbiddenList = (Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []).map(value => String(value ?? "").trim()).filter(Boolean);
  const forbiddenInstruction = forbiddenList.length
    ? `The profile forbids these literal visuals: ${JSON.stringify(forbiddenList)}. Do not use them in motifs, character design, section visuals, or beat actions; explain their meaning through realistic human behavior instead.`
    : "Do not use literal supernatural imagery or physical effects to depict emotions.";
  const ids = [...new Set((Array.isArray(sectionIds) ? sectionIds : []).map(value => String(value ?? "").trim()).filter(Boolean))];
  const finalChorusId = ids.filter(value => /chorus/iu.test(value)).at(-1) ?? "the final chorus";
  const indexes = (Array.isArray(cutIndexes) ? cutIndexes : []).map(Number).filter(Number.isFinite);
  const sectionContract = ids.length
    ? `There are exactly ${ids.length} unique song sections. The sections array must have exactly ${ids.length} objects in this order: ${JSON.stringify(ids)}. Never repeat a section object.`
    : "Write one section object for each unique song section, in order, with no duplicates.";
  const minLocations = Math.min(3, ids.length || 3);
  const maxLocations = Math.min(6, ids.length || 6);
  const cutContract = indexes.length
    ? `There are exactly ${indexes.length} timed cuts. The beats array must contain exactly ${indexes.length} objects and use this cutIndex sequence exactly: ${JSON.stringify(indexes)}. Do not make one beat per lyric line: a timed cut may combine multiple lines, especially the outro.`
    : "Use the supplied timed cuts as the one source of truth for the beats array; there is one beat per cut, even when a cut combines several lyric lines.";
  return {
    draft: [
      `You are the story editor for a lyric-driven animated short starring ${String(character || "Yiniana").trim()}.`,
      "The song is the soundtrack. The protagonist acts inside the story and never performs or lip-syncs to camera.",
      `The lead is the same adult woman throughout the film. Keep her visually recognizable with these simple signature cues: ${identity}. Never redesign her as a child or teenager.`,
      `Use this art direction: ${styleText}. Prefer clear silhouettes and simple faces over fine facial detail.`,
      "Include Yiniana, one stable guarded supporting person, and one named adult newcomer. Do not make the newcomer a child, teenager, or minor. Keep each identity consistent from first appearance to outro. Put Yiniana in cast under the exact role format 'Yiniana (Lead Protagonist)', the newcomer under 'FirstName (Newcomer)', and the guarded friend under 'FirstName (Supporting Person)'. The supporting person and newcomer must both have a cast entry with stable hair and clothing cues so an illustrator can draw each exact person across the film.",
      "The supporting person is the only guarded person at the start. Yiniana is calm, observant, and patient; do not make her afraid, angry, or socially isolated. State one ordinary, child-understandable social fear cause in a required fearCause field, beginning with the supporting person's cast name. Explain why that person finds interacting with people difficult, not why an object is frightening. Name a concrete everyday clue in fearCause and repeat that clue in the opening verse's entry or timed beat. For example: 'Elena has just moved in, carries moving boxes, and does not know whether the neighbors will welcome her.' Never make the person afraid of boxes or another prop itself; the prop is evidence of her situation. Yiniana responds without judging. Keep the cause gentle and everyday, not trauma or danger.",
      "Use exactly one adult newcomer. The bridge introduces this named person's visible need but leaves it completely unresolved: the supporting person may notice, hesitate, and decide to help, but nobody touches the newcomer or their belongings, steadies or catches anything for them, carries anything, or otherwise helps before the final chorus. Save the first concrete helpful action for the final chorus, where the supporting person initiates a specific physical act such as carrying their bag or helping with a stuck bicycle. Do not resolve the need by pointing, gesturing, or giving directions alone. Do not invent a child separated from a caregiver, a second newcomer, or a duplicate rescue. The outro may show the same people sharing the result, but introduces no new problem.",
      "Teach the song's central idea through visible cause and effect a child can understand: someone notices another person's fear without judging, listens, offers practical help, and gives them room to choose trust. The supporting person must learn this and carry the compassion forward in the final chorus. Do not preach with captions.",
      `Visual lead contract: ${character} is the central protagonist, stays clearly visible and emotionally active in every section, and is never hidden or reduced to a background extra. Name ${character} in at least one timed beat action or consequence in every section. In the final chorus sequence, include a beat that names ${character} watching the same named friend and newcomer; the friend's concrete help may be shown in that beat or another beat in the same section. Keep the friend and newcomer clearly visible too, so the act reads at a glance.`,
      "Treat lyric imagery as figurative language. Turn each line's meaning into a human choice and its consequence; do not copy its nouns into the frame or make a poetic phrase happen literally.",
      forbiddenInstruction,
      "Build one continuous story across the song. Give every section a dramatic job based on its lyrics. Early sections establish the people and their emotional distance; the first chorus earns only a small change in trust; later verses and choruses widen the connection through repeated practice; the bridge is the supporting person's decisive choice; the final chorus shows that person initiating compassion toward someone else and earns the largest change; the outro resolves the story with a small, memorable action. The relationship must not reach its final state before the bridge.",
      `Finale contract for ${finalChorusId}: its section turn must state the named supporting person's specific physical helpful action and name the newcomer receiving it; its exitState must show what changed for that newcomer. At least one beat in ${finalChorusId} must name the supporting person, the same newcomer, and show that action directly. Yiniana may witness, but the supporting person must initiate and carry the lesson.`,
      storyInterpretation ? `Interpretation rules for this song: ${storyInterpretation}` : "Treat abstract lyric images as metaphors for human feelings and choices. Do not make them literal props, creatures, or supernatural effects. Physical changes must follow a visible, plausible action by a character.",
      `Keep the cast and visual style stable, but do not keep returning to one background. Move the continuous story through ${minLocations} to ${maxLocations} distinct, plausible everyday locations chosen to fit the actions and lyrics. For this story, begin in an apartment lobby where the supporting person's fear cause is visible; use a community garden for the relationship to grow; move the bridge and final-chorus newcomer episode to a third fitting place such as a residential sidewalk; let the outro resolve in one of these existing places. Choose one canonical setting for each song section first, then copy that exact setting to every beat in the section. Adjacent sections may share a setting when the same event or episode continues. Change location only when the story advances to a new place, and make that move follow the action rather than novelty for its own sake. Use each location for a connected stretch of the story; do not invent a new place for every section or cut, and do not turn the story into a travelogue. Every setting must use one exact canonical label from the schema's location enum; never rename the same place to fake novelty. Every composition and staging must use one exact canonical label from its enum and differ from both preceding cuts. Use previous prompts only as novelty guards: each new beat must differ from the previous two in action, composition, and character placement while preserving cause and effect. Available setting labels: ${STORY_SETTING_OPTIONS.join(", ")}. Available composition labels: ${STORY_COMPOSITION_OPTIONS.join(", ")}. Available staging labels: ${STORY_STAGING_OPTIONS.join("; ")}. Avoid weapons, battles, political or religious spectacle, literal body interiors, gore, visible words, magical transformations, supernatural beings, and random new characters.`,
      "Return exactly one JSON object with this shape: {\"lesson\":\"...\",\"logline\":\"...\",\"fearCause\":\"...\",\"cast\":[{\"role\":\"...\",\"design\":\"...\"}],\"motifs\":[\"...\"],\"sections\":[{\"sectionId\":\"...\",\"setting\":\"...\",\"dramaticJob\":\"...\",\"entryState\":\"...\",\"turn\":\"...\",\"exitState\":\"...\",\"visualPayoff\":\"...\"}],\"finalChorusPayoff\":\"...\",\"beats\":[{\"cutIndex\":1,\"sectionId\":\"...\",\"action\":\"...\",\"meaning\":\"...\",\"consequence\":\"...\",\"setting\":\"...\",\"composition\":\"...\",\"staging\":\"...\"}] }.",
      cutContract,
      sectionContract,
      `For every section, choose one canonical setting label; for every beat, copy that section's setting exactly. Keep action, meaning, and consequence to 5–22 words each. Let adjacent sections share a location when the story action continues there, and use between ${minLocations} and ${maxLocations} distinct canonical settings overall. Use at least five distinct canonical compositions and staging layouts; neither composition nor staging may repeat from either of the previous two cuts. Copy each sectionId and cutIndex from the supplied source exactly once and in order. Make each action advance the relationship instead of paraphrasing or replaying a lyric. Every scene is silent: no speaking, talking, whispering, explaining, conversation, or dialogue. Show emotion and teaching only with gestures, posture, objects, and practical actions. Do not add visible text, singing, or lip-sync. In the final chorus, name a concrete verb and the person helped, such as the friend welcoming a new mother, guiding a lost child, or carrying a box for a newcomer.`,
      "Output JSON only; no markdown fences, title, or explanation."
    ].join("\n\n"),
    verify: [
      "You are a strict editor evaluating a proposed story plan for an educational lyric video.",
      "Judge whether the story teaches the supplied song's central idea through understandable actions, follows one continuous cause-and-effect arc, and uses each lyric section for its intended dramatic progression.",
      "Check especially that early choruses establish the repeated visual motif, later choruses advance it, the bridge causes a decisive turn, the final chorus has a larger and earned payoff, and the outro resolves the story.",
      `Role contract: ${character} is the same adult woman and visual lead, and should remain part of the visual story, including as a witness in the finale. The guarded supporting person—not Yiniana—must perform the physical help for the same named newcomer in the final chorus. Judge the actor from the section turn and beat action fields; staging labels only say where characters stand. Yiniana may be visible in any part of the frame and that does not transfer the supporting person's act to her or reduce the supporting person's agency. A clearly named practical act such as the supporting person lifting and carrying the newcomer's bag is the required payoff even when the act is small and silent. Do not require Yiniana to disappear from the frame.`,
      `Visual lead check: ${character} must remain easy to see and must have an action or consequence named in every section; a frame may keep her beside or watching the friend. In at least one final-chorus beat, she should explicitly watch the same named friend and newcomer; the specific helpful action may appear in that beat or another beat of the same chorus. This witness role reinforces the protagonist's lesson and is not a role violation. Do not reject her presence, foreground placement, or visual prominence; reject only if the action text makes her perform the friend's physical help.`,
      "Reject a fearCause that only restates an emotion such as 'he is afraid of strangers' or says the person fears a prop. It must name the guarded supporting person, give that person a plain social reason a child can understand, and show a concrete clue from fearCause in the opening verse's entry or timed beat. Moving boxes can be evidence that a person recently moved; do not treat them as the feared object when the stated fear is whether neighbors will welcome them. Do not give the newcomer's situation to the guarded person. Reject a newcomer who is a child or minor, lacks a personal name in the cast role or repeatable visual design, or is not named the same way in the bridge and final chorus. Reject a finale solved only by pointing or giving directions; require a concrete practical act. No captions, dialogue, trauma, or danger.",
      "Check role clarity: Yiniana begins calm and attentive; the supporting person alone is guarded. The same newcomer must appear in the bridge and final chorus. The bridge introduces their need without resolving it: no touching the newcomer or belongings, steadying/catching objects, carrying, or other practical help occurs before the final chorus. The final chorus resolves it through the supporting person's action. Reject extra newcomers or repeated rescues.",
      "Reject dialogue cues, repeated actions that do not advance the relationship, or a final chorus that only describes feelings. A negative statement such as 'without dialogue' or 'without needing to speak' is not a dialogue cue; reject only actions that depend on spoken words. The last chorus must name a physical act by the supporting person and identify the person helped. The supporting person's cast design must specify both hair and a clothing item so the same character can be drawn consistently.",
      "Check that the final chorus itself names the supporting person and the newcomer and shows the supporting person's specific physical help in both its section turn and at least one timed beat; an act that happened only in the bridge does not satisfy the finale. A separate timed beat in that same chorus may show Yiniana watching the named friend and newcomer. Carrying a named newcomer's grocery bag is a valid concrete act. Do not transfer this act to Yiniana or reject it because she observes or is visible in the frame.",
      `Check visual novelty: every setting, shot composition, and staging layout must exactly match a canonical label in the schema. Every song section must declare one canonical setting, and every beat in that section must copy it exactly; adjacent sections may continue the same location when the event or episode continues. Require between ${minLocations} and ${maxLocations} distinct settings overall. Each beat's action, composition, and character placement must differ from the prior two. Setting changes must follow the story action, not arbitrary novelty. Reject relabeled synonyms for the same place. Reject a travelogue that changes place every cut or invents a new place for every section without a story reason. Reject one repeated tableau with only small prop or gesture changes.`,
      "Treat the lyric's concrete images as metaphors unless the source clearly describes an ordinary physical event. Reject a wall, armor, angel, glowing body, or weather effect used as a literal stand-in for the emotion.",
      storyInterpretation ? `Apply these interpretation rules when judging the candidate: ${storyInterpretation}` : "Reject literal supernatural beings, magical setting changes, or any physical change without a visible character action.",
      forbiddenInstruction,
      "Reject disconnected lyric illustrations, abstract symbolism without a clear human action, a protagonist who only poses, a story that preaches instead of demonstrating the practice, lip-sync/performance framing, or a plan that changes cast/setting without cause. Preserve the cause-and-effect story while changing locations when the current beat advances to a new event.",
      "A child should be able to explain what compassionate choice changed and why the ending is different from the beginning.",
      "Review the source sections and candidate plan. If the structure and lesson work, end with exactly PASS. Otherwise explain the essential repairs in one concise paragraph and end with exactly REVISE."
    ].join("\n\n")
  };
}

export function buildNarrativeStorySchema(sectionedCuts = []) {
  const sectionIds = [...new Set((Array.isArray(sectionedCuts) ? sectionedCuts : []).map(cut => String(cut?.sectionId ?? "")).filter(Boolean))];
  const cutIndexes = (Array.isArray(sectionedCuts) ? sectionedCuts : []).map(cut => Number(cut?.index)).filter(Number.isFinite);
  const stringField = { type: "string" };
  const section = {
    type: "object",
    additionalProperties: false,
      required: ["sectionId", "setting", "dramaticJob", "entryState", "turn", "exitState", "visualPayoff"],
    properties: {
      sectionId: { type: "string", enum: sectionIds },
        setting: { type: "string", enum: STORY_SETTING_OPTIONS },
      dramaticJob: stringField,
      entryState: stringField,
      turn: stringField,
      exitState: stringField,
      visualPayoff: stringField
    }
  };
  const beat = {
    type: "object",
    additionalProperties: false,
    required: ["cutIndex", "sectionId", "action", "meaning", "consequence", "setting", "composition", "staging"],
    properties: {
      cutIndex: { type: "integer", enum: cutIndexes },
      sectionId: { type: "string", enum: sectionIds },
      action: stringField,
      meaning: stringField,
      consequence: stringField,
      setting: { type: "string", enum: STORY_SETTING_OPTIONS },
      composition: { type: "string", enum: STORY_COMPOSITION_OPTIONS },
      staging: { type: "string", enum: STORY_STAGING_OPTIONS }
    }
  };
  return {
    type: "object",
    additionalProperties: false,
    required: ["lesson", "logline", "fearCause", "cast", "motifs", "sections", "finalChorusPayoff", "beats"],
    properties: {
      lesson: stringField,
      logline: stringField,
      fearCause: stringField,
      cast: {
        type: "array",
        minItems: 2,
        maxItems: 4,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["role", "design"],
          properties: { role: stringField, design: stringField }
        }
      },
      motifs: { type: "array", minItems: 2, maxItems: 5, items: stringField },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: section },
      finalChorusPayoff: stringField,
      beats: { type: "array", minItems: cutIndexes.length, maxItems: cutIndexes.length, items: beat }
    }
  };
}

export function parseNarrativeStoryReply(value = "") {
  const text = String(value ?? "").trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
  const start = text.indexOf("{");
  if (start < 0) throw new Error("story refinery did not return a JSON object");

  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "\"") quoted = false;
      continue;
    }
    if (character === "\"") quoted = true;
    else if (character === "{") depth += 1;
    else if (character === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(text.slice(start, index + 1));
    }
  }
  throw new Error("story refinery returned an incomplete JSON object");
}

export function selectLatestStoryRefineryHistory(entries = [], sourceSignature = "") {
  const expected = String(sourceSignature ?? "").trim();
  return (Array.isArray(entries) ? entries : [])
    .filter(entry => entry?.document?.sourceSignature === expected && Array.isArray(entry.document.attempts))
    .sort((left, right) => Number(right?.lastModifiedMs || 0) - Number(left?.lastModifiedMs || 0))
    .at(0)?.document ?? null;
}

export function selectAcceptedStoryRefineryCandidate(document, sectionedCuts = [], options = {}) {
  const attempts = Array.isArray(document?.attempts) ? [...document.attempts].reverse() : [];
  for (const attempt of attempts) {
    if (attempt?.verdict !== "PASS" || (Array.isArray(attempt.errors) && attempt.errors.length)) continue;
    const candidate = attempt?.candidate;
    if (candidate && validateNarrativeStoryPlan(candidate, sectionedCuts, options).length === 0) return candidate;
  }
  return null;
}

export function buildNarrativeStoryRefineryFeedback(lastAttempt, sectionedCuts = [], options = {}) {
  if (!lastAttempt) return "";
  const latestErrors = lastAttempt.candidate
    ? validateNarrativeStoryPlan(lastAttempt.candidate, sectionedCuts, options)
    : (Array.isArray(lastAttempt.errors) ? lastAttempt.errors : []);
  if (!latestErrors.length) return "";
  const previousReviewWasOnlyErrors = String(lastAttempt.review ?? "")
    === (Array.isArray(lastAttempt.errors) ? lastAttempt.errors : []).join("; ");
  return [
    lastAttempt.candidate
      ? "Repair the previous candidate below. Preserve its lesson, logline, cast, central relationship, cause of fear, and cause-and-effect story arc. Change only details needed to fix the listed errors; do not replace the story or add a second newcomer or rescue."
      : "",
    lastAttempt.candidate ? `PREVIOUS CANDIDATE TO REPAIR:\n${JSON.stringify(lastAttempt.candidate)}` : "",
    ...(previousReviewWasOnlyErrors ? [] : [lastAttempt.review]),
    ...latestErrors
  ].filter(Boolean).join("\n");
}

export function validateNarrativeStoryPlan(plan, sectionedCuts = [], { forbiddenVisuals = [], character = "Yiniana" } = {}) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return ["story plan must be a JSON object"];
  for (const field of ["lesson", "logline", "fearCause", "finalChorusPayoff"]) {
    if (typeof plan[field] !== "string" || !plan[field].trim()) errors.push(`story plan needs ${field}`);
  }
  if (wordCount(plan.lesson) < 8 || wordCount(plan.lesson) > 40) errors.push("lesson must be one clear sentence of 8 to 40 words");
  if (wordCount(plan.fearCause) < 8 || wordCount(plan.fearCause) > 40) errors.push("fearCause must explain one ordinary, child-understandable reason in 8 to 40 words");
  if (!/\b(?:new (?:to|in|resident)|just moved|recently moved|does not know|doesn't know|don.t know|unfamiliar|neighbors?|people|strangers?|visitors?|welcom|judg|critic|embarrass|left out|rejected)\b/iu.test(String(plan.fearCause ?? ""))) {
    errors.push("fearCause must explain a social concern rather than fear of an object");
  }
  if (!Array.isArray(plan.cast) || plan.cast.length < 2 || plan.cast.some(item => !item?.role || !item?.design)) {
    errors.push("story plan needs a stable lead and at least one described supporting character");
  } else {
    const lead = plan.cast.find(item => normalizeWords(item.role).includes("yiniana")) ?? plan.cast[0];
    if (!/\badult woman\b/iu.test(String(lead.design))) errors.push("Yiniana's design must identify her as the same adult woman");
    if (/\b(?:child|girl|boy|teen(?:ager)?|\d{1,2}[ -]year[ -]old)\b/iu.test(String(lead.design))) {
      errors.push("Yiniana must not be redesigned as a child or teenager");
    }
    const supporting = supportingCastMember(plan);
    if (wordCount(supporting?.design) < 6 || !/\b(?:hair|hairstyle|bob|braid|curly|straight|hoodie|jacket|coat|scarf|shirt|dress|vest|hat|cap|glasses|sweater|raincoat)\b/iu.test(String(supporting?.design))) {
      errors.push("the supporting character needs a stable, visible hair or clothing cue");
    }
    const supportingName = castFirstName(supporting);
    if (!supportingName) errors.push("the guarded supporting cast role must give a personal name before its role label");
    else if (!textNamesPerson(plan.fearCause, supportingName)) errors.push("fearCause must explicitly belong to the named guarded supporting person");
    const newcomer = namedCastRole(plan, /\b(?:newcomer|visitor|guest|stranger)\b/iu);
    if (!newcomer) errors.push("the named newcomer needs a stable cast entry with repeatable visual design cues");
    else if (wordCount(newcomer.design) < 6 || !/\b(?:hair|hairstyle|bob|braid|curly|straight|hoodie|jacket|coat|scarf|shirt|dress|vest|hat|cap|glasses|sweater|raincoat)\b/iu.test(String(newcomer.design))) {
      errors.push("the newcomer needs a stable, visible hair or clothing cue");
    }
    if (newcomer && /\b(?:child|boy|girl|kid|teen(?:ager)?|minor)\b/iu.test(`${newcomer.role ?? ""} ${newcomer.design ?? ""}`)) {
      errors.push("the newcomer must be an adult, not a child or minor");
    }
    if (newcomer && !castFirstName(newcomer)) errors.push("the newcomer cast role must give a personal name before its role label");
  }
  const openingSection = plan.sections?.[0];
  const openingBeats = (Array.isArray(plan.beats) ? plan.beats : []).filter(beat => beat?.sectionId === openingSection?.sectionId);
  const openingText = normalizeWords([
    openingSection?.entryState, openingSection?.turn, openingSection?.exitState, openingSection?.visualPayoff,
    ...openingBeats.map(beat => beat?.action)
  ].join(" "));
  const namedCastWords = (Array.isArray(plan.cast) ? plan.cast : []).map(castFirstName).filter(Boolean);
  const genericCauseWords = new Set([
    ..."supporting person character neighbor neighbors afraid fear fearing feeling feels feel being judge judges judging judged judgment criticized criticizing criticism worry worries worried about because the a an and or of with for from into someone people others strangers cause reason that this their her his they them does do not is are was were just many several whether know".split(" "),
    ...namedCastWords
  ]);
  const causeCueWords = normalizeWords(plan.fearCause).split(" ").filter(word => word.length > 3 && !genericCauseWords.has(word));
  const openingWords = new Set(normalizeWords(openingText).split(" "));
  const cueIsVisible = word => openingWords.has(word)
    || openingWords.has(word.replace(/(?:ies|es|s)$/u, match => match === "ies" ? "y" : ""));
  if (causeCueWords.length && !causeCueWords.some(cueIsVisible)) {
    errors.push("the opening verse must visibly establish at least one concrete clue named in fearCause");
  }
  if (!Array.isArray(plan.motifs) || plan.motifs.length < 2 || plan.motifs.length > 5) {
    errors.push("story plan needs two to five recurring visual motifs");
  }

  const expectedSections = [];
  const expectedIds = new Set();
  for (const cut of sectionedCuts) {
    if (!expectedIds.has(cut.sectionId)) {
      expectedIds.add(cut.sectionId);
      expectedSections.push({ id: cut.sectionId, name: cut.sectionName });
    }
  }
  if (!Array.isArray(plan.sections) || plan.sections.length !== expectedSections.length) {
    errors.push(`story plan must describe all ${expectedSections.length} song sections`);
  } else {
    for (const [index, expected] of expectedSections.entries()) {
      const actual = plan.sections[index];
      if (actual?.sectionId !== expected.id) errors.push(`story section ${index + 1} must be ${expected.id}`);
      if (!STORY_SETTING_OPTIONS.includes(String(actual?.setting ?? ""))) {
        errors.push(`${expected.id} must choose one canonical everyday setting`);
      }
      for (const field of ["dramaticJob", "entryState", "turn", "exitState", "visualPayoff"]) {
        if (typeof actual?.[field] !== "string" || !actual[field].trim()) {
          errors.push(`${expected.id} needs ${field}`);
        }
      }
    }
  }

  if (!Array.isArray(plan.beats) || plan.beats.length !== sectionedCuts.length) {
    errors.push(`story plan must contain one beat for each of ${sectionedCuts.length} timed lyric cuts`);
  } else {
    for (const [index, cut] of sectionedCuts.entries()) {
      const beat = plan.beats[index];
      if (Number(beat?.cutIndex) !== Number(cut.index)) errors.push(`story beat ${index + 1} must use cutIndex ${cut.index}`);
      if (beat?.sectionId !== cut.sectionId) errors.push(`story beat ${cut.index} must belong to ${cut.sectionId}`);
      for (const field of ["action", "meaning", "consequence"]) {
        if (typeof beat?.[field] !== "string" || wordCount(beat[field]) < 5 || wordCount(beat[field]) > 45) {
          errors.push(`story beat ${cut.index} needs a ${field} of 5 to 45 words`);
        }
      }
      if (typeof beat?.setting !== "string" || !beat.setting.trim()) {
        errors.push(`story beat ${cut.index} needs a concrete setting`);
      }
      if (typeof beat?.composition !== "string" || wordCount(beat.composition) < 2 || wordCount(beat.composition) > 16) {
        errors.push(`story beat ${cut.index} needs a concrete composition of 2 to 16 words`);
      }
      if (typeof beat?.staging !== "string" || wordCount(beat.staging) < 4 || wordCount(beat.staging) > 16) {
        errors.push(`story beat ${cut.index} needs a concrete staging layout of 4 to 16 words`);
      }
      if (!STORY_SETTING_OPTIONS.includes(String(beat?.setting ?? ""))) {
        errors.push(`story beat ${cut.index} must choose one canonical everyday setting`);
      }
      if (!STORY_COMPOSITION_OPTIONS.includes(String(beat?.composition ?? ""))) {
        errors.push(`story beat ${cut.index} must choose one canonical camera composition`);
      }
      if (!STORY_STAGING_OPTIONS.includes(String(beat?.staging ?? ""))) {
        errors.push(`story beat ${cut.index} must choose one canonical character staging layout`);
      }
    }
    const locations = plan.beats.map(beat => normalizeWords(beat?.setting)).filter(Boolean);
    const actions = plan.beats.map(beat => normalizeWords(beat?.action)).filter(Boolean);
    const framings = plan.beats.map(beat => normalizeWords(beat?.composition)).filter(Boolean);
    const staging = plan.beats.map(beat => normalizeWords(beat?.staging)).filter(Boolean);
    const distinctLocationTarget = Math.min(3, expectedSections.length);
    const distinctTarget = Math.min(5, expectedSections.length);
    const distinctLocationCount = new Set(locations).size;
    if (distinctLocationCount < distinctLocationTarget) {
      errors.push(`story beats must use at least ${distinctLocationTarget} distinct everyday settings`);
    }
    if (distinctLocationCount > Math.min(6, expectedSections.length)) {
      errors.push(`story beats must use at most ${Math.min(6, expectedSections.length)} distinct everyday settings`);
    }
    const settingsBySection = new Map(expectedSections.map(section => [section.id, new Set(
      plan.beats.filter(beat => beat?.sectionId === section.id).map(beat => normalizeWords(beat?.setting)).filter(Boolean)
    )]));
    for (const [sectionId, settings] of settingsBySection) {
      if (settings.size > 1) errors.push(`${sectionId} must keep one coherent setting across its cuts`);
      const plannedSetting = normalizeWords(plan.sections?.find(section => section?.sectionId === sectionId)?.setting);
      if (plannedSetting && settings.size === 1 && !settings.has(plannedSetting)) {
        errors.push(`${sectionId} beats must use its declared section setting`);
      }
    }
    if (new Set(framings).size < distinctTarget) {
      errors.push(`story beats must use at least ${distinctTarget} distinct camera compositions`);
    }
    if (new Set(staging).size < distinctTarget) {
      errors.push(`story beats must use at least ${distinctTarget} distinct character staging layouts`);
    }
    for (let index = 0; index < locations.length; index += 1) {
      const previousActions = actions.slice(Math.max(0, index - 2), index);
      if (previousActions.includes(actions[index])) {
        errors.push("each story beat must use an action not repeated in either of the previous two cuts");
      }
      const previousFramings = framings.slice(Math.max(0, index - 2), index);
      if (previousFramings.includes(framings[index])) {
        errors.push("each story beat must use a composition not used in either of the previous two cuts");
      }
      const previousStaging = staging.slice(Math.max(0, index - 2), index);
      if (previousStaging.includes(staging[index])) {
        errors.push("each story beat must use staging not used in either of the previous two cuts");
      }
    }
  }

  const forbidden = /\b(?:lip[ -]?sync|sing(?:s|ing)? to camera|mouth opens|music performer|performance shot)\b/iu;
  const narrativeText = JSON.stringify(plan);
  if (forbidden.test(narrativeText)) errors.push("story plan must not frame the protagonist as a singer or performer");
  const visualDescription = [
    ...(Array.isArray(plan.cast) ? plan.cast.map(item => item?.design) : []),
    ...(Array.isArray(plan.motifs) ? plan.motifs : []),
    ...(Array.isArray(plan.sections) ? plan.sections.flatMap(section => [section?.dramaticJob, section?.entryState, section?.turn, section?.exitState, section?.visualPayoff]) : []),
    ...(Array.isArray(plan.beats) ? plan.beats.flatMap(beat => [beat?.action, beat?.consequence]) : [])
  ].map(normalizeWords).join(" ");
  for (const forbidden of (Array.isArray(forbiddenVisuals) ? forbiddenVisuals : [])) {
    const phrase = normalizeWords(forbidden);
    if (phrase && visualDescription.includes(phrase)) errors.push(`story plan literalizes a forbidden image: ${forbidden}`);
  }
  const rawVisualFields = [
    ...(Array.isArray(plan.cast) ? plan.cast.map(item => item?.design) : []),
    ...(Array.isArray(plan.motifs) ? plan.motifs : []),
    ...(Array.isArray(plan.sections) ? plan.sections.flatMap(section => [section?.dramaticJob, section?.entryState, section?.turn, section?.exitState, section?.visualPayoff]) : []),
    ...(Array.isArray(plan.beats) ? plan.beats.flatMap(beat => [beat?.action, beat?.consequence]) : [])
  ];
  const nonverbalCues = /\b(?:speak(?:s|ing)?|talk(?:s|ing)?|whisper(?:s|ing)?|explain(?:s|ing)?|tell(?:s|ing)?|ask(?:s|ed|ing)?|say(?:s|ing)?|said|dialogue|conversation|speech)\b/iu;
  const negatedNonverbalCue = /\b(?:without|no|never|avoid|not)\s+(?:(?:any|the)\s+)?(?:(?:need|needing)\s+to\s+|(?:being|having been)\s+)?(?:dialogue|conversation|speech|words|speak(?:s|ing)?|talk(?:s|ing)?|whisper(?:s|ing)?|explain(?:s|ing)?|tell(?:s|ing)?|ask(?:s|ed|ing)?|say(?:s|ing)?|said)\b/giu;
  const dialogueCheckText = rawVisualFields.map(value => String(value ?? "").replace(negatedNonverbalCue, " ")).join(" ");
  if (nonverbalCues.test(dialogueCheckText)) {
    errors.push("story action must stay nonverbal; remove dialogue cues so the action carries the lesson");
  }

  const choruses = (plan.sections ?? []).filter(section => /chorus/iu.test(String(section?.sectionId ?? "")));
  if (choruses.length >= 2) {
    const final = choruses.at(-1);
    const prior = choruses.at(-2);
    const newcomer = namedCastRole(plan, /\b(?:newcomer|visitor|guest|stranger)\b/iu);
    const newcomerName = castFirstName(newcomer);
    const supportingName = castFirstName(supportingCastMember(plan));
    const bridge = (plan.sections ?? []).find(section => /bridge/iu.test(String(section?.sectionId ?? "")));
    if (bridge && newcomerName && !textNamesPerson(bridge.entryState, newcomerName)) {
      errors.push("the bridge must introduce the named newcomer from the cast");
    }
    if (bridge && newcomerName && supportingName) {
      const bridgeText = [
        bridge.dramaticJob, bridge.entryState, bridge.turn, bridge.exitState, bridge.visualPayoff,
        ...(plan.beats ?? []).filter(beat => beat?.sectionId === bridge.sectionId).flatMap(beat => [beat?.action, beat?.consequence])
      ].map(value => String(value ?? "")).join(" ");
      if (personPerformsPracticalHelp(bridgeText, supportingName)
        && textNamesPerson(bridgeText, newcomerName)) {
        errors.push("the bridge must leave the newcomer's need unresolved; save the supporting person's concrete help for the final chorus");
      }
    }
    if (normalizeWords(final?.visualPayoff) === normalizeWords(prior?.visualPayoff)) {
      errors.push("final chorus visualPayoff must advance beyond the previous chorus");
    }
    if (normalizeWords(final?.exitState) === normalizeWords(prior?.exitState)) {
      errors.push("final chorus exitState must change beyond the previous chorus");
    }
    const finalChorusTurn = `${final?.turn ?? ""} ${final?.exitState ?? ""}`;
    const action = COMPASSION_ACTION.test(finalChorusTurn)
      && personPerformsPracticalHelp(finalChorusTurn, supportingName);
    const recipient = COMPASSION_RECIPIENT.test(finalChorusTurn) || textNamesPerson(finalChorusTurn, newcomerName);
    if (newcomerName && !textNamesPerson(finalChorusTurn, newcomerName)) {
      errors.push("the final chorus must name the same newcomer introduced in the bridge");
    }
    if (!action || !recipient) errors.push("final chorus must show the supporting person taking a concrete compassionate action toward someone else");
    if (supportingName && !textNamesPerson(finalChorusTurn, supportingName)) {
      errors.push("the final chorus must name the guarded supporting person as the one who acts");
    }
    const finalBeats = (plan.beats ?? []).filter(beat => beat?.sectionId === final.sectionId);
    const sectionRecipients = storyRecipientKeys(final?.entryState ?? "");
    if (textNamesPerson(final?.entryState, newcomerName)) sectionRecipients.add("newcomer");
    const finalBeatShowsAction = finalBeats.some(beat => {
      const text = `${beat?.action ?? ""} ${beat?.consequence ?? ""}`;
      return personPerformsPracticalHelp(text, supportingName)
        && textNamesPerson(text, newcomerName)
        && (COMPASSION_RECIPIENT.test(text) || textNamesPerson(text, newcomerName));
    });
    if (!finalBeatShowsAction) errors.push("a final chorus beat must name the supporting person and newcomer and show the support person's concrete physical help");
    const finalBeatShowsSameRecipient = finalBeats.some(beat => {
      const text = `${beat?.action ?? ""} ${beat?.consequence ?? ""}`;
      if (!COMPASSION_ACTION.test(text) || (!COMPASSION_RECIPIENT.test(text) && !textNamesPerson(text, newcomerName))) return false;
      const beatRecipients = storyRecipientKeys(text);
      if (textNamesPerson(text, newcomerName)) beatRecipients.add("newcomer");
      return [...beatRecipients].some(kind => sectionRecipients.has(kind));
    });
    if (!finalBeatShowsSameRecipient) errors.push("a final chorus beat must help the same named newcomer identified in the section entry and turn");
    const lead = (Array.isArray(plan.cast) ? plan.cast : [])
      .find(item => normalizeWords(item?.role).includes("yiniana")) ?? plan.cast?.[0];
    const leadName = castFirstName(lead) || String(character || "Yiniana").trim();
    const finalBeatKeepsLeadAsWitness = finalBeats.some(beat => {
      const text = `${beat?.action ?? ""} ${beat?.consequence ?? ""}`;
      return leadName
        && textNamesPerson(text, leadName)
        && /\b(?:watch(?:es|ed|ing)?|observ(?:e|es|ed|ing)|witness(?:es|ed|ing)?|notice(?:s|d|ing)?)\b/iu.test(text)
        && textNamesPerson(text, supportingName)
        && textNamesPerson(text, newcomerName);
    });
    if (!finalBeatKeepsLeadAsWitness) {
      errors.push("the final chorus must include a beat naming Yiniana watching the guarded friend and the same named newcomer");
    }
  }
  if (wordCount(plan.finalChorusPayoff) < 8) errors.push("finalChorusPayoff must describe a visible earned resolution");
  if (!COMPASSION_ACTION.test(String(plan.finalChorusPayoff ?? ""))) {
    errors.push("finalChorusPayoff must show the supporting person carrying compassion forward through an action");
  }
  return [...new Set(errors)];
}
