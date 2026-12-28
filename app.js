import { parse, fetchSchedule, group, isTech, calendarFile } from './schedule.js';
import { load, save, loadState, readSchedule, writeSchedule, KEYS, exportChoices, importChoices, adoptStandardTags } from './store.js';

const $ = id => document.getElementById(id);
// A talk has one priority and any number of tags. Highest priority first. Keys are what's
// stored in browsers: 'yes' means "Highest pri" and 'prio' means "Yes". Rename labels
// freely, never the keys.
const PRIORITIES = {
  yes: ['Highest pri', 'var(--hot)'], prio: ['Yes', 'var(--go)'],
  maybe: ['Maybe', 'var(--maybe)'], no: ['No', 'var(--no)'],
};
const COLORS = ['#5fd6e0', '#ff8fcf', '#b5d44a', '#d9a066', '#f0a3a3', '#e6e08a'];
const MAX_TAGS = 8;
let { lists, choices, tags, history } = loadState();
// lists: { custom: [{ id, name, color }], removed: [id] }, choices: talk id -> priority,
// tags: talk id -> [tag id], history: [talk id, previous priority]
let TAGS; // tags in use: id -> [name, color]
const allTags = () => ({ fun: ['💃 Pure fun', 'var(--fun)'], later: ['Watch later', '#8fb0ff'], seat: ['💺 Seat warmer', '#86d9c4'], ...Object.fromEntries(lists.custom.map(l => [l.id, [l.name, l.color]])) });
const useLists = () => { TAGS = Object.fromEntries(Object.entries(allTags()).filter(([k]) => !lists.removed.includes(k))); };
useLists();

let data = await readSchedule();
let settings = { hideGerman: true, ...load('settings', {}) };
let hidden = new Set(['no']); // priorities switched off in the plan
let onlyTags = new Set(); // if any, the plan shows only talks with one of these
let showPast = false; // talks that are over are left out of the plan
let view = 'sort';

const REC = { yes: 'Recorded', no: 'Not recorded', unknown: 'Recording unknown' };
const rec = t => REC[t.rec] ? t.rec : 'unknown'; // schedules saved by older versions lack it
const recLabel = t => el('span', { className: `rec ${rec(t)}`, textContent: REC[rec(t)] });

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
}
const GROUPS = { main: 'Main talks', tech: 'Tech & privacy (beta)', workshop: 'Workshops & community', music: 'Music & shows' };
const inTrack = (t, v) => !v || (v === 'tech' ? group(t) === 'workshop' && isTech(t) : GROUPS[v] ? group(t) === v : t.track === v.slice(2));
const filtered = () => (data?.talks || []).filter(t =>
  (!$('day').value || t.date === $('day').value) && inTrack(t, $('track').value) &&
  (!$('rec').value || rec(t) === $('rec').value));
// German only (or Swiss German); bilingual and unlabelled events stay.
const isGerman = t => { const l = t.lang.toLowerCase().split(/[^a-z]+/).filter(Boolean); return l.length > 0 && l.every(x => ['de', 'gsw'].includes(x)); };
// Applies to sorting only, so German talks already picked stay in the plan.
const kind = t => PRIORITIES[choices[t.id]] ? choices[t.id] : null;
const isOver = t => t.ts + t.mins * 6e4 <= Date.now(); // a running talk isn't over
const queue = () => filtered().filter(t => !kind(t) && !(settings.hideGerman && isGerman(t)) && !isOver(t));
const DATE = { weekday: 'short', day: 'numeric', month: 'short' };
const dayName = t => `Day ${t.day}, ${new Date(t.date + 'T12:00').toLocaleDateString('en-GB', DATE)}`;
// A Congress day runs past midnight, so an event at 00:30 on Day 1 is on the next date.
const realDate = t => new Date(t.ts).toLocaleDateString('en-GB', { ...DATE, timeZone: 'Europe/Berlin' });
const isLate = t => !dayName(t).endsWith(realDate(t));
const when = t => isLate(t) ? `Day ${t.day}, night to ${realDate(t)}, ${t.start}` : `${dayName(t)}, ${t.start}`;
const say = m => { $('status').textContent = m; };

function choose(id, kind) {
  history.push([id, choices[id] || null]);
  history = history.slice(-300);
  if (kind) choices[id] = kind; else delete choices[id];
  if (!save('choices', choices)) alert('Browser storage is unavailable. Your choices will be lost when you close this page.');
  save('history', history);
}

const tagsOf = t => Object.keys(TAGS).filter(k => tags[t.id]?.includes(k));
function toggleTag(t, k) {
  const old = tags[t.id] || [];
  const now = old.includes(k) ? old.filter(x => x !== k) : [...old, k];
  if (now.length) tags[t.id] = now; else delete tags[t.id];
  if (!save('tags', tags)) alert('Browser storage is unavailable. Your tags will be lost when you close this page.');
}

function body(t) {
  return [
    t.subtitle && el('p', { className: 'sub', textContent: t.subtitle }),
    t.people && el('p', { textContent: t.people }),
    el('p', { className: 'meta', textContent: [t.track, t.type, t.lang, `${t.mins} min`].filter(Boolean).join(' · ') }),
    t.abstract && el('p', { className: 'text', textContent: t.abstract }),
    t.description && el('p', { className: 'text', textContent: t.description }),
    t.url && el('p', {}, el('a', { href: t.url, target: '_blank', rel: 'noopener', textContent: 'Open in Fahrplan' })),
  ];
}

// preventDefault: in the plan it sits in a row that would otherwise open or close.
const roomButton = t => el('button', { className: 'room', textContent: t.room, ariaLabel: `${t.room}: see what else is in this room`, onclick: e => { e.preventDefault(); openRoom(t); } });
const where = t => [
  el('div', { className: 'when', textContent: when(t) }),
  roomButton(t), recLabel(t),
];
// One button per priority, with the talk's current one highlighted.
function listButtons(t, after) {
  return Object.entries(PRIORITIES).map(([n, [name, color]]) => {
    const b = el('button', { textContent: name, onclick: () => { choose(t.id, n); after(); } });
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', n === kind(t));
    return b;
  });
}

// One on/off button per tag.
function tagButtons(t, after) {
  return Object.entries(TAGS).map(([k, [name, color]]) => {
    const b = el('button', { className: 'tag', textContent: name, disabled: !t, onclick: () => { toggleTag(t, k); after(); } });
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', !!t && tagsOf(t).includes(k));
    b.dataset.tag = k;
    return b;
  });
}

/* ---------- sharing one event ---------- */
const shareButton = t => el('button', { className: 'share', textContent: 'Share', onclick: () => openShare(t) });
const calendarButton = (t, short) => el('button', { textContent: short ? 'Calendar' : 'Add to calendar', ariaLabel: 'Add to calendar', onclick: () => download(new File([calendarFile(t)],
  `${t.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'event'}.ics`, { type: 'text/calendar' })) });
function download(file) {
  const a = el('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const eventLink = t => new URL('./', location.href).href.split(/[?#]/)[0] + '#event=' + encodeURIComponent(t.id);

function openShare(t) {
  const url = eventLink(t), message = `${t.title}\n${when(t)}, ${t.room}\n${url}`, note = el('p', { className: 'meta', role: 'status' });
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); note.textContent = 'Copied with title, time and room.'; }
    catch { note.replaceChildren('Copy this link: ', el('span', { className: 'link', textContent: url })); }
  };
  // Only the event goes into the link, never your lists or choices.
  const send = async () => {
    // The link is part of the text: given separately, many iPhone apps keep only the link.
    try { await navigator.share({ title: t.title, text: message }); }
    catch (e) { if (e.name !== 'AbortError') copy(); }
  };
  const code = el('div', { className: 'qr', role: 'img', ariaLabel: `QR code for ${t.title}` });
  // Loaded on demand: right after an update from an older version this file may not be
  // saved yet, and the app itself has to start offline regardless.
  import('./qr.js').then(m => code.append(m.qrSvg(url)), () => { code.remove(); note.textContent = 'The QR code needs a connection this once. The link works.'; });
  $('dialog').replaceChildren(
    el('h2', { textContent: t.title }), el('p', { className: 'meta', textContent: `${when(t)}, ${t.room}` }),
    code,
    el('div', { className: 'row' }, navigator.share && el('button', { className: 'main', textContent: 'Share link', onclick: send }),
      el('button', { textContent: 'Copy link', onclick: copy }), closeButton()), note);
  openDialog();
}
function openDialog() {
  if (!$('dialog').open) $('dialog').showModal();
  $('dialog').focus(); // not the first button, which would look preselected
}
const closeButton = () => el('button', { textContent: 'Close', onclick: () => $('dialog').close() });

// Opened from a shared link or QR code.
let wanted = null;
function readLink() {
  const m = location.hash.match(/^#event=(.+)$/);
  if (!m) return;
  try { wanted = decodeURIComponent(m[1]); } catch { wanted = m[1]; }
  window.history.replaceState(null, '', location.pathname + location.search);
  openWanted();
}
function openWanted(final) {
  if (!wanted) return;
  const t = data?.talks.find(t => t.id === wanted);
  if (!t && !final) return; // may still arrive with the refresh
  wanted = null;
  if (t) showEvent(t);
  else {
    $('dialog').replaceChildren(el('h2', { textContent: 'Event not found' }),
      el('p', { textContent: 'It may have been removed from the Fahrplan, or you are offline and your saved copy is older.' }),
      el('div', { className: 'row' }, closeButton()));
    openDialog();
  }
}
function showEvent(t) {
  const x = closeButton();
  x.className = 'share';
  $('dialog').replaceChildren(x, ...where(t), el('h2', { textContent: t.title }),
    el('div', { className: 'set' }, ...listButtons(t, () => { draw(); showEvent(t); })),
    el('div', { className: 'set' }, ...tagButtons(t, () => { draw(); showEvent(t); }), calendarButton(t)),
    ...body(t).filter(Boolean));
  openDialog();
}

/* ---------- one room's day, to find a talk to sit through for a seat ---------- */
const overlaps = (a, b) => a !== b && a.ts < b.ts + b.mins * 6e4 && b.ts < a.ts + a.mins * 6e4;
const firmTalks = () => (data?.talks || []).filter(t => ['yes', 'prio'].includes(kind(t)));
const inRoom = t => data.talks.filter(o => o.room === t.room && o.date === t.date);
// The last talk that is over when this one starts.
const talkBefore = t => inRoom(t).filter(o => o !== t && o.ts + o.mins * 6e4 <= t.ts).sort((a, b) => a.ts + a.mins * 6e4 - b.ts - b.mins * 6e4).pop();
// The talk a seat warmer is for: the next Yes or Highest pri in that room.
const seatFor = t => tagsOf(t).includes('seat') && firmTalks().filter(o => o !== t && o.room === t.room && o.date === t.date && o.ts >= t.ts + t.mins * 6e4).sort((a, b) => a.ts - b.ts)[0];

function warmSeat(t) {
  if (lists.removed.includes('seat')) { lists.removed = lists.removed.filter(k => k !== 'seat'); save('lists', lists); useLists(); }
  if (!tagsOf(t).includes('seat')) toggleTag(t, 'seat');
  if (!['yes', 'prio'].includes(kind(t))) choose(t.id, 'prio');
}
function openRoom(t) {
  const x = closeButton(), before = talkBefore(t), about = o => [o.start, `${o.mins} min`, o.lang, kind(o) && PRIORITIES[kind(o)][0]].filter(Boolean).join(' · ');
  x.className = 'share';
  const row = o => {
    const b = el('button', { className: o === t ? 'here' : '', onclick: () => showEvent(o) },
      el('b', { textContent: o.start }), el('span', {}, el('strong', { textContent: o.title }),
        el('span', { className: 'meta', textContent: about(o).replace(`${o.start} · `, '') })));
    b.style.setProperty('--c', kind(o) ? PRIORITIES[kind(o)][1] : 'transparent');
    return b;
  };
  const warm = [];
  if (before) {
    const gap = Math.round((t.ts - before.ts) / 6e4) - before.mins, done = tagsOf(before).includes('seat') && ['yes', 'prio'].includes(kind(before));
    const clash = firmTalks().filter(o => overlaps(o, before));
    warm.push(el('strong', { textContent: before.title }),
      el('p', { className: 'meta', textContent: `${about(before)} · ends ${gap} min before` }),
      clash.length && el('p', { className: 'clash', textContent: `Overlaps ${clash.map(o => o.title).join(', ')}` }),
      before.ts + before.mins * 6e4 < Date.now() ? el('p', { className: 'meta', textContent: 'Already over.' })
        : el('button', { className: 'main', disabled: done, textContent: done ? '💺 Added as seat warmer' : '💺 Add as seat warmer', onclick: () => { warmSeat(before); draw(); openRoom(t); } }));
  } else warm.push(el('p', { className: 'meta', textContent: 'Nothing. It is the first one in this room that day.' }));
  $('dialog').replaceChildren(x, el('h2', { textContent: t.room }), el('div', { className: 'meta', textContent: dayName(t) }),
    el('h3', { textContent: 'Talk before this one' }), el('div', { className: 'warm' }, ...warm),
    el('h3', { textContent: 'All day in this room' }), el('div', { className: 'day' }, ...inRoom(t).map(row)));
  openDialog();
  $('dialog').scrollTop = 0;
}

/* ---------- sorting ---------- */
function card(t, next) {
  const c = el('article', { className: 'card' + (next ? ' next' : ''), inert: !!next },
    el('div', { className: 'scroll', tabIndex: 0 },
      el('div', { className: 'corner' }, shareButton(t), calendarButton(t, true)), ...where(t),
      el('h1', { textContent: t.title }), ...body(t)),
    el('div', { className: 'stamp maybe', textContent: 'MAYBE' }),
    el('div', { className: 'stamp no', textContent: 'NO' }));
  c.dataset.id = t.id;
  if (!next) swipe(c);
  return c;
}

function drawDeck() {
  const q = queue(), deck = $('deck');
  deck.replaceChildren();
  if (q.length) deck.append(...(q[1] ? [card(q[1], true)] : []), card(q[0]));
  else deck.append(el('div', { className: 'empty' },
    el('div', { textContent: !data ? 'No Fahrplan loaded.' : filtered().length ? 'Everything here is sorted.' : 'No talks match these filters.' }),
    el('button', { textContent: data ? 'See your plan' : 'Load a Fahrplan', onclick: () => show('plan') })));
  drawButtons(q[0]);
  $('undo').disabled = !history.length;
  $('left').textContent = data ? `${q.length} left` : '';
}

function drawButtons(t) {
  $('no').disabled = $('maybe').disabled = !t;
  $('lists').replaceChildren(...['prio', 'yes'].map(k => {
    const b = el('button', { id: k, disabled: !t, textContent: PRIORITIES[k][0], onclick: () => decide(k) });
    b.style.background = PRIORITIES[k][1];
    return b;
  }));
  // Tags don't move on to the next talk, so several can be set before choosing a priority.
  const x = $('tags').scrollLeft;
  $('tags').replaceChildren(...tagButtons(t, () => drawButtons(t)));
  $('tags').scrollLeft = x;
}

function decide(kind) {
  const c = document.querySelector('.card:not(.next):not(.fly)');
  if (!c) return;
  choose(c.dataset.id, kind);
  const move = { no: 'translateX(-130%) rotate(-12deg)', maybe: 'translateX(130%) rotate(12deg)' }[kind] || 'translateY(-120%)';
  drawDeck();
  // Animate the outgoing card above the already-live next one, so fast sorting never waits.
  c.classList.remove('back');
  $('deck').append(c);
  c.inert = true;
  c.getBoundingClientRect();
  c.classList.add('fly');
  c.style.transform = move;
  c.style.opacity = 0;
  setTimeout(() => c.remove(), 230);
}

function swipe(c) {
  let x0 = null, dx = 0, t0 = 0;
  const [m, n] = c.querySelectorAll('.stamp');
  const paint = () => {
    c.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 30}deg)` : '';
    m.style.opacity = Math.min(1, Math.max(0, dx / 90));
    n.style.opacity = Math.min(1, Math.max(0, -dx / 90));
  };
  c.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button || e.target.closest('a, button')) return;
    x0 = e.clientX; dx = 0; t0 = e.timeStamp;
    c.classList.remove('back');
  });
  c.addEventListener('pointermove', e => {
    if (x0 === null || !e.isPrimary) return;
    const d = e.clientX - x0;
    if (!dx && Math.abs(d) < 8) return;
    if (!dx) c.setPointerCapture(e.pointerId);
    dx = d; paint();
  });
  const end = e => {
    if (x0 === null || !e.isPrimary) return;
    x0 = null;
    const fast = Math.abs(dx) > 40 && Math.abs(dx) / (e.timeStamp - t0) > 0.5;
    if (e.type === 'pointerup' && (Math.abs(dx) > 100 || fast)) return decide(dx > 0 ? 'maybe' : 'no');
    dx = 0; c.classList.add('back'); paint();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

function undo() {
  const h = history.pop();
  if (!h) return;
  const [id, prev] = h;
  if (prev) choices[id] = prev; else delete choices[id];
  save('choices', choices); save('history', history);
  // Make sure the restored talk is visible even if filters changed since.
  const t = data?.talks.find(t => t.id === id);
  if (t && isGerman(t) && !kind(t)) setGerman(false);
  if (t && !filtered().includes(t)) $('day').value = $('track').value = $('rec').value = '';
  drawDeck();
}

function setGerman(hide) {
  settings.hideGerman = hide;
  save('settings', settings);
  $('german').setAttribute('aria-pressed', hide);
}

/* ---------- plan ---------- */
const CHANGE_MINS = 15; // less than this between rooms gets a warning
const STAY_MINS = 22; // less than this in the same room gets "Stay in room"

let progress = ''; // how many picks had started and ended when the plan was last drawn
const getProgress = () => { const p = (data?.talks || []).filter(kind); return `${p.filter(t => t.ts <= Date.now()).length} ${p.filter(isOver).length}`; };
const berlin = o => new Date(Date.now()).toLocaleString('sv-SE', { ...o, timeZone: 'Europe/Berlin' });
const clock = () => berlin({ hour: '2-digit', minute: '2-digit' });
const nowLine = () => el('div', { id: 'now', role: 'note', ariaLabel: 'Current time' }, el('b', { textContent: clock() }));
function drawPlan() {
  progress = getProgress();
  const inPlan = filtered(), all = inPlan.filter(t => showPast || !isOver(t));
  $('left').textContent = data ? `${queue().length} left` : '';
  const tagged = t => !onlyTags.size || tagsOf(t).some(k => onlyTags.has(k));
  $('chips').replaceChildren(...Object.entries(PRIORITIES).map(([k, [name, color]]) => {
    const b = el('button', { textContent: `${name} ${all.filter(t => kind(t) === k).length}`, onclick: () => {
      hidden.has(k) ? hidden.delete(k) : hidden.add(k); drawPlan();
    } });
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', !hidden.has(k));
    return b;
  }));
  const sorted = all.filter(t => kind(t) && !hidden.has(kind(t)));
  const scrolled = $('tag-chips').scrollLeft;
  $('tag-chips').replaceChildren(...Object.entries(TAGS).map(([k, [name, color]]) => {
    const b = el('button', { className: 'tag', textContent: `${name} ${sorted.filter(t => tagsOf(t).includes(k)).length}`, onclick: () => {
      onlyTags.has(k) ? onlyTags.delete(k) : onlyTags.add(k); drawPlan();
    } });
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', onlyTags.has(k));
    return b;
  }));
  $('tag-chips').append(cog());
  $('tag-chips').scrollLeft = scrolled;
  const open = [...document.querySelectorAll('#list details[open]')].map(d => d.dataset.id);
  const firm = firmTalks();
  const out = [];
  const past = inPlan.filter(t => isOver(t) && kind(t) && !hidden.has(kind(t)) && tagged(t)).length;
  if (past) out.push(el('button', { id: 'past', textContent: `${showPast ? 'Hide' : 'Show'} ${past} past ${past === 1 ? 'talk' : 'talks'}`, onclick: () => { showPast = !showPast; drawPlan(); } }));
  // With past talks shown, a line marks now: after everything that has started.
  let date, line = showPast && past > 0, running = false;
  const today = berlin({ dateStyle: 'short' });
  for (const t of all) {
    const k = kind(t);
    if (!k || hidden.has(k) || !tagged(t)) continue;
    const here = line && t.ts > Date.now(), newDay = t.date !== date;
    if (here) line = false;
    if (here && !(newDay && t.date <= today)) out.push(nowLine());
    if (newDay) { date = t.date; out.push(el('h2', { textContent: dayName(t) })); }
    if (here && newDay && t.date <= today) out.push(nowLine()); // that day has begun
    running ||= !isOver(t);
    const rivals = k === 'no' ? [] : firm;
    const clash = rivals.filter(o => overlaps(o, t) && (isOver(t) || !isOver(o)));
    // Highest pri and Yes talks starting soon after this one ends.
    const gap = o => Math.round((o.ts - t.ts) / 6e4) - t.mins;
    const next = firm.includes(t) ? firm.filter(o => o !== t && gap(o) >= 0 && gap(o) < (o.room === t.room ? STAY_MINS : CHANGE_MINS)) : [];
    const seat = seatFor(t);
    // A maybe that collides with something better is greyed out, not hidden.
    const d = el('details', { className: k === 'maybe' && clash.length ? 'beaten' : '', open: open.includes(t.id) },
      el('summary', {}, el('i'), el('b', { textContent: t.start }),
        el('span', {}, el('strong', { textContent: t.title }),
          el('div', { className: 'meta' }, isLate(t) && `Night to ${realDate(t)} · `, roomButton(t), ` · ${t.mins} min · ${PRIORITIES[k][0]}`), recLabel(t),
          ...tagsOf(t).map(n => { const s = el('span', { className: `rec label ${n === 'fun' ? 'fun' : ''}`, textContent: TAGS[n][0] }); s.style.setProperty('--c', TAGS[n][1]); return s; }),
          clash.length && el('span', { className: 'clash', textContent: `Overlaps ${clash.map(o => o.title).join(', ')}` }),
          seat && el('span', { className: 'seat', textContent: `Stay seated for ${seat.title}, ${seat.start}` }),
          ...next.filter(o => o !== seat).map(o => o.room === t.room
            ? el('span', { className: 'rec stay', textContent: 'Stay in room' })
            : el('span', { className: 'tight', textContent: `⚠ Only ${gap(o)} min to get to ${o.room} for ${o.title}` })))),
      ...body(t),
      el('div', { className: 'set' }, ...tagButtons(t, drawPlan)),
      el('div', { className: 'set' }, ...listButtons(t, drawPlan),
        el('button', { textContent: 'Room schedule', onclick: () => openRoom(t) }),
        el('button', { textContent: 'Sort again', onclick: () => { choose(t.id, null); drawPlan(); } }), calendarButton(t), shareButton(t)));
    d.style.setProperty('--c', PRIORITIES[k][1]);
    d.dataset.id = t.id;
    out.push(d);
  }
  if (line && running) out.push(nowLine()); // nothing left to start
  if (!date) out.push(el('p', { className: 'meta', textContent: data ? past ? 'Everything here is over.' : onlyTags.size ? 'No talks with this tag in the lists shown.' : 'Nothing here yet. Sort some talks first.' : 'Load a Fahrplan below.' }));
  $('list').replaceChildren(...out);
}

// Drop talks from the plan as they end and move the line for now, but not while someone is reading one.
const keepUp = () => {
  if (view !== 'plan' || document.hidden) return;
  if (getProgress() !== progress && !document.querySelector('#list details[open]')) drawPlan();
  else if ($('now')) $('now').firstChild.textContent = clock();
};
setInterval(keepUp, 30000);
document.addEventListener('visibilitychange', keepUp);

/* ---------- editing tags ---------- */
// Drawn, because the ⚙ character differs a lot between phones.
const COG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M10 2h4l.5 2.6 1.7.7 2.2-1.5 2.8 2.8-1.5 2.2.7 1.7L23 11v3l-2.6.5-.7 1.7 1.5 2.2-2.8 2.8-2.2-1.5-1.7.7L14 23h-4l-.5-2.6-1.7-.7-2.2 1.5-2.8-2.8 1.5-2.2-.7-1.7L1 14v-3l2.6-.5.7-1.7-1.5-2.2 2.8-2.8 2.2 1.5 1.7-.7zM12 8.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>`;
const cog = () => el('button', { className: 'cog', innerHTML: COG, ariaLabel: 'Settings', title: 'Settings', onclick: openSettings });
function openSettings() { drawEditor(); $('editor').showModal(); $('editor').focus(); }
const listSay = m => { $('list-status').textContent = m; };
function saveLists(message) {
  useLists();
  const ok = save('lists', lists);
  draw();
  drawEditor();
  listSay(ok ? message : 'Browser storage is unavailable, so this change will be lost.');
}
function removeTag(k) {
  const [name] = TAGS[k], n = Object.values(tags).filter(v => v.includes(k)).length;
  if (n && !confirm(`Remove "${name}" from ${n} ${n === 1 ? 'talk' : 'talks'}? Bring the tag back any time to get it back on them.`)) return;
  lists.removed.push(k);
  onlyTags.delete(k);
  saveLists(`Removed ${name}.`);
}
const full = () => Object.keys(TAGS).length >= MAX_TAGS && (listSay(`${MAX_TAGS} tags is the maximum. Remove one first.`), true);
function bringBack(k) {
  if (full()) return;
  lists.removed = lists.removed.filter(x => x !== k);
  saveLists(`${allTags()[k][0]} is back.`);
}
function addTag(name) {
  name = name.trim();
  if (!name) return listSay('Type a name first.');
  const plain = n => n.replace(/💃|💺/gu, '').trim().toLowerCase();
  const same = Object.entries({ ...PRIORITIES, ...allTags() }).find(([, [n]]) => plain(n) === plain(name));
  if (same) return PRIORITIES[same[0]] || TAGS[same[0]] ? listSay(`${same[1][0]} already exists.`) : bringBack(same[0]);
  if (full()) return;
  const used = lists.custom.map(l => l.color);
  const color = COLORS.find(c => !used.includes(c)) || COLORS[used.length % COLORS.length];
  lists.custom.push({ id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, color });
  $('new-list').value = '';
  saveLists(`Added ${name}.`);
}
function drawEditor() {
  listSay('');
  $('tag-rows').replaceChildren(...Object.entries(allTags()).map(([k, [name, color]]) => {
    const on = !!TAGS[k];
    const row = el('li', { className: on ? '' : 'off' }, el('i'), el('span', { textContent: name }),
      el('button', { textContent: on ? 'Remove' : 'Bring back', ariaLabel: `${on ? 'Remove' : 'Bring back'} ${name}`, onclick: () => on ? removeTag(k) : bringBack(k) }));
    row.style.setProperty('--c', color);
    return row;
  }));
}

/* ---------- shell ---------- */
function draw() { if (view === 'sort') drawDeck(); else if (view === 'plan') drawPlan(); }
function show(v) {
  view = v;
  document.body.dataset.view = v;
  for (const n of ['sort', 'plan', 'readme']) { $(n).hidden = n !== v; $('tab-' + n).setAttribute('aria-pressed', n === v); }
  draw();
}
function fill(sel, all, opts) {
  const old = sel.value;
  sel.replaceChildren(new Option(all, ''), ...opts.map(([v, l]) => new Option(l, v)));
  sel.value = opts.some(o => o[0] === old) ? old : '';
}
function filters() {
  const ts = data?.talks || [];
  fill($('day'), 'All days', [...new Map(ts.map(t => [t.date, dayName(t)]))]);
  const tracks = [...new Set(ts.map(t => t.track).filter(Boolean))].sort();
  const first = !$('track').dataset.ready;
  fill($('track'), 'Everything', tracks.length ? [...Object.entries(GROUPS), ...tracks.map(t => ['t:' + t, t])] : []);
  if (first && tracks.length) { $('track').value = 'main'; $('track').dataset.ready = 1; }
}
async function use(d) {
  // Redraw only on real changes, so a background refresh doesn't interrupt a swipe.
  const same = JSON.stringify(d.talks) === JSON.stringify(data?.talks);
  data = d;
  const stored = await writeSchedule(d);
  if (!same) { filters(); draw(); }
  say(`${d.title}: ${d.talks.length} events, updated ${new Date().toLocaleTimeString('en-GB', { timeStyle: 'short' })}.${stored ? '' : ' Could not save it for offline use.'}`);
}
async function refresh() {
  say('Loading…');
  try { await use(await fetchSchedule()); }
  catch (e) {
    say(`Could not load the Fahrplan (${e.message}).${data ? ' Using the saved copy.' : ' Try again, or load a schedule.json file.'}`);
  }
}

$('tab-sort').onclick = () => show('sort');
$('tab-plan').onclick = () => show('plan');
$('tab-readme').onclick = () => show('readme');
$('day').onchange = $('track').onchange = $('rec').onchange = draw;
for (const k of ['maybe', 'no']) $(k).onclick = () => decide(k);
$('add').onsubmit = e => { e.preventDefault(); addTag($('new-list').value); };
$('undo').onclick = undo;
$('tagbar').append(cog());
$('close-editor').onclick = () => $('editor').close();
for (const d of [$('dialog'), $('editor')]) d.onclick = e => { // a tap on the backdrop closes it
  const r = d.getBoundingClientRect();
  if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
};
$('german').onclick = () => { setGerman(!settings.hideGerman); draw(); };
$('reload').onclick = refresh;
$('file').onchange = async e => {
  const f = e.target.files[0];
  if (f) try { await use(parse(JSON.parse(await f.text()))); } catch (err) { say(`Could not read that file (${err.message}).`); }
  e.target.value = '';
};
$('reset').onclick = () => {
  if (!confirm(`Clear all ${Object.keys(choices).length} choices and all tags on talks? Save a backup first if you might want them back.`)) return;
  choices = {}; tags = {}; history = []; save('choices', choices); save('tags', tags); save('history', history); draw();
};
$('backup').onclick = async () => {
  const file = new File([exportChoices(choices, tags, lists)], `fahrplanning-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  // Phones: the share sheet works from an installed app, where downloads often don't.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  download(file);
};
$('restore').onchange = async e => {
  const f = e.target.files[0];
  if (f) try {
    const got = importChoices(await f.text());
    choices = { ...choices, ...got.choices }; tags = { ...tags, ...got.tags }; history = [];
    const mine = lists.custom.map(l => l.id), used = [...Object.values(got.choices), ...Object.values(got.tags).flat()];
    lists.custom.push(...got.lists.custom.filter(l => !mine.includes(l.id)));
    // Keep a list removed only if nothing restored needs it.
    lists.removed = [...new Set([...lists.removed, ...got.lists.removed])].filter(k => !used.includes(k) || got.lists.removed.includes(k));
    ({ lists, tags } = adoptStandardTags(lists, tags));
    useLists();
    const ok = save('lists', lists) && save('tags', tags) && save('choices', choices); save('history', history);
    draw();
    say(ok ? `Restored ${Object.keys(got.choices).length} choices.` : 'Could not save the restored choices.');
  } catch (err) { say(`Could not restore that file (${err.message}).`); }
  e.target.value = '';
};
// Another tab changed something: pick it up instead of overwriting it later.
addEventListener('storage', e => {
  if (![KEYS.choices, KEYS.history, KEYS.lists, KEYS.tags].includes(e.key)) return;
  ({ lists, choices, tags, history } = loadState()); useLists(); draw();
});
document.addEventListener('keydown', e => {
  if (view !== 'sort' || document.querySelector('dialog[open]') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('select')) return;
  const k = { ArrowLeft: 'no', ArrowRight: 'maybe', y: 'prio', h: 'yes' }[e.key];
  if (PRIORITIES[k]) { e.preventDefault(); decide(k); } else if (e.key === 'u') undo();
  else if (e.key === 'f') document.querySelector('#tags [data-tag=fun]')?.click();
});

setGerman(settings.hideGerman); filters(); show('sort');
addEventListener('hashchange', () => {
  readLink();
  if (wanted) refresh().then(() => openWanted(true)); // may be newer than what's loaded
});
readLink();
refresh().then(() => openWanted(true));

navigator.storage?.persist?.().catch(() => {});
const offline = m => { $('offline').textContent = m; };
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'updated') $('update').hidden = false; });
  $('update').onclick = () => location.reload();
  try {
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const reg = await navigator.serviceWorker.ready;
    offline('App is saved for offline use.');
    reg.active.postMessage('update');
  } catch { offline('Offline mode could not be set up in this browser.'); }
} else offline('Offline mode needs HTTPS and a browser with service workers.');
