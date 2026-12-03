import test from "node:test";
import assert from "node:assert/strict";

import { buildRadioProbeUrls, checkRadioWebsite } from "../command/check_radio_website.mjs";

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

function audioResponse(bytes = [0xff, 0xfb, 0x90, 0x64]) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
    }
  });
  return new Response(body, { headers: { "content-type": "audio/mpeg" } });
}

test("radio website probes use the page, APIs and channel stream", () => {
  assert.deepEqual(buildRadioProbeUrls("https://radio.example/extra", "day"), {
    page: "https://radio.example/?channel=day",
    status: "https://radio.example/status.json?channel=day",
    playlist: "https://radio.example/playlist.json?channel=day",
    stream: "https://radio.example/day.mp3"
  });
});

test("radio website smoke check passes when playback and stream work", async () => {
  const responses = new Map([
    ["https://radio.example/?channel=day", new Response("<title>Zvorygin Radio</title>", { headers: { "content-type": "text/html" } })],
    ["https://radio.example/status.json?channel=day", jsonResponse({
      station: "Zvorygin Radio",
      channel: "day",
      playing: true,
      track: { filename: "ace-step-identity.mp3", title: "Identity" }
    })],
    ["https://radio.example/playlist.json?channel=day", jsonResponse({ channel: "day", tracks: [{ filename: "ace-step-identity.mp3" }] })],
    ["https://radio.example/day.mp3", audioResponse()]
  ]);
  const result = await checkRadioWebsite({
    baseUrl: "https://radio.example",
    channel: "day",
    fetchImpl: async (url) => responses.get(String(url))
  });

  assert.equal(result.ok, true);
  assert.equal(result.checks.length, 4);
  assert.ok(result.checks.every((check) => check.ok));
});

test("radio website smoke check fails for an empty playlist and silent stream", async () => {
  const responses = new Map([
    ["https://radio.example/?channel=day", new Response("<title>Zvorygin Radio</title>", { headers: { "content-type": "text/html" } })],
    ["https://radio.example/status.json?channel=day", jsonResponse({ station: "Zvorygin Radio", channel: "day", playing: false, track: null })],
    ["https://radio.example/playlist.json?channel=day", jsonResponse({ channel: "day", tracks: [] })],
    ["https://radio.example/day.mp3", new Response("error", { headers: { "content-type": "text/plain" } })]
  ]);
  const result = await checkRadioWebsite({
    baseUrl: "https://radio.example",
    channel: "day",
    fetchImpl: async (url) => responses.get(String(url))
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.checks.filter((check) => !check.ok).map((check) => check.name), [
    "playback status",
    "playlist",
    "live audio"
  ]);
});
