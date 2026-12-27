// Everything that survives between visits and app versions.
//
// COMPATIBILITY: people have real choices stored under these keys. Never rename a
// key or change the shape (choices: { eventGuid: 'yes' | 'prio' | 'maybe' | 'no' },
// tags: { eventGuid: ['fun' | 'later' | 'seat' | custom tag id] }) without
// migrating the old data here and adding a case to test/test.js.
export const KEYS = { choices: 'fahrplanning.choices', history: 'fahrplanning.history', settings: 'fahrplanning.settings', lists: 'fahrplanning.lists', tags: 'fahrplanning.tags' };
const LEGACY = { choices: 'choices', history: 'history' }; // first release, un-namespaced
const PRIORITIES = ['yes', 'prio', 'maybe', 'no'];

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

// Before tags existed, Pure fun and people's own lists were choices like Yes or Maybe.
// Those become a tag plus Maybe. If the list had been removed, the talk stays unsorted.
export function splitTags(oldChoices, oldTags, removed) {
  const choices = {}, tags = { ...oldTags };
  let changed = false;
  for (const [id, v] of Object.entries(oldChoices)) {
    if (PRIORITIES.includes(v)) { choices[id] = v; continue; }
    changed = true;
    if (!isTag(v)) continue;
    tags[id] = [...new Set([...(tags[id] || []), v])];
    if (!removed.includes(v)) choices[id] = 'maybe';
  }
  return { choices, tags, changed };
}
const isTag = v => typeof v === 'string' && /^(fun|later|seat|c[a-z0-9]+)$/.test(v);
export function cleanTags(d) {
  return Object.fromEntries(Object.entries(d && typeof d === 'object' ? d : {})
    .map(([id, v]) => [id, Array.isArray(v) ? v.filter(isTag) : []]).filter(([, v]) => v.length));
}
// These became standard tags. If someone had made their own, it turns into the standard one.
const STANDARD = { later: /^watch later$/i, seat: /^(💺 ?)?seat[ -]?warmer$/iu };
export function adoptStandardTags(lists, tags) {
  let changed = false;
  for (const [std, name] of Object.entries(STANDARD)) {
    const own = lists.custom.filter(l => name.test(l.name)).map(l => l.id);
    if (!own.length) continue;
    changed = true;
    const removed = lists.removed.filter(k => !own.includes(k));
    if (own.every(k => lists.removed.includes(k)) && !removed.includes(std)) removed.push(std);
    lists = { custom: lists.custom.filter(l => !own.includes(l.id)), removed };
    tags = Object.fromEntries(Object.entries(tags).map(([id, v]) => [id, [...new Set(v.map(k => own.includes(k) ? std : k))]]));
  }
  return { lists, tags, changed };
}
// Reads everything and upgrades it if needed. The old choices are kept once, just in case.
export function loadState() {
  const stored = cleanLists(load('lists', null));
  const old = load('choices', {});
  const s = splitTags(old, cleanTags(load('tags', {})), stored.removed);
  if (s.changed) {
    const copy = `${KEYS.choices}.before-tags`;
    try { if (!localStorage.getItem(copy)) localStorage.setItem(copy, JSON.stringify(old)); } catch {}
    if (save('tags', s.tags)) save('choices', s.choices); // this order, so a failure loses nothing
  }
  const { lists, tags, changed } = adoptStandardTags(stored, s.tags);
  if (changed && save('tags', tags)) save('lists', lists);
  const saved = load('history', []);
  const history = (Array.isArray(saved) ? saved : []).filter(Array.isArray).map(([id, v]) => [id, v && !PRIORITIES.includes(v) ? 'maybe' : v]);
  return { lists, choices: s.choices, tags, history };
}

// People's own tags, plus the ids of tags they took out ("lists" is the name
// from before tags). Removing never deletes: the talks keep it, so it can be brought back.
export function cleanLists(d) {
  const custom = (Array.isArray(d?.custom) ? d.custom : [])
    .filter(l => /^c[a-z0-9]+$/.test(l?.id) && typeof l.name === 'string' && l.name.trim() && /^#[0-9a-f]{6}$/i.test(l.color))
    .map(l => ({ id: l.id, name: l.name.trim().slice(0, 20), color: l.color }));
  return { custom, removed: (Array.isArray(d?.removed) ? d.removed : []).filter(x => typeof x === 'string') };
}

export const exportChoices = (choices, tags, lists) => JSON.stringify({ app: 'fahrplanning', format: 3, choices, tags, lists }, null, 1);
export function importChoices(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'fahrplanning' || typeof d.choices !== 'object' || !d.choices) throw new Error('not a Fahrplanning backup');
  const lists = cleanLists(d.lists); // absent in format 1
  const { choices, tags } = splitTags(d.choices, cleanTags(d.tags), lists.removed); // formats 1 and 2 have no tags
  return { lists, choices, tags };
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
