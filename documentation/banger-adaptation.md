# Banger skill adaptation

[Banger](https://github.com/7etsuo/banger) is an agent skill for writing
hook-first songs with Suno. Its useful songwriting ideas include a memorable
early hook, a chorus that contrasts with the verses, singable meter, clean
rhymes, and checks for familiar filler imagery. Its expert-mode settings,
Suno lyric-box conventions, riff uploads, and four-minute/500-word target are
specific to Suno and are not part of this radio's ACE-Step 1.5 XL or YUE2
render path.

The radio's hymn refinery already builds a fixed hook first, chooses from hook
candidates, makes the first chorus line the hook, repeats that hook through
the three choruses, and verifies the chorus form, line counts, rhyme scheme,
and total hook recurrence. Keep those existing contracts for ACE-Step and
YUE2. Banger's additional checks can guide future editorial review, but they
should not become a second retry gate or override teaching accuracy and the
radio's measured song-length limits.

For video, the transferable structural idea is progression: recurring chorus
images should gain meaning as the song advances. The dense video planner uses
the current timed lyric cut as the image anchor, keeps the full song as
context, and uses recent scene prompts only to avoid repeating the same image.
It carries forward the original dense refinery's action-first 30–70 word image
prompts, hard scene changes at lyric shifts, people-free cuts unless a person
serves the lyric, and hand-drawn storybook style. The configured character can
be Yiniana, Claudia, or absent; the lyric's meaning decides whether they belong
in a scene.
