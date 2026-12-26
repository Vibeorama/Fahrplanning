import { parse, fetchSchedule } from './schedule.js';
import { load, save, readSchedule, writeSchedule, KEYS, exportChoices, importChoices } from './store.js';

const $ = id => document.getElementById(id);
// Highest priority first. Keys are what's stored in browsers: 'yes' means
// "Highest pri" and 'prio' means "Yes". Rename labels freely, never the keys.
const KINDS = {
  yes: ['Highest pri', 'var(--yes)'], prio: ['Yes', 'var(--prio)'],
  fun: ['Pure fun', 'var(--fun)'],
  maybe: ['Maybe', 'var(--maybe)'], no: ['No', 'var(--no)'],
};

let data = await readSchedule();
let choices = load('choices', {});   // talk id -> key of KINDS
let history = load('history', []);   // [id, previous choice]
let settings = { hideGerman: true, ...load('settings', {}) };
let shown = new Set(['yes', 'prio', 'fun', 'maybe']);
let view = 'sort';

const REC = { yes: 'Recorded', no: 'Not recorded', unknown: 'Recording unknown' };
const rec = t => REC[t.rec] ? t.rec : 'unknown'; // schedules saved by older versions lack it
const recLabel = t => el('span', { className: `rec ${rec(t)}`, textContent: REC[rec(t)] });

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(Boolean));
  return n;
}
// Only the curated main programme has tracks; workshops and assembly events have none.
const inTrack = (t, v) => !v || (v === 'main' ? !!t.track : v === 'other' ? !t.track : t.track === v.slice(2));
const filtered = () => (data?.talks || []).filter(t =>
  (!$('day').value || t.date === $('day').value) && inTrack(t, $('track').value) &&
  (!$('rec').value || rec(t) === $('rec').value));
// German only (or Swiss German); bilingual and unlabelled events stay.
const isGerman = t => { const l = t.lang.toLowerCase().split(/[^a-z]+/).filter(Boolean); return l.length > 0 && l.every(x => ['de', 'gsw'].includes(x)); };
// Applies to sorting only, so German talks already picked stay in the plan.
const queue = () => filtered().filter(t => !choices[t.id] && !(settings.hideGerman && isGerman(t)) && t.ts + t.mins * 6e4 > Date.now());
const dayName = t => `Day ${t.day}, ${new Date(t.date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`;
const say = m => { $('status').textContent = m; };

function choose(id, kind) {
  history.push([id, choices[id] || null]);
  history = history.slice(-300);
  if (kind) choices[id] = kind; else delete choices[id];
  if (!save('choices', choices)) alert('Browser storage is unavailable. Your choices will be lost when you close this page.');
  save('history', history);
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

/* ---------- sorting ---------- */
function card(t, next) {
  const c = el('article', { className: 'card' + (next ? ' next' : ''), inert: !!next },
    el('div', { className: 'scroll', tabIndex: 0 },
      el('div', { className: 'when', textContent: `${dayName(t)}, ${t.start}` }),
      el('div', { className: 'meta', textContent: t.room }), recLabel(t),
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
  for (const k in KINDS) $(k).disabled = !q.length;
  $('undo').disabled = !history.length;
  $('left').textContent = data ? `${q.length} left` : '';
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
    if (!e.isPrimary || e.button || e.target.closest('a')) return;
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
  if (t && isGerman(t) && !choices[id]) setGerman(false);
  if (t && !filtered().includes(t)) $('day').value = $('track').value = $('rec').value = '';
  drawDeck();
}

function setGerman(hide) {
  settings.hideGerman = hide;
  save('settings', settings);
  $('german').setAttribute('aria-pressed', hide);
}

/* ---------- plan ---------- */
function drawPlan() {
  const all = filtered();
  $('left').textContent = data ? `${queue().length} left` : '';
  $('chips').replaceChildren(...Object.entries(KINDS).map(([k, [name, color]]) => {
    const b = el('button', { textContent: `${name} ${all.filter(t => choices[t.id] === k).length}`, onclick: () => {
      shown.has(k) ? shown.delete(k) : shown.add(k); drawPlan();
    } });
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', shown.has(k));
    return b;
  }));
  const firm = (data?.talks || []).filter(t => ['prio', 'yes'].includes(choices[t.id]));
  const out = [];
  let date;
  for (const t of all) {
    const k = choices[t.id];
    if (!shown.has(k)) continue;
    if (t.date !== date) { date = t.date; out.push(el('h2', { textContent: dayName(t) })); }
    const clash = firm.includes(t) ? firm.filter(o => o !== t && o.ts < t.ts + t.mins * 6e4 && t.ts < o.ts + o.mins * 6e4) : [];
    const d = el('details', {},
      el('summary', {}, el('i'), el('b', { textContent: t.start }),
        el('span', {}, el('strong', { textContent: t.title }),
          el('div', { className: 'meta', textContent: `${t.room} · ${t.mins} min · ${KINDS[k][0]}` }), recLabel(t),
          clash.length && el('span', { className: 'clash', textContent: `Overlaps ${clash.map(o => o.title).join(', ')}` }))),
      ...body(t),
      el('div', { className: 'set' }, ...Object.entries(KINDS).map(([n, [name, color]]) => {
        const b = el('button', { textContent: name, onclick: () => { choose(t.id, n); drawPlan(); } });
        b.style.setProperty('--c', color);
        b.setAttribute('aria-pressed', n === k);
        return b;
      }), el('button', { textContent: 'Sort again', onclick: () => { choose(t.id, null); drawPlan(); } })));
    d.style.setProperty('--c', KINDS[k][1]);
    out.push(d);
  }
  if (!out.length) out.push(el('p', { className: 'meta', textContent: data ? 'Nothing here yet. Sort some talks first.' : 'Load a Fahrplan below.' }));
  $('list').replaceChildren(...out);
}

/* ---------- shell ---------- */
function draw() { view === 'sort' ? drawDeck() : drawPlan(); }
function show(v) {
  view = v;
  for (const n of ['sort', 'plan']) { $(n).hidden = n !== v; $('tab-' + n).setAttribute('aria-pressed', n === v); }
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
  fill($('track'), 'Everything', tracks.length ? [['main', 'Main talks'], ['other', 'Workshops & community'], ...tracks.map(t => ['t:' + t, t])] : []);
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
$('day').onchange = $('track').onchange = $('rec').onchange = draw;
for (const k in KINDS) $(k).onclick = () => decide(k);
$('undo').onclick = undo;
$('german').onclick = () => { setGerman(!settings.hideGerman); draw(); };
$('reload').onclick = refresh;
$('file').onchange = async e => {
  const f = e.target.files[0];
  if (f) try { await use(parse(JSON.parse(await f.text()))); } catch (err) { say(`Could not read that file (${err.message}).`); }
  e.target.value = '';
};
$('reset').onclick = () => {
  if (!confirm(`Clear all ${Object.keys(choices).length} choices? Save a backup first if you might want them back.`)) return;
  choices = {}; history = []; save('choices', choices); save('history', history); draw();
};
$('backup').onclick = async () => {
  const file = new File([exportChoices(choices)], `fahrplanning-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
  // Phones: the share sheet works from an installed app, where downloads often don't.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('restore').onchange = async e => {
  const f = e.target.files[0];
  if (f) try {
    const got = importChoices(await f.text());
    choices = { ...choices, ...got }; history = [];
    const ok = save('choices', choices); save('history', history);
    draw();
    say(ok ? `Restored ${Object.keys(got).length} choices.` : 'Could not save the restored choices.');
  } catch (err) { say(`Could not restore that file (${err.message}).`); }
  e.target.value = '';
};
// Another tab changed something: pick it up instead of overwriting it later.
addEventListener('storage', e => {
  if (e.key !== KEYS.choices && e.key !== KEYS.history) return;
  choices = load('choices', {}); history = load('history', []); draw();
});
document.addEventListener('keydown', e => {
  if (view !== 'sort' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('select')) return;
  const k = { ArrowLeft: 'no', ArrowRight: 'maybe', y: 'prio', f: 'fun', h: 'yes' }[e.key];
  if (k) { e.preventDefault(); decide(k); } else if (e.key === 'u') undo();
});

setGerman(settings.hideGerman); filters(); show('sort');
refresh();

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
