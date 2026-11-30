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
  const cutContract = indexes.length
    ? `There are exactly ${indexes.length} timed cuts. The beats array must contain exactly ${indexes.length} objects and use this cutIndex sequence exactly: ${JSON.stringify(indexes)}. Do not make one beat per lyric line: a timed cut may combine multiple lines, especially the outro.`
    : "Use the supplied timed cuts as the one source of truth for the beats array; there is one beat per cut, even when a cut combines several lyric lines.";
  return {
    draft: [
      `You are the story editor for a lyric-driven animated short starring ${String(character || "Yiniana").trim()}.`,
      "The song is the soundtrack. The protagonist acts inside the story and never performs or lip-syncs to camera.",
      `The lead is the same adult woman throughout the film. Keep her visually recognizable with these simple signature cues: ${identity}. Never redesign her as a child or teenager.`,
      `Use this art direction: ${styleText}. Prefer clear silhouettes and simple faces over fine facial detail.`,
      "Include Yiniana and one stable supporting person whose fear or distrust gives the story a clear human stake; keep their identity and relationship consistent from first verse to outro. In that person's cast design, state their hair color/style and one specific clothing item so an illustrator can draw the exact same person in every frame.",
      "Teach the song's central idea through visible cause and effect a child can understand: someone notices another person's fear without judging, listens, offers practical help, and gives them room to choose trust. The supporting person must learn this and carry the compassion forward in the final chorus. Do not preach with captions.",
      "Treat lyric imagery as figurative language. Turn each line's meaning into a human choice and its consequence; do not copy its nouns into the frame or make a poetic phrase happen literally.",
      forbiddenInstruction,
      "Build one continuous story across the song. Give every section a dramatic job based on its lyrics. Early sections establish the people and their emotional distance; the first chorus earns only a small change in trust; later verses and choruses widen the connection through repeated practice; the bridge is the supporting person's decisive choice; the final chorus shows that person initiating compassion toward someone else and earns the largest change; the outro resolves the story with a small, memorable action. The relationship must not reach its final state before the bridge.",
      `Finale contract for ${finalChorusId}: its section turn must state the supporting person's specific helpful action and name the newcomer receiving it; its exitState must show what changed for that newcomer. At least one beat in ${finalChorusId} must show that action directly. Yiniana may witness, but the supporting person must initiate and carry the lesson.`,
      storyInterpretation ? `Interpretation rules for this song: ${storyInterpretation}` : "Treat abstract lyric images as metaphors for human feelings and choices. Do not make them literal props, creatures, or supernatural effects. Physical changes must follow a visible, plausible action by a character.",
      "Use one stable setting, a small stable cast, and a few recurring objects whose meaning changes as trust grows. Make each visual change follow a visible, plausible human action. Let the supporting person's changed behavior reveal the good inside them. Avoid weapons, battles, political or religious spectacle, literal body interiors, gore, visible words, magical transformations, supernatural beings, and random new characters.",
      "Return exactly one JSON object with this shape: {\"lesson\":\"...\",\"logline\":\"...\",\"cast\":[{\"role\":\"...\",\"design\":\"...\"}],\"motifs\":[\"...\"],\"sections\":[{\"sectionId\":\"...\",\"dramaticJob\":\"...\",\"entryState\":\"...\",\"turn\":\"...\",\"exitState\":\"...\",\"visualPayoff\":\"...\"}],\"finalChorusPayoff\":\"...\",\"beats\":[{\"cutIndex\":1,\"sectionId\":\"...\",\"action\":\"...\",\"meaning\":\"...\",\"consequence\":\"...\"}] }.",
      cutContract,
      sectionContract,
      "For every beat, keep action, meaning, and consequence to 5–22 words each. Copy each sectionId and cutIndex from the supplied source exactly once and in order. Make each action advance the relationship instead of paraphrasing or replaying a lyric. Every scene is silent: no speaking, talking, whispering, explaining, conversation, or dialogue. Show emotion and teaching only with gestures, posture, objects, and practical actions. Do not add visible text, singing, or lip-sync. In the final chorus, name a concrete verb and the person helped, such as the friend welcoming a new mother, guiding a lost child, or carrying a box for a newcomer.",
      "Output JSON only; no markdown fences, title, or explanation."
    ].join("\n\n"),
    verify: [
      "You are a strict editor evaluating a proposed story plan for an educational lyric video.",
      "Judge whether the story teaches the supplied song's central idea through understandable actions, follows one continuous cause-and-effect arc, and uses each lyric section for its intended dramatic progression.",
      "Check especially that early choruses establish the repeated visual motif, later choruses advance it, the bridge causes a decisive turn, the final chorus has a larger and earned payoff, and the outro resolves the story.",
      "The lead must remain the same adult woman. Reject a barrier that disappears by magic or an ending where only Yiniana has changed: the guarded supporting person must independently show compassion to someone else in the final chorus.",
      "Reject dialogue cues, repeated actions that do not advance the relationship, or a final chorus that only describes feelings. The last chorus must name a physical act by the supporting person and identify the person helped. The supporting person's cast design must specify both hair and a clothing item so the same character can be drawn consistently.",
      "Check that the final chorus itself shows the supporting person helping a named newcomer in both its section turn and at least one timed beat; an act that happened only in the bridge does not satisfy the finale.",
      "Treat the lyric's concrete images as metaphors unless the source clearly describes an ordinary physical event. Reject a wall, armor, angel, glowing body, or weather effect used as a literal stand-in for the emotion.",
      storyInterpretation ? `Apply these interpretation rules when judging the candidate: ${storyInterpretation}` : "Reject literal supernatural beings, magical setting changes, or any physical change without a visible character action.",
      forbiddenInstruction,
      "Reject disconnected lyric illustrations, abstract symbolism without a clear human action, a protagonist who only poses, a story that preaches instead of demonstrating the practice, lip-sync/performance framing, or a plan that changes cast/setting without cause.",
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
    required: ["sectionId", "dramaticJob", "entryState", "turn", "exitState", "visualPayoff"],
    properties: {
      sectionId: { type: "string", enum: sectionIds },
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
    required: ["cutIndex", "sectionId", "action", "meaning", "consequence"],
    properties: {
      cutIndex: { type: "integer", enum: cutIndexes },
      sectionId: { type: "string", enum: sectionIds },
      action: stringField,
      meaning: stringField,
      consequence: stringField
    }
  };
  return {
    type: "object",
    additionalProperties: false,
    required: ["lesson", "logline", "cast", "motifs", "sections", "finalChorusPayoff", "beats"],
    properties: {
      lesson: stringField,
      logline: stringField,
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

export function validateNarrativeStoryPlan(plan, sectionedCuts = [], { forbiddenVisuals = [] } = {}) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return ["story plan must be a JSON object"];
  for (const field of ["lesson", "logline", "finalChorusPayoff"]) {
    if (typeof plan[field] !== "string" || !plan[field].trim()) errors.push(`story plan needs ${field}`);
  }
  if (wordCount(plan.lesson) < 8 || wordCount(plan.lesson) > 40) errors.push("lesson must be one clear sentence of 8 to 40 words");
  if (!Array.isArray(plan.cast) || plan.cast.length < 2 || plan.cast.some(item => !item?.role || !item?.design)) {
    errors.push("story plan needs a stable lead and at least one described supporting character");
  } else {
    const lead = plan.cast.find(item => normalizeWords(item.role).includes("yiniana")) ?? plan.cast[0];
    if (!/\badult woman\b/iu.test(String(lead.design))) errors.push("Yiniana's design must identify her as the same adult woman");
    if (/\b(?:child|girl|boy|teen(?:ager)?|\d{1,2}[ -]year[ -]old)\b/iu.test(String(lead.design))) {
      errors.push("Yiniana must not be redesigned as a child or teenager");
    }
    const supporting = plan.cast.find(item => item !== lead);
    if (wordCount(supporting?.design) < 8 || !/\b(?:hair|hoodie|jacket|coat|scarf|shirt|dress|vest|hat|cap|glasses|sweater)\b/iu.test(String(supporting?.design))) {
      errors.push("the supporting character needs a stable, visible hair or clothing cue");
    }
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
  if (/\b(?:speaks?|says?|talks?|explains?|tells?|asks?|dialogue)\b/iu.test(visualDescription)) {
    errors.push("story action must stay nonverbal; remove dialogue cues so the action carries the lesson");
  }

  const choruses = (plan.sections ?? []).filter(section => /chorus/iu.test(String(section?.sectionId ?? "")));
  if (choruses.length >= 2) {
    const final = choruses.at(-1);
    const prior = choruses.at(-2);
    if (normalizeWords(final?.visualPayoff) === normalizeWords(prior?.visualPayoff)) {
      errors.push("final chorus visualPayoff must advance beyond the previous chorus");
    }
    if (normalizeWords(final?.exitState) === normalizeWords(prior?.exitState)) {
      errors.push("final chorus exitState must change beyond the previous chorus");
    }
    const finalChorusTurn = `${final?.turn ?? ""} ${final?.exitState ?? ""}`;
    const action = /\b(?:help(?:s|ed|ing)?|assist(?:s|ed|ing)?|offer(?:s|ed|ing)?|welcom(?:e|es|ed|ing)|invit(?:e|es|ed|ing)|listen(?:s|ed|ing)?|comfort(?:s|ed|ing)?|protect(?:s|ed|ing)?|guid(?:e|es|ed|ing)|lead(?:s|ing)?|greet(?:s|ed|ing)?|pick(?:s|ed|ing)? up|repair(?:s|ed|ing)?|give(?:s|n|ing)?|reach(?:es|ed|ing)? out|carry(?:s|ing)?|bring(?:s|ing)?)\b/iu.test(finalChorusTurn);
    const recipient = /\b(?:newcomer|stranger|neighbor|another person|someone|others?|new mother|new family|child|guest|visitor|lost person)\b/iu.test(finalChorusTurn);
    if (!action || !recipient) errors.push("final chorus must show the supporting person taking a concrete compassionate action toward someone else");
    const finalBeats = (plan.beats ?? []).filter(beat => beat?.sectionId === final.sectionId);
    const finalBeatShowsAction = finalBeats.some(beat => {
      const text = String(beat?.action ?? "");
      return /\b(?:help(?:s|ed|ing)?|assist(?:s|ed|ing)?|offer(?:s|ed|ing)?|welcom(?:e|es|ed|ing)|invit(?:e|es|ed|ing)|listen(?:s|ed|ing)?|comfort(?:s|ed|ing)?|protect(?:s|ed|ing)?|guid(?:e|es|ed|ing)|lead(?:s|ed|ing)?|greet(?:s|ed|ing)?|pick(?:s|ed|ing)? up|repair(?:s|ed|ing)?|give(?:s|n|ing)?|reach(?:es|ed|ing)? out|carry(?:s|ed|ing)?|bring(?:s|ed|ing)?)\b/iu.test(text)
        && /\b(?:newcomer|stranger|neighbor|another person|someone|others?|new mother|new family|child|guest|visitor|lost person)\b/iu.test(text);
    });
    if (!finalBeatShowsAction) errors.push("a final chorus beat must show the supporting person taking a concrete helpful action toward the named newcomer");
  }
  if (wordCount(plan.finalChorusPayoff) < 8) errors.push("finalChorusPayoff must describe a visible earned resolution");
  if (!/\b(?:welcom(?:e|es|ed|ing)|invit(?:e|es|ed|ing)|help(?:s|ed|ing)?|comfort(?:s|ed|ing)?|listen(?:s|ed|ing)?|shar(?:e|es|ed|ing)|protect(?:s|ed|ing)?|guid(?:e|es|ed|ing)|offer(?:s|ed|ing)?|give(?:s|n|ing)?|reach(?:es|ed|ing)? out|open(?:s|ed|ing)? the gate)\b/iu.test(String(plan.finalChorusPayoff ?? ""))) {
    errors.push("finalChorusPayoff must show the supporting person carrying compassion forward through an action");
  }
  return [...new Set(errors)];
}
