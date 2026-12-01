# The radio's lyric-essay music-video workflow

The video makes the song understandable through a story, linked vignettes, or
a visual essay, whichever best fits the lyrics. Comprehension sets the cast,
actions, and framing. Yiniana is optional; include her only when a specific
action helps the viewer understand the song. She may occupy less than two-thirds
of lyric duration, with no minimum presence. Lip-sync is optional.

## 1. Refine the story before rendering

Run story mode from the pyash root:

```sh
cd /home/htaf/pyac/pyash-dev
node world/house/radio/command/yiniana_video.mjs christian-delusion story
```

The command reads the sectioned lyric sheet and aligned SRT, then uses the local
`qwen3.8:27b` Q4 model through GPU Housekeeper on the RTX 3090 (`gpu0`), with a
20 GB VRAM request. The separate image-grounded motion prompt uses
`qwen3.5:9b`. Direct Ollama access is disabled. Story planning is split into
small requests. First the model interprets each lyric section in plain human
terms, labels whether it concerns the self, another person, a relationship,
or a wider group, and translates figurative phrases before choosing images.
When the song has a teaching card beside its lyrics, the model reads the
training sentence and progression as context and checks them against the
words. The video planner receives translated principles, not the card's
suggested scenes or gesture phrases, so it must choose images from the song's
human meaning.
The story foundation follows that teaching: it may concern meeting one's own
fear with compassion, revising a judgment about another person, or both. It
does not require an interpersonal misunderstanding, a helper-recipient plot,
or a second lead. Before choosing a foundation, the planner asks for a compact
concept in order: a self-focused song tries a single throughline, then linked
vignettes only if the first form cannot produce a usable concept. The first
concept that passes the lyric and novelty checks is used; the planner does not
generate extra concepts just to compare them. Each form gets at most two tries.
Each concept must start from a specific human
situation, include an observable event in both its first and later
circumstances, and carry the teaching through different actions and visible
consequences. Fear, posture, a crowd's vague glances, and self-talk are not
inciting events; a gesture, dialogue alone, or feeling calmer is not a
consequential action. Routine accidents and life-admin setbacks (such as a
broken dish, missed deadline, or calendar catch-up) are rejected before they
can seed the full story. Prefer situations with a meaningful human consequence
that makes the song's change from judgment to compassion legible, without
forcing an argument or helper plot. At least one event must grow from the lead's
own consequential choice or judgment, so compassion makes accountability
possible without self-condemnation. Others can respond, but instant forgiveness
or approval is not proof of the lead's worth or the Creator's love. The
foundation must preserve the accepted first event
and enact the concept's first choice. If a section action fails validation, the
refinery keeps the accepted foundation and retries that section with its notes.
Generic phrases such as
\"re-engages warmly\" do not describe enough to storyboard. If two treatments
fail around the same premise, the refinery asks for a materially different
concept instead of spending all retries polishing the same vague setup. The
concept stage checks new incidents and actions against rejected concepts so a lightly
reworded plot cannot pass. An inward
change can lead the story when filmable choices make it clear; an interpersonal
dispute is not required.
Concept requests return separate fields for both situations, the self-judgment,
each action, each consequence, and the teaching connection. The validator checks
the first and later action on their own. A rejected concept gets at most two
replacement requests; if both fail, the attempt is recorded and the outline
does not continue with that same rejected premise. Rejected concept seeds are
kept across planner revisions and passed into later retries, so a stricter
validator does not make the model repeat the same accident, workplace failure,
or stranger-helper setup.
Symptom-only, dialogue-only, literal lyric
props, and hidden-hardship or gift-as-proof plots are rejected. If a concept
fails, only that form is regenerated. The form and cast are selected for the
lyric's changing focus, not Yiniana's identity. The planner first accepts a compact song-specific foundation,
then asks for one lyric section's human event and consequence at a time. Each
request sees that section's lyrics and meaning plus earlier accepted arc entries,
so it can add a distinct decision instead of expanding one long generic outline.
An independent review checks whether the completed arc explains the teaching,
advances through distinct choices and situations, and does not stretch one
repetitive task or wellness gesture across the song. Review notes and the
rejected section arc feed back into the outline refinery.
Only an accepted arc reaches the detailed section pass, which uses the
foundation, section meaning, planned arc entry, and earlier developments. It
reserves raw lyric words for timed beat writing, which reduces literal
metaphors in the story treatment. A second review asks whether viewers can
infer the song's teaching and progression from the finished human choices,
without requiring Yiniana or a fixed plot. It then writes one timed beat per
request, in lyric order, using the full section and accepted treatment as
context. This keeps each Qwen response small, gives every lyric cut its own
shot by default, and lets the validator reject repeated actions, literalized
metaphors, and shots longer than 12 seconds before the next cut is planned.

The story foundation describes the lesson, human problem, change in
understanding, response choice, earned outcome, a cast sized to the story (one
to four named people), and optional motifs. Song comprehension sets the
characters and scenes; Yiniana is included only when a supporting appearance
helps explain the song. Each section treatment adds a place, lyric idea, human action,
and story change. The model chooses the story shape, cast, and locations from
the song's meaning; it is not required to use a fixed helper-recipient plot or
to visit a prescribed number of settings. The section pass returns one beat per
timed lyric cut. The command checks each
section as it is written, keeps the exact cut order, limits each grouped shot to
12 seconds, and checks the complete plan before accepting it. A failed section
is retried with its own validation notes; the treatment and completed sections
are kept in `story-refinery.json` so an interrupted run can resume.

For this song, self-compassion is the primary teaching: the collective "we"
shares that inner practice, and direct-address "you" invites the listener.
The later sections widen the recognition of divine love toward other people
and community where the lyrics do. The story can follow the person's changing
relationship with fear without becoming a private-anxiety template. Approval
is not proof of worth. Avoid defaulting to
negotiations, auditions, job success, applause, or permission as the resolution.
A character can make a meaningful choice while the practical result remains
uncertain; the teaching must still be clear from how people meet fear and act
afterward.

The planner names its recurring or plot-central characters and can leave
background extras unnamed. Story planning does not receive Yiniana's face or
identity cues; those are supplied only during image editing for scenes that
include her. The story can omit her completely, and a whole-video validator
keeps her screen time below two-thirds of lyric duration. The final chorus must
advance the visual meaning beyond the previous chorus; its payoff can take the
form that best explains this song. Motifs are optional and limited to three,
so an image or prop is never required to carry every section.

The planner groups adjacent cuts into phrase-level scenes. Each group has a
stable setting, cast roster, framing, and visual premise, and must fit within
LTX's 12-second segment limit. It rejects repeated actions or compositions in
the previous two scenes and asks the model to vary the visual grammar when that
helps the story. Locations and motifs can recur when the recurrence makes the
song clearer; the treatment reviewer rejects repeating one task or gesture
across sections without a new decision or consequence. Variety serves
comprehension rather than acting as a quota.

The 9B story drafts repeated internal gestures and symbolic lighting despite
review feedback. Story outlining therefore uses the installed Qwen3.8 27B Q4
model. The 9B remains the image-aware motion writer; the two jobs are configured
separately so the larger story model does not become a requirement for motion.

Story and refinery artifacts are written beside the video run:

```text
artifacts/radio-video/<song-id>/<run-key>/story-plan.json
artifacts/radio-video/<song-id>/<run-key>/story-refinery.json
```

## 2. Make and review proof frames

Proof mode selects representative scenes from the opening, later development,
and final portion of the plan. Each frame is edited from a neutral 16:9 canvas.
FIBO2 receives Yiniana's identity reference only when she is actually in that
scene. Cutaways do not load the portrait and do not receive her wardrobe or
identity cues. The edit prompt keeps her face and signature features with her,
and uses the wardrobe recorded from the recent Flux2 Klein image prompts: the
structured pearlescent iridescent white gown, high architectural collar, long
fitted sheer nano-mesh sleeves, and sheer structured nano-mesh cape.

After editing, Qwen 3.5 9B receives the actual image, lyric span, accepted beat,
and previous motion prompts. It writes a concrete action sequence and a
motivated camera move grounded in what is visible in the frame. The image-aware
motion request and every image/video render go through GPU Housekeeper.

Review the representative frames before full render:

```sh
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video-proof.pya
node command/run_pya_program.mjs world/house/radio/examples/yiniana-radio-video.pya
```

The render refuses to start until all proof frames exist. LTX 2.5 renders one
grouped visual scene at a time, with each segment at most 12 seconds. Its audio
conditioning is silent for story scenes. For a scene the planner marks as
performance, the command extracts that exact source-audio interval for LTX's
audio-conditioning input and supplies the fixed prompt: “The woman opens her
mouth and sings in sync with the supplied song audio.” No other facial or
vocal-performance direction is mixed into that prompt. Final assembly restores
the full song audio and burns captions from the original aligned SRT.

## 3. Follow the teaching arc

The model decides which people, settings, and actions best explain the full
lyric. The story may use literal human behavior, symbolic images, or both when
the choice makes the song's idea clearer. The bridge should add understanding;
the final chorus should provide the strongest earned payoff; and the outro
should settle the idea. Story plan, grouped-scene manifest, image prompts, image-grounded
motion prompts, storyboard, and render artifacts stay together in the run-key
folder so each finished shot can be traced back to the lyric and its accepted
story beat.
