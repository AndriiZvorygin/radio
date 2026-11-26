#!/usr/bin/env node
// The style of one song, read out of the house's answer.
//
// The ceremony asks the mind for a style and hands the answer here on standard
// input. This reads it back as a caption, so a song is rendered in a style and
// never in an essay about one.
//
// Usage:
//   <answer> | node world/house/radio/command/extract_song_style.mjs
//
// The answer carries what the mind said under a heading. A mind that says
// nothing prints nothing, and the caller keeps the base style: the starting
// position is a good song when the mind has nothing better to say.

import fs from "node:fs";

import { styleFromAnswer } from "../program/library/style.mjs";

function readInput(stdinFd = 0) {
  try {
    return fs.readFileSync(stdinFd, "utf8");
  } catch {
    return "";
  }
}

export function main({ input = "" } = {}) {
  const { style, source } = styleFromAnswer(input);
  return { style, source };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { style } = main({ input: readInput() });
  if (style) process.stdout.write(`${style}\n`);
}
