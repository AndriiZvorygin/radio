// What the station should make next.
//
// The catalogue used to grow one way: a lane with no song got one, and a lane
// with a song was finished forever. That makes a station that fills up and then
// stands still, and it makes a station that is balanced however it happened to
// fill.
//
// Two things are wanted instead. The station should keep making new songs, from
// fresh research of the teaching each time, and it should aim to hold a similar
// amount of each lane and each channel rather than whatever order the filling
// happened to take.
//
// This file decides, and decides nothing else: it reads the catalogue as it is
// and names the lane to work on. Making the song is the producer's job.

import { parseTrackName } from "./catalogue.mjs";

/**
 * What each lane holds and what each channel holds, counted from filenames.
 *
 * A song belongs to a lane and to the channel whose voice sang it. The lane is
 * the topic; the channel is the engine prefix, so `night-peace.mp3` is the peace
 * lane sung by the night channel.
 */
export function catalogueBalance({ published = [], channels = [] } = {}) {
  const lanes = new Map();
  const voices = new Map();
  for (const name of published) {
    const { engine, topic } = parseTrackName(name);
    if (!topic) continue;
    lanes.set(topic, (lanes.get(topic) ?? 0) + 1);
    if (engine) voices.set(engine, (voices.get(engine) ?? 0) + 1);
  }
  // Every lane of the rotation is a lane, even before it has a song: a lane
  // with none is the emptiest lane there is.
  for (const channel of channels) {
    for (const lane of channel.lanes ?? []) {
      if (!lanes.has(lane)) lanes.set(lane, 0);
    }
    if (channel.engine && !voices.has(channel.engine)) voices.set(channel.engine, 0);
  }
  return { lanes, voices };
}

/**
 * The share of the catalogue each lane should hold, given the lanes the
 * station plays.
 *
 * A channel with few songs is not a channel that wants fewer: night is a small
 * channel because few lanes are sparse enough to be sung slowly, so its lanes
 * are compared with the lanes of its own channel, not with the whole catalogue.
 */
export function laneTargets({ channels = [], total = 0 } = {}) {
  const targets = new Map();
  if (!total) return targets;
  const perChannel = new Map();
  for (const channel of channels) {
    const lanes = channel.lanes ?? [];
    if (!lanes.length) continue;
    perChannel.set(channel.name, { channel, lanes, share: 0 });
  }
  const weight = [...perChannel.values()].reduce((sum, entry) => sum + entry.lanes.length, 0);
  if (!weight) return targets;
  for (const { lanes, } of perChannel.values()) {
    // Each lane of a channel gets an equal share of that channel's part of the
    // catalogue, so a lane is never compared with a lane of another channel.
    const channelShare = total * (lanes.length / weight);
    for (const lane of lanes) targets.set(lane, channelShare / lanes.length);
  }
  return targets;
}

/**
 * The lanes that are furthest below the share they should hold, worst first.
 *
 * This is the order the station works in when it is repairing balance: the lane
 * with the least against its share goes first, and a tie goes to the lane whose
 * channel is smallest, because a small channel is the one a listener notices
 * going quiet.
 */
export function underfilledLanes({ published = [], channels = [] } = {}) {
  const { lanes, voices } = catalogueBalance({ published, channels });
  const targets = laneTargets({ channels, total: published.length });
  const rows = [];
  for (const [lane, target] of targets) {
    const held = lanes.get(lane) ?? 0;
    const channel = channels.find((entry) => (entry.lanes ?? []).includes(lane));
    rows.push({
      lane,
      channel: channel?.name ?? "",
      engine: channel?.engine ?? "",
      held,
      target,
      short: Math.max(0, target - held)
    });
  }
  rows.sort((a, b) => {
    if (b.short !== a.short) return b.short - a.short;
    if (a.held !== b.held) return a.held - b.held;
    const aVoice = voices.get(a.engine) ?? 0;
    const bVoice = voices.get(b.engine) ?? 0;
    if (aVoice !== bVoice) return aVoice - bVoice;
    return a.lane.localeCompare(b.lane);
  });
  return rows;
}

/**
 * A lane to rebuild: one chosen at random from the lanes the station already
 * sings, so a rebuild adds a second reading of a teaching rather than filling
 * a gap.
 *
 * The draw is over lanes of the channels being filled that hold a song. A lane
 * of another channel is not a candidate: a producer filling only the night
 * programme cannot sing a lane the night programme does not carry. A lane with
 * no song is not a candidate either, because filling a gap is what the producer
 * does without being asked.
 *
 * Lanes that hold the fewest songs come up more often, so rebuilding also
 * repairs balance as it goes.
 */
export function pickRebuildLane({ published = [], channels = [], random = Math.random } = {}) {
  const { lanes } = catalogueBalance({ published, channels });
  // Only the lanes the channels of this run actually sing.
  const inPlay = new Set();
  for (const channel of channels) {
    for (const lane of channel.lanes ?? []) inPlay.add(lane);
  }
  const sung = [...lanes.entries()].filter(([lane, count]) => count > 0 && inPlay.has(lane));
  if (!sung.length) return null;
  // Weight a lane by how few songs it holds: the emptiest lane is rebuilt most
  // often, and every lane with a song is still a candidate.
  const fewest = Math.min(...sung.map(([, count]) => count));
  const most = Math.max(...sung.map(([, count]) => count));
  const weights = sung.map(([, count]) => (most === fewest ? 1 : (most - count) + 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let draw = random() * total;
  for (let index = 0; index < sung.length; index += 1) {
    draw -= weights[index];
    if (draw <= 0) return sung[index][0];
  }
  return sung[sung.length - 1][0];
}

/**
 * The channel that sings a lane.
 */
export function channelForLane(lane, channels = []) {
  for (const channel of channels) {
    if ((channel.lanes ?? []).includes(lane)) return channel;
  }
  return null;
}
