// The page of one song.
//
// A catalogue row is enough for someone already listening. A listener who
// arrives from a search engine needs to know what a song teaches before pressing
// play, and a search engine needs words it can read. These quizzes pin the page's
// content and the two things that make it findable: a name built from the song's
// own line, and structured data that says what the page says.

import test from "node:test";
import assert from "node:assert/strict";

import { parseTrackName, songSlug } from "../program/library/catalogue.mjs";
import { lessonFromCard, linesToLyrics, lyricsFromPromptTag, seoTitle, songPageData, styleFromPromptTag } from "../program/library/song_page.mjs";
import { escapeHtml, renderSongPage } from "../program/library/song_page_html.mjs";

const CARD = [
  "SEED CONCEPT",
  "Silence is the room where a voice is heard.",
  "",
  "CARDINAL TRAINING SENTENCE",
  "Be still and the small voice speaks.",
  "",
  "BRIEF MEMORY PHRASES",
  "- Stillness speaks"
].join("\n");

const LINES = [
  { text: "Live in your true identity", startSeconds: 12, section: "Chorus" },
  { text: "With warm sun on shoulders there", startSeconds: 16 }
];

const PROMPT = JSON.stringify({
  prompt: { "94": { inputs: { tags: "warm organic folk, gentle harp", lyrics: "x" } } }
});

test("the address of a page is the name of the song", () => {
  assert.equal(songSlug({ filename: "night-silence.mp3", title: "Live in Your True Identity" }),
    "live-in-your-true-identity-night-silence");
  assert.equal(songSlug({ filename: "ace-step-love.mp3", title: "  Love's   Turning!  " }),
    "love-s-turning-ace-step-love");
  // A song without a name is addressed by its lane and voice, so it still has
  // a page rather than a page that cannot be found.
  assert.equal(songSlug({ filename: "night-silence.mp3" }), "night-silence");
});

test("the style a song was sung in is read from its own file", () => {
  assert.equal(styleFromPromptTag(PROMPT), "warm organic folk, gentle harp");
  assert.equal(styleFromPromptTag(""), "");
  assert.equal(styleFromPromptTag("not json"), "");
  assert.equal(styleFromPromptTag(JSON.stringify({ prompt: {} })), "");
});

test("the lesson is read out of the card the song came from", () => {
  const lesson = lessonFromCard(CARD);
  assert.equal(lesson.concept, "Silence is the room where a voice is heard.");
  assert.equal(lesson.sentence, "Be still and the small voice speaks.");
  assert.deepEqual(lesson.headings, ["SEED CONCEPT", "CARDINAL TRAINING SENTENCE", "BRIEF MEMORY PHRASES"]);
});

test("a card that is not there leaves the lesson empty, not undefined", () => {
  const lesson = lessonFromCard("");
  assert.equal(lesson.concept, "");
  assert.equal(lesson.sentence, "");
  assert.deepEqual(lesson.headings, []);
});

test("two songs of one lane do not share a page", () => {
  // The day and night songs have their own words and titles. Their filenames
  // still keep their pages distinct when a title happens to be reused.
  const day = songSlug({ filename: "ace-step-acceptance.mp3", title: "Welcome Love and Understanding" });
  const night = songSlug({ filename: "night-acceptance.mp3", title: "The Quiet Holds Us" });
  assert.notEqual(day, night, "a named day song and a named night song have different pages");
});

test("the title leads with the line a listener remembers", () => {
  const title = seoTitle({ title: "Live in Your True Identity", lesson: "Be still.", lane: "Silence" });
  assert.equal(title, "Live in Your True Identity — Be still. | Zvorygin Radio");
});

test("a song with no lesson is titled by its lane rather than left bare", () => {
  const title = seoTitle({ title: "A Song", lesson: "", lane: "Silence" });
  assert.equal(title, "A Song — Silence | Zvorygin Radio");
});

test("the page carries its own name, its canonical address and its structured data", async () => {
  const song = await songPageData({
    track: { filename: "night-silence.mp3", title: "Live in Your True Identity", topic: "silence", durationSeconds: 208 },
    words: { lines: LINES, source: "lyrics" }
  });
  const html = renderSongPage({ song, siteUrl: "https://radio.zvorygin.ca" });

  assert.match(html, /<title>Live in Your True Identity/u);
  assert.match(html, /rel="canonical" href="https:\/\/radio\.zvorygin\.ca\/song\/live-in-your-true-identity-night-silence"/u);
  assert.match(html, /application\/ld\+json/u);
  assert.match(html, /"@type":"MusicRecording"/u);
  assert.match(html, /"@type":"MusicAlbum"/u);
});

test("the structured data says what the page says", async () => {
  const song = await songPageData({
    track: { filename: "night-silence.mp3", title: "Live in Your True Identity", topic: "silence", durationSeconds: 208 },
    words: { lines: LINES, source: "lyrics" }
  });
  const html = renderSongPage({ song, siteUrl: "https://radio.zvorygin.ca" });
  const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/u.exec(html)[1];
  const data = JSON.parse(block.replace(/\\u003c/gu, "<"));
  assert.equal(data.name, "Live in Your True Identity");
  assert.equal(data.duration, "PT208S");
  assert.equal(data.lyrics.text, linesToLyrics(LINES), "the structured data says what the page says");
});

test("the words are on the page, as the song writes them", () => {
  // The page shows the words, not a reading of them: a listener wants the song,
  // not a timeline. The section is written once above its lines, which is how a
  // sheet reads, rather than once before every line.
  const html = renderSongPage({
    song: { title: "T", lines: LINES, lyrics: "[Chorus]\nLive in your true identity\nWith warm sun on shoulders there", slug: "t" }
  });
  assert.match(html, /<pre class="lyrics">/u);
  assert.match(html, /Live in your true identity/u);
  // Once on the page, once in the structured data a search engine reads.
  const visible = /<pre class="lyrics">([\s\S]*?)<\/pre>/u.exec(html)[1];
  assert.equal((visible.match(/Chorus/gu) ?? []).length, 1, "the section is written once above its lines");
  assert.doesNotMatch(html, /0:12/u, "a plain dump carries no timecodes");
});

test("the song player loops when a listen URL is available", () => {
  const html = renderSongPage({
    song: { title: "T", lyrics: "a line", listenUrl: "/listen/song.mp3", slug: "t" }
  });
  assert.match(html, /<audio controls loop preload="metadata" src="\/listen\/song\.mp3"><\/audio>/u);

  const pageWithoutAudio = renderSongPage({ song: { title: "T", lyrics: "a line", slug: "t" } });
  assert.doesNotMatch(pageWithoutAudio, /<audio\b/u, "a page without a listen URL has no player");
});

test("a line list writes out as a sheet", () => {
  assert.equal(
    linesToLyrics(LINES),
    "[Chorus]\nLive in your true identity\nWith warm sun on shoulders there"
  );
  assert.equal(linesToLyrics([]), "");
});

test("a song with no words still has a page", () => {
  const html = renderSongPage({ song: { title: "T", lines: [], lyrics: "", slug: "t" } });
  assert.match(html, /not written down yet/u);
});

test("a song whose words would break the page is escaped", () => {
  const html = renderSongPage({ song: { title: "</script><script>alert(1)</script>", lyrics: "<b>no</b>", slug: "s" } });
  assert.ok(!html.includes("<script>alert(1)</script>"), "a name cannot inject a script");
  assert.ok(!html.includes("<b>no</b>"), "a line cannot inject markup");
  assert.equal(escapeHtml("<a & b>"), "&lt;a &amp; b&gt;");
});

test("a song with no teaching behind it still gets a page", async () => {
  const song = await songPageData({
    track: { filename: "az-samantha.mp3", title: "Samantha", topic: "samantha", durationSeconds: 200 },
    words: { lines: [], source: "none" }
  });
  const html = renderSongPage({ song, siteUrl: "https://radio.zvorygin.ca" });
  assert.match(html, /Samantha/u);
  assert.match(html, /@type":"MusicRecording"/u);
});

test("a Christian song is read as its engine and its lane", () => {
  // "christian" was not a known engine prefix, so `christian-forgiveness.mp3`
  // parsed as the lane "christian-forgiveness". The sheet lookup then asked for
  // `song-christian-christian-forgiveness.txt`, found nothing, and the page
  // told a listener the words had never been written down.
  assert.deepEqual(parseTrackName("christian-forgiveness.mp3"), {
    engine: "christian",
    topic: "forgiveness",
    title: "Forgiveness"
  });
});

test("a page falls back to the words the file says it sang", () => {
  const prompt = JSON.stringify({
    "94": {
      class_type: "TextEncodeAceStepAudio1.5",
      inputs: { tags: "warm hymn", instrumental: false, lyrics: "[Verse]\nChrist walks beside us\n[Outro]\nChrist's love remains" }
    }
  });
  assert.equal(lyricsFromPromptTag(prompt), "[Verse]\nChrist walks beside us\n[Outro]\nChrist's love remains");
  assert.equal(lyricsFromPromptTag(""), "");
  assert.equal(lyricsFromPromptTag("not json"), "");
  assert.equal(
    lyricsFromPromptTag(JSON.stringify({ "1": { inputs: { instrumental: true, lyrics: "[Instrumental]" } } })),
    "",
    "an instrumental has no words to show"
  );
});

test("a song whose sheet is gone still shows its words", async () => {
  const page = await songPageData({
    track: { filename: "christian-forgiveness.mp3", title: "Forgiveness Lets Karma Die Now", durationSeconds: 116 },
    catalogueDirectory: "/nowhere/at/all",
    words: { lines: [], source: "none" },
    trackPath: ""
  });
  // With no readable file there is nothing to fall back to, which is the one
  // honest case for the no-words message.
  assert.deepEqual(page.lines, []);
});

test("a song's page finds the card of the voice that wrote it", async () => {
  // A channel with a voice of its own keeps its own reading of the lane, so its
  // card is `teaching-christian-delusion.txt`. Looking only for the lane's card
  // found nothing, and the page said the song had no teaching when it had one.
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const os = await import("node:os");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "card-page-"));
  const lyrics = path.join(root, "lyrics");
  await fs.mkdir(lyrics, { recursive: true });
  await fs.writeFile(path.join(lyrics, "teaching-delusion.txt"), "SEED CONCEPT\nA card of the lane.\n");
  await fs.writeFile(path.join(lyrics, "teaching-christian-delusion.txt"), "SEED CONCEPT\nA card of the Christian voice.\n");

  const song = await songPageData({
    track: { filename: "christian-delusion.mp3", title: "T", topic: "delusion", engine: "christian" },
    lyricsDirectory: lyrics,
    words: { lines: [], source: "none" }
  });
  assert.equal(song.concept, "A card of the Christian voice.", "the voice's own card is read");
  await fs.rm(root, { recursive: true, force: true });
});

test("the whole card is shown, not a link to a file", async () => {
  const sections = [
    { heading: "SEED CONCEPT", lines: ["Delusion arises when the mind separates unity."] },
    { heading: "BRIEF MEMORY PHRASES", lines: ["- All things are one", "- Reality is simple light"] }
  ];
  const html = renderSongPage({ song: { title: "T", lyrics: "a line", teaching: sections, slug: "t" } });
  assert.match(html, /Delusion arises when the mind separates unity/u);
  assert.match(html, /<li>All things are one<\/li>/u, "a dash list is a list");
  assert.doesNotMatch(html, /<a[^>]+\.txt/u, "nothing to download");
});
