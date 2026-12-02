export const LYRIC_ESSAY_COMPOSITIONS = Object.freeze([
  "wide establishing shot", "environmental wide shot", "medium shot", "medium two-shot",
  "close portrait", "profile close-up", "over-the-shoulder shot", "rear follow shot",
  "point-of-view shot", "top-down detail shot", "macro object insert",
  "foreground-obstructed shot", "silhouette wide shot", "low-angle tracking shot",
  "high-angle observational shot", "reflection shot"
]);
const wordCount = value => String(value ?? "").trim().split(/\s+/u).filter(Boolean).length;
const normalize = value => String(value ?? "").toLocaleLowerCase("en-CA").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/gu, " ");
const conceptAnchorStopWords = new Set(["about", "action", "after", "another", "attention", "before", "care", "choice", "clear", "collective", "community", "compassion", "compassionate", "conflict", "connection", "culture", "defensive", "different", "dignity", "divine", "earlier", "event", "fear", "goodness", "healing", "human", "judgment", "later", "love", "mutual", "outcome", "person", "people", "presence", "recognition", "restorative", "reveal", "revealing", "safety", "shared", "shift", "shows", "specific", "story", "situation", "their", "through", "transforming", "trust", "understanding", "visible", "vulnerability", "within"]);
const genericCharacterNames = new Set(["protagonist", "antagonist", "stranger", "observer", "helper", "neighbor", "neighbour", "newcomer", "bystander", "person", "woman", "man", "group", "family", "crowd"]);
export const LYRIC_ESSAY_CHARACTER_NAMES = Object.freeze(["Ari", "Elara", "Elena", "Elias", "Imani", "Jordan", "Kael", "Mara", "Maya", "Nadia", "Owen", "Ravi", "Tessa", "Yiniana"]);
const personNameSchema = { type: "string", enum: LYRIC_ESSAY_CHARACTER_NAMES };
const lyricImageNouns = /\b(?:armor|stone|angels?|barriers?|walls?|dust|light|gates?|shadows?|sun|eyes?)\b/iu;
const rejectedStoryEngine = /\b(?:shelter|blanket|resource scarcity|hoard(?:ing)?|food bank|food pantry|charit(?:y|able)|garden|gardening|workshop|mural|coffee shop|workplace presentation|public presentation|public speaking|speaking engagement|audience|performance review|job review|job interview|workplace evaluation|career setback|job setback|meal\w*|potluck|block party|park design|planning session|cartographer|mapmaker|blank map|(?:group|community|communal|collaborative|team) project|(?:community|communal) cleaning project|cleaning project|clean-up drive|cleanup drive|community council|council meeting|city council|council chamber|zoning law|committee debate|facilitated dialogue|support group|care protocol|slip(?:s|ped)? on ice|falls? on ice|retired judge|former defendant|bar association|courtroom|court culture|landlord|tenant|lease|parking policy|school administrator|school council|expulsion|formal hearing|policy restriction|written appeal|handwritten note|payment plan|debt|inheritance|anonymous donation|quiet donation|donat\w*.{0,30}inheritance|trauma|crisis|terrified child|child in danger|child endanger\w*)\b/iu;
const repeatedLowStakesPlot = /\b(?:shared work file|project file|computer file|delet\w*.{0,50}\bfile\b|professional incompetence|video call|online reply|miss(?:es|ed)? (?:the )?(?:train|bus|deadline|appointment)|forgot(?:ten)? (?:the )?(?:deadline|appointment)|crowded train|train station|cut\w* in line|queue|deadlines?|calendar|schedule a (?:realistic )?(?:recovery|catch[- ]up|work) plan|cancel\w*.{0,40}\b(?:trip|celebration|gathering|reunion|party|visit)|(?:trip|celebration|gathering|reunion|party|visit)\b.{0,40}\bcancel\w*|stranger.{0,50}(?:heavy cart|grocery|package)|neighbor.{0,50}(?:heavy cart|grocery|package)|neighbour.{0,50}(?:heavy cart|grocery|package))\b/iu;
const musicPerformancePlot = /\b(?:choir|rehearsal|audition|concert|singer|musician|songwriter|performing)\b/iu;
const healthcareCrisisPlot = /\b(?:nurse|hospital|clinic|diagnosis|medical decision|clinical detachment|patient's family)\b/iu;
const physicallyDangerousFearPlot = /\b(?:balcon(?:y|ies)|cliff(?:side)?|precipice|ledge|roof\s+edge|rushing\s+water|oncoming\s+traffic|dangerous\s+height|near[- ]miss|collision|crash|swerv\w*|fear\s+of\s+falling|fear\s+of\s+drowning)\b/iu;
const selfJudgmentConcept = /\b(?:self[- ]judg\w*|judg\w*.{0,40}\b(?:herself|himself|themselves|myself|their\s+own\s+(?:fear|anxiety|emotion)|her\s+own\s+(?:fear|anxiety|emotion)|his\s+own\s+(?:fear|anxiety|emotion)|vulnerability|weakness)|(?:convinced|believ\w*|think\w*|interpret\w*|mistak\w*).{0,100}\b(?:fear|feeling|emotion|mistake|anxiety|shame|fatigue|trembling|vulnerability|weakness|failure|not\s+ready|unworthy)\b|(?:fear\w*|worr\w*).{0,80}\b(?:means|shows|reveals?|proves?)\b.{0,40}\b(?:weak|failure|unworthy|unlovable|bad|flawed)\b|(?:shame|ashamed|unworthy|worthless|failure|unlovable|self[- ]blame|self[- ]criticism)|(?:fear|anxiety|emotion|mistake)\b.{0,50}\b(?:proof|verdict|identity|failure|unworthy|unlovable|weakness|bad\s+person)\b)/iu;
const literalLyricPropPlot = /\b(?:build\w*|construct\w*|smash\w*|tear\w*|break\w*|crack\w*|shatter\w*|melt\w*|remove\w*|open\w*|close\w*|walk\s+through)\b.{0,45}\b(?:stone\s+wall|wall|gate|door|armor|angel|lantern)\b|\b(?:stone\s+wall|wall|gate|door|armor|angel|lantern)\b.{0,45}\b(?:build\w*|construct\w*|smash\w*|tear\w*|break\w*|crack\w*|shatter\w*|melt\w*|remove\w*|open\w*|close\w*|walk\s+through)\b/iu;
const literalBoundarySituation = /\b(?:fence(?:\s+line)?|property\s+(?:line|boundary)|boundary\s+dispute|shared\s+boundary|shared\s+gate|driveway\s+(?:dispute|argument|conflict)|(?:dispute|argument|conflict)\s+(?:over|about)\s+(?:the\s+)?driveway)\b/iu;
const earnedCareReveal = /\b(?:reveals?|discovers?|learns?|realizes?|finds?|shares?|turns?\s+out)\b.{0,100}\b(?:new\s+parent|story\s+of\s+(?:loss|grief|trauma)|hidden\s+(?:need|hardship|struggle|fear)|secret\s+(?:need|hardship|struggle|fear)|(?:had\s+been|was)\s+trying\s+to\s+(?:help|protect|rescue|donate|report))\b/iu;
const giftProofPlot = /\b(?:anonymous|unasked|unexpected)\s+(?:gift|present)\b|\b(?:leave\w*|give\w*|offer\w*|deliver\w*)\b.{0,50}\b(?:gift|present|basket|fruit|flowers?)\b|\b(?:gift|basket|flowers?|fruit)\b.{0,50}\b(?:reveal\w*|prove\w*|show\w*)\b/iu;
const refreshmentConversationPlot = /\b(?:share|offer|serve|pour|invite\w*)\b.{0,40}\b(?:tea|coffee|drink|meal|food|snack|dinner|lunch)\b/iu;
const foodTaskPlot = /\b(?:baker|bakery|bake\w*|bread|loav(?:e|es)|sourdough|dough|recipe|oven|kitchen|cook\w*|meal|potluck)\b/iu;
const lowInformationGesture = /\b(?:uncross\w*|cross\w*|lower\w*\s+(?:their|his|her)?\s*(?:arms?|hands?|guard)|raise\w*\s+(?:their|his|her)?\s*(?:arms?|hands?)|clutch\w*\s+(?:their|his|her|own)?\s*(?:chest|heart)|(?:place|put|rest)\w*\s+(?:their|his|her)?\s*(?:hand|hands?|fingers?)\s+(?:on|over|against)\s+(?:their|his|her)?\s*(?:chest|heart|wrist|arm|shoulder)|take\w*\s+(?:a\s+)?(?:slow\s+)?breath|breathe\w*|exhal\w*|close\w*\s+(?:their|his|her)?\s*eyes|eye contact|meet\w*\s+(?:their|his|her)?\s*gaze|look\w*\s+(?:into|at)\s+(?:their|his|her)?\s*eyes|lean\w*\s+forward|posture|shoulders?\s+(?:drop|relax|soften)|tension\s+(?:shift|soften|release)|shared silence|shared sense|shared stillness|joined hands|room(?:'s)? temperature|group\s+(?:forms?|gathers?)\s+(?:into\s+)?a\s+circle|smil\w*|sit\w*\s+(?:calmly|together|near)|relax\w*\s+together|walk\w*\s+(?:slowly\s+)?together|stand\w*\s+together|radiat\w*\s+(?:warmth|relief|love))\b/iu;
const observableStoryAction = /\b(?:accus\w*|apolog\w*|admit\w*|confess\w*|correct\w*|confront\w*|discover\w*|find\w*|return\w*|reveal\w*|show\w*|witness\w*|overhear\w*|notic\w*|recogniz\w*|protect\w*|rescu\w*|repair\w*|deliver\w*|bring\w*|give\w*|share\w*|offer\w*|ask\w*|refus\w*|stop\w*|call\w*|report\w*|sign\w*|pay\w*|restore\w*|prevent\w*|save\w*|leave\w*|arrive\w*|approach\w*|enter\w*|join\w*|invite\w*|help\w*|support\w*|welcome\w*|organize\w*|explain\w*|tell\w*|warn\w*|replac\w*|withdr\w*|build\w*|carr\w*|lift\w*|serve\w*|work\w*|resign\w*|cancel\w*|publish\w*|defend\w*|accept\w*|forgive\w*|begin\w*|start\w*|open\w*|close\w*|create\w*|make\w*|prepare\w*|transfer\w*|reimburse\w*|write\w*|read\w*|send\w*|answer\w*|produce\w*|recover\w*|catch\w*|file\w*|investigat\w*|fix\w*|resolv\w*|volunteer\w*|contribute\w*|complet\w*|continu\w*|resum\w*|paint\w*|perform\w*|present\w*|lead\w*|plant\w*|cross\w*|rehears\w*|speak\w*|miss\w*|fail\w*|spill\w*|slip\w*|drop\w*|break\w*|fall\w*|stumble\w*|cook\w*|study\w*|practice\w*|restart\w*|rejoin\w*|submit\w*|dance\w*|play\w*|compete\w*|race\w*|sing\w*)\b/iu;
const evidenceVerb = /\b(?:discover\w*|find\w*|witness\w*|see\w*|watch\w*|observe(?:s|d|ing)?|notice\w*|overhear\w*|learn\w*|return\w*|reveal\w*|show\w*|prove|proves|proved|proving|admit\w*|confess\w*|explain\w*|report\w*|produce\w*|bring\w*|catch\w*|recover\w*|prevent\w*|protect\w*|help\w*|share\w*|speak\w*|tell\w*|hear\w*|ask\w*|question\w*|perform\w*|write\w*|miss\w*|forget\w*|fail\w*|spill\w*|slip\w*|drop\w*|break\w*|fall\w*|stumble\w*|interrupt\w*|arrive\w*|leave\w*|enter\w*|cancel\w*|lose\w*|win\w*|receive\w*|end\w*|reject\w*|dismiss\w*|argue\w*|withdraw\w*|delete\w*)\b/iu;
const directHumanFeedbackEvent = /\b(?:critic\w*|critiqu\w*|deliver\w*|interrupt\w*|correct\w*|challenge\w*)\b/iu;
const consequentialHumanAction = /\b(?:apolog\w*|admit\w*|confess\w*|correct\w*|confront\w*|return\w*|protect\w*|repair\w*|deliver\w*|bring\w*|give\w*|share\w*|offer\w*|ask\w*|refus\w*|call\w*|report\w*|prevent\w*|save\w*|leave\w*|arrive\w*|approach\w*|enter\w*|join\w*|invite\w*|help\w*|welcome\w*|explain\w*|describ\w*|propos\w*|tell\w*|warn\w*|build\w*|carr\w*|serve\w*|work\w*|resign\w*|cancel\w*|publish\w*|defend\w*|create\w*|prepare\w*|transfer\w*|reimburse\w*|send\w*|answer\w*|file\w*|investigat\w*|resolv\w*|volunteer\w*|contribute\w*|complet\w*|resum\w*|present\w*|lead\w*|attend\w*|pray\w*|visit\w*|confid\w*|disclos\w*|negotiate\w*|speak\w*|sing\w*|dance\w*|submit\w*|stay\w*|produce\w*|vote\w*|sign\w*|adopt\w*|implement\w*|pass\w*|revise\w*|restore\w*|mentor\w*|receive\w*)\b/iu;
const concreteEmergencyEvent = /\b(?:flood\w*|rescu\w*|blackout\w*|plung\w*|shatter\w*|ruptur\w*|cut(?:s|ting)?\s+off|disable\w*|trap\w*|strik\w*|collapse\w*|storm\w*|drown\w*|evacuat\w*|burst\w*|outage\w*)\b/iu;
const observableHumanConflict = /\b(?:accus\w*|argu\w*|blam\w*|block\w*|challeng\w*|confront\w*|disagree\w*|dismiss\w*|exclude\w*|interrupt\w*|misread\w*|misunderstand\w*|reject\w*|refus\w*|shout\w*|snapp\w*|turn\w*\s+away|walk\w*\s+out)\b/iu;
const consequentialOutcomeAction = /\b(?:establish\w*|form\w*|mobiliz\w*|attract\w*|draw\w*|fill\w*|distribut\w*|insulat\w*|evacuat\w*|rescu\w*|secure\w*|shelter\w*|organize\w*|sustain\w*|ensure\w*|coordinate\w*|transform\w*|enable\w*|fund\w*|hire\w*|gain\w*.{0,50}\b(?:financial|housing|payment|income|safety|security|access|rights|resources|stability)\b)\b/iu;
const consequentialInteractionChange = /\b(?:conversation|exchange|discussion|interaction|dialogue|relationship)\b.{0,80}\b(?:shift\w*|turn\w*|change\w*|move\w*|become\w*|open\w*|deescalat\w*)\b|\b(?:shift\w*|turn\w*|change\w*|move\w*|become\w*|open\w*|deescalat\w*)\b.{0,80}\b(?:conversation|exchange|discussion|interaction|dialogue|relationship)\b|\baccept\w*.{0,50}\b(?:invitation|offer|request)\b|\b(?:invitation|offer|request)\b.{0,50}\baccept\w*|\b(?:pause|stop)\w*.{0,60}\blisten\w*\b|\bagree\w*.{0,40}\b(?:meet|reconnect|talk|visit)\b/iu;
const concreteHandoff = /\bhand\w*\s+(?:(?:it|them|this|that)\s+(?:to|over\s+to)\s+[\p{L}-]+|(?:[\p{L}-]+\s+){0,2}(?:pen|tool|book|paper|object|item|document|key|marker|piece|folder|file|device|part)\b)/iu;
const conceptSituationalAnchor = /\b(?:at|before|during|after|when|while|once|until)\b|\bin\s+(?:a|an|the)\s+[\p{L}-]+(?:\s+[\p{L}-]+){0,2}\b/iu;
const conceptConsequentialChoice = /\b(?:accept\w*|apolog\w*|approach\w*|change\w*|continu\w*|correct\w*|decid\w*|delete\w*|leave\w*|move\w*|reconsider\w*|repair\w*|respond\w*|return\w*|rejoin\w*|retract\w*|resume\w*|rewrite\w*|send\w*|stay\w*|treat\w*|withdraw\w*|choos(?:e|es|ing|en)|chose|step\w*\s+(?:aside|back|forward)|turn\w*\s+back|turn\w*\s+away|walk\w*\s+away|let\w*\s+.{1,40}\s+leave)\b/iu;
const conceptObservableAction = /\b(?:apolog\w*|ask\w*|attend\w*|cancel\w*|complete\w*|decid\w*|delete\w*|finish\w*|join\w*|leave\w*|reenter\w*|rejoin\w*|repair\w*|return\w*|resume\w*|restart\w*|rewrite\w*|respond\w*|send\w*|speak\w*|withdraw\w*|serv(?:e|es|ed|ing)|coast\w*|walk\w*\s+away|step\w*\s+(?:aside|back|forward)|take\s+part|let\w*\s+.{1,40}\s+(?:choose|leave|decline|refuse|act|go|coast))\b/iu;
const conceptSpecificAction = /\b(?:accus\w*|admit\w*|apolog\w*|ask\w*|attend\w*|cancel\w*|catch\w*|complete\w*|continu\w*|correct\w*|declin\w*|disclos\w*|enter\w*|finish\w*|give\w*|invite\w*|join\w*|leave\w*|participat\w*|propos\w*|rejoin\w*|repair\w*|return\w*|resume\w*|retract\w*|revis\w*|signal\w*|speak\w*|step\w*|wait\w*|withdraw\w*|visit\w*|volunteer\w*)\b/giu;
const conceptTriggerEvidence = /\b(?:accus\w*|argu\w*|blam\w*|block\w*|challeng\w*|critic\w*|critiqu\w*|correct\w*|confront\w*|declin\w*|disagree\w*|dismiss\w*|deni\w*|exclude\w*|interrupt\w*|misread\w*|misunderstand\w*|mock\w*|ridicul\w*|reject\w*|refus\w*|shout\w*|snapp?\w*|turn\w*\s+away|walk\w*\s+out|miss\w*|fail\w*|lose\w*|forget\w*|cancel\w*|receive\w*|discover\w*|witness\w*|overhear\w*|report\w*|arrive\w*|leave\w*|return\w*|pack\w*.{0,25}\bbag|spill\w*|drop\w*|break\w*|fall\w*|stumble\w*)\b/iu;
const conceptTriggerEvidenceExtra = /\b(?:delete\w*|shatter\w*|criticiz\w*|interrupt\w*|miss\w*)\b/iu;
const conceptActionVerbExtra = /\b(?:gather\w*|rebuild\w*|reconstruct\w*|recover\w*|restore\w*|withdraw\w*|declin\w*|remov\w*|set\w*\s+(?:a\s+)?boundary|take\s+responsibility|accept\w*\s+(?:(?:full|personal|complete|own)\s+)?responsibility)\b/iu;
const selfDirectedComfort = /\b(?:speak|talk|say|whisper)\w*\b.{0,70}\b(?:to|with)\b.{0,40}\b(?:their|his|her|own)\b.{0,35}\b(?:hands?|body|fear|anxiety|emotion|self|heart|thoughts?)\b|\bself[- ]sooth\w*\b/iu;
const conceptActionNeedsEvidence = value => lowInformationGesture.test(String(value ?? "")) || selfDirectedComfort.test(String(value ?? "")) || dialogueOnlyAction(value);
const conceptHasVisibleConsequence = value => {
  const text = String(value ?? "").replace(/\b(?:remain|stays?)\s+present\b/giu, " ");
  return hasConsequentialHumanOutcome(text) && !actionNeedsEvent(text);
};
const distinctConceptActions = (first, later) => {
  const similarity = storyActionSimilarity(first, later);
  return !similarity || similarity.shared < 3 || similarity.score < 0.62;
};
const repeatsRejectedConceptEventAndAction = (option, priorCandidates = []) => {
  const currentEvents = [option?.firstSituation, option?.laterSituation].map(value => String(value ?? ""));
  const currentActions = [option?.firstAction, option?.laterAction].map(value => String(value ?? ""));
  return (Array.isArray(priorCandidates) ? priorCandidates : []).some(candidate => {
    if (!candidate || typeof candidate !== "object") return false;
    const priorEvents = [candidate.firstSituation, candidate.laterSituation].map(value => String(value ?? ""));
    const priorActions = [candidate.firstAction, candidate.laterAction].map(value => String(value ?? ""));
    return currentEvents.some((event, eventIndex) => priorEvents.some((priorEvent, priorIndex) => {
      const eventOverlap = storyActionSimilarity(event, priorEvent);
      const actionOverlap = storyActionSimilarity(currentActions[eventIndex], priorActions[priorIndex]);
      return Boolean(eventOverlap && eventOverlap.shared >= 4 && eventOverlap.score >= 0.5
        && actionOverlap && actionOverlap.shared >= 4 && actionOverlap.score >= 0.45);
    }));
  });
};
const hasSpecificActionsAcrossSituations = premise => {
  const text = String(premise ?? "");
  const laterPosition = text.search(linkedVignetteDevelopment);
  if (laterPosition < 0) return false;
  const firstSituation = text.slice(0, laterPosition);
  const laterSituation = text.slice(laterPosition);
  return (firstSituation.match(conceptSpecificAction) ?? []).length > 0
    && (laterSituation.match(conceptSpecificAction) ?? []).length > 0;
};
const nonHumanCareSubject = /\b(?:animal|dog|cat|puppy|kitten|stray)\b/iu;
const textDrivenStoryPremise = /\b(?:email|e-mail|text message|text|letter|note|document|screen|chat|direct message)\b/iu;
const trivialMishapPlot = /\b(?:stranger|someone|person|passerby)\s+(?:accidentally\s+)?bump\w*\b|\b(?:drop(?:s|ped|ping)?|spill(?:s|ed|ing)?|trip(?:s|ped|ping)?|stumble(?:s|d|ing)?|break(?:s|ing|roke|roken)?)\b.{0,60}\b(?:bag|basket|handbag|contents|items|toy|cup|mug|glass|dish|bowl|plate|vase|jar|ornament|photo|picture|frame|tool|object|groceries|keys)\b|\b(?:bag|basket|handbag|contents|items|toy|cup|mug|glass|dish|bowl|plate|vase|jar|ornament|photo|picture|frame|tool|object|groceries|keys)\b.{0,60}\b(?:drop(?:s|ped|ping)?|spill(?:s|ed|ing)?|trip(?:s|ped|ping)?|stumble(?:s|d|ing)?|break(?:s|ing|roke|roken)?)\b/iu;
const childHelperStory = /\b(?:help(?:s|ed|ing)|guid\w*|comfort\w*|support\w*|assist\w*|offer\w*)\b.{0,70}\b(?:child|kid|stranger|newcomer|neighbor|neighbour|passerby)\b|\b(?:child|kid|stranger|newcomer|neighbor|neighbour|passerby)\b.{0,70}\b(?:help(?:s|ed|ing)|guid\w*|comfort\w*|support\w*|assist\w*|offer\w*)\b/iu;
const linkedVignetteDevelopment = /\b(?:later|elsewhere|another\s+(?:day|place|situation|setting|moment)|in\s+a\s+(?:new|different|separate)\s+(?:place|situation|setting)|the\s+(?:next|final)\s+vignette|at\s+another\s+time)\b/iu;
const observableHumanEvent = value => observableStoryAction.test(String(value ?? "")) || concreteHandoff.test(String(value ?? "")) || concreteEmergencyEvent.test(String(value ?? "")) || consequentialOutcomeAction.test(String(value ?? "")) || consequentialInteractionChange.test(String(value ?? ""));
const hasConsequentialHumanOutcome = value => consequentialHumanAction.test(String(value ?? "")) || concreteHandoff.test(String(value ?? "")) || consequentialOutcomeAction.test(String(value ?? "")) || consequentialInteractionChange.test(String(value ?? ""));
const hasObservableStoryEvidence = value => evidenceVerb.test(String(value ?? "")) || directHumanFeedbackEvent.test(String(value ?? "")) || concreteEmergencyEvent.test(String(value ?? "")) || observableHumanConflict.test(String(value ?? ""));
const vagueTurningEvent = /\b(?:lower\w*\s+(?:their|his|her)?\s*guard|uncross\w*\s+(?:their|his|her)?\s*arms|clutch\w*\s+(?:their|his|her|own)?\s*(?:chest|heart)|take\w*\s+(?:a\s+)?(?:slow\s+)?breath|breathe\w*|close\w*\s+(?:their|his|her)?\s*eyes|eye contact|shared silence|quiet vulnerability|open\w*\s+(?:up|their heart)|posture\s+(?:softens?|relaxes?)|tension\s+(?:softens?|releases?))\b/iu;
const textDependentEvidence = /\b(?:discover\w*|find\w*|uncover\w*)\b.{0,100}\b(?:receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b|\b(?:read\w*|show\w*|display\w*|reveal\w*|explain\w*|prove\w*)\b.{0,100}\b(?:notes?|letters?|messages?|emails?|texts?|signs?|documents?|folders?|labels?|screens?|receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b|\b(?:notes?|letters?|messages?|emails?|texts?|signs?|documents?|folders?|labels?|screens?|receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b.{0,100}\b(?:read\w*|say\w*|reveal\w*|show\w*|display\w*|explain\w*|prove\w*|written|handwritten|printed|text)\b/iu;
const textDependentSceneAction = /\b(?:read\w*|writ\w*|show\w*|display\w*|reveal\w*|explain\w*|say\w*)\b.{0,50}\b(?:notes?|letters?|messages?|emails?|texts?|signs?|documents?|folders?|labels?|screens?|papers?|lists?|receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b|\b(?:discover\w*|find\w*|uncover\w*)\b.{0,50}\b(?:receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b|\b(?:notes?|letters?|messages?|emails?|texts?|signs?|documents?|folders?|labels?|screens?|papers?|lists?|receipts?|records?|ledgers?|invoices?|forms?|paperwork|contracts?|certificates?|statements?)\b.{0,50}\b(?:read\w*|writ\w*|show\w*|display\w*|reveal\w*|explain\w*|say\w*)\b/iu;
const dialogueAction = /\b(?:ask\w*|invite\w*|admit\w*|confess\w*|listen\w*|share\w*|tell\w*|speak\w*|explain\w*|describe\w*|discuss\w*|debate\w*|argue\w*|apolog\w*|forgiv\w*)\b/iu;
const enactedDialogueChoice = /\b(?:ask\w*.{0,45}\b(?:specific|clarifying|direct)\s+(?:question|concern)|ask\w*.{0,35}\bhow\s+to\b|stop\w*\s+(?:their\s+)?(?:defensive\s+)?(?:retreat|withdrawal|shout\w*|argu\w*|prepar\w*\s+)?(?:counter[- ]?argument|rebuttal|reply|retort|interruption|retreat|withdrawal|shout\w*|argu\w*)|pause\w*\s+(?:their\s+)?(?:defensive\s+)?(?:shout\w*|argu\w*|retort\w*)|step\w*\s+(?:back|aside|away)|turn\w*\s+(?:back|toward\s+(?:their\s+)?(?:partner|sibling|sister|brother|friend))|leave\w*\s+.{0,30}\b(?:instead|rather)|rejoin\w*|return\w*\s+to|remain\w*\s+in|stay\w*\s+in)\b/iu;
const consequentialVisibleAction = /\b(?:miss\w*|fail\w*|drop\w*|lose\w*|return\w*|correct\w*|retract\w*|withdraw\w*|protect\w*|repair\w*|deliver\w*|bring\w*|refus\w*|cancel\w*|report\w*|file\w*|pay\w*|vote\w*|sign\w*|restore\w*|transfer\w*|resign\w*|publish\w*|leave\w*|arrive\w*|enter\w*|join\w*|carry\w*|open\w*|close\w*|block\w*|unlock\w*|build\w*|plant\w*|cook\w*|organize\w*|hand\w*|remove\w*|replace\w*|reassign\w*|grant\w*|deny\w*|hire\w*|fire\w*|evict\w*|suspend\w*|commit\w*|reconsider\w*|decide\w*|choose\w*|sell\w*|buy\w*|lock\w*|release\w*|move\w*|provide\w*|approve\w*|reject\w*|attend\w*|reschedule\w*|take\s+responsibility)\b/iu;
const dialogueOnlyAction = value => {
  const text = String(value ?? "").replace(/\b(?:am|is|are|was|were|be|been|being)\s+protecting\s+against\b/giu, "");
  return dialogueAction.test(text) && !enactedDialogueChoice.test(text) && !consequentialVisibleAction.test(text) && !consequentialOutcomeAction.test(text) && !consequentialInteractionChange.test(text);
};
const validateCausalStoryFoundation = foundation => {
  const errors = [];
  const cast = Array.isArray(foundation?.cast) ? foundation.cast : [];
  const castNames = cast.map(firstName).filter(Boolean).join(", ") || "none yet";
  for (const field of ["humanProblem", "finalChorusPayoff"]) {
    if (namedCastReferences(foundation?.[field], cast) < 1) errors.push("story " + field + " must identify the named lead from the accepted cast (" + castNames + "); do not use role labels such as protagonist or neighbor");
  }
  const misspelledName = nearMissCastName([foundation?.humanProblem, foundation?.triggerEvent, foundation?.newUnderstanding, foundation?.responseChoice, foundation?.earnedOutcome, foundation?.finalChorusPayoff].join(" "), cast);
  if (misspelledName) errors.push("story causal fields contain near-miss cast name " + misspelledName + "; use the exact accepted spelling (" + castNames + ")");
  if (!/\b(?:mistak\w*|assum\w*|believ\w*|convin\w*|think\w*|suspect\w*|judg\w*|interpret\w*|feel\w*|accus\w*|misread\w*|misunderstand\w*|misinterpret\w*)\b/iu.test(String(foundation?.humanProblem ?? ""))) {
    errors.push("story humanProblem must state a specific judgment or belief about fear, self, or another person");
  }
  const humanProblem = String(foundation?.humanProblem ?? "");
  const turningEvent = String(foundation?.triggerEvent ?? "");
  const trivialMishap = /\b(?:drop(?:s|ped|ping)?|spill(?:s|ed|ing)?|break(?:s|ing|roke|oken)?|shatter(?:s|ed|ing)?)\b.{0,60}\b(?:coffee|cup|mug|glass|bottle|bowl|soup|plate|dish|tool|letter|object|vase|bag|basket|handbag|contents|items|toy|groceries|keys)\b|\b(?:coffee|cup|mug|glass|bottle|bowl|soup|plate|dish|tool|letter|object|vase|bag|basket|handbag|contents|items|toy|groceries|keys)\b.{0,60}\b(?:drop(?:s|ped|ping)?|spill(?:s|ed|ing)?|break(?:s|ing|roke|oken)?|shatter(?:s|ed|ing)?)\b|\b(?:stranger|someone|person|passerby)\s+(?:accidentally\s+)?bump\w*\b/iu;
  if (wordCount(turningEvent) < 8 || wordCount(turningEvent) > 45 || !hasObservableStoryEvidence(turningEvent) || vagueTurningEvent.test(turningEvent)) {
    errors.push("story triggerEvent must be a concrete, observable event that changes what the character can understand, not a posture cue or symbolic gesture");
  }
  if (trivialMishap.test(turningEvent)) errors.push("story triggerEvent must come from an emotionally meaningful human situation, not a routine spill, dropped household object, or broken dish");
  if (textDependentEvidence.test(turningEvent)) errors.push("story triggerEvent must communicate through observable action, not information viewers would have to read on a note, screen, label, or document");
  if (!/\b(?:realiz\w*|learn\w*|understand\w*|recogniz\w*|discover\w*|see\w*|perceiv\w*|reveal\w*|show\w*|clarif\w*|correct\w*|revise\w*|(?:does|do|did)\s+not\s+(?:mean|prove)|not\s+(?:proof|evidence|a\s+verdict)|rather\s+than)\b/iu.test(String(foundation?.newUnderstanding ?? ""))) {
    errors.push("story newUnderstanding must say what the evidence makes a character understand");
  }
  for (const field of ["responseChoice", "earnedOutcome", "finalChorusPayoff"]) {
    if (!hasConsequentialHumanOutcome(foundation?.[field]) || actionNeedsEvent(foundation?.[field])) {
      errors.push("story " + field + " must show a consequential action or outcome, not a change in posture or feeling alone");
    }
  }
  if (!/\b(?:later|next|afterward|afterwards|now|again|another|new|earlier)\b/iu.test(String(foundation?.finalChorusPayoff ?? ""))) {
    errors.push("story finalChorusPayoff must make its later development explicit");
  }
  const payoffSimilarity = storyActionSimilarity(foundation?.earnedOutcome, foundation?.finalChorusPayoff);
  if (payoffSimilarity && payoffSimilarity.shared >= 3 && payoffSimilarity.score >= 0.62) {
    errors.push("story finalChorusPayoff must add a new later choice or consequence beyond earnedOutcome");
  }
  return errors;
};
const storyActionStopWords = new Set([
  "a", "about", "after", "again", "and", "around", "as", "at", "before", "by", "for", "from", "her", "him", "his", "in", "into", "it", "its", "of", "on", "onto", "or", "out", "over", "she", "that", "the", "their", "them", "then", "there", "they", "this", "through", "to", "up", "was", "while", "with", "without", "would", "you", "your",
  "accept", "accepts", "accepting", "allows", "becomes", "calm", "care", "chooses", "compassion", "continues", "deliberately", "demonstrates", "emotion", "fear", "feeling", "focus", "gentle", "gently", "her", "him", "internal", "judgment", "kindness", "learns", "love", "maya", "nadia", "nervous", "own", "person", "realizes", "recognizes", "shows", "steadily", "steady", "struggle", "tension", "understands", "worth"
]);
for (const name of LYRIC_ESSAY_CHARACTER_NAMES) storyActionStopWords.add(normalize(name));
const stemStoryActionWord = value => normalize(value)
  .split(" ")
  .map(word => word.replace(/(?:ing|ed|es|s)$/u, ""))
  .filter(word => word.length > 2 && !storyActionStopWords.has(word));
const storyActionSimilarity = (left, right) => {
  const leftTokens = new Set(stemStoryActionWord(left));
  const rightTokens = new Set(stemStoryActionWord(right));
  if (!leftTokens.size || !rightTokens.size) return 0;
  const shared = [...leftTokens].filter(token => rightTokens.has(token)).length;
  return { shared, score: shared / Math.min(leftTokens.size, rightTokens.size) };
};
export function validateLyricEssaySectionNovelty(section, previousSections = []) {
  const errors = [];
  const currentAction = String(section?.action ?? section?.storyAction ?? "");
  for (const previous of Array.isArray(previousSections) ? previousSections : []) {
    const previousAction = String(previous?.action ?? "");
    const similarity = storyActionSimilarity(currentAction, previousAction);
    if (similarity.shared >= 3 && similarity.score >= 0.62) {
      errors.push(`${section?.sectionId ?? "section"} repeats the core action from ${previous.sectionId ?? "an earlier section"}; add a new event, decision, or consequence`);
    }
  }
  return [...new Set(errors)];
}
const forbiddenMetaphorTransformations = Object.freeze([
  /\b(?:hardened|grey|gray|stone|concrete)\s+(?:[\p{L}]+\s+){0,2}(?:texture|barrier|wall|armor|jacket)\b/iu,
  /\b(?:barrier|wall|stone|armor|texture|surface)\b.{0,100}\b(?:crack\w*|fractur\w*|peel\w*|dissolv\w*|melt\w*|crumb\w*|shrink\w*|expand\w*|transform\w*|lower\w*|turn\w*\s+(?:into|to))\b/iu,
  /\b(?:remov\w*|tak(?:e|es|ing|en)\s+off|discard\w*|shed\w*|drop\w*)\b.{0,60}\b(?:coat|jacket|clothing|armor|shield)\b/iu,
  /\b(?:coat|jacket|clothing|armor|shield)\b.{0,60}\b(?:remov\w*|tak(?:e|es|ing|en)\s+off|discard\w*|shed\w*|drop\w*)\b/iu,
  /\b(?:crack|fissure|fracture)\b.{0,100}\b(?:light|glow|warmth)\b/iu,
  /\b(?:doorway|door frame|doorframe)\b.{0,70}\b(?:expand\w*|grow\w*|widen itself|dissolv\w*|transform\w*)\b/iu,
  /\b(?:rusted|iron|locked|closed|heavy|physical|front)\s+(?:[\p{L}]+\s+){0,1}(?:gate|door)\b/iu,
  /\b(?:gate|door)\b.{0,100}\b(?:fear|judg\w*|barrier|distance|defen\w*|symboli[sz]\w*|represent\w*|assum\w*)\b/iu,
  /\b(?:fear|judg\w*|barrier|distance|defen\w*|symboli[sz]\w*|represent\w*|assum\w*)\b.{0,100}\b(?:gate|door)\b/iu,
  /\b(?:inner|internal|from within)\s+(?:light|glow)\b/iu,
  /\b(?:light|glow)\b.{0,70}\b(?:emanat\w*|bleed\w*|pour\w* from within|come\w* from within)\b/iu,
  /\bYiniana\b.{0,100}\b(?:soften\w*|change\w*|warm\w*)\s+(?:the\s+)?(?:light|lighting|shadow|environment|weather)\b/iu,
  /\bYiniana\b.{0,80}\b(?:fade\w*|disappear\w*|materiali[sz]e\w*)\b/iu
]);
const metaphorTransformationFound = value => forbiddenMetaphorTransformations.some(pattern => pattern.test(String(value ?? "")));
const firstName = person => String(person?.role ?? "").trim().match(/^(?:(?:the|a|an)\s+)?([\p{Lu}][\p{L}'’-]*)/iu)?.[1] ?? "";
const namedCastReferences = (value, cast = []) => {
  const words = new Set(normalize(value).split(" "));
  return (Array.isArray(cast) ? cast : []).filter(person => words.has(normalize(firstName(person)))).length;
};
const editDistanceAtMostOne = (left, right) => {
  if (Math.abs(left.length - right.length) > 1) return false;
  let i = 0;
  let j = 0;
  let differences = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { i += 1; j += 1; continue; }
    differences += 1;
    if (differences > 1) return false;
    if (left.length > right.length) i += 1;
    else if (right.length > left.length) j += 1;
    else { i += 1; j += 1; }
  }
  return differences + Number(i < left.length || j < right.length) <= 1;
};
const nearMissCastName = (value, cast = []) => {
  const names = (Array.isArray(cast) ? cast : []).map(firstName).filter(Boolean);
  const allowed = new Set(names.map(name => name.toLocaleLowerCase("en-CA")));
  const sentenceWords = new Set(["Later", "Next", "Afterward", "Afterwards", "Then", "When", "During", "The", "A", "An", "At", "In"]);
  for (const match of String(value ?? "").matchAll(/\b[\p{Lu}][\p{L}'’-]{3,}\b/gu)) {
    const word = match[0];
    if (allowed.has(word.toLocaleLowerCase("en-CA")) || sentenceWords.has(word)) continue;
    if (names.some(name => editDistanceAtMostOne(word.toLocaleLowerCase("en-CA"), name.toLocaleLowerCase("en-CA")))) return word;
  }
  return "";
};
const storyConceptAnchors = value => new Set(normalize(value).split(" ")
  .map(word => word.replace(/(?:ing|ed|es|s)$/u, ""))
  .filter(word => word.length > 3 && !conceptAnchorStopWords.has(word) && !storyActionStopWords.has(word)));
const storyConceptAnchorOverlap = (premise, story) => {
  const anchors = storyConceptAnchors(premise);
  const storyWords = storyConceptAnchors(story);
  return [...anchors].filter(word => storyWords.has(word)).length;
};
const actionNeedsEvent = value => {
  const text = String(value ?? "");
  const withoutGestures = text.replace(/\b(?:uncross\w*\s+(?:their|his|her)?\s*arms?|lower\w*\s+(?:their|his|her)?\s*(?:arms?|hands?|guard)|raise\w*\s+(?:their|his|her)?\s*(?:arms?|hands?)|clutch\w*\s+(?:their|his|her|own)?\s*(?:chest|heart)|(?:place|put|rest)\w*\s+(?:their|his|her)?\s*(?:hand|hands?|fingers?)\s+(?:on|over|against)\s+(?:their|his|her)?\s*(?:chest|heart|wrist|arm|shoulder)|take\w*\s+(?:a\s+)?(?:slow\s+)?breath|breathe\w*|exhal\w*|close\w*\s+(?:their|his|her)?\s*eyes|eye contact|meet\w*\s+(?:their|his|her)?\s*gaze|look\w*\s+(?:into|at)\s+(?:their|his|her)?\s*eyes|lean\w*\s+forward|(?:their|his|her)?\s*posture|shoulders?\s+(?:drop|relax|soften)|tension\s+(?:shift|soften|release)|shared silence|shared sense(?:\s+of\s+[^,.]+)?|shared stillness|joined hands|room(?:'s)? temperature|group\s+(?:forms?|gathers?)\s+(?:into\s+)?a\s+circle|stand\w*\s+together|radiat\w*\s+(?:warmth|relief|love))/giu, " ");
  const internalCueOnly = /\b(?:stop\w*|begin\w*|start\w*|choose\w*|decide\w*|continue\w*)\b.{0,80}\b(?:fight\w*|resist\w*|suppress\w*|acknowledg\w*|notic\w*|accept\w*|feel\w*|fear|emotion\w*|anxiet\w*|shame|pain|distress|tension|gaze|breath\w*|posture|shoulders?|chest|hands?)\b/iu.test(text);
  if (internalCueOnly && !hasConsequentialHumanOutcome(text)) return true;
  return lowInformationGesture.test(text) && !observableHumanEvent(withoutGestures);
};
const rejectedLyricImageWords = (value, forbiddenMotifs = []) => {
  const words = new Set(normalize(value).split(" "));
  return (Array.isArray(forbiddenMotifs) ? forbiddenMotifs : [])
    .map(item => normalize(item))
    .filter(item => item && words.has(item));
};
const participantKey = value => normalize(value).replace(/^(?:the|a|an)\s+/u, "");
const roleName = person => participantKey(String(person?.role ?? "").split("(")[0]);
const sectionIdsFrom = cuts => [...new Set((Array.isArray(cuts) ? cuts : []).map(cut => String(cut?.sectionId ?? "").trim()).filter(Boolean))];
const cutIndexesFrom = cuts => (Array.isArray(cuts) ? cuts : []).map(cut => Number(cut?.index)).filter(Number.isFinite);

export function buildLyricEssayTreatmentSchema(sectionedCuts = [], { fixedCast = false, cast = [] } = {}) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const text = { type: "string", minLength: 1 };
  const shortText = { type: "string", minLength: 1, maxLength: 240 };
  const settingText = { type: "string", minLength: 5, maxLength: 120 };
  const finalChorusPayoff = { type: "string", minLength: 8, maxLength: 360 };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "visualProposition", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", ...(fixedCast ? [] : ["cast"]), "motifs", "sections", "finalChorusPayoff"],
    properties: {
      lesson: { type: "string", minLength: 8, maxLength: 360 },
      visualProposition: { type: "string", minLength: 8, maxLength: 500 },
      humanProblem: { type: "string", minLength: 12, maxLength: 360 },
      triggerEvent: { type: "string", minLength: 12, maxLength: 360 },
      newUnderstanding: { type: "string", minLength: 12, maxLength: 360 },
      responseChoice: { type: "string", minLength: 12, maxLength: 360 },
      earnedOutcome: { type: "string", minLength: 12, maxLength: 360 },
      ...(fixedCast ? {} : { cast: { type: "array", minItems: 1, maxItems: 4, items: {
        type: "object", additionalProperties: false, required: ["role", "design"], properties: { role: personNameSchema, design: shortText }
      } } }),
      motifs: { type: "array", minItems: 0, maxItems: 3, items: { type: "string", minLength: 2, maxLength: 32 } },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: {
        type: "object", additionalProperties: false,
        required: ["sectionId", "setting", "lyricIdea", "action", "change"],
        properties: {
          sectionId: { type: "string", enum: sectionIds }, setting: settingText,
          lyricIdea: shortText, action: shortText, change: shortText
        }
      } },
      finalChorusPayoff
    }
  };
}

export function buildLyricEssayMeaningSchema(sectionedCuts = []) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const text = { type: "string", minLength: 12, maxLength: 180 };
  const focus = { type: "string", enum: ["self", "another-person", "relationship", "community", "spiritual-relationship", "mixed", "unclear"] };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "sections"],
    properties: {
      lesson: { type: "string", minLength: 12, maxLength: 360 },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: {
        type: "object", additionalProperties: false,
        required: ["sectionId", "focus", "meaning"],
        properties: {
          sectionId: { type: "string", enum: sectionIds }, focus, meaning: text
        }
      } }
    }
  };
}

export function extractLyricTeachingContext(teachingCard = "") {
  const source = String(teachingCard ?? "").trim();
  if (!source) return "";
  const keepHeadings = new Set(["CARDINAL TRAINING SENTENCE", "TEACHING PROGRESSION", "CAUSATIVE AND CONSEQUENCE"]);
  const knownHeading = /^(?:SEED CONCEPT|CARDINAL TRAINING SENTENCE|TEACHING PROGRESSION|CAUSATIVE AND CONSEQUENCE|CARDINAL SCENES AND IDIOMS|BRIEF MEMORY PHRASES)$/u;
  const lines = source.split(/\r?\n/u);
  const selected = [];
  let active = false;
  for (const line of lines) {
    const trimmed = line.trim();
    const heading = trimmed.toLocaleUpperCase("en-CA");
    if (knownHeading.test(heading)) {
      active = keepHeadings.has(heading);
      if (active) selected.push(heading);
      continue;
    }
    if (active) selected.push(line);
  }
  return (selected.length ? selected.join("\n").trim() : source).slice(0, 4200);
}

const videoTeachingPrinciples = teachingCard => extractLyricTeachingContext(teachingCard)
  .replace(/offer a gentle hug to your own thoughts/giu, "relate to your thoughts with compassion")
  .replace(/heavy storms?/giu, "difficult emotions");

export function buildLyricEssayTreatmentReviewSchema() {
  return {
    type: "object", additionalProperties: false,
    required: ["pass", "notes"],
    properties: {
      pass: { type: "boolean" },
      notes: { type: "array", minItems: 0, maxItems: 4, items: { type: "string", minLength: 8, maxLength: 280 } }
    }
  };
}

export function buildLyricEssayTreatmentReviewPrompt({ sections = [], sectionMeanings = [], teachingCard = "", treatment = {} } = {}) {
  const source = (Array.isArray(sections) ? sections : []).map(section => ({
    sectionId: section.id ?? section.sectionId,
    lyrics: section.lines ?? section.lyrics
  }));
  return [
    "Independently review this proposed music-video treatment as a song-comprehension editor. The viewer has not read the lyrics and should understand the song's particular teaching from what people do and what changes.",
    "Compare the full lyrics and plain-language meaning map with the complete treatment. Judge whether the story's concrete choices, misunderstandings, consequences, and changes communicate this song's own ideas rather than a generic kindness montage or a sequence of abstract symbols.",
    "Look for a clear causal progression across sections. Repeated choruses should deepen, widen, or otherwise advance the idea; the bridge should add understanding; the final chorus should pay off that development; and the outro should resolve it. These are comprehension checks, not a required plot formula: do not demand a specific character, setting, prop, helper-recipient pattern, or story form.",
    "Check section-level novelty as part of comprehension: do not approve a whole song that repeats one task, object, support gesture, or setting with only different wording. A recurring task is acceptable only when each return shows a new decision or consequence that advances the teaching. Linked situations may follow one person's growing practice when that makes the song clearer.",
    treatment.sectionArc ? "Review the complete sectionArc before approving: check whether one task or activity dominates the entire song despite small variations. Require a meaningful progression of distinct situations and decisions, with rising application of the teaching. A single repair, craft, rehearsal, or work task stretched across all sections is repetitive unless its returns show genuinely different stakes and consequences." : "",
    "Check the full cause-and-consequence chain against this song: a person faces fear or a judgment about self or someone else; a consequential moment changes what they understand; they choose a compassionate response; and the choice changes what happens. Follow the meaning map instead of forcing an interpersonal misunderstanding when the song addresses a person's own emotions. Do not require anyone to enact a lyric metaphor literally. A confession of fear, posture softening, hand contact, breathing, smiling, walking, a group circle, or eye contact alone is not a story event or consequence. A changed interaction can be the consequence when people visibly move from accusation or defense to mutual listening or curiosity. Reject a wellness montage or generic kindness montage; each section needs a human decision in a real situation and a result that follows from it. Do not accept a small spill, dropped object, broken dish, completed meal, plant-care routine, or household chore as the central conflict or as a substitute for the song's human teaching. For a self-compassion song, do not make a contract, performance, job result, praise, forgiveness, or another person's approval prove that the character deserves compassion or has become worthy. The emotional lesson must remain true even if the practical outcome is uncertain or disappointing.",
    "For this song, verify that the story teaches its inner practice: the character notices an arising fear or feeling without condemning it, compassion changes how they relate to it, and this loosens the felt separation before compassion widens toward others. Reject a plot that substitutes an unrelated hardship for this practice, turns the song into a debate about doctrine, only changes how a person judges somebody else, or makes hidden generosity, rescue, documents, or helpful deeds prove worth. The story should make the Creator's love and goodness already present easier to recognize.",
    sectionMeanings.filter(section => section?.focus === "self").length > sectionMeanings.length / 2
      ? "This song is self-focused. Do not require the lead to rescue, comfort, advise, or serve another person to prove self-compassion. A supporting character may appear, but their distress, acceptance, or gratitude must not take over the story or cause the lead's inner change. Judge whether the lead's own changed response to fear is understandable from filmable actions."
      : "Keep any helping or relationship arc subordinate to the song's actual section meanings; do not add a helper-recipient plot by default.",
    teachingCard ? "Core teaching for context; the lyrics and meaning map remain the evidence:\n" + videoTeachingPrinciples(teachingCard) : "",
    "Judge lyric comprehension and progression first. The person whose choices carry the teaching may be any character the story needs; an optional guide or singer is never the subject by default and gets no screen-time reward. The song's lesson must be clear without Yiniana; approve a cameo only when it makes the teaching clearer. For self-compassion, judge the character's compassionate choice independently of outside success or approval.",
    "Do not approve literal lyric props or transformations: no physical gate or door standing for social distance, no stone or armor changing form, no lantern or glowing angel for inner goodness, and no changing light that substitutes for a human choice. Reject a literal metaphor only when the proposed treatment actually uses it as a prop or plot event; do not mistake metaphor words in the lyrics for a scene choice. Settings may contain ordinary architecture incidentally, but it must not drive or symbolize the plot.",
    "PASS only when a viewer could explain the song's lesson and progression from specific human actions without relying on lyric text, narration, or an unexplained visual metaphor. Otherwise return up to four concise, actionable notes explaining what is unclear, repetitive, generic, or unearned. Do not rewrite the treatment.",
    "Lyrics:\n" + JSON.stringify(source),
    "Meaning map:\n" + JSON.stringify(sectionMeanings),
    "Proposed treatment:\n" + JSON.stringify(treatment),
    "Return only JSON with pass and notes, matching the schema. A passing review has an empty notes array."
  ].join("\n\n");
}

export function validateLyricEssayTreatmentReview(review) {
  if (!review || typeof review !== "object" || Array.isArray(review)) return ["treatment review must be a JSON object"];
  const notes = Array.isArray(review.notes) ? review.notes : [];
  const errors = [];
  if (typeof review.pass !== "boolean") errors.push("treatment review must state pass as a boolean");
  if (!Array.isArray(review.notes) || notes.length > 4) errors.push("treatment review must provide up to four concise notes");
  if (notes.some(note => typeof note !== "string" || wordCount(note) < 2 || wordCount(note) > 45)) errors.push("each treatment review note must be 2 to 45 words");
  if (review.pass === true && notes.length) errors.push("a passing treatment review must have no repair notes");
  if (review.pass === false && !notes.length) errors.push("a rejected treatment review must explain at least one repair");
  return [...new Set(errors)];
}

export function buildLyricEssayMeaningPrompt({ sections = [], interpretation = "", teachingCard = "", primaryFocus = "" } = {}) {
  const source = (Array.isArray(sections) ? sections : []).map(section => ({
    sectionId: section.id ?? section.sectionId,
    sectionName: section.displayName ?? section.sectionName,
    lyrics: section.lines ?? section.lyrics
  }));
  return [
    "Interpret this complete song as a teacher and lyric analyst. This is a comprehension pass only: do not plan a story, setting, prop, motif, image, or camera shot.",
    "For each section, translate the lyrics into exactly one plain-language sentence of 5 to 24 words. Also label whose experience the section mainly addresses: self, another-person, relationship, community, spiritual-relationship, mixed, or unclear. Pronouns are evidence, not decoration, but they do not dictate the story's cast: 'we/us/our' can be inclusive language for a shared inner practice, and 'you/your' can invite the listener to apply the teaching to themselves. Use community only when the lyric describes interaction among distinct people; do not infer a group gathering from a plural pronoun alone. Use another-person or relationship only when the lyric actually describes a separate person or relationship. Track the actual shifts among 'we', 'our', and 'you' section by section; direct questions or imperatives such as 'Why hold the wall?' can address the listener without introducing another character. In this song, preserve the causal teaching: judging or fighting an arising fear makes separation feel solid; meeting the feeling with compassion instead reveals the Creator's love and goodness already present. Self-compassion matters, but do not flatten the whole song into private anxiety management or generic kindness toward other people. Explain metaphors as human ideas, not objects. Do not propose scenes, props, or actions, or repeat the lyrics' distinctive image words.",
    primaryFocus ? "Primary interpretive focus supplied for this song; check it against the lyrics and teaching card: " + primaryFocus : "",
    interpretation ? "Optional interpretive context; check it against the actual lyrics and correct it where needed: " + interpretation : "Interpret the full lyric, including repeated choruses, bridge and outro, before summarizing sections.",
    teachingCard ? "The song's teaching card is the interpretive anchor, especially its cardinal training sentence and teaching progression. Check each point against the lyrics; use it to resolve ambiguity, and do not copy its suggested scenes or imagery:\n" + teachingCard : "",
    "Song sections and lyrics:\n" + JSON.stringify(source),
    "Return concise JSON matching the schema: one whole-song lesson and one focus label plus meaning sentence per section. Keep the section IDs in order; make repeated choruses deepen the earlier meaning."
  ].join("\n\n");
}

export function translateLyricMetaphorsInMeaning(analysis) {
  if (!analysis || typeof analysis !== "object" || Array.isArray(analysis)) return analysis;
  const translate = value => String(value ?? "")
    .replace(/\bsocial\s+(?:barriers?|walls?)\b/giu, "perceived separation")
    .replace(/\b(?:barriers?|walls?)\s+(?:built\s+)?of\s+fear\b/giu, "perceived separation intensified by fear")
    .replace(/\bfear\s+barriers?\b/giu, "perceived separation intensified by fear")
    .replace(/\b(?:inner\s+)?angels?\b/giu, "goodness")
    .replace(/\b(?:heavy\s+)?stones?\b/giu, "rigid judgment")
    .replace(/\b(?:heavy\s+)?armor\b/giu, "defensive habits")
    .replace(/\bbarriers?\b/giu, "perceived separation")
    .replace(/\bwalls?\b/giu, "perceived separation")
    .replace(/\b(?:soft\s+)?dust\b/giu, "outdated assumptions")
    .replace(/\b(?:open\s+)?hands?\b/giu, "careful attention")
    .replace(/\b(?:morning\s+)?light\b/giu, "clear recognition")
    .replace(/\bshadows?\b/giu, "fear")
    .replace(/\b(?:closed\s+)?gates?\b/giu, "access")
    .replace(/\bdoors?\b/giu, "opportunities")
    .replace(/\bbreaks?\s+down\s+(?:(?:these|the)\s+)?perceived separation\b/giu, "reduces perceived separation")
    .replace(/\ba\s+(?:clear\s+)?ways?\s+forward\b/giu, "a clear way forward")
    .replace(/\b(?:a\s+)?clear\s+paths?\s+forward\b/giu, "a clear way forward")
    .replace(/\bpaths?\s+of\s+healing(?:\s+blue)?\b/giu, "healing journey")
    .replace(/\b(?:soft\s+)?hands?\s+poke\s+holes\b/giu, "careful attention challenges")
    .replace(/\b(?:healing\s+)?paths?\b/giu, "a way forward")
    .replace(/\b(?:the|our|a|an)\s+a\s+(?:clear\s+)?way forward\b/giu, "a clear way forward")
    .replace(/\bblocked\s+a\s+way forward\b/giu, "blocked choices")
    .replace(/\b(?:melts?|melting|dissolves?|dissolving)\s+(?:away\s+)?(?:the\s+)?(?:perceived separation|fear)\b/giu, "reduces fear and perceived separation")
    .replace(/\bfear\s+(?:melts?|dissolves?)(?:\s+away)?\b/giu, "fear subsides")
    .replace(/\bfear\s+turns?\s+into\s+clear recognition\b/giu, "fear gives way to understanding")
    .replace(/\binner\s+clear recognition\b/giu, "clearer understanding")
    .replace(/\bgood feelings\b/giu, "goodness")
    .replace(/\bperceived separation(?:\s+perceived separation)+\b/giu, "perceived separation")
    .replace(/\b(?:hold|holding)\s+(?:onto\s+)?perceived separation\s+up\b/giu, "keep themselves separate")
    .replace(/\bshine(?:s|d|ing)?\s+through\b/giu, "be recognized")
    .replace(/\b(?:warms?|warming)\s+(?:our\s+)?feelings\b/giu, "helps people feel cared for")
    .replace(/\b(?:love\s+)?warmth\b/giu, "care")
    .replace(/\bsun\b/giu, "hope")
    .replace(/\beyes?\b/giu, "understanding")
    .replace(/\bhearts?\b/giu, "feelings")
    .replace(/\b(?:morning\s+)?dew\b/giu, "relief")
    .replace(/\bwarmth\b/giu, "care")
    .replace(/\bdarkness\b/giu, "fear");
  return {
    ...analysis,
    lesson: translate(analysis.lesson),
    sections: (Array.isArray(analysis.sections) ? analysis.sections : []).map(section => ({
      ...section, meaning: translate(section?.meaning)
    }))
  };
}

export function validateLyricEssayMeaning(analysis, sectionedCuts = [], { primaryFocus = "" } = {}) {
  const errors = [];
  if (!analysis || typeof analysis !== "object" || Array.isArray(analysis)) return ["lyric meaning must be a JSON object"];
  if (wordCount(analysis.lesson) < 8 || wordCount(analysis.lesson) > 35) errors.push("meaning analysis needs a concise whole-song lesson of 8 to 35 words");
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const sections = Array.isArray(analysis.sections) ? analysis.sections : [];
  if (sections.length !== sectionIds.length) errors.push("meaning analysis must cover every song section");
  else for (const [index, sectionId] of sectionIds.entries()) {
    const section = sections[index];
    if (section?.sectionId !== sectionId) errors.push("meaning analysis section " + (index + 1) + " must be " + sectionId);
    if (!["self", "another-person", "relationship", "community", "spiritual-relationship", "mixed", "unclear"].includes(section?.focus)) errors.push(sectionId + " needs a valid focus label for whose experience the lyric addresses");
    if (wordCount(section?.meaning) < 5 || wordCount(section?.meaning) > 24) errors.push(sectionId + " needs one plain-language meaning sentence of 5 to 24 words");
    const lyrics = (Array.isArray(sectionedCuts) ? sectionedCuts : [])
      .filter(cut => String(cut?.sectionId ?? "").trim() === sectionId)
      .map(cut => String(cut?.text ?? cut?.lyric ?? cut?.line ?? ""))
      .join(" ");
    const speaksAsCollective = /\b(?:we|us|our|ours|ourselves)\b/iu.test(lyrics);
    const addressesSomeone = /\b(?:you|your|yours|yourself|yourselves)\b/iu.test(lyrics)
      || /\bwhy\s+(?:(?:do|would|should|must)\s+)?(?:hold|keep|carry|build|remain|stay)\b/iu.test(lyrics);
    const namesDistinctGroup = /\b(?:each other|one another|among us|between us|neighbors?|friends?|family|colleagues?|community)\b/iu.test(lyrics);
    if (primaryFocus === "self" && section?.focus === "community" && (speaksAsCollective || addressesSomeone) && !namesDistinctGroup) {
      errors.push(sectionId + " focus must not turn inclusive self-compassion language into a separate community story");
    }
    if (primaryFocus === "self" && section?.focus === "another-person" && addressesSomeone && !namesDistinctGroup) {
      errors.push(sectionId + " direct address invites the listener; it does not identify a separate person receiving care");
    }
  }
  const text = [analysis.lesson, ...sections.map(section => section?.meaning)].join(" ");
  if (lyricImageNouns.test(text)) errors.push("translate figurative lyric nouns into their human meaning without repeating the image words");
  if (/\b(?:video|image|scene|setting|camera|shot|motif|visual(?:ly)?)\b/iu.test(text)) errors.push("the comprehension pass must state the song's meaning only, without planning or describing visuals");
  return [...new Set(errors)];
}

export function buildLyricEssayStoryConceptSchema(form = "") {
  const forms = form ? [form] : ["single-throughline", "linked-vignettes", "ensemble"];
  const field = { type: "string", minLength: 8, maxLength: 180 };
  return {
    type: "object", additionalProperties: false,
    required: ["form", "firstSituation", "selfJudgment", "firstAction", "firstConsequence", "laterSituation", "laterAction", "laterConsequence", "teachingMeaning"],
    properties: {
      form: { type: "string", enum: forms },
      firstSituation: field,
      selfJudgment: field,
      firstAction: field,
      firstConsequence: field,
      laterSituation: field,
      laterAction: field,
      laterConsequence: field,
      teachingMeaning: field
    }
  };
}

export function normalizeLyricEssayStoryConcept(option) {
  if (!option || typeof option !== "object" || Array.isArray(option)) return option;
  const fields = ["firstSituation", "selfJudgment", "firstAction", "firstConsequence", "laterSituation", "laterAction", "laterConsequence", "teachingMeaning"];
  if (!fields.every(field => String(option[field] ?? "").trim())) return option;
  const sentence = value => String(value).trim().replace(/[.!?]+$/u, "");
  const premise = [
    "First situation: " + sentence(option.firstSituation),
    "Self-judgment: " + sentence(option.selfJudgment),
    "Compassionate first action: " + sentence(option.firstAction),
    "Immediate consequence: " + sentence(option.firstConsequence),
    "Later situation: " + sentence(option.laterSituation),
    "Changed later action: " + sentence(option.laterAction),
    "Later consequence: " + sentence(option.laterConsequence),
    "Teaching: " + sentence(option.teachingMeaning)
  ].join(". ");
  return { ...option, premise };
}

export function lyricEssayStoryConceptRefreshCount(refreshAttempts = [], premise = "") {
  const rejectedPremise = String(premise ?? "");
  if (!rejectedPremise) return 0;
  return (Array.isArray(refreshAttempts) ? refreshAttempts : [])
    .filter(attempt => Array.isArray(attempt?.rejectedPremises) && attempt.rejectedPremises.includes(rejectedPremise))
    .length;
}

export function buildRejectedLyricEssayConceptFeedback(attempts = [], priorCandidates = []) {
  const failedCandidates = (Array.isArray(attempts) ? attempts : [])
    .filter(attempt => Array.isArray(attempt?.errors) && attempt.errors.length && attempt.candidate)
    .map(attempt => attempt.candidate);
  const candidates = [...(Array.isArray(priorCandidates) ? priorCandidates : []), ...failedCandidates]
    .filter(candidate => candidate && typeof candidate === "object")
    .slice(-4)
    .map(candidate => ({
      firstSituation: candidate.firstSituation,
      firstAction: candidate.firstAction,
      laterSituation: candidate.laterSituation,
      laterAction: candidate.laterAction
    }));
  return candidates.length
    ? "Earlier rejected story seeds; do not reuse or lightly reword their incident, setting, or action pattern: " + JSON.stringify(candidates)
    : "";
}

export function buildLyricEssayStoryConceptSelectionSchema(optionCount = 3) {
  const maximumIndex = Math.max(0, Math.min(2, Math.floor(Number(optionCount) || 0) - 1));
  return {
    type: "object", additionalProperties: false,
    required: ["recommendedIndex", "selectionReason"],
    properties: {
      recommendedIndex: { type: "integer", minimum: 0, maximum: maximumIndex },
      selectionReason: { type: "string", minLength: 12, maxLength: 500 }
    }
  };
}

export function buildLyricEssayStoryConceptPrompt({ form = "single-throughline", sectionMeanings = [], lesson = "", teachingCard = "", primaryFocus = "", feedback = "" } = {}) {
  const meaningMap = (Array.isArray(sectionMeanings) ? sectionMeanings : []).map(section => ({
    sectionId: section.sectionId,
    focus: section.focus,
    meaning: section.meaning
  }));
  return [
    `Create one short song-story concept in this form: ${form}. Let this song's meaning determine the people, situation, and visual form.`,
    primaryFocus === "self"
      ? "The song's teaching is self-compassion: meet fear with compassion rather than judgment. Keep one fear-bearing person at the center; others may clarify the lyric, but do not turn this into a group ritual or helper plot."
      : "Use the section focus labels in their lyric context; collective pronouns do not automatically require a group gathering or crisis.",
    "Track the progression: judgment, compassionate attention, then recognition that the Creator's love and goodness are already present. One event must arise from the lead's own consequential choice or judgment, so compassion enables accountability without self-condemnation. Do not build both events on others rejecting, mocking, or abandoning the lead. Other people may respond, but instant forgiveness, affection, or approval cannot prove the lead's worth or the Creator's love.",
    `Premise: 50 to 75 words. Do not give anyone a proper name yet; refer to the lead as "the person" or "the lead" because the story foundation assigns names later. For ${form}, ${form === "single-throughline" ? "follow one person across a developing situation and a later, distinct circumstance" : form === "linked-vignettes" ? "connect at least two distinct situations through a shared change in understanding" : "show how several people apply the teaching in different ways"}.`,
    "Use this causal structure: first, state an observable event that triggers the person's self-judgment; name the specific belief they make about their fear, emotion, mistake, or perceived flaw. Then give a compassionate choice and an outward action that changes what happens. After a different observable event in a distinct later circumstance, show a new compassionate choice and its visible human consequence. End with what the progression reveals about the Creator's love already present.",
    "Each situation must name an event on screen, not only a feeling, posture, imagined judgment, or real physical threat; vague glances, animals, and body symptoms are not enough. Prefer a human interaction or a consequential relationship choice over a routine task. Each action must change what someone does next. Breathing, self-talk to the body, touching the chest, posture, feeling calmer, 're-engaging warmly', and dialogue alone are not enough. If speech matters, pair it with an enacted choice such as withdrawing an accusation, taking responsibility, changing course, leaving, returning, or joining. A later situation tests the same teaching at a deeper or wider level. A gift, rescue, or helping task cannot be the compassionate action; show the lead changing their own decision or relationship to the situation.",
    "Choose varied human situations that can sustain all song sections without repeating one task; a single-throughline must apply the insight in a distinct later circumstance. The plot needs a meaningful human consequence that helps viewers understand how judgment creates separation and compassion changes what the lead chooses. Keep the lead's fear central, while showing its effect on a real relationship or another person's choices where the lyrics support that. Do not use routine life administration or a tiny accident as the turning point: avoid lost files, broken dishes, missed deadlines or appointments, transit delays, missed calls, and calendar catch-up plans. Keep the premise filmable without readable text or magical effects. Do not mistake a real physical hazard for an illusion or suggest ignoring safety. Avoid food and household chores, gardening or craft projects, care crises, music performance, job evaluations, and public-speaking plots. A performance, task success, manager approval, praise, rescue, hidden hardship, or gift cannot prove worth. Do not literalize lyric metaphors. Do not repeat the familiar driveway dispute or tea invitation from failed drafts.",
    "Return structured JSON with these concise fields, each 8 to 22 words: firstSituation, selfJudgment, firstAction, firstConsequence, laterSituation, laterAction, laterConsequence, teachingMeaning. firstSituation and laterSituation must each name a concrete observable event in different real-life circumstances. firstAction and laterAction must each name a different outward choice; consequences must say what a person visibly does differently, not only how they feel.",
    teachingCard ? "Teaching context, checked against the lyrics; use its principles, not its scene suggestions:\n" + videoTeachingPrinciples(teachingCard) : "",
    "Whole-song lesson:\n" + String(lesson),
    "Section meaning map in song order:\n" + JSON.stringify(meaningMap),
    feedback ? "This concept did not pass. Address the exact checks and avoid every earlier rejected incident and action pattern quoted below. Do not solve rejection by changing only names, relatives, or locations; choose a different event and visible response. Let relationship tension appear when it clarifies the lyric, without defaulting to departure, cancellation, or reconciliation as the entire plot:\n" + feedback : ""
  ].filter(Boolean).join("\n\n").replace("Premise: 50 to 75 words.", "Fill each structured field in 8 to 22 words.");
}

export function buildLyricEssayStoryConceptSelectionPrompt({ options = [], sectionMeanings = [], lesson = "", teachingCard = "", primaryFocus = "" } = {}) {
  const meaningMap = (Array.isArray(sectionMeanings) ? sectionMeanings : []).map(section => ({ sectionId: section.sectionId, focus: section.focus, meaning: section.meaning }));
  const indexes = (Array.isArray(options) ? options : []).map((_, index) => index);
  return [
    "Choose the single concept whose situations and actions make this song's teaching easiest to understand. Prefer clear progression and visual variety over a familiar plot template.",
    primaryFocus === "self"
      ? "The song teaches self-compassion and recognizes the Creator's love already present. Prefer a concept with one consequential choice made by the person experiencing fear, and a later test of the same teaching. Do not select two scenes built on others rejecting the lead, a helper plot, or an ending that depends on instant forgiveness or approval."
      : "Interpret every section's focus label in the context of the song's own teaching; do not let one label override the full progression.",
    teachingCard ? "Teaching context, checked against the lyrics:\n" + videoTeachingPrinciples(teachingCard) : "",
    "Compare how well each premise follows the section meaning map, carries the teaching from beginning through final chorus, and shows compassion changing an action with a consequence viewers can see. Prefer a meaningful human situation and distinct later application over a routine task or minor accident. Reject a premise based on lost files, broken dishes, missed deadlines or appointments, transit delays, missed calls, a hidden hardship, a literal lyric prop, a caregiver managing someone else's medical crisis, a stranger bumping the lead, a dropped object, a spill, a child needing help, an activity repeated as the whole plot, or discussion without changed action. A later encounter must show the lead practicing compassion toward their own fear again, not switching into a generic helper story.",
    "Whole-song lesson:\n" + String(lesson),
    "Section meaning map:\n" + JSON.stringify(meaningMap),
    "Concepts in index order:\n" + JSON.stringify(options.map(option => ({ form: option.form, premise: option.premise }))),
    "Choose recommendedIndex from " + JSON.stringify(indexes) + " and give one concise selectionReason sentence as JSON."
  ].join("\n\n");
}

export function validateLyricEssayStoryConceptOption(option, expectedForm = "", { primaryFocus = "", priorCandidates = [] } = {}) {
  if (!option || typeof option !== "object" || Array.isArray(option)) return ["story concept must be a JSON object"];
  const errors = [];
  const structuredFields = ["firstSituation", "selfJudgment", "firstAction", "firstConsequence", "laterSituation", "laterAction", "laterConsequence", "teachingMeaning"];
  const structured = structuredFields.every(field => String(option[field] ?? "").trim());
  const normalizedOption = normalizeLyricEssayStoryConcept(option);
  const premise = String(normalizedOption?.premise ?? option.premise ?? "");
  const count = wordCount(premise);
  if (!["single-throughline", "linked-vignettes", "ensemble"].includes(option.form)) errors.push("story concept needs one valid story form");
  if (expectedForm && option.form !== expectedForm) errors.push("story concept form must be " + expectedForm);
  if (structured) {
    for (const field of structuredFields) {
      const fieldCount = wordCount(option[field]);
      if (fieldCount < 5 || fieldCount > 28) errors.push("story concept " + field + " must be 5 to 28 concise words");
    }
    if (!(String(option.firstAction).match(conceptSpecificAction) ?? []).length && !conceptActionVerbExtra.test(String(option.firstAction))) errors.push("story concept firstAction must name one specific, visible human action");
    if (!(String(option.laterAction).match(conceptSpecificAction) ?? []).length && !conceptActionVerbExtra.test(String(option.laterAction))) errors.push("story concept laterAction must name a different specific, visible human action");
    for (const field of ["firstSituation", "laterSituation"]) {
      if (!(conceptTriggerEvidence.test(String(option[field] ?? "")) || conceptTriggerEvidenceExtra.test(String(option[field] ?? ""))) || vagueTurningEvent.test(String(option[field] ?? ""))) {
        errors.push("story concept " + field + " must name a concrete event that happens, not only a feeling, posture, or imagined judgment");
      }
    }
    for (const field of ["firstAction", "laterAction"]) {
      if (conceptActionNeedsEvidence(option[field])) errors.push("story concept " + field + " must show an enacted choice, not self-talk, a posture, or dialogue alone");
    }
    if (!distinctConceptActions(option.firstAction, option.laterAction)) errors.push("story concept laterAction must apply the teaching through a materially different choice");
    for (const field of ["firstConsequence", "laterConsequence"]) {
      if (!conceptHasVisibleConsequence(option[field])) {
        errors.push("story concept " + field + " must name a visible human consequence, not only a change in feeling or body state");
      }
    }
  } else {
    if (count < 45 || count > 100) errors.push("story concept premise must be 45 to 100 words");
    if (premise && !/[.!?]["'”’)]*$/u.test(premise.trim())) errors.push("story concept premise must end with a complete sentence");
  }
  if (healthcareCrisisPlot.test(premise)) errors.push("story concept must not make a clinician or caregiver manage someone else's medical crisis; keep the lyric's subject at the center");
  if (musicPerformancePlot.test(premise)) errors.push("story concept must not make rehearsal, music-making, or performance the plot; show the song's teaching in lived situations");
  if (primaryFocus === "self" && foodTaskPlot.test(premise)) errors.push("self-compassion story must not use food preparation or serving as its plot; choose a human situation unrelated to a household task");
  if (primaryFocus === "self" && physicallyDangerousFearPlot.test(premise)) errors.push("self-compassion story must not treat a real physical hazard as delusion or ask a character to disregard safety");
  if (primaryFocus === "self" && !selfJudgmentConcept.test(premise)) errors.push("self-compassion concept must name what the person judges about their own fear, feeling, or worth before showing a changed choice");
  if (textDrivenStoryPremise.test(premise)) errors.push("story concept must make its conflict and changed choice understandable through human action, not an email, message, letter, note, or screen");
  if (trivialMishapPlot.test(premise)) errors.push("story concept must not use a routine bump, dropped item, spill, or other minor mishap as its emotional turning point");
  if (primaryFocus === "self" && childHelperStory.test(premise)) errors.push("self-compassion concept must not turn the lead into a helper for a child, stranger, or neighbor; keep their own changed response to fear central");
  if (primaryFocus === "self" && repeatedLowStakesPlot.test(premise)) errors.push("self-compassion concept repeats a rejected low-stakes task or mishap plot; choose a more meaningful human situation");
  if (primaryFocus === "self" && !linkedVignetteDevelopment.test(premise)) errors.push("self-compassion story concept must show a later, distinct circumstance where the insight changes another choice");
  if (rejectedStoryEngine.test(premise)) errors.push("story concept repeats a plot engine rejected for this song");
  if (literalLyricPropPlot.test(premise)) errors.push("story concept must not turn a lyric metaphor into a physical prop");
  if (literalBoundarySituation.test(premise)) errors.push("story concept must not literalize perceived separation as a physical fence or property boundary");
  if (earnedCareReveal.test(premise)) errors.push("story concept must show compassion before a hidden hardship, family status, loss, or helpful deed is revealed");
  if (giftProofPlot.test(premise)) errors.push("story concept must not use an unsolicited gift or helpful deed as proof of compassion");
  if (refreshmentConversationPlot.test(premise)) errors.push("story concept must show a changed choice, not use a shared drink or meal as the main compassionate action");
  if (primaryFocus === "self" && nonHumanCareSubject.test(premise)) errors.push("self-compassion story must keep the person experiencing fear at the center, not make an animal the care recipient");
  if (structured && repeatsRejectedConceptEventAndAction(option, priorCandidates)) errors.push("story concept repeats a rejected incident and action pattern from an earlier planner attempt");
  if (!structured && !conceptSituationalAnchor.test(premise)) errors.push("story concept needs a specific human situation, not only an abstract statement of the lesson");
  if (!conceptConsequentialChoice.test(premise)) errors.push("story concept needs a consequential visible choice, not only dialogue or an internal feeling");
  if (!conceptObservableAction.test(premise)) errors.push("story concept needs an outward action that changes what happens, not only breathing, pausing, staying present, walking, or a group pose");
  if (!structured && !hasSpecificActionsAcrossSituations(premise)) errors.push("story concept must name a concrete outward action in both the first situation and after its later-situation turn; abstract openness or re-engagement alone is not enough");
  if (option.form === "linked-vignettes" && !linkedVignetteDevelopment.test(premise)) errors.push("linked-vignettes concept must show a distinct later situation, not one gathering described as several scenes");
  return [...new Set(errors)];
}

export function isUsableLyricEssayStoryConcept(option, context = {}) {
  return validateLyricEssayStoryConceptOption(option, "", context).length === 0;
}

export function validateLyricEssayStoryConcepts(result, context = {}) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return ["story concept shortlist must be a JSON object"];
  const errors = [];
  const options = Array.isArray(result.options) ? result.options : [];
  if (options.length < 1 || options.length > 3) errors.push("story concept shortlist must contain one to three valid options");
  const expectedForms = new Set(["single-throughline", "linked-vignettes", "ensemble"]);
  const forms = options.map(option => String(option?.form ?? ""));
  if (new Set(forms).size !== forms.length || forms.some(form => !expectedForms.has(form))) errors.push("available story concepts must use different valid forms");
  for (const [index, option] of options.entries()) {
    for (const error of validateLyricEssayStoryConceptOption(option, expectedForms.has(forms[index]) ? forms[index] : "", context)) errors.push(`story concept ${index + 1} ${error}`);
  }
  if (!Number.isInteger(result.recommendedIndex) || result.recommendedIndex < 0 || result.recommendedIndex >= options.length) errors.push("story concept recommendation must select an available option");
  if (wordCount(result.selectionReason) < 5 || wordCount(result.selectionReason) > 90) errors.push("story concept selectionReason must be 5 to 90 words");
  return [...new Set(errors)];
}

export function selectAcceptedLyricEssayStoryConceptAttempt(attempts = [], context = {}) {
  const candidates = (Array.isArray(attempts) ? attempts : []).slice().reverse();
  return candidates.find(attempt => !validateLyricEssayStoryConcepts(attempt?.candidate, context).length)?.candidate ?? null;
}

export function shouldReplaceLyricEssayStoryConcept(attempts = [], selectedConcept = {}, { reviewRejected = false, errors = [] } = {}) {
  if (reviewRejected || (Array.isArray(errors) && errors.some(error => /selected concept|story concept|comprehension review|generic kindness|helper-recipient|unrelated hardship|repetitive|changed the song's meaning|changed the selected concept/iu.test(String(error))))) return true;
  return false;
}

export function buildLyricEssaySectionBeatSchema(sectionCuts = [], motifs = []) {
  const cutIndexes = cutIndexesFrom(sectionCuts);
  const sectionIds = sectionIdsFrom(sectionCuts);
  const text = { type: "string", minLength: 1 };
  const motifChoices = (Array.isArray(motifs) ? motifs : []).map(value => String(value ?? "").trim()).filter(Boolean);
  return {
    type: "object", additionalProperties: false, required: ["beats"],
    properties: { beats: { type: "array", minItems: cutIndexes.length, maxItems: cutIndexes.length, items: {
      type: "object", additionalProperties: false,
      required: ["cutIndex", "sectionId", "sceneId", "participants", "yinianaVisible", "performance", "visualPurpose", "action", "meaning", "consequence", "setting", "composition", "staging", "motif"],
      properties: {
        cutIndex: { type: "integer", enum: cutIndexes }, sectionId: { type: "string", enum: sectionIds },
        sceneId: { type: "string", minLength: 1, maxLength: 32 },
        participants: { type: "array", minItems: 0, maxItems: 5, items: text },
        yinianaVisible: { type: "boolean" }, performance: { type: "boolean" },
        visualPurpose: text, action: text, meaning: text, consequence: text,
        setting: text, composition: { type: "string", enum: LYRIC_ESSAY_COMPOSITIONS }, staging: text,
        motif: motifChoices.length ? { type: "string", enum: [...motifChoices, "none"] } : text
      }
    } } }
  };
}

export function buildLyricEssayTreatmentPrompt({
  character = "Yiniana", style = "cinematic photorealism",
  identityLocks = [], interpretation = "", sectionMeanings = [], cast = []
} = {}) {
  const sectionSource = Array.isArray(sectionMeanings) ? sectionMeanings : [];
  const castPacket = (Array.isArray(cast) ? cast : []).filter(person => person?.role && person?.design);
  const guideCue = "Yiniana is optional; include her only as a supporting character when a specific action makes this song clearer. If included, she stays below two-thirds of lyric duration.";
  return [
    "Create the visual treatment after the separate comprehension analysis. The first priority is to make the song's actual teaching clear to a viewer who has not read the lyrics. Do not write timed shot beats yet.",
    "Use the supplied section meanings to choose the story form, people, places, actions, and visual language that best explain this particular song. A connected story, linked vignettes, or visual essay may fit. Let each section add a new development in the lyric's meaning. A person's inner change can lead the story; make it filmable through a choice or consequence without inventing an interpersonal dispute.",
    "Each section needs a short place name of two to twelve words, its lyric idea, an observable action, and what changes for someone. The setting field is only a place name, not a shot, lighting, or camera description. Use up to three recurring visual motifs only if they strengthen comprehension; each motif label must be one to four words. Motifs are optional. Do not force a prop, costume, lighting shift, or color gradient to carry the story.",
    castPacket.length ? "Use these named characters and identity cues: " + JSON.stringify(castPacket) + ". Add another named character only when the story needs one." : "Choose a small cast sized to the story. In each cast object's role field, use one given name from this list: " + LYRIC_ESSAY_CHARACTER_NAMES.join(", ") + ". Include Yiniana only if a supporting action of hers clarifies the song; the story's people and events must be chosen for comprehension, not her identity. Never put a role or description there: not Protagonist, Main Character, Supporting Character, Stranger, or Observer. Background people may remain unnamed.",
    guideCue,
    "Let repeated choruses deepen or change the meaning, let the bridge add understanding, and let the outro resolve the song's idea. Make the final chorus the clearest earned payoff, in whatever form best expresses the lyrics; do not force a particular helper-recipient pattern.",
    "Use at least three story-relevant settings across the whole song, changing place as the lyric's human situation develops. A return to a place must show a new choice or consequence. Also vary the visual grammar and foreground action in nearby scenes; do not invent empty setting changes just to satisfy a quota.",
    "Visual treatment: " + style + ". Ground images in the lyric's meaning and recognizable human behavior. Translate metaphors into the actual human idea, not a physical wall, gate, door, dissolving object, glowing body, or environment changing color to represent a choice. For this song, do not make gates, doors, walls, stones, armor, lanterns, or glowing angels into story props or recurring symbols. Do not symbolize inner defenses by putting on or removing a coat, jacket, shield, or other costume item. Use symbolic imagery only when it clarifies an idea or change in relationship; do not let literal lyric nouns replace the song's teaching.",
    interpretation ? "Interpretive context, subordinate to the supplied lyrics and meaning analysis: " + interpretation : "Use the meaning analysis to keep the story grounded in the full song.",
    "Section-by-section human meaning (the source of story decisions):\n" + JSON.stringify(sectionSource),
    "Return only the treatment JSON matching the supplied schema. Keep every section to a short phrase or sentence."
  ].join("\n\n");
}

export function buildLyricEssayStorySkeletonSchema(fixedCast = [], sectionIds = []) {
  const text = { type: "string", minLength: 8, maxLength: 360 };
  const fixedRoles = (Array.isArray(fixedCast) ? fixedCast : []).map(person => String(person?.role ?? "").trim()).filter(Boolean);
  const ids = (Array.isArray(sectionIds) ? sectionIds : []).map(String);
  const arcSection = {
    type: "object", additionalProperties: false,
    required: ["sectionId", "storyFunction", "storyAction", "visibleConsequence"],
    properties: {
      sectionId: { type: "string", enum: ids },
      storyFunction: { type: "string", minLength: 3, maxLength: 120 },
      storyAction: { type: "string", minLength: 8, maxLength: 240 },
      visibleConsequence: { type: "string", minLength: 8, maxLength: 240 }
    }
  };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "visualProposition", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", "cast", "motifs", "sectionArc", "finalChorusPayoff"],
    properties: {
      lesson: text,
      visualProposition: { type: "string", minLength: 8, maxLength: 320 },
      humanProblem: text,
      triggerEvent: { type: "string", minLength: 12, maxLength: 360 },
      newUnderstanding: text,
      responseChoice: text,
      earnedOutcome: text,
      cast: { type: "array", minItems: fixedRoles.length || 1, maxItems: fixedRoles.length || 4, items: {
        type: "object", additionalProperties: false, required: ["role", "design"], properties: { role: fixedRoles.length ? { type: "string", enum: fixedRoles } : personNameSchema, design: { type: "string", minLength: 1, maxLength: 180 } }
      } },
      motifs: { type: "array", minItems: 0, maxItems: 3, items: { type: "string", minLength: 2, maxLength: 32 } },
      sectionArc: { type: "array", minItems: ids.length, maxItems: ids.length, items: arcSection },
      finalChorusPayoff: { type: "string", minLength: 8, maxLength: 360 }
    }
  };
}

export function buildLyricEssayStoryFoundationSchema(fixedCast = []) {
  const schema = buildLyricEssayStorySkeletonSchema(fixedCast, []);
  schema.required = schema.required.filter(field => field !== "sectionArc");
  delete schema.properties.sectionArc;
  return schema;
}

export function buildLyricEssayStoryArcSectionSchema(sectionId = "") {
  const id = String(sectionId ?? "").trim();
  return {
    type: "object",
    additionalProperties: false,
    required: ["sectionId", "storyFunction", "storyAction", "visibleConsequence"],
    properties: {
      sectionId: { type: "string", enum: [id] },
      storyFunction: { type: "string", minLength: 8, maxLength: 120 },
      storyAction: { type: "string", minLength: 8, maxLength: 240 },
      visibleConsequence: { type: "string", minLength: 8, maxLength: 240 }
    }
  };
}

export function buildLyricEssayStorySkeletonPrompt({
  character = "Yiniana", style = "cinematic photorealism", interpretation = "", teachingCard = "", sectionMeanings = [], primaryFocus = "", forbiddenMotifs = [], fixedCast = [], selectedConcept = null, feedback = "", preserveSelectedConcept = false, includeSectionArc = true
} = {}) {
  const meanings = Array.isArray(sectionMeanings) ? sectionMeanings : [];
  const focusCounts = meanings.reduce((counts, section) => {
    const focus = String(section?.focus ?? "unclear");
    counts[focus] = (counts[focus] ?? 0) + 1;
    return counts;
  }, {});
  const strongestFocus = primaryFocus || Object.entries(focusCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "unclear";
  const focusInstruction = strongestFocus === "self"
    ? "Self-compassion is central, and the story must teach the complete song: fear and judgment narrow how a person sees themselves; compassionate attention reveals the Creator's love already present and changes what the person chooses. Show what the lead judges about their own fear, emotion, mistake, or worth. Do not portray a real physical hazard such as a near-miss, driving danger, collision, cliff, or balcony as delusion or suggest ignoring safety. The lyrics move between inclusive 'we' and listener-addressed 'you'; neither requires a group scene or separate care recipient. Keep one named lead at the center, and use a supporting person only when that makes the lyric easier to understand. Do not reduce it to generic anxiety management, a familiar performance-failure plot, or a helper rescuing one distressed friend. Another person's silent presence or touch alone is not the turning event."
    : "The strongest song focus is " + strongestFocus + ". Keep the protagonist, conflict, and consequences aligned with that meaning; do not change the song's subject to make a familiar plot fit.";
  const storyFormInstruction = strongestFocus === "self"
    ? "Use one person's connected throughline or linked vignettes across distinct situations; do not default to an ensemble or group gathering."
    : "Choose a throughline, ensemble, linked vignettes, or visual essay according to what best teaches the complete lyric.";
  const sectionIds = meanings.map(section => String(section?.sectionId ?? "")).filter(Boolean);
  const rejectedMotifs = [...new Set((Array.isArray(forbiddenMotifs) ? forbiddenMotifs : []).map(value => String(value ?? "").trim()).filter(Boolean))];
  const teachingPrinciples = videoTeachingPrinciples(teachingCard);
  const cast = Array.isArray(fixedCast) ? fixedCast : [];
  const availableNames = strongestFocus === "self"
    ? LYRIC_ESSAY_CHARACTER_NAMES.filter(name => name.toLocaleLowerCase("en-CA") !== String(character || "Yiniana").toLocaleLowerCase("en-CA"))
    : LYRIC_ESSAY_CHARACTER_NAMES;
  const leadInstruction = strongestFocus === "self"
    ? "For this self-focused song, Yiniana cannot be the lead; she is optional support and should appear only if she improves comprehension. "
    : "";
  const castInstruction = cast.length
    ? leadInstruction + "Use exactly this accepted cast and preserve these exact given-name spellings: " + JSON.stringify(cast) + ". Include every recurring person whose response changes a story event or consequence; do not leave a plot-central colleague or partner as an unnamed role. Use the first named person as the lead and write that exact name in humanProblem and finalChorusPayoff. Use a name when it clarifies who acts; pronouns are fine after the person is introduced. Do not add aliases or replace names with role labels."
    : leadInstruction + "Choose one to four named people sized to this song's story, using given names from this list: " + availableNames.join(", ") + ". Include every recurring person whose response changes a story event or consequence; do not leave a plot-central colleague or partner as an unnamed role. If the selected concept already names its lead with a name on this list, use that exact name as the first cast entry and use it consistently in every causal field. Otherwise choose one listed name for the lead and use it consistently; do not leave the concept's old name in the humanProblem or payoff. The first named person is the lead; write that exact given name in humanProblem and finalChorusPayoff. Do not substitute role labels, aliases, or near-miss names. Use pronouns only after the exact cast name is introduced.";
  const arcPlanning = includeSectionArc
    ? "Plan the whole progression now, one sectionArc entry for every section ID in this exact order: " + JSON.stringify(sectionIds) + ". Every storyAction must show a human event or decision in a concrete situation; every visibleConsequence must show what that action changes. Posture, breathing, self-touch, a smile, walking, camera gaze, or changing light/weather may accompany a scene but never count as its story action or result. Follow the lyric's progression from fear and judgment, through compassionate attention that changes perception, into practiced openness, healing, and recognition of the Creator's goodness already present. This may begin as an inner practice; do not add an interpersonal dispute simply to create a plot. A repeated chorus must deepen or apply the teaching through a meaningfully new decision, situation, stake, or consequence. Use distinct, causally connected situations and varied human choices so viewers can explain the song from what people do; do not stretch one activity, screen, recurring prop, or support gesture across the song. The premise must work without readable text. Use physical movement only when it changes what the person does next; merely walking between similar rooms is not variety. Linked vignettes and a connected story are both welcome when they make this song clearer. Keep the Christian teaching visible: love is present before success, approval, or a perfect outcome. The section arc is the plan later image and beat writers must follow."
    : "This request establishes only the song-specific human problem, insight, response, and outcome. Do not write section-by-section actions yet; those will be planned one lyric section at a time against their own meaning and the accepted foundation.";
  return [
    "Design only the causal story foundation for a song-comprehension music video. The song's teaching is the lead; people and images are chosen to explain it. This is a short outline step, not individual scenes or shot beats.",
    "Use the section focus labels and meanings to identify whose fear, judgment, or relationship is changing. This song's inner practice is to meet an arising fear or feeling with compassion instead of fighting or condemning it; judgment can make separation feel real, while the Creator's love is already present. Follow the actual section progression. A person's own changing relationship with fear may be the story; widen to relationships or community only where the lyrics do. Do not force an unrelated hardship, interpersonal misunderstanding, helper-recipient plot, injury, or accident.",
    focusInstruction,
    selectedConcept ? "Develop this concept for the current attempt. Preserve its human situation, character roles, and causal choices; do not replace it with a different plot. Make every section answer the lyric meaning rather than repeating an activity:\n" + JSON.stringify(selectedConcept) : "",
    "Create a clear, song-specific cause-and-consequence arc. Show how fear and judgment narrow understanding, how compassionate attention changes that understanding, and how the lesson changes what happens next. Use the meaning map's shifts among collective experience, direct address, relationships, and spiritual relationship without inventing a group scene from pronouns alone. " + storyFormInstruction + " Build from this song, not a stock therapy, charity, or relationship plot. The central change may be internal if filmable choices make it legible. Name the person or people whose understanding changes and state what they judge or fear. The turning moment must be a distinct observable event from the selected concept's firstSituation; a bodily sensation, glance, posture, gesture, or self-talk is not an event. Keep that event as the triggerEvent and preserve its connection to the named character. The responseChoice must enact the concept's firstAction, while earnedOutcome states what visibly changes because of that choice. The turning moment need not be an argument, confrontation, or reveal. Do not use food preparation, serving food, or a household task as the plot. Do not make successful task completion, praise, permission, or another person's acceptance prove worth; the lesson holds if practical outcomes remain uncertain. Do not use hidden hardship, rescue, a doctrinal debate, literal lyric props, or a magical effect as the teaching. Repeated choruses need new applications or consequences, and the bridge must deepen what viewers understand. Begin the final chorus payoff with Later, Next, or Afterward and add a new choice or consequence. Keep causal fields to 8-45 words and triggerEvent to 8-35 words; leave exact shot choices to the later section writer. Do not rely on words viewers must read.",
    arcPlanning,
    castInstruction + " Choose and direct every character solely according to what makes the lyrics easiest to understand. Include Yiniana only where a supporting action clarifies the teaching; otherwise leave her out. Return an empty motifs array by default; include a motif only when it is concrete, distinct from the lyric metaphors, and helps explain progression. Never use these rejected lyric-image words or props in the causal story fields: " + (rejectedMotifs.join(", ") || "none supplied") + ". Do not use costume changes, glowing bodies, or altered environments as symbols. Style: " + style + ".",
    interpretation ? "Interpretive context, subordinate to the full lyric meaning map: " + interpretation : "Use the whole song's progression, including repeated choruses, bridge, and outro.",
    teachingPrinciples ? "Core teaching context; the lyrics and meaning map are the source of story decisions. Use only these principles, not suggested scenes or props:\n" + teachingPrinciples : "",
    "Section meaning map:\n" + JSON.stringify(meanings),
    feedback ? preserveSelectedConcept
      ? "Repair only the deterministic validation failures below. Keep the selected concept's situation, people, and causal path intact; change only the fields needed to satisfy the checks. Do not replace this human story with a generic helper plot:\n" + feedback
      : "Create a fresh story foundation from the song meaning. Do not repair, continue, or preserve a plot rejected by the comprehension review; use its notes only as failure conditions. Keep the song's teaching, but choose a materially different situation, conflict, and causal path:\n" + feedback : "",
    includeSectionArc
      ? "Return only the compact JSON outline matching the schema. Do not include detailed scene descriptions."
      : "Return only the compact story foundation matching the schema. Do not include a sectionArc or section-by-section actions."
  ].filter(Boolean).join("\n\n");
}

export function buildLyricEssayStoryArcSectionPrompt({
  sectionId = "", sectionLyrics = [], sectionMeaning = "", foundation = {}, previousSections = [], teachingCard = "", feedback = ""
} = {}) {
  return [
    "Plan one lyric section's place in the song-comprehension story arc. The song's meaning is the priority; the cast and any optional guide serve that meaning.",
    "Use this section's exact lyric and plain-language meaning to create one distinct human event or decision and the visible consequence it causes. The action may change how the lead treats their own fear or makes a relationship choice; make the result visible through what a named person does next. Asking, confessing, sharing feelings, taking a pose, or forming a circle cannot be the whole action or consequence. A conversation can carry the consequence when it visibly changes from accusation or defense to mutual listening or curiosity. Keep the accepted foundation's teaching, lead, and continuity, but do not merely show another step in the same task, object, room, or routine from earlier sections. Do not use screens, written messages, reading, or typing to carry the story. Across all lyric sections, use at least three story-relevant settings; later sections can return to a place when the choice or consequence has changed. A recurring person is fine; the situation and choice must newly develop the teaching. Build visual variety from the human circumstances and choices, not camera changes alone. A linked vignette is fine when a single plot would distort the song.",
    "Show the lyric's teaching through a concrete choice and its human consequence, not a wellness cue. Breathing, smiling, touching the chest, looking peaceful, lighting changes, and other body or mood changes cannot be the action or consequence by themselves. Self-compassion may change how the lead treats themselves, another person, or a difficult situation; stay faithful to this section's own lyric meaning and do not default to a helper-recipient plot. visibleConsequence must show a named person from the accepted cast making a consequential choice or a real interaction changing; an object sitting on a table or a task being completed is not enough. A conversation can count when the interaction itself visibly changes from accusation or defense to mutual listening or curiosity. If dialogue is the main action, pair it with an observable choice such as stopping a rebuttal, turning back instead of leaving, or rejoining the exchange; the consequence must name how the interaction changes and what the people choose next. 'They calm down and keep talking' is not enough. Do not rely on success, praise, agreement, permission, or approval to establish the person's worth or prove that compassion worked. The practical result may remain uncertain.",
    "Keep the section's storyFunction to one clear clause. storyAction must be an 8 to 35 word human event or decision; visibleConsequence must be an 8 to 35 word concrete result of that action. The scene must make sense without viewers reading text or hearing explanatory dialogue. No readable text, literal lyric metaphor, symbolic prop, or camera directions.",
    "Section ID: " + String(sectionId),
    "Lyrics for this section:\n" + JSON.stringify(sectionLyrics),
    "Plain-language meaning: " + String(sectionMeaning),
    teachingCard ? "Core teaching-card context, checked against the lyrics; use its principle and causal progression, not its suggested scenes or props:\n" + videoTeachingPrinciples(teachingCard) : "",
    "Accepted story foundation:\n" + JSON.stringify(foundation),
    "Earlier section arcs, in song order:\n" + JSON.stringify(previousSections),
    feedback ? "Repair notes; address them with a materially different story situation, not a new name or wording for the same premise:\n" + feedback : "",
    "Return only JSON with sectionId, storyFunction, storyAction, and visibleConsequence."
  ].filter(Boolean).join("\n\n");
}

export function buildLyricEssaySectionTreatmentSchema(sectionId = "") {
  const text = { type: "string", minLength: 1, maxLength: 240 };
  return {
    type: "object", additionalProperties: false,
    required: ["sectionId", "setting", "lyricIdea", "action", "change"],
    properties: {
      sectionId: { type: "string", enum: [String(sectionId)] },
      setting: { type: "string", minLength: 5, maxLength: 120 },
      lyricIdea: text,
      action: text,
      change: text
    }
  };
}

export function buildLyricEssaySectionTreatmentPrompt({
  skeleton = {}, section = {}, meaning = "", arcSection = {}, previousSections = [], teachingCard = "", style = "cinematic photorealism", feedback = ""
} = {}) {
  const source = {
    sectionId: section.id ?? section.sectionId
  };
  return [
    "Write the story treatment for this one song section only. The whole-video story outline fixes the lesson and causal progression; use this section's lyric-derived human meaning to choose its concrete development.",
    "The lyric meaning map has already translated the original words. Do not invent literal props from lyric metaphors or restore figurative wording when the scene context does not require it.",
    "Section identity:\n" + JSON.stringify(source),
    "Plain-language section meaning: " + String(meaning ?? ""),
    teachingCard ? "Core teaching-card context, checked against the lyrics; use its principle and causal progression, not its suggested scenes or props:\n" + videoTeachingPrinciples(teachingCard) : "",
    "Accepted whole-song arc for this section: " + JSON.stringify(arcSection),
    "Accepted story outline: " + JSON.stringify(skeleton),
    "Previous section developments for continuity and novelty: " + JSON.stringify(previousSections),
    "Choose a short place name, one distinct observable story action, and a specific change in understanding or behavior. A viewer should see why the action follows from this section's meaning and the accepted arc entry. Carry the character's development across the song, but each section must add a new event or decision. Compare your proposed action with every earlier action above: do not repeat an activity, task, or physical support gesture with different wording. Use at least three story-relevant settings across the whole song, and introduce a new setting when the teaching or human situation changes; a return to a place must show a new decision or consequence. A repeated chorus must show a new consequence or wider application, not repeat the previous activity. Avoid generic smiling, walking, lowering arms, breathing, eye contact, hand contact, group poses, or kindness without a clear cause and consequence.",
    "Translate figurative words into the human idea. Armor or stone means rigid self-judgment; walls, gates, and barriers mean perceived separation; inner light or an angel means recognized goodness; gentle hands mean careful compassion. Do not repeat these lyric objects in the lyricIdea. For this song, do not use gates, doors, walls, stones, armor, lanterns, glowing angels, or changing light as story props or symbols; do not use removing a coat or costume to represent a change in attitude. Keep the setting field to a place name only, with no camera or lighting directions.",
    "Yiniana remains optional and must not displace the characters whose choices carry the story. Motifs may be omitted. Style: " + style + ".",
    feedback ? "Repair this section without changing the accepted story foundation:\n" + feedback : "",
    "Return only one JSON object for this section, with exactly sectionId, setting, lyricIdea, action, and change."
  ].filter(Boolean).join("\n\n");
}

export function validateLyricEssayStorySkeleton(skeleton, {
  character = "Yiniana", forbiddenMotifs = [], forbiddenVisuals = [], primaryFocus = "", sectionIds = [], selectedConcept = null
} = {}) {
  const errors = [];
  if (!skeleton || typeof skeleton !== "object" || Array.isArray(skeleton)) return ["story skeleton must be a JSON object"];
  for (const field of ["lesson", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", "finalChorusPayoff"]) {
    if (wordCount(skeleton[field]) < 8 || wordCount(skeleton[field]) > 45) errors.push("story skeleton needs " + field + " of 8 to 45 words");
  }
  if (wordCount(skeleton.visualProposition) < 8 || wordCount(skeleton.visualProposition) > 55) errors.push("story skeleton needs a concise visualProposition of 8 to 55 words");
  const cast = Array.isArray(skeleton.cast) ? skeleton.cast : [];
  if (cast.length < 1 || cast.length > 4) errors.push("story skeleton needs one to four named characters");
  if (selectedConcept?.premise) {
    const storyText = [skeleton.visualProposition, skeleton.humanProblem, skeleton.triggerEvent, skeleton.newUnderstanding, skeleton.responseChoice, skeleton.earnedOutcome, skeleton.finalChorusPayoff, ...cast.flatMap(person => [person.role, person.design]), ...(Array.isArray(skeleton.sections) ? skeleton.sections.flatMap(section => [section.action, section.change]) : [])].join(" ");
    if (storyConceptAnchorOverlap(selectedConcept.premise, storyText) < 3) errors.push("story foundation changed the selected concept's human situation or conflict; preserve its specific premise");
    if (selectedConcept.firstSituation && storyConceptAnchorOverlap(selectedConcept.firstSituation, skeleton.triggerEvent) < 2) {
      errors.push("story triggerEvent must carry the selected concept's concrete first-situation event, not replace it with a feeling or posture");
    }
  }
  const characterKey = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  if (primaryFocus === "self" && firstName(cast[0]).toLocaleLowerCase("en-CA") === characterKey) errors.push(character + " cannot be the lead of a self-focused song story; the song's subject remains primary and Yiniana is optional support");
  const guide = cast.find(person => firstName(person).toLocaleLowerCase("en-CA") === characterKey);
  if (guide && !/\badult\b/iu.test(String(guide.design ?? ""))) errors.push(character + " must be described as an adult when included");
  const names = new Set();
  for (const person of cast) {
    const name = String(person?.role ?? "").trim();
    const normalized = normalize(name);
    if (!/^[A-Z][A-Za-z'-]*$/u.test(name) || genericCharacterNames.has(normalized) || !LYRIC_ESSAY_CHARACTER_NAMES.includes(name)) errors.push("each story character must use one allowed given name, not a generic label or invented alias");
    if (names.has(normalized)) errors.push("story skeleton character names must be distinct");
    names.add(normalized);
  }
  errors.push(...validateCausalStoryFoundation(skeleton));
  const storyArc = Array.isArray(skeleton.sectionArc) ? skeleton.sectionArc : [];
  const expectedSectionIds = Array.isArray(sectionIds) ? sectionIds.map(String) : [];
  if (expectedSectionIds.length && !storyArc.length) errors.push("story foundation must plan every lyric section in a sectionArc before scenes are written");
  else if (expectedSectionIds.length && storyArc.length !== expectedSectionIds.length) errors.push("story foundation sectionArc must cover every lyric section");
  else if (expectedSectionIds.length) {
    for (const [index, sectionId] of expectedSectionIds.entries()) {
      const section = storyArc[index];
      if (section?.sectionId !== sectionId) errors.push("story sectionArc " + (index + 1) + " must be " + sectionId);
      for (const field of ["storyFunction", "storyAction", "visibleConsequence"]) {
        if (wordCount(section?.[field]) < 3 || wordCount(section?.[field]) > 36) errors.push(sectionId + " sectionArc needs a concise " + field);
      }
      if (!observableHumanEvent(section?.storyAction) || actionNeedsEvent(section?.storyAction)) errors.push(sectionId + " sectionArc storyAction must name a concrete human event or decision, not posture, touch, breathing, or a facial expression");
      if (!observableHumanEvent(section?.visibleConsequence) || actionNeedsEvent(section?.visibleConsequence)) errors.push(sectionId + " sectionArc visibleConsequence must show a concrete result of the action, not a feeling or environmental change alone");
      errors.push(...validateLyricEssaySectionNovelty(section, storyArc.slice(0, index).map(item => ({ ...item, action: item.storyAction }))));
    }
  }
  const motifs = Array.isArray(skeleton.motifs) ? skeleton.motifs : [];
  if (motifs.length > 3) errors.push("story skeleton may use up to three motifs");
  for (const motif of motifs) {
    if (wordCount(motif) < 1 || wordCount(motif) > 4) errors.push("motifs must be short concrete labels of one to four words");
    const normalized = normalize(motif);
    if (/\b(?:stone|wall|dust|lantern|light|hands|barrier|crack|armor|texture|coat|jacket|door|gate|angel)\b/iu.test(normalized)) errors.push("motifs must not turn the song's lyric images into recurring props");
    for (const rejected of Array.isArray(forbiddenMotifs) ? forbiddenMotifs : []) {
      const phrase = normalize(rejected);
      if (phrase && normalized.includes(phrase)) errors.push("story skeleton uses a rejected recurring motif: " + rejected);
    }
  }
  const storyLanguage = [skeleton.visualProposition, skeleton.humanProblem, skeleton.triggerEvent, skeleton.newUnderstanding, skeleton.responseChoice, skeleton.earnedOutcome, skeleton.finalChorusPayoff, ...motifs].map(value => String(value ?? ""));
  if (primaryFocus === "self" && foodTaskPlot.test(storyLanguage.join(" "))) errors.push("self-compassion story must not use food preparation or serving as its plot; choose a human situation unrelated to a household task");
  if (primaryFocus === "self" && physicallyDangerousFearPlot.test(storyLanguage.join(" "))) errors.push("self-compassion story must not treat a real physical hazard as delusion or ask a character to disregard safety");
  if (primaryFocus === "self" && !selfJudgmentConcept.test([skeleton.humanProblem, skeleton.newUnderstanding].join(" "))) errors.push("self-compassion story must name what the lead judges about their own fear, feelings, or worth");
  for (const word of rejectedLyricImageWords(storyLanguage.join(" "), forbiddenMotifs)) errors.push("story must translate the song's lyric image into human meaning, not repeat the rejected image word: " + word);
  const fields = [...storyLanguage, ...cast.map(person => person.design)];
  if (fields.some(metaphorTransformationFound)) errors.push("story skeleton must describe human choices without literal gates, doors, symbolic costume removal, or transformed lyric metaphors");
  for (const forbidden of Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []) {
    const phrase = normalize(forbidden);
    if (phrase && normalize(fields.join(" ")).includes(phrase)) errors.push("story skeleton contains a specifically forbidden visual: " + forbidden);
  }
  return [...new Set(errors)];
}

export function sanitizeLyricEssayStoryMotifs(motifs, forbiddenMotifs = []) {
  const forbiddenWords = /\b(?:stone|wall|dust|lantern|light|hands?|barrier|crack|armor|texture|coat|jacket|door|gate|angel|breath\w*)\b/iu;
  const rejected = (Array.isArray(forbiddenMotifs) ? forbiddenMotifs : []).map(normalize).filter(Boolean);
  return (Array.isArray(motifs) ? motifs : [])
    .map(value => String(value ?? "").trim())
    .filter(value => wordCount(value) >= 1 && wordCount(value) <= 4)
    .filter(value => !forbiddenWords.test(value))
    .filter(value => !rejected.some(phrase => normalize(value).includes(phrase)))
    .slice(0, 3);
}

export function validateLyricEssayStoryArcSection(section, sectionId = "", previousSections = [], { cast = [] } = {}) {
  const expected = String(sectionId ?? "").trim();
  const errors = [];
  if (!section || typeof section !== "object" || Array.isArray(section)) return ["story arc section must be a JSON object"];
  if (section.sectionId !== expected) errors.push("story arc section must use sectionId " + expected);
  for (const field of ["storyFunction", "storyAction", "visibleConsequence"]) {
    if (wordCount(section[field]) < 3 || wordCount(section[field]) > 36) errors.push(expected + " arc section needs a concise " + field);
  }
  if ([section.storyFunction, section.storyAction, section.visibleConsequence].some(value => textDependentSceneAction.test(String(value ?? "")))) {
    errors.push(expected + " story arc must not depend on viewers reading a note, message, screen, sign, or document");
  }
  if (!observableHumanEvent(section.storyAction) || actionNeedsEvent(section.storyAction)) {
    errors.push(expected + " storyAction must name a concrete human event or decision, not posture, touch, breathing, or a facial expression");
  }
  if (dialogueOnlyAction(section.storyAction)) errors.push(expected + " storyAction must go beyond dialogue and show a consequential visible choice");
  if (!observableHumanEvent(section.visibleConsequence) || actionNeedsEvent(section.visibleConsequence)) {
    errors.push(expected + " visibleConsequence must show a concrete result of the action, not a feeling or environmental change alone");
  }
  if (dialogueOnlyAction(section.visibleConsequence)) errors.push(expected + " visibleConsequence must go beyond conversation and show a changed real-world decision or interaction");
  if (Array.isArray(cast) && cast.length && namedCastReferences(section.visibleConsequence, cast) === 0) {
    errors.push(expected + " visibleConsequence must name a person from the cast and show a human response, not only an object or environmental change");
  }
  const priorActions = (Array.isArray(previousSections) ? previousSections : []).map(item => ({
    ...item,
    action: item?.action ?? item?.storyAction
  }));
  errors.push(...validateLyricEssaySectionNovelty(section, priorActions));
  return [...new Set(errors)];
}

export function validateLyricEssaySectionTreatment(section, sectionId = "", { forbiddenVisuals = [], forbiddenMotifs = [] } = {}) {
  const errors = [];
  if (!section || typeof section !== "object" || Array.isArray(section)) return ["section treatment must be a JSON object"];
  const expected = String(sectionId || "").trim();
  if (section.sectionId !== expected) errors.push("section treatment must use sectionId " + expected);
  const setting = String(section.setting ?? "");
  if (wordCount(setting) < 2 || wordCount(setting) > 12) errors.push(expected + " needs a short place name of 2 to 12 words");
  if (/\b(?:shot|camera|lens|composition|lighting|lit|sunlight|golden hour|light|view)\b/iu.test(setting)) errors.push(expected + " setting must be a place name, without camera or lighting directions");
  for (const field of ["lyricIdea", "action", "change"]) {
    if (wordCount(section[field]) < 3 || wordCount(section[field]) > 36) errors.push(expected + " needs a concise " + field);
  }
  for (const field of ["action", "change"]) {
    if (!observableHumanEvent(section[field]) || actionNeedsEvent(section[field])) errors.push(expected + " " + field + " must advance the story through an observable event: a concrete human action, not posture, touch, breathing, or facial expression alone");
    if (dialogueOnlyAction(section[field])) errors.push(expected + " " + field + " must show a consequential visible choice beyond dialogue alone");
  }
  if (lyricImageNouns.test(String(section.lyricIdea ?? ""))) errors.push(expected + " lyricIdea must translate figurative nouns into the song's human meaning");
  const fields = [section.setting, section.lyricIdea, section.action, section.change].map(value => String(value ?? ""));
  for (const word of rejectedLyricImageWords(fields.join(" "), forbiddenMotifs)) errors.push(expected + " must translate the lyric image, not reuse the rejected word: " + word);
  if (fields.some(metaphorTransformationFound)) errors.push("replace literal lyric props, symbolic coat removal, or changing environments with a concrete human choice");
  for (const forbidden of Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []) {
    const phrase = normalize(forbidden);
    if (phrase && normalize(fields.join(" ")).includes(phrase)) errors.push(expected + " section contains a specifically forbidden visual: " + forbidden);
  }
  return [...new Set(errors)];
}

export function buildLyricEssaySectionBeatPrompt({
  character = "Yiniana", style = "cinematic photorealism with selective surreal imagery",
  identityLocks = [], treatment = {}, section = {}, cuts = [], previousScenes = [], feedback = ""
} = {}) {
  const guideName = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  const guideInCast = (Array.isArray(treatment.cast) ? treatment.cast : []).some(person => firstName(person).toLocaleLowerCase("en-CA") === guideName);
  const identity = guideInCast
    ? (Array.isArray(identityLocks) ? identityLocks : []).filter(Boolean).join("; ") || "the same recognizable adult woman shown in the identity reference"
    : "";
  const sectionId = String(section.sectionId ?? section.id ?? "");
  const sectionTreatment = (Array.isArray(treatment.sections) ? treatment.sections : []).find(item => item.sectionId === sectionId) ?? {};
  const shortTreatment = {
    lesson: treatment.lesson,
    visualProposition: treatment.visualProposition,
    humanProblem: treatment.humanProblem,
    triggerEvent: treatment.triggerEvent,
    newUnderstanding: treatment.newUnderstanding,
    responseChoice: treatment.responseChoice,
    earnedOutcome: treatment.earnedOutcome,
    cast: treatment.cast,
    motifs: treatment.motifs,
    sectionArc: (Array.isArray(treatment.sections) ? treatment.sections : []).map(item => ({
      sectionId: item.sectionId, setting: item.setting,
      lyricIdea: item.lyricIdea, action: item.action, change: item.change
    })),
    finalChorusPayoff: treatment.finalChorusPayoff
  };
  const cutSource = (Array.isArray(cuts) ? cuts : []).map(cut => ({
    cutIndex: cut.index, lyric: cut.text, durationSeconds: Number(cut.sourceDuration.toFixed(3))
  }));
  const recent = (Array.isArray(previousScenes) ? previousScenes : []).slice(-2).map(scene => ({
    sectionId: scene.sectionId, action: scene.action, composition: scene.composition,
    setting: scene.setting, staging: scene.staging, yinianaVisible: scene.yinianaVisible,
    motif: scene.motif
  }));
  return [
    "Create the shot beats for one song section only. Use the complete treatment, including its evidence event and consequential response, to preserve the causal story arc. Do not let posture, breathing, eye contact, hand contact, or group poses replace a story event. Return no treatment, no verifier commentary, and no beats for other sections.",
    "Section " + sectionId + ": " + JSON.stringify({ treatment: sectionTreatment, lyricLines: section.lines ?? [] }),
    "Song treatment context: " + JSON.stringify(shortTreatment),
    guideInCast
      ? "Characters and visual identity: Use only the named cast in the treatment for recurring or plot-central roles. Yiniana may be absent from every scene if that best serves comprehension; across the full song she must occupy less than two-thirds of lyric duration, with no minimum. If a beat includes her, preserve her identity: " + identity + ". Background extras may remain unnamed."
      : "Characters: Use only the named cast in the treatment for recurring or plot-central roles. Yiniana is not in this treatment's cast; do not add her or create a performance cameo. Background extras may remain unnamed.",
    "Visual style: " + style + ". Create distinct, cinematic, human-scale images. Use the treatment's setting and lyric idea. Pick a concrete action that makes this lyric's meaning easier to understand and changes something in the story. The meaning field must translate the lyric into ordinary human terms; never quote the lyric or reuse its distinctive metaphor nouns there. For this song, do not depict gates, doors, walls, stones, armor, lanterns, glowing angels, or magical light as story props or symbols. Use a listed motif only when it clarifies meaning; use none when it does not. Do not turn costume details into story props.",
    "Previous scenes for novelty only: " + JSON.stringify(recent),
    "Timed lyric cuts for this section: " + JSON.stringify(cutSource),
    "Return exactly one beat per listed cut, in order, with the exact cutIndex and sectionId. Use the treatment's exact setting for every beat in this section. Reuse one sceneId only for adjacent cuts that are one continuous shot; keep every field shared inside that shot identical and keep its summed duration at or below 12 seconds. Start new shots for changes in framing, visible cast, setting, action staging, motif or optional performance.",
    "Vary shot composition from the previous two scenes. Name all cast members actually visible and set yinianaVisible consistently. Set performance=true only if an optional singing performance helps this specific beat; it requires Yiniana visible. Vary meaningful human activities when the lyric supports it. A motif may return in a changed state or be omitted. Do not include readable lettering.",
    feedback ? "Repair these deterministic review notes while keeping the treatment intact:\n" + feedback : "",
    "Return only JSON with a beats array matching the supplied schema. Keep each beat field concise, concrete and visually filmable."
  ].filter(Boolean).join("\n\n");
}

export function validateLyricEssayTreatment(treatment, sectionedCuts = [], { character = "Yiniana", forbiddenMotifs = [], forbiddenVisuals = [], primaryFocus = "" } = {}) {
  const errors = [];
  if (!treatment || typeof treatment !== "object" || Array.isArray(treatment)) return ["story treatment must be a JSON object"];
  for (const field of ["lesson", "visualProposition", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", "finalChorusPayoff"]) {
    if (wordCount(treatment[field]) < 8 || wordCount(treatment[field]) > 80) errors.push("treatment needs " + field + " of 8 to 80 words");
  }
  const cast = Array.isArray(treatment.cast) ? treatment.cast : [];
  const characterKey = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  const guide = cast.find(person => firstName(person).toLocaleLowerCase("en-CA") === characterKey);
  if (cast.length < 1 || cast.length > 4) errors.push("treatment needs one to four named characters chosen for this story");
  if (guide && !/\badult\b/iu.test(String(guide.design ?? ""))) errors.push(character + " must be described as an adult when included");
  const castNames = new Set();
  for (const person of cast) {
    const personalName = String(person?.role ?? "").trim().split("(")[0].trim();
    const nameKey = normalize(personalName);
    if (!/^[A-Z][A-Za-z'-]*$/u.test(personalName) || genericCharacterNames.has(nameKey) || !LYRIC_ESSAY_CHARACTER_NAMES.includes(personalName)) errors.push("each cast role must be one given name from the allowed list, not a title, alias, or label such as Protagonist or Supporting Character");
    if (nameKey && castNames.has(nameKey)) errors.push("each recurring character needs a distinct name");
    if (nameKey) castNames.add(nameKey);
  }
  errors.push(...validateCausalStoryFoundation(treatment));
  const motifs = Array.isArray(treatment.motifs) ? treatment.motifs : [];
  if (motifs.length > 3) errors.push("treatment may use up to three recurring visual motifs");
  for (const motif of motifs) {
    const label = String(motif ?? "");
    if (wordCount(label) < 1 || wordCount(label) > 4) errors.push("motif labels must be short, concrete labels of one to four words");
    const normalized = normalize(label);
    if (/\b(?:texture|surface|barrier|armor|hair|face|skin|lighting)\b/iu.test(normalized)) errors.push("motifs must be concrete visual details or social practices, not appearance or abstract barriers");
    for (const avoided of Array.isArray(forbiddenMotifs) ? forbiddenMotifs : []) {
      const forbidden = normalize(avoided);
      if (forbidden && normalized.includes(forbidden)) errors.push("treatment uses a rejected recurring motif: " + avoided);
    }
  }
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const sections = Array.isArray(treatment.sections) ? treatment.sections : [];
  if (sections.length !== sectionIds.length) errors.push("treatment must describe all song sections");
  else {
    const distinctSettings = new Set(sections.map(section => normalize(section?.setting)).filter(Boolean));
    if (sectionIds.length >= 5 && distinctSettings.size < 3) errors.push("treatment must use at least three story-relevant settings across the song for visual variety");
    for (const [index, sectionId] of sectionIds.entries()) {
    const section = sections[index];
    if (section?.sectionId !== sectionId) errors.push("treatment section " + (index + 1) + " must be " + sectionId);
    const setting = String(section?.setting ?? "");
    if (wordCount(setting) < 2 || wordCount(setting) > 12) errors.push(sectionId + " needs a short place name of 2 to 12 words");
    if (/\b(?:shot|camera|lens|composition|lighting|lit|sunlight|golden hour|light|view)\b/iu.test(setting)) errors.push(sectionId + " setting must be a place name, without camera or lighting directions");
    for (const field of ["lyricIdea", "action", "change"]) {
      if (wordCount(section?.[field]) < 3 || wordCount(section?.[field]) > 36) errors.push(sectionId + " needs a concise " + field);
    }
    for (const field of ["action", "change"]) if (!observableHumanEvent(section?.[field]) || actionNeedsEvent(section?.[field])) errors.push(sectionId + " " + field + " must advance the story through an observable event: a concrete human action, not posture, touch, breathing, or facial expression alone");
    if (lyricImageNouns.test(String(section?.lyricIdea ?? ""))) errors.push(sectionId + " lyricIdea must translate figurative nouns into the song's human meaning");
    errors.push(...validateLyricEssaySectionNovelty(section, sections.slice(0, index)));
    }
  }
  const treatmentStoryFields = [
    ...motifs,
    treatment.visualProposition,
    treatment.humanProblem, treatment.triggerEvent, treatment.newUnderstanding, treatment.responseChoice, treatment.earnedOutcome, treatment.finalChorusPayoff,
    ...sections.flatMap(section => [section?.setting, section?.lyricIdea, section?.action, section?.change])
  ].map(value => String(value ?? ""));
  for (const word of rejectedLyricImageWords(treatmentStoryFields.join(" "), forbiddenMotifs)) errors.push("treatment must translate the song's lyric image into human meaning, not repeat the rejected image word: " + word);
  const treatmentVisualFields = [...treatmentStoryFields, ...cast.map(person => String(person?.design ?? ""))];
  const treatmentVisualText = treatmentVisualFields.join(" ");
  if (treatmentVisualFields.some(metaphorTransformationFound)) errors.push("treat lyric metaphors as human choices, not physical wall, clothing, crack, dissolving, glowing, or magic-light effects");
  for (const forbidden of Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []) {
    const phrase = normalize(forbidden);
    if (phrase && normalize(treatmentVisualText).includes(phrase)) errors.push("treatment depicts a specifically forbidden image: " + forbidden);
  }
  const choruses = sections.filter(section => /chorus/iu.test(String(section?.sectionId ?? "")));
  if (choruses.length >= 2) {
    if (normalize(choruses.at(-1)?.change) === normalize(choruses.at(-2)?.change)) errors.push("final chorus must advance the story beyond the previous chorus");
  }
  return [...new Set(errors)];
}

export function validateLyricEssaySectionBeats(beats, sectionCuts = [], treatment = {}, {
  character = "Yiniana", maxSceneSeconds = 12, previousScenes = []
} = {}) {
  const errors = [];
  const cuts = Array.isArray(sectionCuts) ? sectionCuts : [];
  const items = Array.isArray(beats) ? beats : [];
  if (items.length !== cuts.length) errors.push("section must contain one beat for each timed cut");
  const cast = Array.isArray(treatment.cast) ? treatment.cast : [];
  const characterKey = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  const castNames = new Set(cast.flatMap(person => [firstName(person).toLocaleLowerCase("en-CA"), roleName(person)]).filter(Boolean));
  const motifs = (Array.isArray(treatment.motifs) ? treatment.motifs : []).map(normalize);
  for (const [index, cut] of cuts.entries()) {
    const beat = items[index];
    if (Number(beat?.cutIndex) !== Number(cut.index)) errors.push("beat must use cutIndex " + cut.index);
    if (beat?.sectionId !== cut.sectionId) errors.push("beat " + cut.index + " must belong to " + cut.sectionId);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/u.test(String(beat?.sceneId ?? ""))) errors.push("beat " + cut.index + " needs a stable sceneId");
    if (typeof beat?.yinianaVisible !== "boolean") errors.push("beat " + cut.index + " must state whether Yiniana is visible");
    if (typeof beat?.performance !== "boolean") errors.push("beat " + cut.index + " must make an explicit optional performance choice");
    if (beat?.performance && !beat?.yinianaVisible) errors.push("beat " + cut.index + " cannot lip-sync when Yiniana is absent");
    if (!Array.isArray(beat?.participants) || beat.participants.length > 5) errors.push("beat " + cut.index + " needs a scene-specific participant list");
    else {
      const names = beat.participants.map(participantKey);
      if (new Set(names).size !== names.length) errors.push("beat " + cut.index + " repeats a participant");
      for (const name of names) if (!castNames.has(name)) errors.push("beat " + cut.index + " names a participant outside the treatment cast");
      if (Boolean(beat.yinianaVisible) !== names.includes(characterKey)) errors.push("beat " + cut.index + " must list Yiniana exactly when visible");
    }
    for (const field of ["visualPurpose", "action", "meaning", "consequence", "setting", "staging"]) {
      if (wordCount(beat?.[field]) < 2 || wordCount(beat?.[field]) > 45) errors.push("beat " + cut.index + " needs " + field + " of 2 to 45 words");
    }
    if (actionNeedsEvent(beat?.action)) errors.push("beat " + cut.index + " must show a story event, not posture or contact alone");
    if (lyricImageNouns.test(String(beat?.meaning ?? ""))) errors.push("beat " + cut.index + " meaning must translate lyric imagery into plain human terms");
    if (typeof beat?.motif !== "string" || wordCount(beat.motif) < 1 || wordCount(beat.motif) > 45) errors.push("beat " + cut.index + " needs a named recurring motif");
    else if (motifs.length && normalize(beat.motif) !== "none" && !motifs.some(motif => normalize(beat.motif) === motif)) errors.push("beat " + cut.index + " must use a treatment motif label exactly or say none");
    if (!LYRIC_ESSAY_COMPOSITIONS.includes(String(beat?.composition ?? ""))) errors.push("beat " + cut.index + " needs a canonical camera composition");
  }
  const groups = [];
  const seen = new Set();
  for (const [index, beat] of items.entries()) {
    const id = String(beat?.sceneId ?? "");
    let group = groups.at(-1);
    if (!group || group.sceneId !== id) {
      if (seen.has(id)) errors.push("sceneId " + id + " must cover adjacent cuts only");
      seen.add(id);
      group = { sceneId: id, beats: [], cuts: [] };
      groups.push(group);
    }
    group.beats.push(beat);
    if (cuts[index]) group.cuts.push(cuts[index]);
  }
  for (const group of groups) {
    const first = group.beats[0] ?? {};
    const treatmentSection = (Array.isArray(treatment.sections) ? treatment.sections : []).find(item => item.sectionId === first.sectionId);
    if (treatmentSection && normalize(first.setting) !== normalize(treatmentSection.setting)) errors.push("section " + first.sectionId + " must use its treatment setting");
    for (const field of ["sectionId", "participants", "yinianaVisible", "performance", "setting", "composition", "staging", "motif"]) {
      const base = Array.isArray(first[field]) ? JSON.stringify(first[field]) : normalize(first[field]);
      if (group.beats.some(beat => (Array.isArray(beat?.[field]) ? JSON.stringify(beat[field]) : normalize(beat?.[field])) !== base)) errors.push("scene " + group.sceneId + " must keep " + field + " stable");
    }
    const durations = group.cuts.map(cut => Number(cut?.sourceDuration)).filter(value => Number.isFinite(value) && value > 0);
    group.duration = durations.length === group.cuts.length && durations.length ? durations.reduce((sum, value) => sum + value, 0) : Math.max(1, group.cuts.length);
    if (group.duration > maxSceneSeconds + 0.001) errors.push("scene " + group.sceneId + " exceeds the " + maxSceneSeconds + " second segment limit");
  }
  if (groups.length) {
    for (const [index, group] of groups.entries()) {
      const prior = [
        ...(Array.isArray(previousScenes) ? previousScenes.slice(-2) : []),
        ...groups.slice(Math.max(0, index - 2), index).map(item => item.beats[0] ?? {})
      ];
      if (prior.some(item => normalize(item.composition ?? item.beats?.[0]?.composition) === normalize(group.beats[0]?.composition))) errors.push("camera composition repeats within the previous two scenes");
      if (prior.some(item => normalize(item.action ?? item.beats?.[0]?.action) === normalize(group.beats[0]?.action))) errors.push("visual action repeats within the previous two scenes");
    }
  }
  return [...new Set(errors)];
}

export function buildLyricEssayStoryPrompts({
  character = "Yiniana",
  style = "cinematic photorealism with selective surreal imagery",
  identityLocks = [],
  sectionedCuts = [],
  interpretation = "",
  forbiddenVisuals = []
} = {}) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const cutIndexes = cutIndexesFrom(sectionedCuts);
  const interpretationText = String(interpretation ?? "").trim();
  const forbidden = (Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []).map(value => String(value ?? "").trim()).filter(Boolean);
  const cutContract = "Return exactly one beat for each timed cut, in this index order: " + JSON.stringify(cutIndexes)
    + ". Reuse a sceneId only for adjacent cuts forming one continuous shot. Keep every grouped scene at or below 12 seconds.";
  const sectionContract = "Return exactly " + sectionIds.length + " section objects in this order: " + JSON.stringify(sectionIds) + ".";
  const forbiddenText = forbidden.length
    ? "Do not depict these specifically rejected images literally: " + JSON.stringify(forbidden) + "."
    : "Avoid one-to-one literal illustrations of abstract lyric phrases.";
  return {
    draft: [
      "You are the visual director and lyric-comprehension editor for a cinematic music video. The central job is to make this song's meaning understandable through concrete images.",
      "Choose the story form, cast, settings, actions, and visual approach that best fit this song. A connected story, linked vignettes, or a visual essay may work; use one continuous plot only if it helps comprehension.",
      "Choose a small, named cast that fits the ideas. Give recurring or plot-central people stable first names; background extras can remain unnamed. Yiniana is optional and must occupy less than two-thirds of total lyric duration if included; there is no minimum presence.",
      "If Yiniana appears, she is an optional supporting character; keep her identity consistent at the later image-edit stage. Her presence must support the song's meaning and stay below two-thirds of lyric duration.",
      "Visual treatment: " + String(style || "cinematic photorealism with selective surreal imagery").trim() + ". Keep people, skin, materials and locations photorealistic. Use selective symbolic imagery when it clarifies the lyric, connected to a visible human choice.",
      "Use up to three recurring visual motifs only if they strengthen comprehension. Let the bridge deepen the viewer's understanding; make the final chorus the clearest earned payoff; let the outro resolve the idea.",
      "Use varied visual grammar: establishing and environmental wides, candid portraits, profiles, over-the-shoulder views, point-of-view, reflections, macro inserts and meaningful cutaways. Do not repeat the same action or composition in the previous two scenes. Change settings when the meaning or action calls for a new visual space.",
      "Group related lyric cuts into phrase-level scenes only when one continuous shot can carry them all. Add the supplied cut durations exactly and keep each scene at or below 12 seconds. If framing, cast roster, setting, staging, motif, or performance changes, begin a new sceneId; keep those fields identical inside one sceneId. Prefer a new sceneId over forcing unlike shots into one group.",
      "Each beat must name the people actually visible, state whether Yiniana is visible, and describe a concrete human action, what it helps the viewer understand, and what changes. The meaning field must use plain human terms, never quote the lyric or its metaphor nouns. For this song, do not depict gates, doors, walls, stones, armor, lanterns, glowing angels, or magical light as story props or symbols. Use varied social actions and environments; do not reuse the same visual event across scenes.",
      "Vocal performance is optional and can be a bonus. Set performance=true only when Yiniana is visible and lip-sync adds something to that scene. Do not globally forbid singing or lip-sync and do not force performance into every appearance.",
      "Use the lyric's meaning as the anchor, not its nouns. A surreal metaphor is welcome when it clarifies the meaning instead of replacing human choice with an arbitrary effect. Leave all image lettering out of generated frames; captions and short labels are composited later.",
      interpretationText ? "Song interpretation: " + interpretationText : "Interpret the full lyric sheet, repeated choruses, bridge and outro together before planning images.",
      forbiddenText,
      sectionContract,
      cutContract,
      "Return JSON matching the schema using only the cast needed to make this song's meaning clear. Yiniana may be omitted; if included, she is an optional supporting participant only where she helps the viewer understand an idea. Do not make her the protagonist by default or place her in the example cast."
    ].join("\n\n"),
    verify: [
      "You are a strict editor reviewing a photorealistic lyric-essay music-video plan.",
      "Judge first whether the images help viewers understand this song's particular meaning and progression, and whether the ending provides an earned payoff. Visual variety is secondary to comprehension.",
      "Yiniana is optional. Do not require her presence or reward more screen-time; if included, she occupies less than two-thirds of total lyric duration.",
      "Lip-sync is optional. Do not require it or reject it when a scene includes it and Yiniana is visible.",
      "Check exact lyric-cut coverage and order; contiguous scene groups; a maximum scene duration of 12 seconds; stable composition and participants inside each grouped scene; and enough action and camera variety to avoid a monotonous sequence.",
      "Reject a repeated foreground tableau, disconnected literal lyric illustrations, symbolism that is impossible to read, or a final chorus that repeats an earlier visual state. Viewers should be able to explain the lesson from the visible choices and what changes by the ending.",
      forbidden.length ? "Reject literal depiction of these specifically forbidden images: " + JSON.stringify(forbidden) + "." : "Allow selective surreal metaphors when they clarify the lyric and connect to human action.",
      "If the plan passes, end with exactly PASS. Otherwise give concise repair instructions and end with exactly REVISE."
    ].join("\n\n")
  };
}

export function buildLyricEssayStorySchema(sectionedCuts = []) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const cutIndexes = cutIndexesFrom(sectionedCuts);
  const text = { type: "string", minLength: 1 };
  const section = {
    type: "object", additionalProperties: false,
    required: ["sectionId", "setting", "lyricIdea", "action", "change"],
    properties: {
      sectionId: { type: "string", enum: sectionIds }, setting: { type: "string", minLength: 5, maxLength: 120 },
      lyricIdea: text, action: text, change: text
    }
  };
  const beat = {
    type: "object", additionalProperties: false,
    required: ["cutIndex", "sectionId", "sceneId", "participants", "yinianaVisible", "performance", "visualPurpose", "action", "meaning", "consequence", "setting", "composition", "staging", "motif"],
    properties: {
      cutIndex: { type: "integer", enum: cutIndexes },
      sectionId: { type: "string", enum: sectionIds },
      sceneId: { type: "string", minLength: 1, maxLength: 32 },
      participants: { type: "array", minItems: 0, maxItems: 5, items: text },
      yinianaVisible: { type: "boolean" }, performance: { type: "boolean" },
      visualPurpose: text, action: text, meaning: text, consequence: text,
      setting: text, composition: { type: "string", enum: LYRIC_ESSAY_COMPOSITIONS }, staging: text, motif: text
    }
  };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "visualProposition", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", "cast", "motifs", "sections", "finalChorusPayoff", "beats"],
    properties: {
      lesson: { type: "string", minLength: 8, maxLength: 360 },
      visualProposition: { type: "string", minLength: 8, maxLength: 500 },
      humanProblem: { type: "string", minLength: 12, maxLength: 360 },
      triggerEvent: { type: "string", minLength: 12, maxLength: 360 },
      newUnderstanding: { type: "string", minLength: 12, maxLength: 360 },
      responseChoice: { type: "string", minLength: 12, maxLength: 360 },
      earnedOutcome: { type: "string", minLength: 12, maxLength: 360 },
      cast: { type: "array", minItems: 1, maxItems: 4, items: {
        type: "object", additionalProperties: false, required: ["role", "design"], properties: { role: personNameSchema, design: text }
      } },
      motifs: { type: "array", minItems: 0, maxItems: 3, items: { type: "string", minLength: 2, maxLength: 32 } },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: section },
      finalChorusPayoff: { type: "string", minLength: 8, maxLength: 500 },
      beats: { type: "array", minItems: cutIndexes.length, maxItems: cutIndexes.length, items: beat }
    }
  };
}

export function validateLyricEssayStoryPlan(plan, sectionedCuts = [], {
  forbiddenVisuals = [], forbiddenMotifs = [], character = "Yiniana", maxSceneSeconds = 12, primaryFocus = ""
} = {}) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return ["lyric-essay plan must be a JSON object"];
  for (const field of ["lesson", "visualProposition", "humanProblem", "triggerEvent", "newUnderstanding", "responseChoice", "earnedOutcome", "finalChorusPayoff"]) {
    if (typeof plan[field] !== "string" || wordCount(plan[field]) < 8 || wordCount(plan[field]) > 80) errors.push("lyric-essay plan needs " + field + " of 8 to 80 words");
  }
  const cast = Array.isArray(plan.cast) ? plan.cast : [];
  if (cast.length < 1 || cast.length > 4) errors.push("lyric-essay plan needs one to four stable character designs chosen for this story");
  const characterKey = String(character || "Yiniana").toLocaleLowerCase("en-CA");
  const guide = cast.find(person => firstName(person).toLocaleLowerCase("en-CA") === characterKey);
  if (guide && !/\badult\b/iu.test(String(guide.design ?? ""))) errors.push(character + " must be described as an adult when included");
  const castNameKeys = new Set();
  for (const person of cast) {
    const role = String(person?.role ?? "").trim();
    const personalName = role.split("(")[0].trim();
    const nameKey = normalize(personalName);
    if (!/^[A-Z][A-Za-z'-]*$/u.test(personalName) || genericCharacterNames.has(nameKey)) errors.push("each cast role must be one given name, not a generic group or role label");
    if (nameKey && castNameKeys.has(nameKey)) errors.push("each recurring character needs a distinct name");
    if (nameKey) castNameKeys.add(nameKey);
  }
  errors.push(...validateCausalStoryFoundation(plan));
  const motifs = Array.isArray(plan.motifs) ? plan.motifs : [];
  if (motifs.length > 3) errors.push("lyric-essay plan may use up to three recurring visual motifs");
  for (const motif of motifs) {
    const normalized = normalize(motif);
    for (const rejected of Array.isArray(forbiddenMotifs) ? forbiddenMotifs : []) {
      const phrase = normalize(rejected);
      if (phrase && normalized.includes(phrase)) errors.push("lyric-essay plan uses a rejected recurring motif: " + rejected);
    }
    if (/\b(?:stone|walls?|dust|lanterns?|light|hands?|barrier|cracks?|armor|texture|coat|jacket|doorways?|gates?|angels?)\b/iu.test(String(motif ?? ""))) errors.push("motifs must not turn the song's lyric images into recurring props");
  }

  const sectionIds = sectionIdsFrom(sectionedCuts);
  const sections = Array.isArray(plan.sections) ? plan.sections : [];
  if (sections.length !== sectionIds.length) errors.push("lyric-essay plan must describe all " + sectionIds.length + " song sections");
  else {
    const distinctSettings = new Set(sections.map(section => normalize(section?.setting)).filter(Boolean));
    if (sectionIds.length >= 5 && distinctSettings.size < 3) errors.push("lyric-essay plan must use at least three story-relevant settings across the song for visual variety");
    for (const [index, sectionId] of sectionIds.entries()) {
      const section = sections[index];
      if (section?.sectionId !== sectionId) errors.push("lyric-essay section " + (index + 1) + " must be " + sectionId);
      const setting = String(section?.setting ?? "");
      if (wordCount(setting) < 2 || wordCount(setting) > 12) errors.push(sectionId + " needs a short place name of 2 to 12 words");
      if (/\b(?:shot|camera|lens|composition|lighting|lit|sunlight|golden hour|light|view)\b/iu.test(setting)) errors.push(sectionId + " setting must be a place name, without camera or lighting directions");
      for (const field of ["lyricIdea", "action", "change"]) {
        if (typeof section?.[field] !== "string" || wordCount(section[field]) < 3 || wordCount(section[field]) > 36) errors.push(sectionId + " needs a concise " + field);
      }
      for (const field of ["action", "change"]) if (actionNeedsEvent(section?.[field])) errors.push(sectionId + " " + field + " must advance the story through an observable event, not posture or touch alone");
      if (lyricImageNouns.test(String(section?.lyricIdea ?? ""))) errors.push(sectionId + " lyricIdea must translate figurative nouns into the song's human meaning");
    }
  }

  const cuts = Array.isArray(sectionedCuts) ? sectionedCuts : [];
  const beats = Array.isArray(plan.beats) ? plan.beats : [];
  if (beats.length !== cuts.length) errors.push("lyric-essay plan must contain one beat for each of " + cuts.length + " timed lyric cuts");
  const castNames = new Set(cast.flatMap(person => [
    firstName(person).toLocaleLowerCase("en-CA"),
    roleName(person)
  ]).filter(Boolean));
  for (const [index, cut] of cuts.entries()) {
    const beat = beats[index];
    if (Number(beat?.cutIndex) !== Number(cut.index)) errors.push("visual beat " + (index + 1) + " must use cutIndex " + cut.index);
    if (beat?.sectionId !== cut.sectionId) errors.push("visual beat " + cut.index + " must belong to " + cut.sectionId);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/u.test(String(beat?.sceneId ?? ""))) errors.push("visual beat " + cut.index + " needs a stable sceneId");
    if (typeof beat?.yinianaVisible !== "boolean") errors.push("visual beat " + cut.index + " must state whether " + character + " is visible");
    if (typeof beat?.performance !== "boolean") errors.push("visual beat " + cut.index + " must make an explicit optional performance choice");
    if (beat?.performance && !beat?.yinianaVisible) errors.push("visual beat " + cut.index + " cannot lip-sync when " + character + " is absent");
    if (!Array.isArray(beat?.participants) || beat.participants.length > 5) errors.push("visual beat " + cut.index + " needs a scene-specific participant list");
    else {
      const names = beat.participants.map(participantKey);
      if (new Set(names).size !== names.length) errors.push("visual beat " + cut.index + " repeats a participant");
      for (const name of names) if (!castNames.has(name)) errors.push("visual beat " + cut.index + " names a participant who is not in the cast");
      if (Boolean(beat.yinianaVisible) !== names.includes(characterKey)) errors.push("visual beat " + cut.index + " must list " + character + " exactly when she is visible");
    }
    for (const field of ["visualPurpose", "action", "meaning", "consequence", "setting", "staging"]) {
      if (typeof beat?.[field] !== "string" || wordCount(beat[field]) < 2 || wordCount(beat[field]) > 45) errors.push("visual beat " + cut.index + " needs " + field + " of 2 to 45 words");
    }
    if (actionNeedsEvent(beat?.action)) errors.push("visual beat " + cut.index + " must show a story event, not posture or contact alone");
    if (lyricImageNouns.test(String(beat?.meaning ?? ""))) errors.push("visual beat " + cut.index + " meaning must translate lyric imagery into plain human terms");
    if (typeof beat?.motif !== "string" || wordCount(beat.motif) < 1 || wordCount(beat.motif) > 45) errors.push("visual beat " + cut.index + " needs a motif label or none");
    if (!LYRIC_ESSAY_COMPOSITIONS.includes(String(beat?.composition ?? ""))) errors.push("visual beat " + cut.index + " needs a canonical camera composition");
  }

  const groups = [];
  const seen = new Set();
  for (const [index, beat] of beats.entries()) {
    const id = String(beat?.sceneId ?? "");
    let group = groups.at(-1);
    if (!group || group.sceneId !== id) {
      if (seen.has(id)) errors.push("sceneId " + id + " must cover adjacent cuts only");
      seen.add(id);
      group = { sceneId: id, beats: [], cuts: [] };
      groups.push(group);
    }
    group.beats.push(beat);
    if (cuts[index]) group.cuts.push(cuts[index]);
  }
  for (const group of groups) {
    const first = group.beats[0] ?? {};
    for (const field of ["sectionId", "participants", "yinianaVisible", "performance", "setting", "composition", "staging", "motif"]) {
      const base = Array.isArray(first[field]) ? JSON.stringify(first[field]) : normalize(first[field]);
      if (group.beats.some(beat => (Array.isArray(beat?.[field]) ? JSON.stringify(beat[field]) : normalize(beat?.[field])) !== base)) errors.push("scene " + group.sceneId + " must keep " + field + " stable");
    }
    const durations = group.cuts.map(cut => Number(cut?.sourceDuration)).filter(value => Number.isFinite(value) && value > 0);
    group.duration = durations.length === group.cuts.length && durations.length ? durations.reduce((sum, value) => sum + value, 0) : Math.max(1, group.cuts.length);
    if (group.duration > maxSceneSeconds + 0.001) errors.push("scene " + group.sceneId + " exceeds the " + maxSceneSeconds + " second segment limit");
  }
  const totalDuration = cuts.reduce((sum, cut) => sum + Math.max(0, Number(cut?.sourceDuration) || 0), 0);
  const guideDuration = cuts.reduce((sum, cut, index) => sum + (beats[index]?.yinianaVisible === true ? Math.max(0, Number(cut?.sourceDuration) || 0) : 0), 0);
  if (totalDuration > 0 && guideDuration * 3 >= totalDuration * 2) errors.push("Yiniana must occupy less than two-thirds of the song's total lyric duration");
  if (groups.length) {
    const compositions = groups.map(group => String(group.beats[0]?.composition ?? ""));
    if (new Set(compositions).size < Math.min(4, groups.length)) errors.push("lyric-essay scenes need varied camera compositions");
    for (const [index, group] of groups.entries()) {
      const prior = groups.slice(Math.max(0, index - 2), index);
      const beat = group.beats[0] ?? {};
      if (prior.some(item => normalize(item.beats[0]?.composition) === normalize(beat.composition))) errors.push("camera composition repeats within the previous two scenes at scene " + group.sceneId);
      if (prior.some(item => normalize(item.beats[0]?.action) === normalize(beat.action))) errors.push("visual action repeats within the previous two scenes at scene " + group.sceneId);
    }
    const motifNames = motifs.map(normalize);
    const used = groups.map(group => normalize(group.beats[0]?.motif));
    const matchingMotifs = motifNames.filter(name => used.some(value => value && (value.includes(name) || name.includes(value))));
    if (motifs.length && matchingMotifs.length < Math.min(1, motifNames.length)) errors.push("use a recurring motif only if it appears in at least one visual scene");
    const motifCounts = new Map(used.filter(motif => motif && motif !== "none").map(motif => [motif, 0]));
    for (const motif of used.filter(motif => motif && motif !== "none")) motifCounts.set(motif, (motifCounts.get(motif) ?? 0) + 1);
    const dominantMotif = [...motifCounts].find(([, count]) => count > Math.ceil(groups.length * 0.6));
    if (dominantMotif) errors.push("motif " + dominantMotif[0] + " dominates too many scenes; let distinct human actions and settings carry more of the sequence");
  }
  const choruses = sections.filter(section => /chorus/iu.test(String(section?.sectionId ?? "")));
  if (choruses.length >= 2) {
    const prior = choruses.at(-2);
    const final = choruses.at(-1);
    if (normalize(final?.change) === normalize(prior?.change)) errors.push("final chorus must advance the story beyond the previous chorus");
  }
  const visualText = [
    ...motifs,
    plan.visualProposition, plan.humanProblem, plan.triggerEvent, plan.newUnderstanding, plan.responseChoice, plan.earnedOutcome, plan.finalChorusPayoff,
    ...sections.flatMap(section => [section?.lyricIdea, section?.action, section?.change]),
    ...beats.flatMap(beat => [beat?.visualPurpose, beat?.action, beat?.meaning, beat?.consequence, beat?.setting, beat?.staging])
  ].map(normalize).join(" ");
  for (const word of rejectedLyricImageWords(visualText, forbiddenMotifs)) errors.push("story must translate the song's lyric image into human meaning, not repeat the rejected word: " + word);
  if (metaphorTransformationFound(visualText)) errors.push("treat lyric metaphors as human choices, not physical wall, clothing, crack, dissolving, glowing, or magic-light effects");
  for (const forbidden of Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []) {
    const phrase = normalize(forbidden);
    if (phrase && visualText.includes(phrase)) errors.push("lyric-essay plan depicts a specifically forbidden image: " + forbidden);
  }
  return [...new Set(errors)];
}

export function buildLyricEssaySceneManifest(timeline = [], plan = {}) {
  const beatByCut = new Map((Array.isArray(plan?.beats) ? plan.beats : []).map(beat => [Number(beat?.cutIndex), beat]));
  const groups = [];
  for (const cut of Array.isArray(timeline) ? timeline : []) {
    const beat = beatByCut.get(Number(cut?.index));
    if (!beat) throw new Error("scene manifest is missing the beat for lyric cut " + cut?.index);
    let group = groups.at(-1);
    if (!group || group.sceneId !== beat.sceneId) {
      group = { sceneId: beat.sceneId, cuts: [], beats: [] };
      groups.push(group);
    }
    group.cuts.push(cut);
    group.beats.push(beat);
  }
  return groups.map((group, index) => {
    const firstCut = group.cuts[0];
    const lastCut = group.cuts.at(-1);
    const beat = group.beats[0];
    const sourceStart = Number(firstCut?.sourceStart);
    const sourceEnd = Number(lastCut?.timelineEnd ?? Number(lastCut?.sourceStart) + Number(lastCut?.sourceDuration));
    return {
      index: index + 1, sceneId: String(group.sceneId),
      cutIndexes: group.cuts.map(cut => Number(cut.index)),
      sectionId: String(beat.sectionId ?? firstCut.sectionId ?? ""),
      sectionName: String(firstCut.sectionName ?? beat.sectionId ?? ""),
      sourceStart, sourceDuration: sourceEnd - sourceStart,
      timelineStart: sourceStart, timelineEnd: sourceEnd,
      text: group.cuts.map(cut => String(cut.text ?? cut.obText ?? "").trim()).filter(Boolean).join(" "),
      lyricLines: group.cuts.map(cut => String(cut.text ?? cut.obText ?? "").trim()).filter(Boolean),
      sceneBeats: group.beats,
      imagePrompt: String(beat.imagePrompt ?? ""),
      visualPurpose: String(beat.visualPurpose ?? beat.meaning ?? ""),
      action: String(beat.action ?? ""),
      actionSequence: group.beats.map(item => String(item.action ?? "").trim()).filter(Boolean),
      meaning: String(beat.meaning ?? ""),
      consequence: String(group.beats.at(-1)?.consequence ?? beat.consequence ?? ""),
      setting: String(beat.setting ?? ""), composition: String(beat.composition ?? ""),
      staging: String(beat.staging ?? ""), motif: String(beat.motif ?? ""),
      participants: [...(Array.isArray(beat.participants) ? beat.participants : [])],
      featuredCharacterVisible: beat.featuredCharacterVisible === true || beat.yinianaVisible === true,
      yinianaVisible: beat.yinianaVisible === true || beat.featuredCharacterVisible === true,
      performance: beat.performance === true
    };
  });
}

export function buildLyricEssaySceneDescription(scene = {}) {
  const imagePrompt = String(scene.imagePrompt ?? "").replace(/\s+/gu, " ").trim();
  if (imagePrompt) return imagePrompt;
  const action = (Array.isArray(scene.actionSequence) ? scene.actionSequence : [scene.action])
    .map(value => String(value ?? "").replace(/\s+/gu, " ").trim())
    .filter(Boolean);
  if (!action.length) throw new Error("lyric visual-poem scene needs a concrete action");
  return [
    "Visual purpose: " + String(scene.visualPurpose ?? scene.meaning ?? "").trim(),
    "Action progression: " + action.join(" Then, "),
    "Meaning: " + String(scene.meaning ?? "").trim(),
    "Visual shift: " + String(scene.consequence ?? "").trim(),
    "Setting: " + String(scene.setting ?? "").trim(),
    "Camera: " + String(scene.composition ?? "").trim(),
    "Staging: " + String(scene.staging ?? "").trim(),
    "Recurring motif: " + String(scene.motif ?? "").trim(),
    "Visible participants: " + (Array.isArray(scene.participants) ? scene.participants.join(", ") : "")
  ].filter(value => !value.endsWith(": ")).join(". ");
}

export function buildLyricPoemPlanPrompt({ sections = [], sectionedCuts = [], teachingCard = "", interpretation = "", character = "", style = "cinematic", forbiddenVisuals = [] } = {}) {
  const sectionPacket = (Array.isArray(sections) ? sections : []).map(section => ({
    sectionId: section.id,
    sectionName: section.displayName ?? section.name,
    lyrics: section.lines
  }));
  const cutPacket = (Array.isArray(sectionedCuts) ? sectionedCuts : []).map(cut => ({
    cutIndex: Number(cut.index), sectionId: cut.sectionId,
    lyric: String(cut.text ?? cut.obText ?? "").trim(),
    durationSeconds: Number(Number(cut.sourceDuration || 0).toFixed(3))
  }));
  const forbidden = (Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []).map(value => String(value ?? "").trim()).filter(Boolean);
  return [
    "Direct a dense, lyric-led music video. Make the viewer understand the song through specific people, actions, relationships, places, and consequences, while giving every timed cut its own memorable image.",
    "Current cut is the anchor. Depict its named people, objects, places, and events faithfully. Use the full song and adjacent cuts only to resolve references and to shape the larger progression; they must not replace the current lyric with a generic theme image.",
    "Translate figurative lines into the human idea they express, then show that idea through a concrete, filmable event. Do not repeat a lyric noun as a prop by default, and do not substitute recurring light, glowing bodies, dissolving materials, empty gestures, or a lone portrait for the actual meaning. Use symbolic images only when they make the lyric easier to understand.",
    "Plan one distinct beat for every timed cut, in exact order. Each beat needs a visible action, a specific setting, and a clear reason this image belongs to this lyric. Vary the foreground subject, action, interaction, setting, distance, and composition across nearby cuts. A named recurring person can anchor a coherent story when that helps comprehension; linked vignettes and lyric-specific scenes are equally valid.",
    "Do not invent one anonymous 'Subject' and make them the only person in every cut. Name recurring cast members with stable given names. Use different people or people-free scenes when the lyric calls for them. Do not make the configured character the lead by default; they may be a guide, a participant, or absent throughout.",
    character ? `The configured character is ${character}. Their reference image and identity locks apply only to cuts that name ${character} in participants and set featuredCharacterVisible=true. Include them only when they improve song comprehension; lip-sync is optional and belongs only on cuts marked performance=true.` : "No featured character identity is configured. Keep featuredCharacterVisible=false and do not invent or reference Yiniana, Claudia, or another default persona. Choose people from the song's meaning and give recurring people stable names and designs.",
    "Build section progression from the lyrics: verses add specific understanding, repeated choruses return with a changed event or consequence, the bridge changes perspective or deepens the lesson, and the final chorus brings the clearest earned synthesis. Repeated chorus lines must not reuse the same action and composition as their earlier appearances.",
    "Vary locations when the lyric's situation changes; hold a location when a continuous event or meaningful return calls for it. Keep every continuous scene at or below 12 seconds. Start a new sceneId whenever the event, people, place, framing, or staging changes; group cuts only when one continuous shot genuinely carries them.",
    "Use the teaching card as secondary meaning context, checked against all lyrics. Do not copy suggested scenes, gestures, or props from the card. When the card and lyrics differ, follow the lyrics.",
    interpretation ? "Song interpretation context:\n" + String(interpretation).trim() : "Interpret the full lyric sheet, repeated choruses, bridge, and outro together before planning the images.",
    teachingCard ? "Teaching-card principles, as secondary context:\n" + videoTeachingPrinciples(teachingCard) : "",
    forbidden.length ? "Avoid these specifically rejected images: " + JSON.stringify(forbidden) + "." : "",
    "Visual style: " + String(style || "cinematic").trim() + ".",
    "Return exactly the JSON fields in the supplied schema. Keep fields concise and concrete. Every scene participant must be either a named recurring cast member or a clear one-off role; never use 'Subject' as a person. Use motifs only when they clarify the teaching. Keep the configured character's appearance separate from every other cast member.",
    "Song sections in order:\n" + JSON.stringify(sectionPacket),
    "Timed lyric cuts in order:\n" + JSON.stringify(cutPacket)
  ].filter(Boolean).join("\n\n");
}

export function buildLyricPoemArcPrompt({ sections = [], teachingCard = "", interpretation = "", character = "", style = "cinematic", forbiddenVisuals = [], forbiddenMotifs = [] } = {}) {
  const sectionPacket = (Array.isArray(sections) ? sections : []).map(section => ({
    sectionId: section.id,
    sectionName: section.displayName ?? section.name,
    lyrics: section.lines
  }));
  const forbidden = [...(Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []), ...(Array.isArray(forbiddenMotifs) ? forbiddenMotifs : [])]
    .map(value => String(value ?? "").trim()).filter(Boolean);
  return [
    "Read the complete song and design a visual arc that teaches its meaning through concrete human choices and consequences. This is a brief treatment for a later cut-by-cut storyboard, not a shot list.",
    "Translate figurative lyrics into the ordinary human experience they describe. Do not stage the lyric metaphors as physical props or effects: no armor, stone, walls, dust, angels, gates, cracks, glowing bodies, or magical light. Do not include those forbidden motif words even as metaphors in the treatment. Show a person noticing fear arise, meeting it without self-judgment, and choosing a more compassionate response; follow what actually changes in the lyric rather than inventing a rescue or group project.",
    "Choose the form that fits these lyrics: one connected story, linked vignettes, or a blend. People, places, objects, and visual motifs are optional; use only those that make the teaching clearer. Do not force a protagonist, conflict, rescue, symbolic object, or featured singer. Never use an anonymous symbolic lead called 'The Seeker', 'Subject', 'Protagonist', or 'Figure'.",
    "Summarize the lesson, the visual proposition, and the whole-song visual arc. For each section, choose an observable action that changes what the person does next and explain how it advances the meaning. A different camera angle, posture, breathing pattern, facial expression, or lighting does not count as a new action or consequence. Do not make breathing, touching the chest, opening hands, smiling, or looking into a reflection the main event. Repeated choruses must return through a new situation or consequential choice; the bridge must change perspective or deepen understanding. List every person who may appear, including one-off roles, in the cast (maximum five); give each a stable, visually distinct design. Return an empty cast when people do not help explain the lyrics.",
    character ? `The configured character is ${character}, with a separate identity reference. They are optional and may be absent throughout; if included, keep them below two-thirds of lyric duration. The song's meaning selects the focal subjects.` : "No featured identity is configured. Choose the focal subjects from the song and keep the treatment independent of any recurring persona.",
    interpretation ? "Song interpretation, subordinate to the full lyrics:\n" + String(interpretation).trim() : "Follow the actual words and section order; do not invent claims beyond the lyrics.",
    teachingCard ? "Teaching principles, as secondary context:\n" + videoTeachingPrinciples(teachingCard) : "",
    forbidden.length ? "These terms may occur in the lyrics but are forbidden as depicted imagery, story props, or scene motifs; translate their human meaning instead: " + JSON.stringify(forbidden) + "." : "",
    "Visual style: " + String(style || "cinematic").trim() + ".",
    "Return only the supplied JSON shape. Keep the lesson 15–30 words, the visual proposition 20–40 words, the arc 50–90 words, and each section field 15–40 words. Keep the treatment practical to film. Do not plan individual timed cuts yet.",
    "Song sections in order:\n" + JSON.stringify(sectionPacket)
  ].filter(Boolean).join("\n\n");
}

export function buildLyricPoemArcSchema(sectionedCuts = []) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const text = { type: "string", minLength: 1, maxLength: 800 };
  const beatText = { type: "string", minLength: 1, maxLength: 320 };
  const section = {
    type: "object", additionalProperties: false,
    required: ["sectionId", "setting", "lyricIdea", "action", "change"],
    properties: {
      sectionId: { type: "string", enum: sectionIds },
      setting: { type: "string", minLength: 1, maxLength: 100 },
      lyricIdea: beatText, action: beatText, change: beatText
    }
  };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "visualProposition", "visualArc", "cast", "motifs", "sections", "finalChorusPayoff"],
    properties: {
      lesson: text,
      visualProposition: text,
      visualArc: text,
      cast: { type: "array", maxItems: 5, items: {
        type: "object", additionalProperties: false,
        required: ["role", "design"],
        properties: { role: { type: "string", minLength: 1, maxLength: 40 }, design: text }
      } },
      motifs: { type: "array", maxItems: 3, items: { type: "string", minLength: 1, maxLength: 80 } },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: section },
      finalChorusPayoff: text
    }
  };
}

export function buildDenseLyricCutPrompt({
  cut = {}, previousCut = null, nextCut = null, fullScript = "", section = null,
  arc = {}, teachingCard = "", character = "", style = "cinematic", previousPrompts = [], forbiddenVisuals = [], forbiddenMotifs = [], characterUsage = {}
} = {}) {
  const characterName = String(character ?? "").trim();
  const prior = (Array.isArray(previousPrompts) ? previousPrompts : []).slice(-2);
  const forbidden = [...(Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []), ...(Array.isArray(forbiddenMotifs) ? forbiddenMotifs : [])]
    .map(value => String(value ?? "").trim()).filter(Boolean);
  const usedCharacterSeconds = Math.max(0, Number(characterUsage.usedSeconds) || 0);
  const totalCharacterBudgetSeconds = Math.max(0, Number(characterUsage.totalSeconds) || 0);
  const currentCutSeconds = Math.max(0, Number(characterUsage.currentSeconds) || 0);
  const projectedCharacterShare = totalCharacterBudgetSeconds
    ? Math.round((usedCharacterSeconds + currentCutSeconds) / totalCharacterBudgetSeconds * 100)
    : 0;
  return [
    "Write one dense music-video storyboard beat for the current timed lyric cut. Return structured JSON only.",
    "Current cut is the anchor. Show its specific people, object, event, and meaning. Use previous_cut, next_cut, and full_script only to resolve references or shape continuity. If the lyric changes actor, event, place, time, or subject, hard-switch to the new image and do not carry unrelated props or people forward.",
    "Translate a metaphor into the human idea it expresses, then show that idea through a concrete, filmable action or consequence. Do not depict any forbidden motif as a prop or effect. Do not default to a portrait, an anonymous 'Seeker' or 'Subject', hands opening, glowing light, dissolving materials, or repeated symbolic props. Posture, breathing, facial expression, touching the chest, weather, and changing light cannot be the main action. Use a literal lyric object only when the line means that object in the scene.",
    "Treat the accepted visual arc and section meaning as guidance for progression. The current cut still decides the image. When an exact chorus line returns, choose a new event, interaction, setting, or consequence that advances the visual meaning rather than repeating the prior shot.",
    "Keep a scene people-free unless the current lyric explicitly names or requires a person. The configured character is an optional exception only when their presence helps explain this lyric; they may be absent throughout. Do not invent an anonymous recurring protagonist. Use only named people and roles listed in the supplied cast, with their stable designs; do not invent a new cast member. If the configured character appears, include their exact name in participants and set featuredCharacterVisible=true; otherwise set it false. Mark performance=true only when optional lip-sync improves this cut and the configured character appears.",
    characterName ? `Character screen-time so far: ${usedCharacterSeconds.toFixed(2)} of ${totalCharacterBudgetSeconds.toFixed(2)} seconds. If this cut features ${characterName}, their projected share becomes ${projectedCharacterShare}%. Aim for no more than 46% across the song and always remain below two-thirds. When the character is not needed for comprehension, set featuredCharacterVisible=false.` : "",
    "Choose one composition from this list: " + LYRIC_ESSAY_COMPOSITIONS.join(", ") + ". Choose concrete staging that fits the action. Avoid visible words, signs, titles, logos, and watermarks.",
    "Write imagePrompt as one concise visual-only line of 30–70 words in the configured hand-drawn 2D storybook style. If participants is empty, use exactly three sentences: visible subject plus strong action; concrete environment; mood plus lighting. If participants is not empty, use exactly four sentences in this order: visible people plus strong action and object; specific opaque full-coverage clothing for every visible person; concrete environment; mood plus lighting. Sentence one must show a consequential action, never a static pose or looking-only portrait. Keep props simple and natural. No camera jargon, explanation, policy terms, lettering, logos, or watermarks in imagePrompt.",
    prior.length ? "previous_prompt_1 and previous_prompt_2 are novelty guards only. Make the foreground action, setting, composition, and main subject visibly different when the lyric allows it; do not copy their scene content:\n" + JSON.stringify(prior) : "There are no previous visual prompts. Make this cut specific to its lyric rather than a generic opening tableau.",
    section ? "Current section context:\n" + JSON.stringify(section) : "",
    "Whole-song visual arc and recurring cast designs:\n" + JSON.stringify({ visualProposition: arc.visualProposition, visualArc: arc.visualArc, finalChorusPayoff: arc.finalChorusPayoff, cast: arc.cast, motifs: arc.motifs }),
    teachingCard ? "Teaching principles, secondary to the lyrics:\n" + videoTeachingPrinciples(teachingCard) : "",
    forbidden.length ? "These words occur in the lyrics but are forbidden as visible imagery, props, or motifs; translate their human meaning instead: " + JSON.stringify(forbidden) + "." : "",
    "Visual style: " + String(style || "Simple 2D hand-drawn cartoon storybook illustration, bold clean outlines, flat colours, soft cel shading, natural backgrounds, warm pastel light.").trim() + ".",
    characterName ? "Configured character: " + characterName + ". Their image reference and identity locks are applied only by the later editor when featuredCharacterVisible is true." : "No configured character identity is available.",
    "Output one compact beat with imagePrompt, action, meaning, consequence, setting, composition, staging, participants, featuredCharacterVisible, performance, and motif. Use a blank motif when no recurring image helps.",
    "cut_index: " + String(cut.index ?? ""),
    "section_id: " + String(cut.sectionId ?? ""),
    "duration_seconds: " + String(Number(cut.sourceDuration ?? 0).toFixed(3)),
    "current_cut: " + String(cut.text ?? cut.obText ?? "").trim(),
    "previous_cut: " + String(previousCut?.text ?? previousCut?.obText ?? "").trim(),
    "next_cut: " + String(nextCut?.text ?? nextCut?.obText ?? "").trim(),
    "full_script: " + String(fullScript ?? "").trim()
  ].filter(Boolean).join("\n\n");
}

export function buildDenseLyricCutBeatSchema() {
  const text = { type: "string", minLength: 1, maxLength: 180 };
  return {
    type: "object", additionalProperties: false,
    required: ["imagePrompt", "participants", "featuredCharacterVisible", "performance", "action", "meaning", "consequence", "setting", "composition", "staging", "motif"],
    properties: {
      imagePrompt: { type: "string", minLength: 80, maxLength: 650 },
      participants: { type: "array", maxItems: 5, items: { type: "string", minLength: 1, maxLength: 80 } },
      featuredCharacterVisible: { type: "boolean" },
      performance: { type: "boolean" },
      action: text,
      meaning: text,
      consequence: text,
      setting: text,
      composition: { type: "string", enum: LYRIC_ESSAY_COMPOSITIONS },
      staging: text,
      motif: { type: "string", maxLength: 80 }
    }
  };
}

export function validateDenseLyricCutBeat(beat, {
  character = "", forbiddenVisuals = [], forbiddenMotifs = [], characterUsage = {}
} = {}) {
  if (!beat || typeof beat !== "object" || Array.isArray(beat)) return ["story beat must be a JSON object"];
  const errors = [];
  for (const field of ["imagePrompt", "action", "meaning", "consequence", "setting", "composition", "staging"]) {
    if (typeof beat[field] !== "string" || !beat[field].trim()) errors.push("story beat needs " + field);
  }
  if (!Array.isArray(beat.participants)) errors.push("story beat needs a participant list");
  if (typeof beat.featuredCharacterVisible !== "boolean") errors.push("story beat must state whether the configured character is visible");
  if (typeof beat.performance !== "boolean") errors.push("story beat must make an explicit performance choice");
  if (typeof beat.motif !== "string") errors.push("story beat motif must be text");
  if (actionNeedsEvent(beat.action)) errors.push("story beat action must show a consequential event, not posture or a gesture alone");
  if (!LYRIC_ESSAY_COMPOSITIONS.includes(String(beat.composition ?? ""))) errors.push("story beat needs a camera composition");
  const promptWords = wordCount(beat.imagePrompt);
  const promptSentences = String(beat.imagePrompt ?? "").match(/[^.!?]+[.!?]+/gu) ?? [];
  if (promptWords < 30 || promptWords > 70) errors.push("imagePrompt must contain 30 to 70 words");
  const expectedPromptSentences = Array.isArray(beat.participants) && beat.participants.length ? 4 : 3;
  if (promptSentences.length !== expectedPromptSentences) errors.push("imagePrompt must contain exactly " + expectedPromptSentences + " sentences for its visible cast");
  const names = (Array.isArray(beat.participants) ? beat.participants : []).map(participantKey);
  if (new Set(names).size !== names.length) errors.push("story beat repeats a participant");
  if (names.some(name => ["subject", "seeker", "protagonist", "figure"].includes(name))) errors.push("story beat uses an anonymous symbolic participant");
  const characterKey = normalize(character);
  if (characterKey && Boolean(beat.featuredCharacterVisible) !== names.includes(characterKey)) errors.push("story beat must list the configured character exactly when visible");
  if (!characterKey && beat.featuredCharacterVisible) errors.push("story beat cannot feature a character when no identity is configured");
  if (beat.performance && !beat.featuredCharacterVisible) errors.push("performance can only be selected when the configured character is visible");
  const totalDuration = Math.max(0, Number(characterUsage.totalSeconds) || 0);
  const usedDuration = Math.max(0, Number(characterUsage.usedSeconds) || 0);
  const currentDuration = Math.max(0, Number(characterUsage.currentSeconds) || 0);
  if (characterKey && beat.featuredCharacterVisible && totalDuration > 0
    && (usedDuration + currentDuration) * 3 >= totalDuration * 2) {
    errors.push("configured character would reach or exceed two-thirds of song duration");
  }
  const beatText = normalize(JSON.stringify(beat));
  const forbidden = [...(Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []), ...(Array.isArray(forbiddenMotifs) ? forbiddenMotifs : [])];
  for (const item of forbidden) {
    const phrase = normalize(item);
    if (phrase && beatText.includes(phrase)) errors.push("story beat depicts a forbidden image or motif: " + item);
  }
  return [...new Set(errors)];
}

export function buildLyricPoemPlanSchema(sectionedCuts = []) {
  const sectionIds = sectionIdsFrom(sectionedCuts);
  const cutIndexes = cutIndexesFrom(sectionedCuts);
  const text = { type: "string", minLength: 1, maxLength: 300 };
  const beatText = { type: "string", minLength: 1, maxLength: 180 };
  const optionalMotif = { type: "string", maxLength: 80 };
  const section = {
    type: "object", additionalProperties: false,
    required: ["sectionId", "setting", "lyricIdea", "action", "change"],
    properties: {
      sectionId: { type: "string", enum: sectionIds },
      setting: { type: "string", minLength: 1, maxLength: 100 },
      lyricIdea: beatText, action: beatText, change: beatText
    }
  };
  const beat = {
    type: "object", additionalProperties: false,
    required: ["cutIndex", "sectionId", "sceneId", "participants", "featuredCharacterVisible", "performance", "action", "meaning", "consequence", "setting", "composition", "staging"],
    properties: {
      cutIndex: { type: "integer", enum: cutIndexes },
      sectionId: { type: "string", enum: sectionIds },
      sceneId: { type: "string", minLength: 1, maxLength: 32 },
      participants: { type: "array", maxItems: 5, items: { type: "string", minLength: 1, maxLength: 80 } },
      featuredCharacterVisible: { type: "boolean" }, performance: { type: "boolean" },
      action: beatText, meaning: beatText, consequence: beatText,
      setting: beatText, composition: { type: "string", enum: LYRIC_ESSAY_COMPOSITIONS }, staging: beatText,
      motif: optionalMotif
    }
  };
  return {
    type: "object", additionalProperties: false,
    required: ["lesson", "visualProposition", "visualArc", "cast", "motifs", "sections", "finalChorusPayoff", "beats"],
    properties: {
      lesson: text,
      visualProposition: text,
      visualArc: text,
      cast: { type: "array", maxItems: 5, items: {
        type: "object", additionalProperties: false,
        required: ["role", "design"],
        properties: { role: { type: "string", minLength: 1, maxLength: 40 }, design: text }
      } },
      motifs: { type: "array", maxItems: 3, items: { type: "string", minLength: 1, maxLength: 80 } },
      sections: { type: "array", minItems: sectionIds.length, maxItems: sectionIds.length, items: section },
      finalChorusPayoff: text,
      beats: { type: "array", minItems: cutIndexes.length, maxItems: cutIndexes.length, items: beat }
    }
  };
}

export function validateLyricPoemPlan(plan, sectionedCuts = [], {
  character = "", maxSceneSeconds = 12, forbiddenVisuals = [], forbiddenMotifs = []
} = {}) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return ["visual poem plan must be a JSON object"];
  const errors = [];
  for (const field of ["lesson", "visualProposition", "visualArc", "finalChorusPayoff"]) {
    if (typeof plan[field] !== "string" || wordCount(plan[field]) < 4) errors.push("visual poem plan needs a concise " + field);
  }
  const cast = Array.isArray(plan.cast) ? plan.cast : [];
  const castNames = new Set();
  for (const person of cast) {
    const name = firstName(person);
    const key = name.toLocaleLowerCase("en-CA");
    const normalizedRole = normalize(person?.role);
    if (/\b(?:seeker|subject|protagonist|symbolic figure|generic figure)\b/iu.test(normalizedRole)) errors.push("visual poem cast must use a named person or a specific one-off role, not an anonymous symbolic lead");
    if (!name || castNames.has(key)) errors.push("visual poem cast names must be distinct and stable");
    if (key) castNames.add(key);
    if (key === String(character).toLocaleLowerCase("en-CA") && !/\badult\b/iu.test(String(person.design ?? ""))) errors.push(character + " must be described as an adult when included");
  }
  const expectedSections = sectionIdsFrom(sectionedCuts);
  const sections = Array.isArray(plan.sections) ? plan.sections : [];
  if (sections.length !== expectedSections.length) errors.push("visual poem plan must cover every song section");
  for (const [index, sectionId] of expectedSections.entries()) {
    const section = sections[index];
    if (section?.sectionId !== sectionId) errors.push("visual poem section order must match the lyric sheet");
    for (const field of ["setting", "lyricIdea", "action", "change"]) {
      if (typeof section?.[field] !== "string" || wordCount(section[field]) < 1) errors.push(sectionId + " needs a visual " + field);
    }
  }
  const cuts = Array.isArray(sectionedCuts) ? sectionedCuts : [];
  const beats = Array.isArray(plan.beats) ? plan.beats : [];
  if (beats.length !== cuts.length) errors.push("visual poem plan must have one beat for every timed lyric cut");
  const characterKey = String(character ?? "").trim().toLocaleLowerCase("en-CA");
  const groups = [];
  for (const [index, cut] of cuts.entries()) {
    const beat = beats[index] ?? {};
    if (Number(beat.cutIndex) !== Number(cut.index)) errors.push("visual beat order must match the timed lyric cuts");
    if (beat.sectionId !== cut.sectionId) errors.push("visual beat must stay with its lyric section");
    if (!String(beat.sceneId ?? "").trim()) errors.push("each visual beat needs a sceneId");
    for (const field of ["action", "meaning", "consequence", "setting", "staging"]) {
      if (typeof beat[field] !== "string" || !beat[field].trim()) errors.push("visual beat " + cut.index + " needs " + field);
    }
    if (actionNeedsEvent(beat.action)) errors.push("visual beat " + cut.index + " must show a concrete action rather than a static pose or gesture alone");
    const promptWords = wordCount(beat.imagePrompt);
    const promptSentences = String(beat.imagePrompt ?? "").match(/[^.!?]+[.!?]+/gu) ?? [];
    if (promptWords < 30 || promptWords > 70) errors.push("visual beat " + cut.index + " imagePrompt must contain 30 to 70 words");
    const expectedPromptSentences = Array.isArray(beat.participants) && beat.participants.length ? 4 : 3;
    if (promptSentences.length !== expectedPromptSentences) errors.push("visual beat " + cut.index + " imagePrompt must contain exactly " + expectedPromptSentences + " sentences for its visible cast");
    if (beat.motif !== undefined && typeof beat.motif !== "string") errors.push("visual beat " + cut.index + " motif must be text");
    if (!LYRIC_ESSAY_COMPOSITIONS.includes(String(beat.composition ?? ""))) errors.push("visual beat " + cut.index + " needs a camera composition");
    const names = (Array.isArray(beat.participants) ? beat.participants : []).map(participantKey);
    if (new Set(names).size !== names.length) errors.push("visual beat " + cut.index + " repeats a participant");
    if (names.some(name => ["subject", "seeker", "protagonist", "figure"].includes(name))) errors.push("visual beat " + cut.index + " uses an anonymous symbolic participant; use the named cast or keep this scene people-free");
    for (const name of names) if (!castNames.has(name) && name !== characterKey) errors.push("visual beat " + cut.index + " names a recurring person missing from the cast designs");
    if (characterKey && Boolean(beat.featuredCharacterVisible) !== names.includes(characterKey)) errors.push("visual beat " + cut.index + " must list " + character + " exactly when they are visible");
    if (!characterKey && beat.featuredCharacterVisible) errors.push("visual beat " + cut.index + " cannot feature a character when no identity is configured");
    if (beat.performance && !beat.featuredCharacterVisible) errors.push("lip-sync can only be selected when the configured character is visible");
    let group = groups.at(-1);
    if (!group || group.sceneId !== beat.sceneId) {
      group = { sceneId: beat.sceneId, beats: [], cuts: [] };
      groups.push(group);
    }
    group.beats.push(beat);
    group.cuts.push(cut);
  }
  let totalDuration = 0;
  let featuredCharacterDuration = 0;
  for (const group of groups) {
    const first = group.beats[0] ?? {};
    for (const field of ["sectionId", "participants", "featuredCharacterVisible", "performance", "setting", "composition", "staging", "motif"]) {
      const base = Array.isArray(first[field]) ? JSON.stringify(first[field]) : normalize(first[field]);
      if (group.beats.some(beat => (Array.isArray(beat?.[field]) ? JSON.stringify(beat[field]) : normalize(beat?.[field])) !== base)) errors.push("scene " + group.sceneId + " must keep " + field + " stable");
    }
    const duration = group.cuts.reduce((sum, cut) => sum + Math.max(0, Number(cut.sourceDuration) || 0), 0);
    totalDuration += duration;
    if (first.featuredCharacterVisible) featuredCharacterDuration += duration;
    if (duration > maxSceneSeconds + 0.001) errors.push("scene " + group.sceneId + " exceeds the " + maxSceneSeconds + " second segment limit");
  }
  if (characterKey && totalDuration > 0 && featuredCharacterDuration * 3 >= totalDuration * 2) errors.push(character + " must occupy less than two-thirds of the song");
  const priorBeats = [];
  const earlierByLyric = new Map();
  for (const [index, beat] of beats.entries()) {
    const cut = cuts[index];
    const lyricKey = normalize(cut?.text ?? cut?.obText ?? "");
    for (const earlier of priorBeats.slice(-2)) {
      if (String(earlier.sceneId) === String(beat.sceneId)) continue;
      const similarity = storyActionSimilarity(beat.action, earlier.action);
      if (similarity.shared >= 2 && similarity.score >= 0.72) errors.push("visual beat " + beat.cutIndex + " repeats the action from nearby cut " + earlier.cutIndex + "; change the visible event");
      if (normalize(beat.composition) === normalize(earlier.composition)) errors.push("visual beat " + beat.cutIndex + " repeats the camera composition from nearby cut " + earlier.cutIndex + "; vary the image framing");
    }
    if (lyricKey) {
      const earlier = earlierByLyric.get(lyricKey) ?? [];
      for (const prior of earlier) {
        const similarity = storyActionSimilarity(beat.action, prior.action);
        if (similarity.shared >= 2 && similarity.score >= 0.62) errors.push("repeated lyric at cut " + beat.cutIndex + " reuses the earlier image action; develop the chorus visually");
      }
      earlier.push(beat);
      earlierByLyric.set(lyricKey, earlier);
    }
    priorBeats.push(beat);
  }
  const forbiddenText = normalize(JSON.stringify(plan));
  for (const forbidden of [...(Array.isArray(forbiddenVisuals) ? forbiddenVisuals : []), ...(Array.isArray(forbiddenMotifs) ? forbiddenMotifs : [])]) {
    const phrase = normalize(forbidden);
    if (phrase && forbiddenText.includes(phrase)) errors.push("visual poem plan includes a rejected image: " + forbidden);
  }
  return [...new Set(errors)];
}

export function buildLyricEssayRefineryFeedback(lastAttempt = null) {
  const attempts = (Array.isArray(lastAttempt) ? lastAttempt : lastAttempt ? [lastAttempt] : []).slice(-3);
  return attempts.map(attempt => {
    const wholeStoryReviewFailed = attempt?.reviewResult?.pass === false || attempt?.arcReviewResult?.pass === false;
    const candidate = attempt?.candidate;
    const rejectedDraft = !wholeStoryReviewFailed && candidate && typeof candidate === "object" && !Array.isArray(candidate)
      ? {
        lesson: String(candidate.lesson ?? "").slice(0, 220),
        premise: String(candidate.visualProposition ?? "").slice(0, 240),
        humanProblem: String(candidate.humanProblem ?? "").slice(0, 180),
        triggerEvent: String(candidate.triggerEvent ?? "").slice(0, 220),
        newUnderstanding: String(candidate.newUnderstanding ?? "").slice(0, 180),
        responseChoice: String(candidate.responseChoice ?? "").slice(0, 180),
        earnedOutcome: String(candidate.earnedOutcome ?? "").slice(0, 180),
        cast: (Array.isArray(candidate.cast) ? candidate.cast : []).map(person => String(person?.role ?? "")),
        motifs: Array.isArray(candidate.motifs) ? candidate.motifs : [],
        sectionArc: (Array.isArray(candidate.sectionArc) ? candidate.sectionArc : []).map(section => ({
          sectionId: section?.sectionId,
          storyFunction: String(section?.storyFunction ?? "").slice(0, 100),
          storyAction: String(section?.storyAction ?? "").slice(0, 140),
          visibleConsequence: String(section?.visibleConsequence ?? "").slice(0, 120)
        })),
        finalChorusPayoff: String(candidate.finalChorusPayoff ?? "").slice(0, 220),
        sections: (Array.isArray(candidate.sections) ? candidate.sections : []).map(section => ({
          sectionId: section?.sectionId,
          setting: String(section?.setting ?? "").slice(0, 90),
          action: String(section?.action ?? section?.turn ?? "").slice(0, 120),
          change: String(section?.change ?? section?.exitState ?? "").slice(0, 100)
        }))
      }
      : null;
    return [
      wholeStoryReviewFailed ? "Whole-story review rejected this plot engine. Start a materially different story; do not repair or continue it. Preserve only the song's teaching." : "",
      attempt?.review,
      ...(Array.isArray(attempt?.errors) ? attempt.errors : []),
      rejectedDraft ? "Rejected details for reference while fixing deterministic checks; do not reuse the failed action: " + JSON.stringify(rejectedDraft) : ""
    ].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n\n");
}

export function buildLyricEssayDeterministicRepairFeedback(errors = []) {
  const notes = [...new Set((Array.isArray(errors) ? errors : []).map(String).filter(Boolean))];
  const guidance = [];
  if (notes.some(note => /triggerEvent must be a concrete/iu.test(note))) {
    guidance.push("For triggerEvent, name a specific situation and an on-screen event or decision that makes the understanding change; it may be an inner or relational moment, but a feeling, breath, or pose alone does not qualify.");
  }
  if (notes.some(note => /newUnderstanding must say/iu.test(note))) {
    guidance.push("For newUnderstanding, state explicitly what the named person realizes because of the event, and connect it to the song's lesson.");
  }
  if (notes.some(note => /(?:responseChoice|earnedOutcome|finalChorusPayoff) must show a consequential/iu.test(note))) {
    guidance.push("For the flagged story field, name what a person does differently or how the interaction or decision changes; do not report only that someone feels connected, safe, calm, or understood.");
  }
  if (notes.some(note => /(?:storyAction|visibleConsequence) must go beyond conversation/iu.test(note))) {
    guidance.push("For the flagged section field, show a named person making a visible choice after the conversation, or state how the interaction changes their next action; dialogue alone is not the result.");
  }
  return [
    "Repair only the listed deterministic checks. Keep the selected concept and situation unchanged unless a check explicitly says the concept no longer fits.",
    ...guidance,
    ...notes.map(note => "Validation: " + note)
  ].join("\n");
}

export function selectAcceptedLyricEssayCandidate(document, sectionedCuts = [], options = {}) {
  const attempts = Array.isArray(document?.attempts) ? document.attempts : [];
  return [...attempts].reverse().map(attempt => attempt?.candidate).find(candidate =>
    candidate && validateLyricEssayStoryPlan(candidate, sectionedCuts, options).length === 0
  ) ?? null;
}
