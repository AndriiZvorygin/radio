// The page of one song, for a listener who arrived from a search engine.
//
// A page needs to say what the song is before it plays: the line it repeats, the
// lesson under it, the words, the style it was sung in, and the day it was made.
// It also needs to be readable by the machines that decide who finds it, which
// is why the structured data is the same content the page shows rather than a
// separate description that can drift.

import { laneLabel } from "./catalogue.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}

function escapeJson(value) {
  // The closing tag cannot appear inside the block, so the page cannot be
  // broken by a song whose words contain it.
  return JSON.stringify(value).replace(/</gu, "\\u003c");
}

/**
 * The time of a line, as a listener reads it.
 */
function stamp(seconds) {
  const total = Math.max(0, Math.round(Number(seconds ?? 0)));
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * The words of the song, grouped by the section marks the sheet carries.
 */
function wordsBlock(lines) {
  if (!Array.isArray(lines) || !lines.length) {
    return `<p class="no-words">The words of this song are not written down yet.</p>`;
  }
  const parts = [];
  for (const line of lines) {
    const text = String(line?.text ?? "").trim();
    if (!text) continue;
    if (line?.section) {
      parts.push(`<h3>${escapeHtml(line.section)}</h3>`);
    }
    const at = Number.isFinite(Number(line?.startSeconds)) && line.startSeconds > 0
      ? `<span class="at">${stamp(line.startSeconds)}</span>`
      : "";
    parts.push(`<p class="line">${at}${escapeHtml(text)}</p>`);
  }
  return parts.join("\n");
}

/**
 * The page of one song.
 */
export function renderSongPage({ song = {}, station = "Zvorygin Radio", siteUrl = "" } = {}) {
  const title = String(song.seoTitle ?? song.title ?? "A song");
  const canonical = siteUrl && song.slug ? `${siteUrl}/song/${song.slug}` : "";
  const description = [
    song.title ? `"${song.title}"` : "A song",
    song.sentence || song.concept || "",
    song.laneLabel ? `from the ${song.laneLabel} teaching.` : ""
  ].filter(Boolean).join(" ").slice(0, 300);

  // The structured data says what the page says. It is built from the same
  // values, so a page and its description cannot disagree.
  const structured = {
    "@context": "https://schema.org",
    "@type": "MusicRecording",
    name: song.title,
    byArtist: { "@type": "MusicGroup", name: song.artist || station },
    duration: song.durationSeconds ? `PT${Math.round(song.durationSeconds)}S` : undefined,
    genre: song.laneLabel || undefined,
    datePublished: song.date || undefined,
    inAlbum: { "@type": "MusicAlbum", name: song.album || station },
    description: description || undefined,
    ...(song.listenUrl && siteUrl ? { audio: `${siteUrl}${song.listenUrl}` } : {}),
    ...(canonical ? { url: canonical } : {}),
    ...(song.lines?.length ? {
      lyrics: {
        "@type": "CreativeWork",
        text: song.lines.map((line) => String(line?.text ?? "").trim()).filter(Boolean).join("\n")
      }
    } : {})
  };

  const rows = [
    ["Lane", song.laneLabel],
    ["Voice", song.engine],
    ["Length", song.durationSeconds ? `${stamp(song.durationSeconds)}` : ""],
    ["Made", song.date]
  ].filter(([, value]) => String(value ?? "").trim());

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ""}
<meta property="og:type" content="music.song">
<meta property="og:title" content="${escapeHtml(song.title || title)}">
<meta property="og:description" content="${escapeHtml(description)}">
${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : ""}
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${escapeJson(structured)}</script>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #14151a; color: #c9c6bf;
         font: 16px/1.65 ui-serif, Georgia, "Times New Roman", serif; }
  .wrap { max-width: 42rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  a { color: #d8a657; }
  .back { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .85rem;
          letter-spacing: .04em; text-transform: uppercase; text-decoration: none; }
  .lane { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .75rem;
          letter-spacing: .14em; text-transform: uppercase; color: #8b8f9c;
          margin: 2rem 0 .5rem; }
  h1 { font-size: 1.9rem; line-height: 1.25; margin: 0 0 .75rem; color: #f0ece4; font-weight: 600; }
  .lesson { font-size: 1.05rem; color: #d8d3c8; margin: 0 0 1.5rem; font-style: italic; }
  audio { width: 100%; margin: 1.5rem 0; }
  .actions { display: flex; gap: 1rem; flex-wrap: wrap; margin: 0 0 2rem; }
  .actions a { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .85rem; }
  h2 { font-size: .8rem; letter-spacing: .14em; text-transform: uppercase;
       color: #8b8f9c; margin: 2.5rem 0 .75rem; font-weight: 600;
       font-family: ui-sans-serif, system-ui, sans-serif; }
  h3 { font-size: .8rem; letter-spacing: .1em; text-transform: uppercase;
       color: #9a9a95; margin: 1.5rem 0 .5rem; font-family: ui-sans-serif, system-ui, sans-serif; }
  .line { margin: .3rem 0; }
  .at { color: #5f6470; font-family: ui-monospace, monospace; font-size: .72rem;
        margin-right: .6rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: .35rem 1.25rem;
       margin: 0; font-size: .9rem; }
  dt { color: #7d818d; font-family: ui-sans-serif, system-ui, sans-serif; font-size: .78rem;
       letter-spacing: .06em; text-transform: uppercase; }
  dd { margin: 0; color: #b9b6af; }
  .style { font-size: .88rem; color: #9a9a95; }
  .concept { color: #b9b6af; }
  .no-words { color: #7d818d; font-style: italic; }
  footer { margin-top: 3rem; padding-top: 1.25rem; border-top: 1px solid #262830;
           font-size: .82rem; color: #6f7380; font-family: ui-sans-serif, system-ui, sans-serif; }
</style>
</head>
<body>
<div class="wrap">
  <a class="back" href="/">← Tune in</a>
  <p class="lane">${escapeHtml(song.laneLabel || "")}</p>
  <h1>${escapeHtml(song.title || "")}</h1>
  ${song.sentence || song.concept
    ? `<p class="lesson">${escapeHtml(song.sentence || song.concept)}</p>`
    : ""}
  ${song.listenUrl ? `<audio controls preload="metadata" src="${escapeHtml(song.listenUrl)}"></audio>` : ""}
  <div class="actions">
    ${song.downloadUrl ? `<a href="${escapeHtml(song.downloadUrl)}">Download the song</a>` : ""}
    <a href="/">Listen to the station</a>
  </div>
  <h2>The words</h2>
  ${wordsBlock(song.lines)}
  ${rows.length ? `<h2>About this song</h2><dl>
    ${rows.map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`).join("\n    ")}
  </dl>` : ""}
  ${song.style ? `<h2>The style it was sung in</h2><p class="style">${escapeHtml(song.style)}</p>` : ""}
  ${song.concept && song.concept !== song.sentence
    ? `<h2>The teaching</h2><p class="concept">${escapeHtml(song.concept)}</p>`
    : ""}
  <footer>
    ${escapeHtml(station)} · a station that sings its teachings<br>
    ${song.date ? `This song was made on ${escapeHtml(song.date)}.` : ""}
  </footer>
</div>
</body>
</html>
`;
}

export { escapeHtml, escapeJson, stamp };
