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

// The Fahrplan has no topics for events outside the main halls, so these are guessed from
// words in the text. The tech filter only says what IS technical or about privacy. It never lists or judges
// what isn't: everything stays visible under "Workshops & community" and "Everything".
const MUSIC = /\bdj\b|live performance|concert|konzert/i;
const SOCIAL = /meet-?\s?up|treffen|meet (the|&|and)|social event|brunch|podcast|hörer|tour\b|quiz|bingo|jeopardy|game night|skat|birthday|show & tell|assemblies/i;
const TECH_ROOM = /hardware hacking|quantum computing/i;
const TECH = new RegExp([
  // electronics and radio
  'solder', 'löt(e|en|work)', '\\bpcb', '\\bsmd\\b', 'arduino', '\\besp32', 'fpga', 'microcontroller', 'mikrocontroller', 'firmware', 'hardware', 'electronics', 'elektronik',
  'blinky', '\\bleds?\\b', 'oscilloscope', '\\bsdr\\b', '\\blora\\b', 'mesh(core|tastic)', 'reticulum', 'antenn', '\\bnfc\\b', '\\brfid\\b', 'satellite', 'semiconductor', 'embedded', '\\busb\\b', '\\bemf\\b', '\\bdsp\\b', 'chipflash', 'home ?automa', 'home assistant', '\\baes67', 'eurobalise', 'modular hacking',
  // software and systems
  'linux', '\\brust\\b', 'python', 'pygame', '\\bcompiler', 'programming', 'programmier', 'coding\\b', 'emacs', '\\bgit\\b', '\\bapi\\b', 'graphql', 'debug', 'self-?host', 'server\\b', 'kubernetes', 'docker', 'nextcloud', 'gnu boot', 'open.?wrt', 'freifunk', '\\bsoftware\\b', '\\bdeployment\\b', 'wikidata', 'netex\\b', 'minecraft (commands|create)', 'luanti', 'peer-to-peer', 'p2p', 'distributed systems', 'decentrali[sz]ed (video|web|systems?|networks?)', 'fediverse', 'activitypub', 'xmpp', 'delta ?chat', 'off-the-grid', 'local ai', 'llms?\\b', 'machine learning', 'ai agents?', 'agent isolation', 'quantum comput', '\\biroh\\b', 'web ?server', 'des web\\b', 'internet work', 'edge-ai', '\\bagentic', '\\bcoden\\b', 'hackathon', 'programs\\b', 'large scale integration', 'wikifunctions', 'transport (data|routing)', 'routing\\b', 'xr web', 'open source', 'automatisierung',
  // security and networks
  'malware', 'exploit', 'pwn', 'hypervisor', 'crypto', 'krypto', 'cipher', 'encrypt', 'verschlüssel', 'zero-knowledge', 'post-quantum', 'multisig', '\\btls\\b', '\\bdns\\b', '\\btor\\b', 'password manager', '\\b2fa\\b', 'reverse engineer', 'stalkerware', 'threat model', 'metadata', 'vulnerab', 'sicherheitslücke', 'countersurveillance', 'namecoin', 'cashu', 'bitcoin', 'netzwerktechnik', '(mesh|community|reticulum) networks?\\b', 'cyber ?(security|sicherheit|angriff|attack)', 'it-sicherheit', 'hacking (an?|llm)',
  // privacy and surveillance
  'privacy', 'datenschutz', 'surveillance', 'überwachung', 'vorratsdaten', 'chat ?(control|kontrolle)', 'anonym(ity|ität|ous)', 'anti-stalking', '\\btrack(ing|ers?)\\b', 'patientenakte', 'palantir', 'doxx', 'data protection', 'informationsfreiheit',
].join('|'), 'gi');
const hits = s => new Set((s.match(TECH) || []).map(x => x.toLowerCase())).size;

export function group(t) {
  if (t.main ?? !!t.track) return 'main'; // schedules saved by older versions lack .main
  if (t.track || MUSIC.test(t.type) || t.room === 'NapLab') return 'music';
  return 'workshop';
}
export function isTech(t) {
  if (SOCIAL.test(`${t.type} ${t.title}`)) return false;
  return TECH_ROOM.test(t.room) || hits(`${t.title} ${t.subtitle}`) > 0 || hits(`${t.abstract} ${t.description}`) >= 4;
}

// One event as an iCalendar file. Times are in UTC, so any phone shows them correctly.
export function calendarFile(t, now = Date.now()) {
  const time = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const esc = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  // Lines may be at most 75 bytes; longer ones continue after a line break and a space.
  const fold = line => {
    let out = '', size = 0;
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length;
      if (size + n > 75) { out += '\r\n '; size = 1; }
      out += ch; size += n;
    }
    return out;
  };
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fahrplanning//EN', 'BEGIN:VEVENT',
    `UID:${esc(t.id)}@fahrplanning`, `DTSTAMP:${time(now)}`,
    `DTSTART:${time(t.ts)}`, `DTEND:${time(t.ts + t.mins * 6e4)}`,
    `SUMMARY:${esc(t.title)}`, `LOCATION:${esc(t.room)}`,
    `DESCRIPTION:${esc([t.people, t.abstract, t.url].filter(Boolean).join('\n\n'))}`,
    ...(t.url ? [`URL:${t.url.replace(/\s/g, '')}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
