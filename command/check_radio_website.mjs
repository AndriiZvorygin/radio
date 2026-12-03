#!/usr/bin/env node

import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE_URL = process.env.PYA_RADIO_URL || "https://radio.zvorygin.ca";
const DEFAULT_CHANNEL = process.env.PYA_RADIO_CHANNEL || "day";
const DEFAULT_TIMEOUT_MS = 10000;

export function buildRadioProbeUrls(baseUrl, channel) {
  const base = new URL(String(baseUrl ?? ""));
  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new Error("radio website check: URL must use HTTP or HTTPS");
  }

  const name = String(channel ?? "").trim();
  if (!/^[a-z0-9][a-z0-9-]*$/u.test(name)) {
    throw new Error(`radio website check: invalid channel name: ${channel}`);
  }

  const root = new URL("/", base);
  const query = `?channel=${encodeURIComponent(name)}`;
  return {
    page: `${root}${query}`,
    status: `${root}status.json${query}`,
    playlist: `${root}playlist.json${query}`,
    stream: `${root}${name}.mp3`
  };
}

function addCheck(checks, name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail: String(detail ?? "") });
}

async function requestText(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { accept: "application/json, text/html" },
      signal: controller.signal
    });
    const body = await response.text();
    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkRadioWebsite({
  baseUrl = DEFAULT_BASE_URL,
  channel = DEFAULT_CHANNEL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch
} = {}) {
  const urls = buildRadioProbeUrls(baseUrl, channel);
  const checks = [];

  try {
    const { response, body } = await requestText(fetchImpl, urls.page, timeoutMs);
    const htmlOk = response.ok && response.headers.get("content-type")?.includes("text/html") && /<title>Zvorygin Radio<\/title>/iu.test(body);
    addCheck(checks, "website page", htmlOk, htmlOk ? "page returned the station HTML" : `HTTP ${response.status}; expected the Zvorygin Radio HTML page`);
  } catch (error) {
    addCheck(checks, "website page", false, error.message);
  }

  let status = null;
  try {
    const { response, body } = await requestText(fetchImpl, urls.status, timeoutMs);
    status = response.ok ? JSON.parse(body) : null;
    const statusOk = Boolean(status?.station === "Zvorygin Radio"
      && status.channel === channel
      && status.playing === true
      && status.track?.filename);
    const detail = statusOk
      ? `playing ${status.track.title || status.track.filename}`
      : `HTTP ${response.status}; station must be playing a track on ${channel}`;
    addCheck(checks, "playback status", statusOk, detail);
  } catch (error) {
    addCheck(checks, "playback status", false, error.message);
  }

  try {
    const { response, body } = await requestText(fetchImpl, urls.playlist, timeoutMs);
    const playlist = response.ok ? JSON.parse(body) : null;
    const playlistOk = Boolean(playlist?.channel === channel && Array.isArray(playlist.tracks) && playlist.tracks.length > 0);
    addCheck(checks, "playlist", playlistOk, playlistOk ? `${playlist.tracks.length} tracks listed` : `HTTP ${response.status}; expected a non-empty ${channel} playlist`);
  } catch (error) {
    addCheck(checks, "playlist", false, error.message);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(urls.stream, {
      headers: { accept: "audio/mpeg" },
      signal: controller.signal
    });
    const contentType = response.headers.get("content-type") || "";
    const reader = response.body?.getReader();
    const first = reader ? await reader.read() : { done: true, value: undefined };
    const bytes = first.value?.byteLength ?? 0;
    const streamOk = response.ok && contentType.includes("audio/mpeg") && !first.done && bytes > 0;
    addCheck(checks, "live audio", streamOk, streamOk ? `received ${bytes} audio bytes` : `HTTP ${response.status}; expected non-empty audio/mpeg data`);
    await reader?.cancel().catch(() => {});
  } catch (error) {
    addCheck(checks, "live audio", false, error.message);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }

  return {
    ok: checks.every((check) => check.ok),
    baseUrl: new URL(baseUrl).origin,
    channel,
    checks
  };
}

async function main() {
  const result = await checkRadioWebsite({
    baseUrl: process.argv[2] || DEFAULT_BASE_URL,
    channel: process.argv[3] || DEFAULT_CHANNEL
  });
  for (const check of result.checks) {
    process.stdout.write(`${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}\n`);
  }
  process.stdout.write(`${result.ok ? "RADIO UP" : "RADIO DOWN"} ${result.baseUrl} (${result.channel})\n`);
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`radio website check: ${error.message}\n`);
    process.exitCode = 1;
  });
}
