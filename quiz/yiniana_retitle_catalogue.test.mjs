// Giving every song a title of its own.
//
// A title belongs to a song's words. These quizzes hold the decision the
// retitle makes: who keeps a shared title, and who has to be named again.

import test from "node:test";
import assert from "node:assert/strict";

import { clusterByWords, planQualify, planRetitle } from "../command/yiniana_retitle_catalogue.mjs";

const titleOf = (filename, folder, title, madeAt) => ({
  filename, folder, title, madeAt,
  key: title.toLowerCase().replace(/[^a-z0-9 ]+/gu, " ").replace(/\s+/gu, " ").trim()
});
const words = (filename, folder, lyrics) => ({ filename, folder, lyrics });
const words_of = words;

test("the song the title was written for keeps it; a borrower is renamed", () => {
  const titles = [
    titleOf("night-god-remembers.mp3", "night", "God Remembers All", Date.parse("2026-11-25")),
    titleOf("az-god-remembers.mp3", "day", "God Remembers All", Date.parse("2026-11-27"))
  ];
  const songs = [
    words("night-god-remembers.mp3", "night", "[Verse]\nGod remembers all when the world forgets your kindness\n"),
    words("az-god-remembers.mp3", "day", "[Verse]\nA different song about a garden waking in the morning light\n")
  ];
  const plan = planRetitle({ titles, songs });
  assert.equal(plan.length, 1, "one of the two is renamed");
  assert.equal(plan[0].filename, "az-god-remembers.mp3", "the later song with different words is renamed");
});

test("songs that sing the same words keep the shared title", () => {
  const titles = [
    titleOf("ace-step-peace.mp3", "day", "Peace"),
    titleOf("night-peace.mp3", "night", "Peace")
  ];
  const songs = [
    words("ace-step-peace.mp3", "day", "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away\n"),
    words("night-peace.mp3", "night", "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away\n")
  ];
  assert.deepEqual(planRetitle({ titles, songs }), [], "one song in two voices is not a clash");
});

test("a song with no words cannot take a title from the song that sings it", () => {
  // An instrumental carries no lyrics, so nothing can show it differs. It joins
  // the song that has words rather than claiming the title for itself.
  const titles = [
    titleOf("az-god-remembers.mp3", "day", "God Remembers All"),
    titleOf("night-god-remembers.mp3", "night", "God Remembers All")
  ];
  const songs = [
    words("az-god-remembers.mp3", "day", ""),
    words("night-god-remembers.mp3", "night", "[Verse]\nGod remembers all when the world forgets your kindness\n")
  ];
  const clusters = clusterByWords(titles, new Map(songs.map((s) => [`${s.folder}/${s.filename}`, s])));
  assert.equal(clusters.length, 1, "the silent song does not split the title");
  assert.deepEqual(planRetitle({ titles, songs }), []);
});

test("three different songs under one title leave only one holding it", () => {
  const titles = [
    titleOf("a.mp3", "day", "Same Name"),
    titleOf("b.mp3", "christian", "Same Name"),
    titleOf("c.mp3", "night", "Same Name")
  ];
  const songs = [
    words("a.mp3", "day", "[Verse]\nThe morning garden opens wide and gold\n"),
    words("b.mp3", "christian", "[Verse]\nChrist holds the weary heart in perfect peace\n"),
    words("c.mp3", "night", "[Verse]\nA river carries every stone to sea\n")
  ];
  const plan = planRetitle({ titles, songs });
  assert.equal(plan.length, 2, "two are renamed, one keeps the name");
});

test("a title used once is never touched", () => {
  const titles = [titleOf("solo.mp3", "day", "Its Own Song")];
  const songs = [words("solo.mp3", "day", "[Verse]\nA song nobody else sings\n")];
  assert.deepEqual(planRetitle({ titles, songs }), []);
});

test("the same words in another voice keep the title and say the voice", () => {
  // A listener choosing between the day reading and the night reading needs to
  // know which is which. The title stays, and the voice is the qualifier.
  const titles = [
    titleOf("ace-step-peace.mp3", "day", "Pain Becomes a Gift", Date.parse("2026-11-25")),
    titleOf("night-peace.mp3", "night", "Pain Becomes a Gift", Date.parse("2026-11-25"))
  ];
  const words = "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away\n";
  const songs = [
    words_of("ace-step-peace.mp3", "day", words),
    words_of("night-peace.mp3", "night", words)
  ];
  const plan = planQualify({ titles, songs, channelNames: ["day", "night"], defaultChannel: "day" });
  assert.equal(plan.length, 1, "only the voice that is not the default says itself");
  assert.equal(plan[0].filename, "night-peace.mp3");
  assert.equal(plan[0].title, "Pain Becomes a Gift (night)");
});

test("the day programme is the station itself and stays unqualified", () => {
  const titles = [titleOf("ace-step-peace.mp3", "day", "Pain Becomes a Gift", 1)];
  const songs = [words_of("ace-step-peace.mp3", "day", "[Verse]\nWe sit in quiet stillness\n")];
  assert.deepEqual(planQualify({ titles, songs, channelNames: ["day", "night"] }), []);
});

test("a voice is not qualified twice", () => {
  const titles = [
    titleOf("a.mp3", "day", "Pain Becomes a Gift", 1),
    titleOf("night-peace.mp3", "night", "Pain Becomes a Gift (night)", 1)
  ];
  const words = "[Verse]\nWe sit in quiet stillness as our doubts begin to fade away\n";
  const songs = [words_of("a.mp3", "day", words), words_of("night-peace.mp3", "night", words)];
  assert.deepEqual(planQualify({ titles, songs, channelNames: ["day", "night"], defaultChannel: "day" }), []);
});

test("different songs are renamed, not qualified", () => {
  const titles = [
    titleOf("a.mp3", "day", "One Name", 1),
    titleOf("night-b.mp3", "night", "One Name", 2)
  ];
  const songs = [
    words_of("a.mp3", "day", "[Verse]\nThe morning garden opens wide and gold\n"),
    words_of("night-b.mp3", "night", "[Verse]\nA river carries every stone to sea\n")
  ];
  assert.deepEqual(planQualify({ titles, songs, channelNames: ["day", "night"] }), [],
    "qualifying would claim they are the same song");
});
