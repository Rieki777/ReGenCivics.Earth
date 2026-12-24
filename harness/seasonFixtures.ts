/**
 * Season 2 as production served it on 2026-12-23, for the /schedule,
 * /season-schedule and /seasons stories and their page tests: six weeks ran
 * and the pause cancelled the rest. Week 3 has no recording (its stream never
 * started). The server leaves cancelled rows out, so they are not here.
 */
import { SEASON2_CURRICULUM, episodeTitle } from "../shared/season2Curriculum";

const RAN = [
  { id: 3, week: 1, start: "2026-09-26T18:00:00.000Z", recordingId: 40, video: "F07NT2XiuaM", seconds: null },
  { id: 4, week: 2, start: "2026-10-07T17:00:00.000Z", recordingId: 57, video: "JS8YoJE1PUI", seconds: 4301 },
  { id: 5, week: 3, start: "2026-10-14T17:00:00.000Z", recordingId: null, video: null, seconds: null },
  { id: 6, week: 4, start: "2026-10-21T17:00:00.000Z", recordingId: 60, video: "hfvJ3bQrrjY", seconds: 5575 },
  { id: 7, week: 5, start: "2026-10-28T17:00:00.000Z", recordingId: 61, video: "IiGZBOB8QlM", seconds: 1904 },
  { id: 8, week: 6, start: "2026-11-04T18:00:00.000Z", recordingId: 62, video: "O3JGsglDcUg", seconds: 2458 },
];

const end = (start: string) => new Date(new Date(start).getTime() + 2 * 3_600_000).toISOString();
const watch = (video: string | null) => (video ? `https://www.youtube.com/watch?v=${video}` : null);
const episode = (week: number) => SEASON2_CURRICULUM[week - 1];

/** One events.list row for a Season 2 week. */
export function weekEvent(week: number, start: string, status = "completed", extra: Record<string, unknown> = {}) {
  return {
    id: 100 + week,
    title: episodeTitle(episode(week)),
    description: episode(week).description,
    type: "episode",
    season: "Season 2",
    episodeNumber: week,
    startTime: start,
    endTime: end(start),
    timezone: "PST",
    status,
    youtubeUrl: null,
    recordingId: null,
    forumThreadId: null,
    maxAttendees: null,
    guestSpeakerName: null,
    ...extra,
  };
}

/** events.list with includeCompleted, as the paused site gets it. */
export const PAUSED_EVENTS = [
  {
    ...weekEvent(1, "2026-10-11T18:00:00.000Z"),
    id: 21, title: "ReGen Civics Open Access Session", description: "Free and open to all.", type: "open", season: "Open",
    episodeNumber: null, recordingId: 58, youtubeUrl: watch("-y4dZd8nPAo"),
  },
  ...RAN.map((r) => weekEvent(r.week, r.start, "completed", { id: r.id, recordingId: r.recordingId, youtubeUrl: watch(r.video) })),
];

/** recordings.library, the rows that belong to a week. */
export const SEASON2_LIBRARY = RAN.filter((r) => r.video).map((r) => ({
  id: r.recordingId,
  title: "ReGen Civics: Open Session",
  sessionDate: r.start,
  durationSeconds: r.seconds,
  youtubeUrl: watch(r.video),
  editedYoutubeUrl: null,
  youtubeVideoId: r.video,
  thumbnailUrl: `https://i.ytimg.com/vi/${r.video}/hqdefault.jpg`,
  event: { id: r.id, title: episodeTitle(episode(r.week)), season: "Season 2" },
  series: "season2",
}));

const slot = (key: string, day: string, hourPT: number, hour: string, weekday: number, weekend = false) => ({
  key, hourPT, weekday, day, days: `${day}s`, hour, label: `${day}s at ${hour} Pacific`, weekend,
});
const WED = slot("wed", "Wednesday", 10, "10am", 3);

const sessionRow = (week: number, start: string, status: string) => ({
  week, title: episodeTitle(episode(week)), startTime: start, endTime: end(start), status,
});

/** seasonSchedule.state: the vote as it stood, and only the sessions that ran. */
export const PAUSED_SEASON_STATE = {
  season: "Season 2",
  name: "Season Two",
  offered: [slot("tue", "Tuesday", 14, "2pm", 2), WED, slot("sat", "Saturday", 11, "11am", 6, true)],
  tally: [
    { key: "tue", share: 50, names: [] },
    { key: "wed", share: 100, names: [] },
    { key: "sat", share: 75, names: [] },
  ],
  anyVotes: true,
  revealed: false,
  revealNamesAt: 7,
  leader: "wed",
  setByHand: false,
  followsFrom: "2026-10-02T00:00:00.000Z",
  following: true,
  decided: true,
  scheduled: WED,
  register: [
    { project: "Hill Farm", names: "Ana", url: "https://hillfarm.example", badges: [] },
    { project: "Cedar Spiral", names: "Jo", url: "https://cedarspiral.example", badges: ["land_project"] },
  ],
  nextWeek: null,
  notesForNext: 0,
  publicNotes: [
    { week: 5, topic: "Economics that fit what our land needs", facilitation: null, displayName: "Ana", projectName: "Hill Farm", createdAt: "2026-10-21T18:33:09.000Z" },
  ],
  selectionVideos: true,
  sessions: RAN.map((r) => sessionRow(r.week, r.start, "completed")),
};

/**
 * The same Season a few days after an admin brought it back: weeks 7 to 13 on
 * new dates in 2027, February 10 skipped, still on the vote's Wednesday.
 */
export const BACK_NOW = "2027-01-20T18:00:00.000Z";
const BACK: [number, string][] = [
  [7, "2027-01-27T18:00:00.000Z"], [8, "2027-02-03T18:00:00.000Z"], [9, "2027-02-17T18:00:00.000Z"], [10, "2027-02-24T18:00:00.000Z"],
  [11, "2027-03-03T18:00:00.000Z"], [12, "2027-03-10T18:00:00.000Z"], [13, "2027-03-17T17:00:00.000Z"],
];
export const BACK_EVENTS = [...PAUSED_EVENTS, ...BACK.map(([week, start]) => weekEvent(week, start, "upcoming"))];
export const BACK_SEASON_STATE = {
  ...PAUSED_SEASON_STATE,
  setByHand: false,
  newDates: Object.fromEntries(BACK.map(([week, start]) => [week, { day: start.slice(0, 10), start }])),
  nextWeek: 7,
  sessions: [...PAUSED_SEASON_STATE.sessions, ...BACK.map(([week, start]) => sessionRow(week, start, "upcoming"))],
};

/** liveReturn.adminState on December 23, with everything still to do. */
export const RETURN_STATE = {
  name: "Season Two",
  minutes: 120,
  canReturn: true,
  paused: true,
  weeks: BACK.map(([week]) => ({ week, title: episodeTitle(episode(week)) })),
  voted: WED,
  votedBy: "vote",
  others: [{ title: "ReGen Civics Open Access Session", start: "2027-01-06T19:00:00.000Z", end: "2027-01-06T21:00:00.000Z" }],
};
export const LETTER_SESSIONS = BACK.map(([week, start]) => ({ week, title: episodeTitle(episode(week)), start: new Date(start) }));

/** The same Season on November 2, two days before Week 6, with every week on the calendar. */
export const RUNNING_NOW = "2026-11-02T18:00:00.000Z";
const LATER: [number, string][] = [
  [6, "2026-11-04T18:00:00.000Z"], [7, "2026-11-11T18:00:00.000Z"], [8, "2026-11-18T18:00:00.000Z"], [9, "2026-11-25T18:00:00.000Z"],
  [10, "2026-12-02T18:00:00.000Z"], [11, "2026-12-09T18:00:00.000Z"], [12, "2026-12-16T18:00:00.000Z"], [13, "2026-12-23T18:00:00.000Z"],
];
export const RUNNING_EVENTS = [...PAUSED_EVENTS.filter((e) => e.id !== 8), ...LATER.map(([week, start]) => weekEvent(week, start, "upcoming"))];
export const RUNNING_SEASON_STATE = {
  ...PAUSED_SEASON_STATE,
  nextWeek: 6,
  sessions: [...PAUSED_SEASON_STATE.sessions.slice(0, 5), ...LATER.map(([week, start]) => sessionRow(week, start, "upcoming"))],
};
