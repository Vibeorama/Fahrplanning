// 40C3, all stages and assemblies merged. Change the year for the next Congress.
const SOURCE = 'https://api.events.ccc.de/congress/2026/schedule.json';

// Abstracts may contain HTML; only ever return plain text.
const text = s => {
  if (!s) return '';
  const html = String(s).replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, '$&\n');
  return new DOMParser().parseFromString(html, 'text/html').body.textContent.trim().replace(/\n{3,}/g, '\n\n');
};

const minutes = d => {
  const p = String(d || '0:00').split(':').map(Number);
  return p.length === 3 ? p[0] * 1440 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
};

// The event's own flag wins; many workshops leave it empty, then the room's default counts.
const ROOM_RECORDING = { record_by_default: 'yes', not_recorded_by_default: 'no', recording_not_possible: 'no' };
const recording = (e, room) => e.do_not_record === true ? 'no' : e.do_not_record === false ? 'yes'
  : ROOM_RECORDING[room?.features?.recording] || 'unknown';

export function parse(json) {
  const conf = json?.schedule?.conference;
  if (!Array.isArray(conf?.days)) throw new Error('Not a Fahrplan schedule.json');
  const talks = [];
  const rooms = new Map((conf.rooms || []).map(r => [r.name, r]));
  // Main talks have a track and are in a lecture hall. A track alone isn't enough: DJ sets have one too.
  const halls = new Set((conf.rooms || []).filter(r => r.type === 'lecturehall').map(r => r.name));
  conf.days.forEach((day, i) => {
    for (const [room, events] of Object.entries(day.rooms || {})) for (const e of events) {
      const abstract = text(e.abstract), description = text(e.description);
      const url = e.url || e.origin_url || '';
      talks.push({
        id: String(e.guid || e.id), day: day.index ?? i + 1, date: day.date || String(e.date).slice(0, 10),
        ts: Date.parse(e.date), start: e.start || '', mins: minutes(e.duration),
        room: e.room || room, title: text(e.title), subtitle: text(e.subtitle),
        track: (typeof e.track === 'object' ? e.track?.name || e.track?.en : e.track) || '',
        type: e.type || '', lang: e.language || '', rec: recording(e, rooms.get(e.room || room)),
        main: !!e.track && (!halls.size || halls.has(e.room || room)),
        people: (e.persons || []).map(p => p.public_name || p.name || p.full_public_name).filter(Boolean).join(', '),
        abstract, description: description === abstract ? '' : description,
        url: /^https?:/.test(url) ? url : '',
      });
    }
  });
  if (!talks.length) throw new Error('This Fahrplan has no talks yet');
  talks.sort((a, b) => a.ts - b.ts || a.room.localeCompare(b.room));
  return { title: conf.title || '', talks };
}

export async function fetchSchedule() {
  const r = await fetch(SOURCE, { cache: 'no-cache', signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parse(await r.json());
}
