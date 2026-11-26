// The station page runs.
//
// The page is a script in a browser, and nothing else in this house can see it.
// Every other test checks the strings a page is built from, which is exactly how
// a page that calls a function it does not have passed a green suite while the
// catalogue refused to load: the helper was written at module scope, where the
// browser cannot reach it, and no test ever ran the script.
//
// So these quizzes take the page the station actually serves, pull out its own
// script, and run it against a small fake of the browser. A reference to
// something undefined throws here, the way it throws in the listener's tab.

import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import { renderStationPage } from "../program/library/page.mjs";

const CHANNELS = [
  {
    name: "day",
    bpm: 128,
    style: "",
    lanes: ["love"],
    songs: ["ace-step-love.mp3"],
    streamUrl: "/day.mp3"
  }
];

function pageHtml(channel = CHANNELS[0]) {
  return renderStationPage({ stationName: "Zvorygin Radio", channels: CHANNELS, channel });
}

// The script the page carries, without any other script on the page.
function pageScript(html) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map((match) => match[1]);
  const found = scripts.find((body) => body.includes("renderCatalogue") || body.includes("catalogue"));
  assert.ok(found, "the page carries a script");
  return found;
}

// A browser small enough to run the page and honest enough to fail on a
// missing element or a missing function.
function fakeBrowser({ playlist = { tracks: [] } } = {}) {
  const elements = new Map();
  const made = [];
  const listeners = new Map();

  // The station speaks to the page over server-sent events. A page that cannot
  // open one still has to load: the words are a convenience, the catalogue and
  // the player are not.
  class FakeEventSource {
    constructor(url) { this.url = url; this.listeners = new Map(); }
    addEventListener(type, handler) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(handler);
    }
    removeEventListener() {}
    close() {}
    emit(type, data) {
      for (const handler of this.listeners.get(type) ?? []) handler({ data: JSON.stringify(data) });
    }
  }

  function makeElement(tag = "div", id = "") {
    const node = {
      tagName: String(tag).toUpperCase(),
      id,
      hidden: false,
      className: "",
      textContent: "",
      type: "",
      value: "",
      src: "",
      paused: true,
      currentTime: 0,
      children: [],
      attributes: {},
      style: {},
      buffered: { length: 0, end: () => 0 },
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      removeAttribute(name) { delete this.attributes[name]; },
      append(...kids) { for (const kid of kids) this.children.push(kid); },
      appendChild(kid) { this.children.push(kid); return kid; },
      replaceChildren(...kids) { this.children = [...kids]; },
      addEventListener(type, handler) {
        if (!listeners.has(node)) listeners.set(node, new Map());
        const byType = listeners.get(node);
        if (!byType.has(type)) byType.set(type, []);
        byType.get(type).push(handler);
      },
      removeEventListener() {},
      getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0 }; },
      focus() {},
      click() {},
      play() { this.paused = false; return Promise.resolve(); },
      pause() { this.paused = true; },
      load() {},
      remove() {}
    };
    made.push(node);
    if (id) elements.set(id, node);
    return node;
  }

  // The elements the page looks up by id in its markup.
  for (const id of [
    "player", "now-title", "now-meta", "now-download", "words", "ticker-run",
    "mode-state", "tune", "live", "live-toggle", "live-state", "listen-url",
    "catalogue", "find", "find-count", "channels", "channel-data"
  ]) {
    makeElement(id === "player" ? "audio" : "div", id);
  }
  elements.get("find").value = "";
  elements.get("channel-data").textContent = JSON.stringify([]);

  const document = {
    getElementById(id) {
      if (!elements.has(id)) return null;
      return elements.get(id);
    },
    createElement(tag) { return makeElement(tag); },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    body: makeElement("body")
  };

  const fetch = async (url) => ({
    ok: true,
    json: async () => {
      if (String(url).includes("/playlist.json")) return playlist;
      if (String(url).includes("/lyrics.json")) return { source: "none", lines: [] };
      return {};
    }
  });

  const requestAnimationFrame = () => 0;
  const addEventListener = () => {};

  return { document, fetch, requestAnimationFrame, addEventListener, elements, listeners, made, EventSource: FakeEventSource };
}

// Run the page's script the way a browser would: once, at load.
function runPage(html, options = {}) {
  const browser = fakeBrowser(options);
  const script = pageScript(html);
  const context = vm.createContext({
    document: browser.document,
    window: { addEventListener: browser.addEventListener },
    fetch: browser.fetch,
    requestAnimationFrame: browser.requestAnimationFrame,
    EventSource: browser.EventSource,
    addEventListener: browser.addEventListener,
    location: { search: options.search ?? "", origin: "http://localhost:8090" },
    URLSearchParams,
    Date,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Promise,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval
  });
  // The page holds its state in top-level bindings; run it at global scope so
  // the functions it defines are reachable the way a browser's are.
  vm.runInContext(script, context, { filename: "station-page.js", timeout: 5000 });
  return { browser, context };
}

test("the page's script runs without throwing", () => {
  const html = pageHtml();
  assert.doesNotThrow(() => runPage(html), "a page that throws does not load for a listener");
});

test("the catalogue is drawn when the page loads", async () => {
  const html = pageHtml();
  const { browser } = runPage(html, {
    playlist: {
      tracks: [
        {
          filename: "ace-step-love.mp3",
          title: "Love Flows Freely",
          topic: "love",
          lane: "Love",
          engine: "ace-step",
          durationSeconds: 175,
          listenUrl: "/listen/ace-step-love.mp3",
          downloadUrl: "/song/ace-step-love.mp3"
        }
      ]
    }
  });
  // The page draws the catalogue from a fetch; give it a turn to land.
  await new Promise((resolve) => setTimeout(resolve, 20));
  const list = browser.elements.get("catalogue");
  assert.ok(list.children.length > 0, "the catalogue has a row");
  const row = list.children[0];
  const lane = row.children.find((kid) => kid.className === "lane");
  assert.ok(lane, "the row carries its lane first");
  assert.equal(lane.textContent, "Love", "the lane is the label the payload carried");
});

test("the catalogue draws every row of the playlist", async () => {
  const tracks = Array.from({ length: 12 }, (_, index) => ({
    filename: `ace-step-lane${index}.mp3`,
    title: `Song Number ${index}`,
    topic: `lane${index}`,
    lane: `Lane ${index}`,
    engine: "ace-step",
    durationSeconds: 170,
    listenUrl: `/listen/ace-step-lane${index}.mp3`,
    downloadUrl: `/song/ace-step-lane${index}.mp3`
  }));
  const { browser } = runPage(pageHtml(), { playlist: { tracks } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const list = browser.elements.get("catalogue");
  assert.equal(list.children.length, tracks.length, "every song is listed");
});

test("a row without a lane label still draws", async () => {
  // The payload always carries a label, but a page must not depend on the
  // station being newer than itself: a missing label falls back to the topic.
  const { browser } = runPage(pageHtml(), {
    playlist: {
      tracks: [{
        filename: "ace-step-love.mp3",
        title: "Love Flows Freely",
        topic: "love",
        engine: "ace-step",
        durationSeconds: 175,
        listenUrl: "/listen/ace-step-love.mp3",
        downloadUrl: "/song/ace-step-love.mp3"
      }]
    }
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const list = browser.elements.get("catalogue");
  assert.equal(list.children.length, 1);
  const lane = list.children[0].children.find((kid) => kid.className === "lane");
  assert.equal(lane.textContent, "love", "the topic stands in for a missing label");
});

test("the page reaches the catalogue without a station to talk to", () => {
  // The catalogue is a fetch, and a fetch that fails must not take the page
  // down: the stream is the station, the list is a convenience. A page that
  // throws while its playlist is missing is a page with no player either.
  const browser = fakeBrowser();
  browser.fetch = async () => { throw new Error("no station"); };
  const context = vm.createContext({
    document: browser.document,
    window: { addEventListener: browser.addEventListener },
    fetch: browser.fetch,
    requestAnimationFrame: browser.requestAnimationFrame,
    EventSource: browser.EventSource,
    addEventListener: browser.addEventListener,
    location: { search: "", origin: "http://localhost:8090" },
    URLSearchParams, Date, JSON, Math, Number, String, Array, Object, Boolean,
    Promise, console, setTimeout, clearTimeout, setInterval, clearInterval
  });
  assert.doesNotThrow(
    () => vm.runInContext(pageScript(pageHtml()), context, { filename: "station-page.js", timeout: 5000 }),
    "a page whose playlist fails still loads"
  );
});
