// Everything that survives between visits and app versions.
//
// COMPATIBILITY: people have real choices stored under these keys. Never rename a
// key or change the shape ({ eventGuid: 'yes' | 'prio' | 'fun' | 'maybe' | 'no' }) without
// migrating the old data here and adding a case to test/test.js.
export const KEYS = { choices: 'fahrplanning.choices', history: 'fahrplanning.history', settings: 'fahrplanning.settings' };
const LEGACY = { choices: 'choices', history: 'history' }; // first release, un-namespaced
const VERDICTS = ['yes', 'prio', 'fun', 'maybe', 'no'];

export function load(name, fallback) {
  let raw = null;
  try {
    raw = localStorage.getItem(KEYS[name]) ?? (LEGACY[name] ? localStorage.getItem(LEGACY[name]) : null);
    return JSON.parse(raw) ?? fallback;
  } catch {
    // Keep unreadable data aside rather than letting the next save destroy it.
    try { if (raw) localStorage.setItem(`${KEYS[name]}.unreadable`, raw); } catch {}
    return fallback;
  }
}
export function save(name, value) {
  try { localStorage.setItem(KEYS[name], JSON.stringify(value)); return true; } catch { return false; }
}

export const exportChoices = choices => JSON.stringify({ app: 'fahrplanning', format: 1, choices }, null, 1);
export function importChoices(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'fahrplanning' || typeof d.choices !== 'object' || !d.choices) throw new Error('not a Fahrplanning backup');
  return Object.fromEntries(Object.entries(d.choices).filter(([, v]) => VERDICTS.includes(v)));
}

// The schedule is over a megabyte, so it goes in Cache Storage and can't crowd out choices.
const DATA = 'fahrplanning-data', ENTRY = 'saved-schedule';
export async function readSchedule() {
  try {
    const hit = await (await caches.open(DATA)).match(ENTRY);
    if (hit) return await hit.json();
  } catch {}
  try { return JSON.parse(localStorage.getItem('schedule')); } catch { return null; }
}
export async function writeSchedule(d) {
  try {
    await (await caches.open(DATA)).put(ENTRY, new Response(JSON.stringify(d)));
    localStorage.removeItem('schedule'); // first release kept it here
    return true;
  } catch { return false; }
}
