{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { CHAMP, CHAMPS, DT } = OMM;
// Haptics. Android/Chrome: the Vibration API. iPhone Safari has no Vibration API, but since iOS 18 tapping the label of an
// <input type="checkbox" switch> gives the system "tick", so a hidden one stands in. Only works inside a user tap.
const buzz = (() => {
  let lbl = null;
  return kind => {
    try {
      if (navigator.vibrate) { navigator.vibrate(kind === 'heavy' ? [20, 40, 30] : kind === 'light' ? 8 : 15); return; }
      if (!lbl) {
        lbl = document.createElement('label'); lbl.setAttribute('aria-hidden', 'true');
        lbl.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
        const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
        lbl.appendChild(i); document.body.appendChild(lbl);
      }
      lbl.click(); if (kind === 'heavy') setTimeout(() => lbl.click(), 90);
    } catch (e) {}
  };
})();
// Phones (no hover, coarse pointer): one tap locks a champion in, with a short undo window; press and hold to inspect.
const TOUCH = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
const UNDO_MS = 1200;
let pending = null; // { id, timer } while a tapped pick waits out its undo window
const SIM_RATE = 1.6; // sim seconds per real second at 1x
const TEAM_COL = ['#3a9cff', '#ff5b3d'];
// Player face (portraits.js), in the team's kit. Inline styles so draft-card rules for champion art don't apply.
const KIT = [['#3a9cff', '#e9edf4'], ['#ff5b3d', '#1d1420']];
const pface = (p, t, px) => typeof PORTRAIT === 'undefined' ? '' : `<img class="pf" src="${PORTRAIT.url(p.id || p.name, { colors: KIT[t] })}" alt="" style="position:static;transform:none;width:${px}px;height:${px}px;image-rendering:pixelated;vertical-align:middle;border-radius:4px;background:#ffffff14;margin-right:6px">`;

const ICON = {
  Tank: 'M20 7 L31 11 V20 C31 27 26 31 20 34 C14 31 9 27 9 20 V11 Z',
  Fighter: 'M26 8 L32 8 L32 14 L19 27 L13 21 Z M11 23 L17 29 L13 33 L7 27 Z',
  Assassin: 'M25 7 A14 14 0 1 0 33 28 A10.5 10.5 0 1 1 25 7 Z',
  Mage: 'M20 5 L23.5 16.5 L35 20 L23.5 23.5 L20 35 L16.5 23.5 L5 20 L16.5 16.5 Z',
  Marksman: 'M20 8 A12 12 0 1 1 19.9 8 Z M20 12.5 A7.5 7.5 0 1 0 20.1 12.5 Z M20 16.5 A3.5 3.5 0 1 1 19.9 16.5 Z',
  Support: 'M16.5 8 H23.5 V16.5 H32 V23.5 H23.5 V32 H16.5 V23.5 H8 V16.5 H16.5 Z',
};
const glyph = c => SPR.has(c.id)
  ? `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="9" fill="${c.color}" fill-opacity=".38"/><image href="${SPR.champ(c.id).url}" x="2" y="2" width="36" height="36" style="image-rendering:pixelated"/></svg>`
  : `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="9" fill="${c.color}"/><path d="${ICON[c.cls]}" fill="#0d1118" fill-opacity=".8" fill-rule="evenodd"/></svg>`;

let store = null; try { store = window.localStorage; } catch (e) {}
const getPlayed = () => { try { return +(store && store.getItem('omm.played')) || 0; } catch (e) { return 0; } };
const bumpPlayed = () => { try { store && store.setItem('omm.played', String(getPlayed() + 1)); } catch (e) {} };
function showPlayed() { const n = getPlayed(); $('played').textContent = n ? `Matches played on this device: ${n}` : ''; }

// Embed hook: the app shell sets window.OMM_EMBED = { seed, home: {name, roster}, away: {name, roster}, onResult(r), onAgain() }
// before this script runs. Rosters use the sim's player shape. With no hook, this is the standalone prototype.
const EMBED = (typeof window !== 'undefined' && window.OMM_EMBED) || null;
const MY = EMBED ? EMBED.home.name : 'Tide';
let rng = OMM.makeRng(EMBED ? EMBED.seed >>> 0 : (Date.now() ^ (Math.random() * 1e9)) >>> 0);
let rosters, oppClub, draft, sel = null, turnStart = 0, draftTimer = null;
let tactic = { aggr: 'balanced', focus: 'teamfight' }, oppTactic, S = null, matchSeed = 0, calls = [], replaying = false, speed = 1, paused = false, resultShown = false;

function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id); window.scrollTo(0, 0); }

// ---------- Setup ----------
function newClubs(keepMine) {
  if (EMBED) { rosters = [EMBED.home.roster, EMBED.away.roster]; oppClub = EMBED.away.name; for (const id of ['oppName2', 'oppName3']) $(id).textContent = oppClub; return; }
  const used = new Set(keepMine && rosters ? rosters[0].map(p => p.name) : []);
  const mine = keepMine && rosters ? rosters[0] : OMM.makeRoster(rng, used);
  rosters = [mine, OMM.makeRoster(rng, used)];
  let c; do { c = OMM.CLUBS[Math.floor(rng() * OMM.CLUBS.length)]; } while (c === oppClub);
  oppClub = c;
  for (const id of ['oppName2', 'oppName3']) $(id).textContent = oppClub;
}
function rosterHtml(r, name, cls) {
  return `<div class="club ${cls}"><h3 class="${cls ? 'ember' : 'tide'}" style="margin-bottom:8px">${esc(name)}</h3>` + r.map(p => `
    <div class="pl"><span class="small mute">${pface(p, cls ? 1 : 0, 44)}<br>${p.role}</span><div><b>${esc(p.name)}</b><div class="stats">${OMM.STATS.map(k => `<span class="${p.stats[k] >= 80 ? 'hi' : ''}" title="${OMM.STAT_NAMES[k]}">${k} ${p.stats[k]}</span>`).join('')}</div><div class="mast">${p.mastery.map(id => glyph(CHAMP[id]) + `<span class="small mute">${CHAMP[id].name} ${p.mast[id]}</span>`).join(' ')}</div></div><span class="ovr">${p.rating}</span></div>`).join('') + `</div>`;
}
function renderSetup() {
  $('clubs').innerHTML = rosterHtml(rosters[0], MY + ' (your club)', '') + rosterHtml(rosters[1], oppClub, 'red');
  showPlayed();
}

// ---------- Draft ----------
// Broadcast-style champ select: each club's five players sit in role order down its side, with the
// champion the lineup solver would give them. The active pick slot glows and previews the hovered champion.
const TURN_S = 30, AI_HOVER = 0.5, AI_LOCK = 1.7;
let aiPick = null, flash = null, roleF = 'All';
const abbr = n => { const w = String(n).trim().split(/\s+/); return (w.length > 1 ? w.map(x => x[0]).join('').slice(0, 3) : w[0].slice(0, 3)).toUpperCase(); };
const champImg = (c, cls = '') => SPR.has(c.id) ? `<img class="${cls}" src="${SPR.champ(c.id).url}" alt="" style="--bgc:${c.color}55">` : glyph(c);
function startDraft() {
  if (pending) { clearTimeout(pending.timer); pending = null; }
  draft = OMM.newDraft(); sel = null; aiPick = null; flash = null; roleF = 'All'; turnStart = performance.now();
  show('s-draft'); renderDraft();
  clearInterval(draftTimer); draftTimer = setInterval(draftTick, 200);
}
const myTurn = () => draft.step < OMM.DRAFT_ORDER.length && OMM.DRAFT_ORDER[draft.step][1] === 0;
const suggestion = () => OMM.aiChoice(draft, 0, rosters, OMM.makeRng(draft.step * 7919 + 13));
function lock(id) {
  if (pending) { clearTimeout(pending.timer); pending = null; }
  const t = OMM.DRAFT_ORDER[draft.step][1];
  OMM.applyDraft(draft, id); sel = null; aiPick = null; flash = [t, id]; turnStart = performance.now();
  if (draft.step >= OMM.DRAFT_ORDER.length) { clearInterval(draftTimer); setTimeout(startTactics, 900); }
  renderDraft();
}
function draftTick() {
  if (draft.step >= OMM.DRAFT_ORDER.length) return;
  const el = (performance.now() - turnStart) / 1000;
  if (!myTurn()) {
    $('tbarI').style.width = Math.max(0, 1 - el / AI_LOCK) * 100 + '%';
    if (el > AI_HOVER && !aiPick) { aiPick = OMM.aiChoice(draft, 1, rosters, rng); renderDraft(); }
    if (el > AI_LOCK && aiPick) lock(aiPick);
    return;
  }
  const left = Math.max(0, TURN_S - el);
  $('timer').textContent = Math.ceil(left);
  $('timer').classList.toggle('low', left <= 10);
  $('tbarI').style.width = (left / TURN_S * 100) + '%';
  if (pending) { $('tbarI').style.width = (left / TURN_S * 100) + '%'; return; }
  if (left <= 0) lock(sel || suggestion());
}
// For team t: [{ player, champ, preview }] in roster (role) order, with `hover` placed where it would land.
function slots(t, hover) {
  const ids = draft.picks[t].concat(hover ? [hover] : []);
  const asg = OMM.bestAssignment(ids.map(id => CHAMP[id]), rosters[t]);
  return rosters[t].map((p, i) => { const id = asg[i] != null ? ids[asg[i]] : null; return { p, id, preview: !!hover && id === hover }; });
}
function renderDraft() {
  const done = draft.step >= OMM.DRAFT_ORDER.length;
  const [kind, team] = done ? ['', -1] : OMM.DRAFT_ORDER[draft.step];
  const ban = kind === 'ban', verb = ban ? 'ban' : 'pick';
  let run = 0; if (!done) for (let i = draft.step; i < OMM.DRAFT_ORDER.length && OMM.DRAFT_ORDER[i][1] === team && OMM.DRAFT_ORDER[i][0] === kind; i++) run++;
  // Number each step within its kind: Ban 1..6, Pick 1..10.
  const nth = [], cnt = { ban: 0, pick: 0 }; for (const [k] of OMM.DRAFT_ORDER) nth.push(++cnt[k]);
  const names = [MY, oppClub];
  $('dName0').textContent = MY; $('oppName2').textContent = oppClub;
  for (const t of [0, 1]) { $('dAb' + t).textContent = abbr(names[t]); $('dTm' + t).classList.toggle('on', team === t); }
  $('seq').innerHTML = OMM.DRAFT_ORDER.map(([k, t], i) => `<i class="f${t} ${k === 'ban' ? 'b' : ''} ${i < draft.step ? 'p' + t : ''} ${i === draft.step ? 'now' : ''}" title="${k === 'ban' ? 'Ban' : 'Pick'} ${nth[i]}: ${esc(names[t])}">${k === 'ban' ? '✕' : nth[i]}</i>`).join('');
  $('phase').textContent = done ? 'Draft complete' : `${ban ? 'Ban' : 'Pick'} ${nth[draft.step]} of ${cnt[kind]}`;
  const call = $('turnText');
  call.className = 'bc-call ' + (done ? '' : team === 0 ? 'me' : 'opp');
  call.textContent = done ? 'Lineups locked' : team === 0 ? (run > 1 ? `Your ${verb} · ${run} in a row` : `Your ${verb}`) : `${oppClub} ${ban ? 'banning' : 'picking'}${run > 1 ? ` ${run}` : ''}`;
  $('timer').textContent = done || team ? '' : String(TURN_S); $('timer').classList.remove('low');
  $('tbar').className = 'tbar' + (team === 1 ? ' r' : ''); $('tbarI').style.width = done ? '0' : team === 1 ? '100%' : '100%';
  $('autoDraft').disabled = done;
  const sug = !done && myTurn() ? suggestion() : null;
  const hover = ban ? [null, null] : [team === 0 ? (sel || sug) : null, team === 1 ? aiPick : null];
  const by = {}, banned = {}; for (const t of [0, 1]) { for (const id of draft.picks[t]) by[id] = t; for (const id of draft.bans[t]) banned[id] = t; }
  // Ban strip: three slots a side, the hovered ban previewed in the open slot.
  const banHover = ban ? (team === 0 ? (sel || sug) : aiPick) : null;
  const perSide = OMM.DRAFT_ORDER.filter(([k, t]) => k === 'ban' && t === 0).length;
  $('banRow').hidden = !perSide;
  for (const t of [0, 1]) {
    const ids = draft.bans[t].slice(), prevIdx = team === t && banHover && OMM.available(draft).some(a => a.id === banHover) ? ids.length : -1;
    if (prevIdx >= 0) ids.push(banHover);
    $('bans' + t).innerHTML = Array.from({ length: perSide }, (_, i) => {
      const id = ids[i], c = id && CHAMP[id], pv = i === prevIdx, live = ban && team === t && i === draft.bans[t].length;
      const fl = flash && flash[0] === t && flash[1] === id && i < draft.bans[t].length;
      return `<span class="bs ${c ? 'has' : ''} ${pv ? 'hov' : ''} ${live ? 'live' : ''} ${fl ? 'lock' : ''}" title="${c ? (pv ? 'Banning ' : 'Banned: ') + c.name : 'Ban ' + (i + 1)}">${c ? `<img src="${SPR.has(c.id) ? SPR.champ(c.id).url : ''}" alt="${c.name}">` : ''}</span>`;
    }).join('');
  }
  for (const t of [0, 1]) {
    const S = slots(t, hover[t] && OMM.available(draft).some(a => a.id === hover[t]) ? hover[t] : null);
    // Glow the slot the hovered champion lands in, or every open slot while nothing is hovered.
    const anyPrev = S.some(s => s.preview);
    $('picks' + t).innerHTML = S.map(({ p, id, preview }) => {
      const c = id && CHAMP[id];
      const live = !ban && team === t && (preview || (!anyPrev && !id));
      const m = c && p.mastery.includes(c.id);
      const fl = flash && flash[0] === t && flash[1] === id;
      return `<div class="pc ${live ? 'live' : ''} ${preview ? 'hov' : ''} ${fl ? 'lock' : ''}" style="--bgc:${c ? c.color : 'transparent'}">
        <span class="art"></span>${c ? `<img src="${SPR.has(c.id) ? SPR.champ(c.id).url : ''}" alt="">` : ''}
        <span class="tx"><span class="rl">${p.role} · ${p.rating}</span><span class="pn">${pface(p, t, 20)}${esc(p.name)}</span><span class="cn">${c ? `${m ? '<span class="st">★</span> ' : ''}${c.name}${preview ? '?' : ''}${c.roles.includes(p.role) ? '' : ' · off-role'}` : live ? 'Picking…' : '&nbsp;'}</span></span></div>`;
    }).join('');
  }
  flash = null;
  $('roleF').innerHTML = ['All', ...OMM.ROLES].map(r => `<button class="${roleF === r ? 'on' : ''}" data-r="${r}" aria-pressed="${roleF === r}" aria-label="${r}">${{ Jungle: 'Jgl', Support: 'Sup' }[r] || r}</button>`).join('');
  $('grid').innerHTML = CHAMPS.filter(c => roleF === 'All' || c.roles.includes(roleF)).map(c => {
    const fans = rosters[0].filter(p => p.mastery.includes(c.id)).map(p => p.name);
    return `<button class="card ${c.id in by ? 'gone by' + by[c.id] : ''} ${c.id in banned ? 'gone ban' : ''} ${sel === c.id ? 'sel' : ''} ${pending && pending.id === c.id ? 'pend' : ''}" data-id="${c.id}" aria-pressed="${sel === c.id}" aria-label="${c.name}, ${c.cls}${fans.length ? ', mastered by ' + esc(fans.join(', ')) : ''}">
      ${c.id === sug ? `<span class="sug">${ban ? 'BAN?' : 'PLAN'}</span>` : ''}${fans.length ? `<span class="star" title="${esc(fans.join(', '))}">★</span>` : ''}${champImg(c)}<span class="nm">${c.name}</span><span class="cl">${c.cls}</span></button>`;
  }).join('');
  renderDetail(sel || sug);
}
function renderDetail(id) {
  const d = $('detail');
  if (!id) { d.innerHTML = `<div></div><div class="mute">${draft.step >= OMM.DRAFT_ORDER.length ? 'Heading to lineups and tactics…' : `Waiting for ${esc(oppClub)}…`}</div><div></div>`; return; }
  const c = CHAMP[id];
  const strong = OMM.COUNTERS[c.cls].join(', ');
  const weak = Object.keys(OMM.COUNTERS).filter(k => OMM.COUNTERS[k].includes(c.cls)).join(', ');
  const fans = rosters[0].filter(p => p.mastery.includes(c.id));
  const foes = rosters[1].filter(p => p.mastery.includes(c.id));
  const can = myTurn() && draft.step < OMM.DRAFT_ORDER.length;
  const open = OMM.available(draft).some(a => a.id === id);
  const banStep = can && OMM.DRAFT_ORDER[draft.step][0] === 'ban';
  d.innerHTML = `${champImg(c)}<div><h3>${c.name} <span class="small mute" style="text-transform:none">${c.cls} · ${c.roles.join(' / ')}</span></h3>
    <div class="abd"><b>${c.ab.name}.</b> ${c.desc}</div>
    <div class="small mute sw">Strong vs ${strong}${weak ? `; weak vs ${weak}` : ''}.</div>
    <div class="small">${fans.length ? `<span class="tide">★ ${esc(fans.map(p => p.name + ' ' + p.mast[c.id]).join(', '))}</span> ` : ''}${foes.length ? `<span class="ember">Their ${esc(foes.map(p => p.name).join(', '))} plays this</span>` : ''}</div></div>
    ${can && pending && pending.id === id ? `<button class="undo" id="lockBtn">Undo<span class="lname"> ${banStep ? 'ban' : 'pick'}</span><i class="undo-bar"></i></button>`
      : can ? `<button class="primary ${banStep ? 'banb' : ''}" id="lockBtn" ${open ? '' : 'disabled'}>${banStep ? 'Ban' : 'Lock in'}<span class="lname"> ${c.name}</span></button>` : '<span></span>'}`;
  const b = $('lockBtn');
  if (b) b.onclick = () => {
    if (pending && pending.id === id) { clearTimeout(pending.timer); pending = null; sel = null; buzz('light'); renderDraft(); return; }
    buzz('heavy'); lock(id);
  };
}
let pressT = null, pressed = false;
$('grid').addEventListener('pointerdown', e => {
  const b = e.target.closest('.card'); if (!b || !TOUCH) return;
  pressed = false; clearTimeout(pressT);
  pressT = setTimeout(() => { pressed = true; sel = b.dataset.id; buzz('light'); renderDraft(); }, 450); // hold = inspect only
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('grid').addEventListener(ev, () => clearTimeout(pressT));
$('grid').addEventListener('contextmenu', e => { if (TOUCH && e.target.closest('.card')) e.preventDefault(); });
$('grid').addEventListener('click', e => {
  const b = e.target.closest('.card'); if (!b) return;
  if (pressed) { pressed = false; return; }   // that was a long press: it inspected, so don't also lock
  const id = b.dataset.id;
  if (TOUCH && myTurn() && OMM.available(draft).some(a => a.id === id)) {
    // Tap = lock in. Held for UNDO_MS so a mis-tap can be taken back; tapping another champion switches to it.
    if (pending) clearTimeout(pending.timer);
    buzz('medium');
    sel = id; pending = { id, timer: setTimeout(() => { if (pending && pending.id === id) lock(id); }, UNDO_MS) };
    renderDraft(); return;
  }
  if (sel === id && myTurn()) { buzz('heavy'); lock(sel); return; }
  sel = id; buzz('light'); renderDraft();
});
$('roleF').onclick = e => { const b = e.target.closest('button'); if (!b) return; buzz('light'); roleF = b.dataset.r; renderDraft(); };
$('autoDraft').onclick = () => {
  if (pending) { clearTimeout(pending.timer); pending = null; }
  while (draft.step < OMM.DRAFT_ORDER.length) { const t = OMM.DRAFT_ORDER[draft.step][1]; OMM.applyDraft(draft, t === 0 ? suggestion() : OMM.aiChoice(draft, 1, rosters, rng)); }
  aiPick = null; clearInterval(draftTimer); renderDraft(); setTimeout(startTactics, 500);
};

// ---------- Tactics ----------
const AGGR = { safe: 'Only fight with a clear edge and back off early. Fewer deaths, slower games.', balanced: 'Take even fights, retreat at about a quarter health.', aggressive: 'Fight at a slight disadvantage and chase low targets. High risk, fast games.' };
const FOCUS = { objectives: 'Contest the Warden and Colossus whenever they spawn.', teamfight: 'Group as five early and force fights in mid.', split: 'Your best side-laner pushes alone while four group elsewhere.' };
function seg(el, opts, cur, onPick, help, helpEl) {
  $(el).innerHTML = Object.keys(opts).map(k => `<button class="${k === cur ? 'on' : ''}" data-k="${k}" aria-pressed="${k === cur}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
  $(helpEl).textContent = help[cur];
  $(el).onclick = e => { const b = e.target.closest('button'); if (!b) return; buzz('light'); onPick(b.dataset.k); };
}
function renderTactics() {
  seg('aggr', AGGR, tactic.aggr, k => { tactic.aggr = k; renderTactics(); }, AGGR, 'aggrHelp');
  seg('focus', FOCUS, tactic.focus, k => { tactic.focus = k; renderTactics(); }, FOCUS, 'focusHelp');
}
let lineup = null, swapSel = null;
function renderLineups() {
  $('lineups').innerHTML = [0, 1].map(t => `<div class="club ${t ? 'red' : ''}"><h3 class="${t ? 'ember' : 'tide'}" style="margin-bottom:8px">${t ? esc(oppClub) : esc(MY)}${t ? '' : ' <span class="small mute" style="font-family:Inter;font-weight:400">tap two players to swap champions</span>'}</h3>` + rosters[t].map((p, i) => {
    const c = CHAMP[lineup[t][i]];
    const body = `<span class="small mute">${p.role}</span><div class="mast">${glyph(c)} <b>${c.name}</b> <span class="small mute">${pface(p, t, 20)}${esc(p.name)}</span>
        ${p.mastery.includes(c.id) ? `<span class="star small" style="color:var(--gold)">★ mastery ${p.mast[c.id]}</span>` : ''}${c.roles.includes(p.role) ? '' : '<span class="warn">off-role</span>'}</div><span class="ovr">${p.rating}</span>`;
    return t ? `<div class="pl">${body}</div>` : `<button class="pl swap ${swapSel === i ? 'picked' : ''}" data-i="${i}" aria-pressed="${swapSel === i}">${body}</button>`;
  }).join('') + '</div>').join('');
}
$('lineups').addEventListener('click', e => {
  const b = e.target.closest('.swap'); if (!b) return;
  const i = +b.dataset.i;
  if (swapSel == null) swapSel = i;
  else { if (swapSel !== i) { const l = lineup[0]; [l[swapSel], l[i]] = [l[i], l[swapSel]]; } swapSel = null; }
  renderLineups();
});
function startTactics() {
  const a = ['safe', 'balanced', 'aggressive'], f = ['objectives', 'teamfight', 'split'];
  oppTactic = { aggr: a[Math.floor(rng() * 3)], focus: f[Math.floor(rng() * 3)] };
  lineup = [0, 1].map(t => { const champs = draft.picks[t].map(id => CHAMP[id]); return OMM.bestAssignment(champs, rosters[t]).map(ci => draft.picks[t][ci]); });
  swapSel = null; renderLineups();
  $('oppTac').textContent = `${oppClub}'s tactics stay hidden until the report.`;
  renderTactics(); show('s-tactics');
}

// ---------- Match ----------
let staticMap = null;
// Pixel-art battlefield: terrain is painted at 2 map units per pixel, the same pixel size as the 2x champion sprites.
// Walls (OMM.WALLS, which also block movement in the sim) are drawn as forested cliffs: a canopy of tree crowns on
// top and a rock face on their south side, so they read as raised ground the lanes and jungle paths wind between.
function buildStatic() {
  const M = OMM.MAP, N = M / 2, K = 2;
  const img = new ImageData(N, N), px = img.data;
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const P = { g: ['#365f35', '#386236', '#345c33', '#3a6538'], tuft: '#4f8146', fl: ['#e8d36a', '#e78aa8', '#d7e3f0'],
    dirt: ['#6e5a3c', '#76623f', '#66533a', '#7d6845'], edge: '#4b3f2c', pebble: '#8f7b55', sand: '#b9a46e', sandD: '#a08c5c',
    deep: '#1f4c73', water: '#2a6090', foam: '#7fb7d9', stone: ['#56536a', '#5e5b73'], stoneL: '#77748d', pit: '#1c2430', rim: '#c9a23f',
    rock: ['#4a4038', '#564a40', '#3f362f'], rockL: '#6d5f50', rockD: '#2b241f', can: '#1d3a22', OL: '#120c1e', clear: ['#3d6a3a', '#41703d'] };
  const C = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, Array.isArray(v) ? v.map(hex) : hex(v)]));
  const segD = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
  const laneD = (x, y) => { let m = 1e9; for (const l of Object.values(OMM.LANES)) for (let i = 1; i < l.length; i++) m = Math.min(m, segD(x, y, l[i - 1].x, l[i - 1].y, l[i].x, l[i].y)); return m; };
  const E = OMM.EDGE;
  // Signed distance to solid ground (walls and the map border): negative inside.
  const solidD = (x, y) => { let m = Math.min(x - E, y - E, M - E - x, M - E - y); for (const w of OMM.WALLS) m = Math.min(m, segD(x, y, w.ax, w.ay, w.bx, w.by) - w.r); return m; };
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const set = (i, c) => { px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255; };
  const tint = (c, t, k) => c.map((v, j) => Math.round(v + (t[j] - v) * k));
  const teamC = [hex('#3a9cff'), hex('#ff5b3d')];
  const camps = OMM.CAMPS.flat(), pits = Object.values(OMM.PITS);
  const SD = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) SD[j * N + i] = solidD((i + 0.5) * K, (j + 0.5) * K);
  const H = 7; // cliff face height in pixels
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * K, y = (j + 0.5) * K, n = hash(i, j), idx = j * N + i, sd = SD[idx];
    let c;
    if (sd < 0) {
      // Top of the cliff: canopy floor (tree crowns are stamped on later), lit on the north-west rim.
      const up = j > 0 ? SD[idx - N] : -1, lf = i > 0 ? SD[idx - 1] : -1;
      c = up >= 0 || lf >= 0 ? C.tuft : sd > -2 ? C.OL : tint(C.can, [0, 0, 0], n * 0.25);
    } else {
      const above = j >= H ? SD[idx - H * N] : -1;
      let face = -1; for (let k = 1; k <= H && j - k >= 0; k++) if (SD[idx - k * N] < 0) { face = k; break; }
      if (face > 0) {
        // Rock face under the canopy: strata, a dark base line and a highlight just below the rim.
        c = face === 1 ? C.rockD : face === H || (j + 1 < N && SD[idx + N] >= 0 && face === H) ? C.rockD : C.rock[(Math.floor(j / 2) + (i >> 3)) % 3];
        if (face === 2 && n < 0.6) c = C.rockL;
        if (n > 0.93) c = C.rockD;
        set(idx, c); continue;
      }
      const bd = OMM.BASE.map(b => Math.hypot(x - b.x, y - b.y));
      const pd = Math.min(...pits.map(p => Math.hypot(x - p.x, y - p.y)));
      const rv = Math.abs(x - y) / Math.SQRT2, ld = laneD(x, y);
      const bt = bd[0] < 230 ? 0 : bd[1] < 230 ? 1 : -1;
      if (bt >= 0) {
        const t = ((i >> 3) + (j >> 3)) & 1; c = tint(C.stone[t], teamC[bt], 0.18); if ((i & 7) === 0 || (j & 7) === 0) c = tint(c, [20, 16, 30], 0.35);
        if (bd[bt] > 223) c = C.stoneL;
        if (bd[bt] < 46) c = bd[bt] > 41 ? C.rim : tint(C.water, teamC[bt], 0.35); // fountain
      }
      else if (pd < 72) { c = pd > 66 ? C.rim : tint(C.pit, [0, 0, 0], n * 0.25); if (pd < 66 && ((i + j) & 7) === 0 && n < 0.5) c = [38, 46, 60]; }
      else if (ld < 52) { c = C.dirt[Math.floor(n * 4)]; if (n > 0.985) c = C.pebble; }
      else if (ld < 56) c = C.edge;
      else if (rv < 22) c = C.deep;
      else if (rv < 44) c = (n < 0.12 && ((i + 2 * j) % 9 < 3)) ? C.foam : C.water;
      else if (rv < 50) c = n < 0.5 ? C.sand : C.sandD;
      else if (camps.some(p => Math.hypot(x - p.x, y - p.y) < 46)) c = C.clear[Math.floor(n * 2)];
      else { c = C.g[Math.floor(n * 4)]; if (n > 0.997) c = C.fl[Math.floor(hash(j, i) * 3)]; else if (n > 0.975 && hash(j, i) < 0.5) { c = C.tuft; if (j > 0 && SD[idx - N] >= 0) set(idx - N, C.tuft); } }
      // Soft shadow cast on the ground just south-east of a cliff.
      if (above < 0 || (j >= H + 3 && SD[idx - (H + 3) * N] < 0)) c = tint(c, [0, 0, 0], 0.28);
    }
    set(idx, c);
  }
  // Tree crowns on every cliff top, back to front.
  const TD = hex('#1f3d24'), TM = hex('#2c5430'), TL = hex('#41743f'), TH = hex('#5b8f4f');
  const crowns = [];
  for (let j = 4; j < N; j += 9) for (let i = 4; i < N; i += 9) {
    const ci = i + Math.floor(hash(i, j) * 6) - 3, cj = j + Math.floor(hash(j, i) * 6) - 3;
    if (ci < 0 || cj < 0 || ci >= N || cj >= N) continue;
    const sd = SD[cj * N + ci]; if (sd < -5) crowns.push({ ci, cj, R: 6 + Math.floor(hash(ci, cj) * 4) });
  }
  crowns.sort((a, b) => a.cj - b.cj);
  for (const t of crowns) {
    for (let dy = -t.R - 1; dy <= t.R + 1; dy++) for (let dx = -t.R - 1; dx <= t.R + 1; dx++) {
      const i = t.ci + dx, j = t.cj + dy; if (i < 0 || j < 0 || i >= N || j >= N) continue;
      if (SD[j * N + i] > 1) continue; // crowns stay on the cliff top
      const d = Math.hypot(dx, dy * 1.1);
      if (d <= t.R) set(j * N + i, d > t.R - 1.5 && dy > 0 ? TD : dx + dy < -t.R * 0.9 ? TH : dx + dy < -t.R * 0.4 ? TL : hash(i, j) < 0.12 ? TD : TM);
      else if (d <= t.R + 1 && dy >= 0) set(j * N + i, C.OL);
    }
  }
  const lo = document.createElement('canvas'); lo.width = lo.height = N; lo.getContext('2d').putImageData(img, 0, 0);
  const c = document.createElement('canvas'); c.width = c.height = M;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(lo, 0, 0, M, M);
  return c;
}
const face = new Map();
const sprite = (g, cv, x, y, w, h) => g.drawImage(cv, Math.round(x - w / 2), Math.round(y - h), w, h);
const shadow = (g, x, y, rx, col) => { g.fillStyle = col || '#00000055'; g.beginPath(); g.ellipse(x, y, rx, rx * 0.38, 0, 0, 7); g.fill(); };
const lerp = (a, b, f) => a + (b - a) * f;
function hpBar(g, x, y, w, frac, col, shieldFrac) {
  g.fillStyle = '#000000aa'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 7);
  g.fillStyle = col; g.fillRect(x - w / 2, y, w * Math.max(0, frac), 5);
  if (shieldFrac > 0) { g.fillStyle = '#ffffffcc'; g.fillRect(x - w / 2 + w * Math.max(0, frac), y, Math.min(w * (1 - frac), w * shieldFrac), 5); }
}
// ---------- Camera ----------
// The map is bigger than one screen: by default the camera follows the action (the biggest group of champions,
// weighted toward fights) and a minimap in the corner shows the whole map. "Whole map" zooms out to everything.
// Tapping the minimap looks there for a few seconds. All of this is presentation; the sim never sees it.
const FOLLOW_V = 1000, cam = { x: OMM.BASE[0].x + 330, y: OMM.BASE[0].y - 330, v: FOLLOW_V, whole: false, lookUntil: 0, lx: 0, ly: 0, fx: 0, fy: 0 };
const MINI = 230, MINI_PAD = 14;
function actionFocus(S, prev) {
  const al = S.champs.filter(c => c.alive);
  if (!al.length) return { x: OMM.MAP / 2, y: OMM.MAP / 2 };
  let best = al[0], bs = -1;
  for (const c of al) {
    let sc = 0;
    for (const o of al) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < 380) sc += o.team === c.team ? 1 : 2.5; }
    if (c.hp < c.maxHp * 0.6) sc += 0.5;
    if (prev && Math.hypot(c.x - prev.x, c.y - prev.y) < 320) sc += 2; // stay on the current scene unless another is clearly bigger
    if (sc > bs) { bs = sc; best = c; }
  }
  let x = 0, y = 0, n = 0;
  for (const o of al) if (Math.hypot(o.x - best.x, o.y - best.y) < 420) { x += o.x; y += o.y; n++; }
  for (const m of Object.values(S.mons)) if (m.alive && m.hp < m.maxHp && Math.hypot(m.x - best.x, m.y - best.y) < 420) { x += m.x * 2; y += m.y * 2; n += 2; }
  return { x: x / n, y: y / n };
}
function updateCam(S, dt, snap) {
  const M = OMM.MAP, wantV = cam.whole ? M : FOLLOW_V;
  let tx = M / 2, ty = M / 2;
  if (!cam.whole) {
    if (performance.now() < cam.lookUntil) { tx = cam.lx; ty = cam.ly; }
    else { const f = actionFocus(S, cam.fx ? { x: cam.fx, y: cam.fy } : null); cam.fx = f.x; cam.fy = f.y; tx = f.x; ty = f.y; }
  }
  const k = snap ? 1 : Math.min(1, dt * 2.2);
  cam.v += (wantV - cam.v) * k; if (Math.abs(cam.v - wantV) < 1) cam.v = wantV;
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  const h = cam.v / 2;
  cam.x = Math.max(h, Math.min(M - h, cam.x)); cam.y = Math.max(h, Math.min(M - h, cam.y));
}
let miniMap = null;
function drawMinimap(g, S, W) {
  if (!miniMap) { miniMap = document.createElement('canvas'); miniMap.width = miniMap.height = MINI; const m = miniMap.getContext('2d'); m.imageSmoothingEnabled = true; m.drawImage(staticMap, 0, 0, MINI, MINI); }
  const x0 = W - MINI - MINI_PAD, y0 = W - MINI - MINI_PAD, k = MINI / OMM.MAP;
  g.fillStyle = '#0d1118cc'; g.fillRect(x0 - 4, y0 - 4, MINI + 8, MINI + 8);
  g.drawImage(miniMap, x0, y0);
  for (const s of S.units) if ((s.kind === 'tower' || s.kind === 'core') && s.alive) { g.fillStyle = TEAM_COL[s.team]; const r = s.kind === 'core' ? 6 : 4; g.fillRect(x0 + s.x * k - r, y0 + s.y * k - r, r * 2, r * 2); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.strokeRect(x0 + s.x * k - r, y0 + s.y * k - r, r * 2, r * 2); }
  for (const m of Object.values(S.mons)) if (m.alive) { g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(x0 + m.x * k, y0 + m.y * k, 5, 0, 7); g.fill(); }
  for (const t of [0, 1]) { const c = S.teams[t].call; if (!c) continue; const m = S.mons[c.obj]; g.strokeStyle = TEAM_COL[t]; g.lineWidth = 2.5; g.beginPath(); g.arc(x0 + m.x * k, y0 + m.y * k, 10 + t * 4, 0, 7); g.stroke(); }
  for (const c of S.champs) if (c.alive) { g.fillStyle = TEAM_COL[c.team]; g.beginPath(); g.arc(x0 + c.x * k, y0 + c.y * k, 6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
  g.strokeStyle = '#ffffffcc'; g.lineWidth = 2; g.strokeRect(x0 + (cam.x - cam.v / 2) * k, y0 + (cam.y - cam.v / 2) * k, cam.v * k, cam.v * k);
}
// Tapping the minimap looks at that spot for 6 seconds (the camera then goes back to following the action).
$('map').addEventListener('pointerdown', e => {
  if (cam.whole || !S) return;
  const r = e.currentTarget.getBoundingClientRect(), W = e.currentTarget.width, sx = (e.clientX - r.left) / r.width * W, sy = (e.clientY - r.top) / r.height * W;
  const x0 = W - MINI - MINI_PAD, y0 = W - MINI - MINI_PAD;
  if (sx < x0 || sy < y0 || sx > x0 + MINI || sy > y0 + MINI) return;
  cam.lx = (sx - x0) / MINI * OMM.MAP; cam.ly = (sy - y0) / MINI * OMM.MAP; cam.lookUntil = performance.now() + 6000; buzz('light');
});
// view: { x, y, v } = the map point at the centre of the canvas and how many map units fit across it.
function draw(g, S, a, view, mini) {
  if (!staticMap) staticMap = buildStatic();
  const W = g.canvas.width; view = view || { x: OMM.MAP / 2, y: OMM.MAP / 2, v: OMM.MAP };
  const k = W / view.v;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#120c1e'; g.fillRect(0, 0, W, g.canvas.height);
  g.setTransform(k, 0, 0, k, Math.round(-(view.x - view.v / 2) * k), Math.round(-(view.y - view.v / 2) * k));
  g.imageSmoothingEnabled = false;
  g.drawImage(staticMap, 0, 0);
  const now = S.time + a * DT;
  // coaching calls: a pulsing ring on the called monster, and while grouping a flag where the team gathers
  for (const t of [0, 1]) {
    const c = S.teams[t].call; if (!c) continue;
    const m = S.mons[c.obj], pulse = 0.5 + 0.5 * Math.sin(now * 6), col = TEAM_COL[t];
    g.strokeStyle = col; g.lineWidth = 4; g.globalAlpha = 0.5 + 0.4 * pulse;
    g.setLineDash([14, 10]); g.beginPath(); g.arc(m.x, m.y, 112 + t * 22 + 8 * pulse, 0, 7); g.stroke(); g.setLineDash([]);
    if (c.phase === 'gather') {
      const st = OMM.callStage(S, t, m), sx = st.x, sy = st.y;
      g.fillStyle = col + '40'; g.beginPath(); g.arc(sx, sy, 55, 0, 7); g.fill();
      g.fillStyle = col; g.fillRect(sx - 2, sy - 34, 4, 34); g.beginPath(); g.moveTo(sx + 2, sy - 34); g.lineTo(sx + 26, sy - 26); g.lineTo(sx + 2, sy - 18); g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = col; g.font = '700 20px "Chakra Petch",sans-serif'; g.textAlign = 'center';
    g.fillText(c.phase === 'gather' ? 'GROUPING' : 'CALL', m.x, m.y - 124 - t * 26);
  }
  // monsters
  for (const m of Object.values(S.mons)) {
    if (m.alive) {
      const sz = m.type === 'warden' ? 72 : 88;
      shadow(g, m.x, m.y + 18, sz * 0.38); sprite(g, SPR.mon(m.type), m.x, m.y + 22, sz, sz);
      hpBar(g, m.x, m.y - sz + 14, 60, m.hp / m.maxHp, '#f2c14e', 0);
      g.fillStyle = '#f2c14e'; g.font = '600 18px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillText(m.name, m.x, m.y + m.r + 26);
    } else if (m.spawnAt > S.time) {
      g.fillStyle = '#f2c14e88'; g.font = '600 18px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillText(`${m.name} ${OMM.fmt(m.spawnAt - S.time)}`, m.x, m.y + 6);
    }
  }
  // ground effects
  for (const f of S.effects) {
    const A = f.src && f.src.def && ANIM.get(f.src.def.id);
    if (A && A.field) { A.field(g, f, now); continue; }
    g.fillStyle = TEAM_COL[f.team] + '30'; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); g.strokeStyle = '#ff9a3c88'; g.lineWidth = 2; g.stroke();
  }
  // structures
  for (const s of S.units) {
    if (s.kind !== 'tower' && s.kind !== 'core') continue;
    if (!s.alive) { g.fillStyle = '#3d3a4a'; for (const [dx, dy] of [[-12, 4], [-4, 8], [6, 2], [10, 9], [-8, -2]]) g.fillRect(s.x + dx, s.y + dy, 8, 6); continue; }
    const col = TEAM_COL[s.team];
    if (s.kind === 'tower') {
      if (!OMM.structureVulnerable(S, s)) { g.strokeStyle = '#ffffff66'; g.lineWidth = 2; g.beginPath(); g.ellipse(s.x, s.y + 16, 26, 10, 0, 0, 7); g.stroke(); }
      shadow(g, s.x, s.y + 16, 22); sprite(g, SPR.tower(s.team), s.x, s.y + 20, 64, 64);
    } else { shadow(g, s.x, s.y + 22, 32); sprite(g, SPR.core(s.team), s.x, s.y + 28, 80, 80); }
    if (s.hp < s.maxHp) hpBar(g, s.x, s.y - (s.kind === 'core' ? 58 : 50), 44, s.hp / s.maxHp, col, 0);
  }
  // minions
  for (const m of S.units) {
    if (m.kind !== 'minion' || !m.alive) continue;
    const x = lerp(m.px, m.x, a), y = lerp(m.py, m.y, a);
    const left = m.x < m.px - 0.01 ? 1 : 0;
    shadow(g, x, y + 6, 7); sprite(g, SPR.minion(m.team, !!m.ranged)[left], x, y + 9, 24, 24);
  }
  // fx: shots
  for (const f of S.fx) {
    const age = now - f.t;
    // Champions without their own animation yet keep the plain shot line for ranged basic attacks.
    const plain = f.k === 'atk' && f.ranged && !S.champs.some(c => c.uid === f.src && ANIM.has(c.def.id));
    if ((f.k === 'shot' || plain) && age < 0.3) {
      g.globalAlpha = 1 - age / 0.3;
      g.strokeStyle = f.tower ? '#ffe7a3' : f.team < 0 ? '#f2c14e' : TEAM_COL[f.team];
      g.lineWidth = f.big ? 6 : f.tower ? 4 : f.ranged ? 2.5 : 3;
      if (f.ranged) { g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.tx, f.ty); g.stroke(); }
      else { g.beginPath(); g.arc(f.tx, f.ty, 10, 0, 7); g.stroke(); }
      g.globalAlpha = 1;
    }
  }
  // champions: first gather each animated champion's current attack/cast (see anims.js)
  const byUid = new Map(S.champs.map(c => [c.uid, c])), acts = new Map(), flashU = new Set(), pos = new Map();
  for (const f of S.fx) {
    if (f.k !== 'atk' && f.k !== 'cast') continue;
    const age = now - f.t, u = byUid.get(f.src), A = u && ANIM.get(u.def.id);
    if (age < 0 || !A || age > A.life[f.k]) continue;
    const r = acts.get(f.src) || {};
    if (r[f.k] == null || age < r[f.k]) { r[f.k] = age; const tx = f.k === 'atk' ? f.tx : f.x; if (Math.abs(tx - u.x) > 4) r.face = tx < u.x ? 1 : 0; }
    acts.set(f.src, r);
    if (f.tgt != null && ANIM.flash(u.def.id, f, age)) flashU.add(f.tgt);
  }
  for (const u of S.champs) {
    if (!u.alive) continue;
    let x = lerp(u.px, u.x, a), y = lerp(u.py, u.y, a);
    // Facing: keep the last horizontal direction; blue starts facing right (toward red), red facing left.
    const dx = u.x - u.px; let fl = face.has(u.uid) ? face.get(u.uid) : u.team;
    if (Math.abs(dx) > 0.05) { fl = dx < 0 ? 1 : 0; face.set(u.uid, fl); }
    const act = acts.get(u.uid), A = ANIM.get(u.def.id);
    if (act && act.face != null) { fl = act.face; face.set(u.uid, fl); }
    const pose = A && act ? A.pose(act.atk, act.cast) : null;
    // Team ring under the feet, then the 2x sprite (64 map units) standing on it.
    g.fillStyle = '#0d1118aa'; g.beginPath(); g.ellipse(x, y + 16, 24, 9, 0, 0, 7); g.fill();
    g.strokeStyle = TEAM_COL[u.team]; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y + 16, 22, 8, 0, 0, 7); g.stroke();
    if (pose) { const o = ANIM.offset(pose, fl); x += o.dx; y += o.dy; }
    pos.set(u.uid, { x, y, fl });
    if (SPR.has(u.def.id)) {
      const fr = Math.floor(now * 2.5 + u.uid * 0.37) & 1;
      let cv = ANIM.sprite(u.def.id, fl, pose) || SPR.champ(u.def.id).f[fl][fr];
      if (act) ANIM.aura(g, u.def.id, act.cast, u, cv, x, y);
      if (flashU.has(u.uid)) cv = ANIM.white(cv);
      sprite(g, cv, x, y + 22, 64, 64);
    }
    else { g.fillStyle = u.def.color; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); }
    hpBar(g, x, y - 50, 42, u.hp / u.maxHp, u.team ? '#ff7a5e' : '#6fb8ff', u.shield / u.maxHp);
    if (u.stunT > 0 || u.rootT > 0) { g.strokeStyle = '#f2c14e'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y + 16, 30, 12, 0, 0, 7); g.stroke(); }
    if (u.recallT > 0) {
      // Recall channel: a ring that fills around the feet and motes rising into a column of light.
      const k = 1 - u.recallT / OMM.RECALL_T;
      g.strokeStyle = '#9ff3ff'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y + 16, 28, 11, 0, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.stroke();
      g.fillStyle = '#9ff3ff' + (k > 0.7 ? 'aa' : '55'); g.fillRect(x - 10, y - 40 - 20 * k, 20, 56 + 20 * k);
      for (let i = 0; i < 6; i++) { const ph = (now * 1.3 + i / 6) % 1; g.fillStyle = '#e0f8ff'; g.fillRect(Math.round(x - 18 + ((i * 13) % 36)), Math.round(y + 14 - ph * 60), 4, 4); }
    } else if (u.retreating) { g.fillStyle = '#ffffffcc'; g.font = '600 14px Inter,sans-serif'; g.textAlign = 'center'; g.fillText('↩', x + 28, y - 38); }
  }
  // fx: animated champions' projectiles and abilities
  const castKeys = new Set();
  for (const f of S.fx) {
    if (f.k !== 'atk' && f.k !== 'cast') continue;
    const age = now - f.t, u = byUid.get(f.src), A = u && ANIM.get(u.def.id);
    if (!A) continue;
    if (f.k === 'cast') castKeys.add(f.t + '|' + f.x + '|' + f.y);
    if (age < 0 || age > A.life[f.k]) continue;
    A.draw(g, f, age, u.alive ? pos.get(f.src) : null, f.tgt != null && byUid.get(f.tgt) && byUid.get(f.tgt).alive ? pos.get(f.tgt) : null, { byUid, pos });
  }
  // fx: rings, deaths, labels
  for (const f of S.fx) {
    const age = now - f.t; if (age < 0) continue;
    if ((f.k === 'ring' || f.k === 'dash') && castKeys.has(f.t + '|' + f.x + '|' + f.y)) continue;
    if (f.k === 'ring' && age < 0.7) {
      g.globalAlpha = 1 - age / 0.7;
      g.strokeStyle = f.heal ? '#7dffb0' : TEAM_COL[f.team]; g.lineWidth = 4;
      g.beginPath(); g.arc(f.x, f.y, f.r * (0.6 + age), 0, 7); g.stroke();
      if (f.fill) { g.fillStyle = TEAM_COL[f.team] + '33'; g.fill(); }
      if (f.label) { g.fillStyle = '#fff'; g.font = '600 17px Inter,sans-serif'; g.textAlign = 'center'; g.fillText(f.label, f.x, f.y - 40 - age * 30); }
      g.globalAlpha = 1;
    } else if (f.k === 'dash' && age < 0.7) {
      g.globalAlpha = 1 - age / 0.7; g.fillStyle = '#fff'; g.font = '600 17px Inter,sans-serif'; g.textAlign = 'center'; g.fillText(f.label, f.x, f.y - 40 - age * 30); g.globalAlpha = 1;
    } else if (f.k === 'death' && age < 0.8) {
      g.globalAlpha = 1 - age / 0.8; g.strokeStyle = '#fff'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(f.x - 14, f.y - 14); g.lineTo(f.x + 14, f.y + 14); g.moveTo(f.x + 14, f.y - 14); g.lineTo(f.x - 14, f.y + 14); g.stroke(); g.globalAlpha = 1;
    } else if (f.k === 'recalled' && age < 0.8) {
      g.globalAlpha = 1 - age / 0.8; g.fillStyle = '#9ff3ff'; g.fillRect(f.x - 12, f.y - 70 + age * 40, 24, 90 - age * 40); g.globalAlpha = 1;
    } else if (f.k === 'buy' && age < 0.8) {
      // A bought item pops up over the champion, stacked when several are bought at once.
      const n = S.fx.filter(o => o.k === 'buy' && o.src === f.src && o.t === f.t), i = n.indexOf(f), p = pos.get(f.src) || f;
      g.globalAlpha = Math.min(1, (0.8 - age) * 4); sprite(g, ITEMICON.canvas(f.item), p.x + (i - (n.length - 1) / 2) * 36, p.y - 60 - age * 30, 32, 32); g.globalAlpha = 1;
    } else if (f.k === 'boom' && age < 0.8) {
      g.globalAlpha = 1 - age / 0.8; g.strokeStyle = '#ffb347'; g.lineWidth = 6; g.beginPath(); g.arc(f.x, f.y, (f.big ? 80 : 40) + age * 120, 0, 7); g.stroke(); g.globalAlpha = 1;
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (mini) drawMinimap(g, S, W);
}

function newMatchState() {
  return OMM.createMatch({ seed: matchSeed, teams: [
    { name: MY, roster: rosters[0], picks: draft.picks[0], lineup: lineup[0].slice(), tactic: { ...tactic } },
    { name: oppClub, roster: rosters[1], picks: draft.picks[1], lineup: lineup[1].slice(), tactic: { ...oppTactic } }] });
}
function startMatch(isReplay) {
  replaying = !!isReplay;
  if (!isReplay) { matchSeed = EMBED ? EMBED.seed : Math.floor(rng() * 2 ** 31); calls = []; }
  S = newMatchState(); feedSeen = 0; $('feed').innerHTML = ''; cards = null; resultShown = false; paused = false; speed = 1; acc = 0;
  cam.lookUntil = 0; cam.fx = 0; updateCam(S, 0, true);
  renderSpeed(); show('s-match'); updatePanel();
  last = performance.now(); requestAnimationFrame(frame);
}
let acc = 0, last = 0, lastUi = 0, feedSeen = 0;
function doCall(team) {
  if (OMM.coachCall(S, team)) {
    if (!replaying) calls.push({ tick: S.tick, team });
    // Our call: the camera swings to the objective for a few seconds so you see the team heading there.
    if (team === 0) { const m = S.mons[S.teams[0].call.obj]; cam.lx = m.x; cam.ly = m.y; cam.lookUntil = performance.now() + 5000; }
    return true;
  }
  return false;
}
// The AI coach makes the call when it has the numbers, or now and then after the laning phase with even numbers.
function oppCoach() {
  if (replaying || S.tick % 10 || !OMM.canCall(S, 1)) return;
  const al = t => S.champs.filter(c => c.team === t && c.alive).length;
  if (al(1) - al(0) >= 2 || (S.time >= 150 && al(1) >= al(0) && S.rng() < 0.02)) doCall(1);
}
function frame(now) {
  if (!$('s-match').classList.contains('show')) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!paused && !S.over) {
    acc += dt * speed * SIM_RATE; let n = 0;
    while (acc >= DT && n < 400 && !S.over) {
      if (replaying) for (const c of calls) if (c.tick === S.tick) OMM.coachCall(S, c.team);
      OMM.step(S); oppCoach(); acc -= DT; n++;
    }
  }
  updateCam(S, dt, false);
  draw($('map').getContext('2d'), S, S.over ? 1 : Math.min(1, acc / DT), cam, !cam.whole && cam.v < OMM.MAP * 0.85);
  if (now - lastUi > 200) { lastUi = now; updatePanel(); }
  if (S.over && !resultShown) { resultShown = true; updatePanel(); setTimeout(showResult, 1800); }
  requestAnimationFrame(frame);
}
// Item slots (pixel icons) plus last hits and unspent gold.
function invHtml(c, eco) {
  const it = c.items.map(id => `<img src="${ITEMICON.url(id)}" alt="${OMM.ITEM[id].name}" title="${OMM.ITEM[id].name}">`).join('');
  return `<div class="inv">${it}${'<i></i>'.repeat(Math.max(0, OMM.ITEM_SLOTS - c.items.length))}${eco ? `<span class="eco">${c.cs} cs · <b>${Math.floor(c.purse)}g</b></span>` : ''}</div>`;
}
// What our call is doing right now, or how the last one went.
function callStatus(T) {
  if (T.call) {
    const m = S.mons[T.call.obj], left = Math.max(0, Math.ceil(T.call.until - S.time));
    const able = S.champs.filter(c => c.team === 0 && c.alive && !c.retreating && c.recallT <= 0);
    const near = able.filter(c => Math.hypot(c.x - m.x, c.y - m.y) < 380).length;
    const line = T.call.phase === 'gather' ? `<b>Grouping up</b> for the ${m.name}: ${near} of ${able.length} there · ${left}s`
      : `<b>Going in</b> on the ${m.name}: ${Math.round(m.hp / m.maxHp * 100)}% HP left · ${left}s`;
    return line + (T.call.phase === 'go' ? `<div class="call-bar"><i style="width:${(100 - m.hp / m.maxHp * 100).toFixed(0)}%"></i></div>` : '');
  }
  const last = T.callLog[T.callLog.length - 1];
  if (!last) return 'The team drops what it is doing, groups up and takes the Colossus (or the Warden if it is down).';
  const nm = S.mons[last.obj].name;
  return last.how === 'took' ? `<span class="ok">Last call worked: took the ${nm} in ${Math.round(last.end - last.at)}s.</span>`
    : `<span class="bad">Last call failed: ${({ lost: `the enemy took the ${nm}`, time: `ran out of time on the ${nm}`, down: 'too many of the team went down' })[last.how]}.</span>`;
}
// ---------- Broadcast panel ----------
// The match screen looks like an esports broadcast: a scoreboard bar, a player card per champion (sides on desktop,
// lane-by-lane matchups on phones), a kill feed and big callouts over the map, and a play-by-play log. All of it only
// reads the sim state; nothing here feeds back into the match.
const PIX = {
  sword: '......##.....###....###.#..###...####.....##.....#.##...#...#...',
  coin: '..####...#....#.#..##..##..##..##..##..##..##..#.#....#...####..',
  tower: '#.#..#.#########.######..##..##..##..##..######..######.########',
  skull: '.######.#########..##..##..##..#########.##..##..######..#.##.#.',
  arrow: '...#........##..#######.###############.....##.......#..........',
};
const pix = k => `<svg class="px" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${[...PIX[k]].map((ch, i) => ch === '#' ? `<rect x="${i % 8}" y="${i >> 3}" width="1" height="1"/>` : '').join('')}</svg>`;
const kGold = g => (g / 1000).toFixed(1) + 'k';
const ROLE_TAG = { Top: 'Top', Jungle: 'Jgl', Mid: 'Mid', Carry: 'Carry', Support: 'Sup' };
const sprUrl = c => SPR.has(c.def.id) ? SPR.champ(c.def.id).url : '';
let cards = null, overlay = null;
function buildBroadcast() {
  const names = [S.teams[0].name, S.teams[1].name];
  for (const t of [0, 1]) { $('sbAb' + t).textContent = abbr(names[t]); $('sbNm' + t).textContent = names[t]; }
  $('sbLive').textContent = replaying ? 'Replay' : 'Live'; $('sbLive').classList.toggle('rp', replaying);
  $('callsBox').hidden = replaying;
  const bm = $('bm'); for (const el of [...bm.querySelectorAll('.pcard,.role')]) el.remove();
  cards = new Map();
  const byRole = t => S.champs.filter(c => c.team === t).sort((a, b) => OMM.ROLES.indexOf(a.role) - OMM.ROLES.indexOf(b.role));
  const sides = [byRole(0), byRole(1)];
  sides[0].forEach((c, i) => {
    const r = document.createElement('div'); r.className = 'role r' + (i + 1); r.textContent = ROLE_TAG[c.role] || c.role; bm.appendChild(r);
  });
  for (const t of [0, 1]) sides[t].forEach((c, i) => {
    const el = document.createElement('div'); el.className = `pcard t${t} pc${t} r${i + 1}`; el.style.setProperty('--cc', c.def.color);
    const face = typeof PORTRAIT === 'undefined' ? '' : `<img class="face" src="${PORTRAIT.url(c.player.id || c.player.name, { colors: KIT[t] })}" alt="">`;
    el.innerHTML = `<div class="por"><img src="${sprUrl(c)}" alt="">${face}<span class="lv"></span><span class="rs"></span></div>
      <div class="who"><b>${esc(c.player.name)}</b><small>${esc(c.def.name)} · ${esc(c.role)}</small></div>
      <div class="ln"><span class="kda"></span><span class="cs"></span><span class="g"></span></div>
      <div class="hp"><i></i></div><div class="inv"></div>`;
    el.setAttribute('aria-label', `${c.player.name}, ${c.def.name}`);
    bm.appendChild(el);
    const q = s => el.querySelector(s);
    cards.set(c.uid, { el, c, lv: q('.lv'), rs: q('.rs'), kda: q('.kda'), cs: q('.cs'), g: q('.g'), hp: q('.hp i'), inv: q('.inv'), items: null, k: -1 });
  });
  overlay = { kills: [], queue: [], until: 0 };
  $('kfeed').innerHTML = ''; $('callout').innerHTML = '';
}
function updateCards() {
  for (const v of cards.values()) {
    const c = v.c;
    v.el.classList.toggle('dead', !c.alive);
    v.lv.textContent = c.level;
    v.rs.textContent = c.alive ? '' : Math.max(0, Math.ceil(c.respawnAt - S.time));
    v.kda.textContent = `${c.kills}/${c.deaths}/${c.assists}`;
    if (v.k >= 0 && c.kills > v.k) { v.el.classList.remove('flash'); void v.el.offsetWidth; v.el.classList.add('flash'); }
    v.k = c.kills;
    v.cs.textContent = c.cs + ' cs'; v.g.textContent = kGold(c.gold);
    v.hp.style.width = (c.alive ? c.hp / c.maxHp * 100 : 0).toFixed(0) + '%';
    const key = c.items.join();
    if (key !== v.items) {
      v.items = key;
      v.inv.innerHTML = c.items.map(id => `<img src="${ITEMICON.url(id)}" alt="${OMM.ITEM[id].name}" title="${OMM.ITEM[id].name}">`).join('') + '<i></i>'.repeat(Math.max(0, OMM.ITEM_SLOTS - c.items.length));
    }
  }
}
// Kill feed (top right of the map) and big callouts for the moments a caster would shout about.
function champByUid(uid) { const v = cards.get(uid); return v ? v.c : null; }
function overlayEvents(list) {
  const now = performance.now();
  for (const e of list) {
    if (e.type === 'kill') {
      const k = champByUid(e.killer), v = champByUid(e.victim);
      if (v) overlay.kills.unshift({ at: now, team: e.team, k, v });
      if (k && !overlay.fb) { overlay.fb = true; callout(e.team, 'First blood', `${k.player.name} (${k.def.name}) took down ${v ? v.def.name : ''}`, k); }
      else if (v && S.champs.every(c => c.team !== v.team || !c.alive)) callout(e.team, 'Ace', `${S.teams[e.team].name} took down all five`, k);
      else if (k && k.streak >= 3 && k.streak <= 5) callout(e.team, k.streak + '-kill streak', `${k.player.name} on ${k.def.name}`, k);
    } else if (e.type === 'tower') callout(e.team, 'Tower destroyed', e.text);
    else if (e.type === 'objective') callout(e.team, e.obj === 'colossus' ? 'Colossus slain' : 'Warden slain', S.teams[e.team].name + (e.obj === 'colossus' ? ' gain 45s of siege power' : ' gain +7% damage'));
    else if (e.type === 'spawn' && e.obj === 'colossus') callout(null, 'Colossus up', 'It has appeared in its river pit');
    else if (e.type === 'fight' && e.team != null) callout(e.team, 'Teamfight won', e.text.replace(/^.* won a teamfight /, 'Won ').replace(/^Won at/, 'At'));
    else if (e.type === 'call') callout(e.team, 'Coach call', e.text.replace(/^.*coach: /, ''));
    else if (e.type === 'end') callout(e.team, S.byPoints ? 'Win on points' : 'Core destroyed', `${S.teams[e.team].name} win the match`);
  }
}
function callout(team, title, sub, champ) {
  overlay.queue.push({ team, title, sub, champ, t: S.time });
  if (overlay.queue.length > 2) overlay.queue.splice(0, overlay.queue.length - 2); // at high speed, keep only the latest
}
function updateOverlay() {
  const now = performance.now();
  overlay.kills = overlay.kills.filter(k => now - k.at < 5000).slice(0, 4);
  const sig = overlay.kills.map(k => k.at).join();
  if (sig !== overlay.sig) {
    overlay.sig = sig;
    $('kfeed').innerHTML = overlay.kills.map(({ team, k, v }) => `<div class="kf t${team}">${k ? `<img src="${sprUrl(k)}" alt="">` : `<span class="x">${pix('tower')}</span>`}<span class="ar">${pix(k ? 'sword' : 'skull')}</span><img class="vi" src="${sprUrl(v)}" alt=""></div>`).join('');
  }
  // At 4x and 8x a callout that waited too long is stale: drop it rather than show old news.
  while (overlay.queue.length && S.time - overlay.queue[0].t > 8) overlay.queue.shift();
  if (now >= overlay.until && overlay.queue.length) {
    const { team, title, sub, champ } = overlay.queue.shift();
    $('callout').innerHTML = `<div class="co ${team == null ? 'neu' : 't' + team}">${champ ? `<img src="${sprUrl(champ)}" alt="">` : ''}<div><span class="ck">${esc(title)}</span><span class="cs">${esc(sub)}</span></div></div>`;
    overlay.until = now + 2400;
  } else if (now >= overlay.until && $('callout').firstChild) $('callout').innerHTML = '';
}
function updatePanel() {
  if (!cards) buildBroadcast();
  let g = [0, 0]; for (const c of S.champs) g[c.team] += c.gold;
  for (const t of [0, 1]) {
    const T = S.teams[t];
    $('k' + t).textContent = T.kills;
    $('tw' + t).innerHTML = pix('tower') + T.towers; $('tw' + t).title = `${T.towers} tower${T.towers === 1 ? '' : 's'} destroyed`;
    $('gd' + t).innerHTML = pix('coin') + kGold(g[t]);
    const chips = [];
    if (T.wardenStacks) chips.push(`<span class="chip gold" title="Warden stacks">Warden ${[1, 2, 3].map(i => `<i class="pip ${i <= T.wardenStacks ? 'on' : ''}"></i>`).join('')}</span>`);
    if (T.siegeUntil > S.time) chips.push(`<span class="chip gold">Siege ${Math.ceil(T.siegeUntil - S.time)}s</span>`);
    if (T.call) chips.push(`<span class="chip call">${T.call.phase === 'gather' ? 'Grouping' : 'Taking'} ${S.mons[T.call.obj].name}</span>`);
    $('chips' + t).innerHTML = chips.join('');
  }
  $('clock').textContent = OMM.fmt(S.time);
  const gd = g[0] - g[1];
  $('lead').innerHTML = Math.abs(gd) < 100 ? 'Gold even' : `<span class="${gd > 0 ? 'tide' : 'ember'}">${esc(abbr(S.teams[gd > 0 ? 0 : 1].name))} +${kGold(Math.abs(gd))}</span>`;
  $('goldBar').style.width = (g[0] + g[1] ? g[0] / (g[0] + g[1]) * 100 : 50).toFixed(1) + '%';
  const T = S.teams[0];
  $('callsLeft').textContent = `${T.callsLeft} of ${OMM.CALLS} left`;
  const tgt = OMM.callTarget(S), btn = $('callBtn');
  btn.disabled = replaying || !OMM.canCall(S, 0);
  btn.textContent = T.call ? `Taking the ${S.mons[T.call.obj].name}…` : tgt ? `Take the ${tgt.name}` : 'No objective up';
  $('callSt').innerHTML = callStatus(T);
  updateCards();
  const ev = S.events;
  if (ev.length > feedSeen) {
    const f = $('feed'), fresh = ev.slice(feedSeen);
    for (const e of fresh) {
      const d = document.createElement('div');
      d.className = (e.type === 'objective' || e.type === 'spawn' ? 'obj' : e.type === 'item' ? 'item' : e.team != null ? 't' + e.team : '') + (e.type === 'call' ? ' call' : '');
      d.innerHTML = `<time>${OMM.fmt(e.t)}</time>`; d.append(document.createTextNode(e.text));
      f.prepend(d);
    }
    // Skipping to the result dumps the rest of the match at once: no callouts for that.
    if (fresh.length <= 12) overlayEvents(fresh); else { overlay.fb = true; overlay.queue = []; }
    feedSeen = ev.length;
  }
  updateOverlay();
}
const SPEEDS = [['Pause', 0], ['1x', 1], ['2x', 2], ['4x', 4], ['8x', 8]];
function renderSpeed() {
  $('speed').innerHTML = SPEEDS.map(([l, v]) => `<button data-s="${v}" class="${(v === 0 ? paused : !paused && speed === v) ? 'on' : ''}">${l}</button>`).join('') + '<button data-s="skip">Skip to result</button>'
    + `<button data-s="view" class="${cam.whole ? 'on' : ''}">Whole map</button>`
    + `<button data-s="full" class="${full ? 'on' : ''}" aria-pressed="${full}">${full ? 'Exit fullscreen' : 'Fullscreen'}</button>`;
}
// ---------- Fullscreen ----------
// Fills the screen with the scoreboard, map, controls and cards. Inside the app (this page sits in the shell's frame)
// the shell does the real work: it hides its own bar and asks the browser for fullscreen where it can. iPhone Safari
// has no Fullscreen API for pages, so there (and in the home-screen app) the CSS layout alone hides everything else.
let full = false, ownFs = false;
const shellFull = (() => { try { return window.parent !== window && typeof window.parent.OMM_FULLSCREEN === 'function' ? window.parent.OMM_FULLSCREEN : null; } catch (e) { return null; } })();
function setFull(on, fromOutside) {
  full = !!on; document.body.classList.toggle('bc-full', full); renderSpeed();
  if (!fromOutside) {
    if (shellFull) { try { shellFull(full); } catch (e) {} }
    else {
      const el = document.documentElement, rq = el.requestFullscreen || el.webkitRequestFullscreen;
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement, ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (full && rq && !fsEl) { try { const pr = rq.call(el); ownFs = true; if (pr && pr.catch) pr.catch(() => { ownFs = false; }); } catch (e) { ownFs = false; } }
      else if (!full && fsEl && ex) { ownFs = false; try { ex.call(document); } catch (e) {} }
    }
  }
  if (S) { lastUi = 0; }
}
// The shell (or Esc / the system's own exit) can end fullscreen from outside.
window.OMM_SET_FULL = on => setFull(on, true);
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => {
  if (!(document.fullscreenElement || document.webkitFullscreenElement) && ownFs) { ownFs = false; if (full) setFull(false, true); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && full && !ownFs) setFull(false); });
$('speed').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; buzz('light');
  const v = b.dataset.s;
  if (v === 'view') { cam.whole = !cam.whole; cam.lookUntil = 0; }
  else if (v === 'full') { setFull(!full); return; }
  else if (v === 'skip') { while (!S.over) { if (replaying) for (const c of calls) if (c.tick === S.tick) OMM.coachCall(S, c.team); OMM.step(S); oppCoach(); } }
  else if (+v === 0) paused = !paused; else { speed = +v; paused = false; }
  renderSpeed();
};
$('callBtn').onclick = () => { buzz('heavy'); doCall(0); updatePanel(); };

// ---------- Result ----------
function showResult() {
  if (full) setFull(false);
  if (!replaying) bumpPlayed();
  showPlayed();
  const win = S.winner === 0;
  const an = OMM.analyze(S, draft.picks);
  $('banner').className = 'banner' + (win ? '' : ' lose');
  $('banner').innerHTML = `<h1>${win ? 'Victory' : 'Defeat'}</h1><p style="font-size:17px;margin:8px 0 0">${win ? esc(MY) : esc(oppClub)} won in ${OMM.fmt(S.time)}${S.byPoints ? ' on points' : ''}. Kills ${S.teams[0].kills} to ${S.teams[1].kills}, towers ${S.teams[0].towers} to ${S.teams[1].towers}. MVP: <b>${an.mvp.def.name}</b> (${esc(an.mvp.player.name)}, ${an.mvp.kills}/${an.mvp.deaths}/${an.mvp.assists}).</p>`;
  $('stand').innerHTML = an.standouts.length ? an.standouts.map(r => `<li class="${r.team ? 'ember' : 'tide'}"><span style="color:var(--ink)">${esc(r.text)}</span></li>`).join('') : '<li class="mute">No single stat stood out this match.</li>';
  $('why').innerHTML = an.reasons.map(r => `<li class="${r.team == null ? '' : r.team ? 'ember' : 'tide'}"><span style="color:var(--ink)">${esc(r.text)}</span></li>`).join('');
  const keys = S.events.filter(e => ['fight', 'objective', 'tower', 'end', 'call'].includes(e.type));
  const fb = S.events.find(e => e.type === 'kill' && e.killer);
  if (fb) keys.unshift(Object.assign({}, fb, { text: 'First blood: ' + fb.text }));
  keys.sort((a, b) => a.t - b.t);
  $('moments').innerHTML = keys.map(e => `<div style="padding:4px 0;border-bottom:1px solid var(--line)"><span class="mute" style="font-variant-numeric:tabular-nums">${OMM.fmt(e.t)}</span> <span class="${e.type === 'objective' ? '' : e.team === 0 ? 'tide' : e.team === 1 ? 'ember' : ''}">${esc(e.text)}</span></div>`).join('');
  $('stats').innerHTML = '<tr><th>Champion</th><th>Player</th><th>K/D/A</th><th>CS</th><th>Damage</th><th>Healing</th><th>Gold</th><th>Lvl</th><th>Items</th></tr>' +
    S.champs.map(c => `<tr><td class="${c.team ? 'ember' : 'tide'}">${c.def.name}</td><td>${esc(c.player.name)}</td><td>${c.kills}/${c.deaths}/${c.assists}</td><td>${c.cs}</td><td>${Math.round(c.dmgDealt / 100) / 10}k</td><td>${Math.round(c.healed / 100) / 10}k</td><td>${Math.round(c.gold / 100) / 10}k</td><td>${c.level}</td><td>${invHtml(c, false)}</td></tr>`).join('');
  show('s-result');
  drawGraph();
  if (EMBED && !replaying && EMBED.onResult) EMBED.onResult({ winner: S.winner, kills: [S.teams[0].kills, S.teams[1].kills],
    towers: [S.teams[0].towers, S.teams[1].towers], durationS: Math.round(S.time), byPoints: !!S.byPoints,
    mvp: { champion: an.mvp.def.name, player: an.mvp.player.name, team: an.mvp.team },
    // One stat line per champion, for the players' profiles (the app reports the home side's).
    lines: S.champs.map(c => ({ playerId: c.player.id, team: c.team, champion: c.def.id, kills: c.kills, deaths: c.deaths, assists: c.assists,
      cs: c.cs, gold: Math.round(c.gold), damage: Math.round(c.dmgDealt), healed: Math.round(c.healed), level: c.level, items: c.items.slice() })) });
}
let graphObs = null;
function drawGraph() {
  const svg = $('graph'); const W = svg.clientWidth || 600, H = 200, P = 28;
  const pts = [{ t: 0, d: 0 }, ...S.goldHist];
  const maxT = Math.max(1, pts[pts.length - 1].t), maxD = Math.max(1000, ...pts.map(p => Math.abs(p.d)));
  const X = t => P + (W - P - 8) * t / maxT, Y = d => H / 2 - (H / 2 - 14) * d / maxD;
  const line = pts.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.d).toFixed(1)).join(' ');
  const area = line + ` L${X(maxT)} ${H / 2} L${X(0)} ${H / 2} Z`;
  const k = Math.round(maxD / 100) / 10;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<defs><clipPath id="up"><rect x="0" y="0" width="${W}" height="${H / 2}"/></clipPath><clipPath id="dn"><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath></defs>
    <path d="${area}" fill="#3a9cff44" clip-path="url(#up)"/><path d="${area}" fill="#ff5b3d44" clip-path="url(#dn)"/>
    <line x1="${P}" x2="${W - 8}" y1="${H / 2}" y2="${H / 2}" stroke="#97a2b6" stroke-dasharray="3 4"/>
    <path d="${line}" fill="none" stroke="#e9edf4" stroke-width="2"/>
    <text x="2" y="16" fill="#3a9cff" font-size="12">+${k}k</text><text x="2" y="${H - 6}" fill="#ff5b3d" font-size="12">+${k}k</text>
    <text x="${W - 8}" y="${H - 6}" fill="#97a2b6" font-size="12" text-anchor="end">${OMM.fmt(maxT)}</text>`;
}
graphObs = new ResizeObserver(() => { if (S && $('s-result').classList.contains('show')) drawGraph(); });
graphObs.observe($('graph'));

$('again').onclick = () => { if (EMBED) { EMBED.onAgain && EMBED.onAgain(); return; } newClubs(true); renderSetup(); startDraft(); };
$('rematch').onclick = () => startDraft();
$('replay').onclick = () => startMatch(true);
$('goDraft').onclick = startDraft;
$('newOpp').onclick = () => { newClubs(true); renderSetup(); };
$('goMatch').onclick = () => startMatch(false);

// ---------- Boot ----------
newClubs(false); renderSetup();
{
  // Phone view (standalone page only): shows this page in a 390x844 frame so the phone layout can be checked on a PC.
  const inFrame = (() => { try { return window.parent !== window; } catch (e) { return true; } })();
  if (EMBED || inFrame) $('phoneTog').style.display = 'none';
  else {
    let frame = null;
    const set = on => {
      try { store && store.setItem('omm.phoneView', on ? '1' : ''); } catch (e) {}
      $('phoneView').checked = on;
      if (on && !frame) {
        frame = document.createElement('div'); frame.className = 'phoneframe';
        frame.innerHTML = `<label class="phonetog"><input type="checkbox" checked> Phone view (390 × 844)</label><iframe title="Phone view" src="${esc(location.href.split('#')[0])}"></iframe>`;
        frame.querySelector('input').onchange = () => set(false);
        document.body.appendChild(frame); document.body.style.overflow = 'hidden';
      } else if (!on && frame) { frame.remove(); frame = null; document.body.style.overflow = ''; }
    };
    $('phoneView').onchange = e => set(e.target.checked);
    let saved = false; try { saved = !!(store && store.getItem('omm.phoneView')); } catch (e) {}
    if (saved) set(true);
  }
}
if (EMBED) {
  // One server match per embed: no free rematches or opponent rerolls, and the shell owns the header.
  document.querySelector('header.top').style.display = 'none';
  $('rematch').hidden = true; $('newOpp').hidden = true;
  $('again').textContent = 'Back to the match lobby';
  for (const el of document.querySelectorAll('h3.tide, .score .tide.small')) if (el.textContent === 'Tide') el.textContent = MY;
  const hp = document.querySelectorAll('.hero p');
  hp[0].innerHTML = `You manage <b class="tide">${esc(MY)}</b> against <b class="ember">${esc(oppClub)}</b>. Draft five champions, set your tactics, then watch the match. You get three coaching calls: each one sends the team to take the Colossus (or the Warden).`;
  hp[1].textContent = 'Exhibition vs CPU. Your starting five from the Team tab play. Only the first result counts.';
}
{
  // Hero preview: a real match, 50 seconds in.
  const r2 = OMM.makeRng(7);
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) OMM.applyDraft(d, OMM.aiChoice(d, OMM.DRAFT_ORDER[d.step][1], rosters, r2));
  const P = OMM.createMatch({ seed: 99, teams: [{ name: MY, roster: rosters[0], picks: d.picks[0], tactic: { aggr: 'balanced', focus: 'teamfight' } }, { name: oppClub, roster: rosters[1], picks: d.picks[1], tactic: { aggr: 'aggressive', focus: 'teamfight' } }] });
  OMM.runToEnd(P, 52);
  const hc = $('heroMap'); const f = actionFocus(P, null), h = FOLLOW_V / 2;
  draw(hc.getContext('2d'), P, 1, { x: Math.max(h, Math.min(OMM.MAP - h, f.x)), y: Math.max(h, Math.min(OMM.MAP - h, f.y)), v: FOLLOW_V });
}
}
