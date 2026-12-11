{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { CHAMP, CHAMPS, DT } = OMM;
const SIM_RATE = 1.6; // sim seconds per real second at 1x
const TEAM_COL = ['#3a9cff', '#ff5b3d'];

const ICON = {
  Tank: 'M20 7 L31 11 V20 C31 27 26 31 20 34 C14 31 9 27 9 20 V11 Z',
  Fighter: 'M26 8 L32 8 L32 14 L19 27 L13 21 Z M11 23 L17 29 L13 33 L7 27 Z',
  Assassin: 'M25 7 A14 14 0 1 0 33 28 A10.5 10.5 0 1 1 25 7 Z',
  Mage: 'M20 5 L23.5 16.5 L35 20 L23.5 23.5 L20 35 L16.5 23.5 L5 20 L16.5 16.5 Z',
  Marksman: 'M20 8 A12 12 0 1 1 19.9 8 Z M20 12.5 A7.5 7.5 0 1 0 20.1 12.5 Z M20 16.5 A3.5 3.5 0 1 1 19.9 16.5 Z',
  Support: 'M16.5 8 H23.5 V16.5 H32 V23.5 H23.5 V32 H16.5 V23.5 H8 V16.5 H16.5 Z',
};
const glyph = c => `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="9" fill="${c.color}"/><path d="${ICON[c.cls]}" fill="#0d1118" fill-opacity=".8" fill-rule="evenodd"/></svg>`;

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
    <div class="pl"><span class="small mute">${p.role}</span><div><b>${esc(p.name)}</b><div class="stats">${OMM.STATS.map(k => `<span class="${p.stats[k] >= 80 ? 'hi' : ''}" title="${OMM.STAT_NAMES[k]}">${k} ${p.stats[k]}</span>`).join('')}</div><div class="mast">${p.mastery.map(id => glyph(CHAMP[id]) + `<span class="small mute">${CHAMP[id].name} ${p.mast[id]}</span>`).join(' ')}</div></div><span class="ovr">${p.rating}</span></div>`).join('') + `</div>`;
}
function renderSetup() {
  $('clubs').innerHTML = rosterHtml(rosters[0], MY + ' (your club)', '') + rosterHtml(rosters[1], oppClub, 'red');
  showPlayed();
}

// ---------- Draft ----------
function startDraft() {
  draft = OMM.newDraft(); sel = null; turnStart = performance.now();
  show('s-draft'); renderDraft();
  clearInterval(draftTimer); draftTimer = setInterval(draftTick, 200);
}
const myTurn = () => draft.step < OMM.DRAFT_ORDER.length && OMM.DRAFT_ORDER[draft.step][1] === 0;
const suggestion = () => OMM.aiChoice(draft, 0, rosters, OMM.makeRng(draft.step * 7919 + 13));
function lock(id) {
  OMM.applyDraft(draft, id); sel = null; turnStart = performance.now();
  if (draft.step >= OMM.DRAFT_ORDER.length) { clearInterval(draftTimer); setTimeout(startTactics, 600); }
  renderDraft();
}
function draftTick() {
  if (draft.step >= OMM.DRAFT_ORDER.length) return;
  const el = (performance.now() - turnStart) / 1000;
  if (!myTurn()) { if (el > 0.9) lock(OMM.aiChoice(draft, 1, rosters, rng)); return; }
  const left = Math.max(0, 30 - el);
  $('timer').textContent = Math.ceil(left);
  if (left <= 0) lock(sel || suggestion());
}
function renderDraft() {
  const done = draft.step >= OMM.DRAFT_ORDER.length;
  const [kind, team] = done ? ['', 0] : OMM.DRAFT_ORDER[draft.step];
  const cnt = { b: [0, 0], p: [0, 0] };
  $('seq').innerHTML = OMM.DRAFT_ORDER.map(([k, t], i) => `<i class="${i < draft.step ? (k === 'ban' ? 'b' : 'p') + t : ''} ${i === draft.step ? 'now' : ''}" title="${k} ${t ? oppClub : MY}"></i>`).join('');
  $('phase').textContent = done ? 'Draft complete' : (draft.step < 4 ? 'Ban phase 1' : draft.step < 10 ? 'Pick phase 1' : draft.step < 12 ? 'Ban phase 2' : 'Pick phase 2');
  $('turnText').innerHTML = done ? 'Locked in' : team === 0 ? `Your ${kind}` : `<span class="ember">${esc(oppClub)}</span> is ${kind === 'ban' ? 'banning' : 'picking'}…`;
  $('timer').textContent = done || team ? '' : '30';
  $('autoDraft').disabled = done;
  for (const t of [0, 1]) {
    $('bans' + t).innerHTML = [0, 1, 2].map(i => { const id = draft.bans[t][i]; return `<span class="${id ? 'x' : ''}" title="${id ? CHAMP[id].name : ''}">${id ? glyph(CHAMP[id]) : ''}</span>`; }).join('');
    $('picks' + t).innerHTML = [0, 1, 2, 3, 4].map(i => { const id = draft.picks[t][i]; const c = id && CHAMP[id]; return `<div class="slot">${c ? glyph(c) + `<span>${c.name}<span class="who">${c.cls} · ${c.roles.join('/')}</span></span>` : '<span class="mute small">…</span>'}</div>`; }).join('');
  }
  const taken = new Set([...draft.bans[0], ...draft.bans[1], ...draft.picks[0], ...draft.picks[1]]);
  const sug = !done && myTurn() ? suggestion() : null;
  $('grid').innerHTML = CHAMPS.map(c => {
    const fans = rosters[0].filter(p => p.mastery.includes(c.id)).map(p => p.name);
    return `<button class="card ${taken.has(c.id) ? 'gone' : ''} ${sel === c.id ? 'sel' : ''}" data-id="${c.id}" aria-pressed="${sel === c.id}">
      ${c.id === sug ? '<span class="sug">Plan</span>' : ''}${glyph(c)}<span class="nm">${c.name}</span><span class="cl">${c.cls} · ${c.roles.join('/')}</span>
      ${fans.length ? `<span class="star">★ ${esc(fans.join(', '))}</span>` : ''}</button>`;
  }).join('');
  renderDetail(sel || sug);
}
function renderDetail(id) {
  const d = $('detail');
  if (!id) { d.innerHTML = '<div></div><div class="mute">Waiting…</div><div></div>'; return; }
  const c = CHAMP[id];
  const strong = OMM.COUNTERS[c.cls].join(', ');
  const weak = Object.keys(OMM.COUNTERS).filter(k => OMM.COUNTERS[k].includes(c.cls)).join(', ');
  const fans = rosters[0].filter(p => p.mastery.includes(c.id));
  const foes = rosters[1].filter(p => p.mastery.includes(c.id));
  const can = myTurn() && draft.step < OMM.DRAFT_ORDER.length;
  const kind = can ? OMM.DRAFT_ORDER[draft.step][0] : '';
  d.innerHTML = `${glyph(c)}<div><h3>${c.name} <span class="small mute">${c.cls} · ${c.roles.join(' / ')}</span></h3>
    <div><b>${c.ab.name}.</b> ${c.desc}</div>
    <div class="small mute">Strong vs ${strong}${weak ? `; weak vs ${weak}` : ''}. ${c.tags.map(t => `<span class="tag">${t}</span>`).join('')}</div>
    <div class="small">${fans.length ? `<span class="tide">★ Mastered by ${esc(fans.map(p => p.name + ' (' + p.role + ', ' + p.mast[c.id] + ')').join(', '))}</span> ` : ''}${foes.length ? `<span class="ember">Their ${esc(foes.map(p => p.name + ' (' + p.role + ')').join(', '))} plays this</span>` : ''}</div></div>
    ${can ? `<button class="primary" id="lockBtn" ${CHAMP[id] && !OMM.available(draft).some(a => a.id === id) ? 'disabled' : ''}>${kind === 'ban' ? 'Ban' : 'Pick'} ${c.name}</button>` : '<span></span>'}`;
  const b = $('lockBtn'); if (b) b.onclick = () => lock(id);
}
$('grid').addEventListener('click', e => {
  const b = e.target.closest('.card'); if (!b) return;
  if (sel === b.dataset.id && myTurn()) { lock(sel); return; }
  sel = b.dataset.id; renderDraft();
});
$('autoDraft').onclick = () => {
  while (draft.step < OMM.DRAFT_ORDER.length) { const t = OMM.DRAFT_ORDER[draft.step][1]; OMM.applyDraft(draft, t === 0 ? suggestion() : OMM.aiChoice(draft, 1, rosters, rng)); }
  clearInterval(draftTimer); renderDraft(); setTimeout(startTactics, 500);
};

// ---------- Tactics ----------
const AGGR = { safe: 'Only fight with a clear edge and back off early. Fewer deaths, slower games.', balanced: 'Take even fights, retreat at about a quarter health.', aggressive: 'Fight at a slight disadvantage and chase low targets. High risk, fast games.' };
const FOCUS = { objectives: 'Contest the Warden and Colossus whenever they spawn.', teamfight: 'Group as five early and force fights in mid.', split: 'Your best side-laner pushes alone while four group elsewhere.' };
function seg(el, opts, cur, onPick, help, helpEl) {
  $(el).innerHTML = Object.keys(opts).map(k => `<button class="${k === cur ? 'on' : ''}" data-k="${k}" aria-pressed="${k === cur}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
  $(helpEl).textContent = help[cur];
  $(el).onclick = e => { const b = e.target.closest('button'); if (!b) return; onPick(b.dataset.k); };
}
function renderTactics() {
  seg('aggr', AGGR, tactic.aggr, k => { tactic.aggr = k; renderTactics(); }, AGGR, 'aggrHelp');
  seg('focus', FOCUS, tactic.focus, k => { tactic.focus = k; renderTactics(); }, FOCUS, 'focusHelp');
}
let lineup = null, swapSel = null;
function renderLineups() {
  $('lineups').innerHTML = [0, 1].map(t => `<div class="club ${t ? 'red' : ''}"><h3 class="${t ? 'ember' : 'tide'}" style="margin-bottom:8px">${t ? esc(oppClub) : esc(MY)}${t ? '' : ' <span class="small mute" style="font-family:Inter;font-weight:400">tap two players to swap champions</span>'}</h3>` + rosters[t].map((p, i) => {
    const c = CHAMP[lineup[t][i]];
    const body = `<span class="small mute">${p.role}</span><div class="mast">${glyph(c)} <b>${c.name}</b> <span class="small mute">${esc(p.name)}</span>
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
function buildStatic() {
  const c = document.createElement('canvas'); c.width = c.height = 1000;
  const g = c.getContext('2d');
  g.fillStyle = '#17241b'; g.fillRect(0, 0, 1000, 1000);
  const r = OMM.makeRng(42);
  for (let i = 0; i < 140; i++) { g.fillStyle = r() < 0.5 ? '#132018' : '#1b2a20'; g.beginPath(); g.arc(r() * 1000, r() * 1000, 14 + r() * 40, 0, 7); g.fill(); }
  // river
  g.strokeStyle = '#1b3a4d'; g.lineWidth = 78; g.lineCap = 'round'; g.beginPath(); g.moveTo(-20, -20); g.lineTo(1020, 1020); g.stroke();
  g.strokeStyle = '#21465c'; g.lineWidth = 40; g.beginPath(); g.moveTo(-20, -20); g.lineTo(1020, 1020); g.stroke();
  // lanes
  g.strokeStyle = '#3b3a2b'; g.lineWidth = 46; g.lineJoin = 'round';
  for (const l of Object.values(OMM.LANES)) { g.beginPath(); g.moveTo(l[0].x, l[0].y); for (const p of l.slice(1)) g.lineTo(p.x, p.y); g.stroke(); }
  g.strokeStyle = '#45432f'; g.lineWidth = 30;
  for (const l of Object.values(OMM.LANES)) { g.beginPath(); g.moveTo(l[0].x, l[0].y); for (const p of l.slice(1)) g.lineTo(p.x, p.y); g.stroke(); }
  // bases
  OMM.BASE.forEach((b, t) => { g.fillStyle = TEAM_COL[t] + '26'; g.beginPath(); g.arc(b.x, b.y, 125, 0, 7); g.fill(); g.strokeStyle = TEAM_COL[t] + '66'; g.lineWidth = 3; g.stroke(); });
  // pits
  for (const p of Object.values(OMM.PITS)) { g.fillStyle = '#0f1d26'; g.beginPath(); g.arc(p.x, p.y, 52, 0, 7); g.fill(); g.strokeStyle = '#f2c14e55'; g.lineWidth = 3; g.stroke(); }
  return c;
}
const lerp = (a, b, f) => a + (b - a) * f;
function hpBar(g, x, y, w, frac, col, shieldFrac) {
  g.fillStyle = '#000000aa'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 7);
  g.fillStyle = col; g.fillRect(x - w / 2, y, w * Math.max(0, frac), 5);
  if (shieldFrac > 0) { g.fillStyle = '#ffffffcc'; g.fillRect(x - w / 2 + w * Math.max(0, frac), y, Math.min(w * (1 - frac), w * shieldFrac), 5); }
}
function draw(g, S, a) {
  if (!staticMap) staticMap = buildStatic();
  g.drawImage(staticMap, 0, 0);
  const now = S.time + a * DT;
  // monsters
  for (const m of Object.values(S.mons)) {
    if (m.alive) {
      g.fillStyle = m.type === 'warden' ? '#d9b84a' : '#c07d3c'; g.beginPath(); g.arc(m.x, m.y, m.r + 6, 0, 7); g.fill();
      g.strokeStyle = '#2a1e05'; g.lineWidth = 3; g.stroke();
      hpBar(g, m.x, m.y - m.r - 20, 60, m.hp / m.maxHp, '#f2c14e', 0);
      g.fillStyle = '#f2c14e'; g.font = '600 18px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillText(m.name, m.x, m.y + m.r + 26);
    } else if (m.spawnAt > S.time) {
      g.fillStyle = '#f2c14e88'; g.font = '600 18px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillText(`${m.name} ${OMM.fmt(m.spawnAt - S.time)}`, m.x, m.y + 6);
    }
  }
  // ground effects
  for (const f of S.effects) { g.fillStyle = TEAM_COL[f.team] + '30'; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); g.strokeStyle = '#ff9a3c88'; g.lineWidth = 2; g.stroke(); }
  // structures
  for (const s of S.units) {
    if (s.kind !== 'tower' && s.kind !== 'core') continue;
    if (!s.alive) { g.fillStyle = '#3a3f48'; g.fillRect(s.x - 10, s.y - 6, 20, 12); continue; }
    const col = TEAM_COL[s.team];
    if (s.kind === 'tower') {
      g.fillStyle = '#0d1118'; g.fillRect(s.x - 17, s.y - 17, 34, 34);
      g.fillStyle = col; g.fillRect(s.x - 13, s.y - 13, 26, 26);
      g.fillStyle = '#0d1118'; g.fillRect(s.x - 5, s.y - 5, 10, 10);
      if (!OMM.structureVulnerable(S, s)) { g.strokeStyle = '#ffffff55'; g.lineWidth = 2; g.strokeRect(s.x - 20, s.y - 20, 40, 40); }
    } else {
      g.fillStyle = col; g.beginPath(); for (let i = 0; i < 6; i++) { const an = Math.PI / 3 * i; g.lineTo(s.x + Math.cos(an) * 30, s.y + Math.sin(an) * 30); } g.closePath(); g.fill();
      g.strokeStyle = '#0d1118'; g.lineWidth = 5; g.stroke();
    }
    if (s.hp < s.maxHp) hpBar(g, s.x, s.y - 32, 44, s.hp / s.maxHp, col, 0);
  }
  // minions
  for (const m of S.units) {
    if (m.kind !== 'minion' || !m.alive) continue;
    const x = lerp(m.px, m.x, a), y = lerp(m.py, m.y, a);
    g.fillStyle = TEAM_COL[m.team]; g.beginPath(); g.arc(x, y, m.ranged ? 5 : 7, 0, 7); g.fill();
    g.strokeStyle = '#0d1118'; g.lineWidth = 2; g.stroke();
  }
  // fx: shots
  for (const f of S.fx) {
    const age = now - f.t;
    if (f.k === 'shot' && age < 0.3) {
      g.globalAlpha = 1 - age / 0.3;
      g.strokeStyle = f.tower ? '#ffe7a3' : f.team < 0 ? '#f2c14e' : TEAM_COL[f.team];
      g.lineWidth = f.big ? 6 : f.tower ? 4 : f.ranged ? 2.5 : 3;
      if (f.ranged) { g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.tx, f.ty); g.stroke(); }
      else { g.beginPath(); g.arc(f.tx, f.ty, 10, 0, 7); g.stroke(); }
      g.globalAlpha = 1;
    }
  }
  // champions
  for (const u of S.champs) {
    if (!u.alive) continue;
    const x = lerp(u.px, u.x, a), y = lerp(u.py, u.y, a);
    g.fillStyle = '#0d1118'; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill();
    g.fillStyle = TEAM_COL[u.team]; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill();
    g.fillStyle = u.def.color; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
    g.fillStyle = '#0d1118'; g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillText(u.def.name.slice(0, 2), x, y + 5);
    hpBar(g, x, y - 34, 42, u.hp / u.maxHp, u.team ? '#ff7a5e' : '#6fb8ff', u.shield / u.maxHp);
    if (u.stunT > 0 || u.rootT > 0) { g.strokeStyle = '#f2c14e'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 26, 0, 7); g.stroke(); }
    if (u.retreating) { g.fillStyle = '#ffffff99'; g.font = '600 12px Inter,sans-serif'; g.fillText('↩', x + 24, y - 20); }
  }
  // fx: rings, deaths, labels
  for (const f of S.fx) {
    const age = now - f.t; if (age < 0) continue;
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
    } else if (f.k === 'boom' && age < 0.8) {
      g.globalAlpha = 1 - age / 0.8; g.strokeStyle = '#ffb347'; g.lineWidth = 6; g.beginPath(); g.arc(f.x, f.y, (f.big ? 80 : 40) + age * 120, 0, 7); g.stroke(); g.globalAlpha = 1;
    }
  }
}

function newMatchState() {
  return OMM.createMatch({ seed: matchSeed, teams: [
    { name: MY, roster: rosters[0], picks: draft.picks[0], lineup: lineup[0].slice(), tactic: { ...tactic } },
    { name: oppClub, roster: rosters[1], picks: draft.picks[1], lineup: lineup[1].slice(), tactic: { ...oppTactic } }] });
}
function startMatch(isReplay) {
  replaying = !!isReplay;
  if (!isReplay) { matchSeed = EMBED ? EMBED.seed : Math.floor(rng() * 2 ** 31); calls = []; }
  S = newMatchState(); feedSeen = 0; $('feed').innerHTML = ''; resultShown = false; paused = false; speed = 1; acc = 0;
  renderSpeed(); show('s-match'); updatePanel();
  last = performance.now(); requestAnimationFrame(frame);
}
let acc = 0, last = 0, lastUi = 0, feedSeen = 0;
function doCall(team, type) {
  if (OMM.coachCall(S, team, type)) { if (!replaying) calls.push({ tick: S.tick, team, type }); return true; }
  return false;
}
function oppCoach() {
  if (replaying || S.tick % 10) return;
  const T = S.teams[1]; if (T.callsLeft <= 0 || (T.call && T.call.until > S.time)) return;
  const al = t => S.champs.filter(c => c.team === t && c.alive).length;
  let gd = 0; for (const c of S.champs) gd += c.team === 1 ? c.gold : -c.gold;
  if (al(1) - al(0) >= 2) doCall(1, 'fight');
  else if (gd < -1800 && S.champs.filter(c => c.team === 1 && c.alive && c.hp / c.maxHp < 0.5).length >= 3) doCall(1, 'retreat');
  else if (S.mons.colossus.alive && al(1) >= al(0) && S.rng() < 0.03) doCall(1, 'objective');
}
function frame(now) {
  if (!$('s-match').classList.contains('show')) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!paused && !S.over) {
    acc += dt * speed * SIM_RATE; let n = 0;
    while (acc >= DT && n < 400 && !S.over) {
      if (replaying) for (const c of calls) if (c.tick === S.tick) OMM.coachCall(S, c.team, c.type);
      OMM.step(S); oppCoach(); acc -= DT; n++;
    }
  }
  draw($('map').getContext('2d'), S, S.over ? 1 : Math.min(1, acc / DT));
  if (now - lastUi > 200) { lastUi = now; updatePanel(); }
  if (S.over && !resultShown) { resultShown = true; updatePanel(); setTimeout(showResult, 1800); }
  requestAnimationFrame(frame);
}
function updatePanel() {
  for (const t of [0, 1]) { $('k' + t).textContent = S.teams[t].kills; $('tw' + t).textContent = `${S.teams[t].towers} tower${S.teams[t].towers === 1 ? '' : 's'}${S.teams[t].wardenStacks ? ' · ' + S.teams[t].wardenStacks + ' Warden' : ''}${S.teams[t].siegeUntil > S.time ? ' · siege' : ''}`; }
  $('clock').textContent = OMM.fmt(S.time);
  let gd = 0; for (const c of S.champs) gd += c.team === 0 ? c.gold : -c.gold;
  $('lead').innerHTML = Math.abs(gd) < 100 ? 'Gold even' : `<span class="${gd > 0 ? 'tide' : 'ember'}">${gd > 0 ? esc(MY) : esc(oppClub)} +${(Math.abs(gd) / 1000).toFixed(1)}k gold</span>`;
  const T = S.teams[0];
  $('callsLeft').textContent = replaying ? 'Replay' : T.call && T.call.until > S.time ? `Active: ${({ fight: 'fight', objective: 'objective', retreat: 'fall back' })[T.call.type]} · ${T.callsLeft} left` : `${T.callsLeft} left`;
  for (const b of document.querySelectorAll('[data-call]')) b.disabled = replaying || S.over || T.callsLeft <= 0 || !!(T.call && T.call.until > S.time);
  $('crows').innerHTML = [0, 1].map(t => S.champs.filter(c => c.team === t).map(c => `
    <div class="cr ${c.alive ? '' : 'dead'}">${glyph(c.def)}<div><b>${c.def.name}</b> <span class="mute">${esc(c.player.name)}${c.alive ? '' : ' · ' + Math.ceil(c.respawnAt - S.time) + 's'}</span>
    <div class="hp"><i style="width:${(c.alive ? c.hp / c.maxHp * 100 : 0).toFixed(0)}%;background:${TEAM_COL[t]}"></i></div></div>
    <span class="lv">L${c.level}</span><span class="kda">${c.kills}/${c.deaths}/${c.assists}</span></div>`).join('')).join('<div class="sep"></div>');
  const ev = S.events;
  if (ev.length > feedSeen) {
    const f = $('feed');
    for (let i = feedSeen; i < ev.length; i++) {
      const e = ev[i]; const d = document.createElement('div');
      d.className = e.type === 'objective' || e.type === 'spawn' ? 'obj' : e.team != null ? 't' + e.team : '';
      d.innerHTML = `<time>${OMM.fmt(e.t)}</time>`; d.append(document.createTextNode(e.text));
      f.prepend(d);
    }
    feedSeen = ev.length;
  }
}
const SPEEDS = [['Pause', 0], ['1x', 1], ['2x', 2], ['4x', 4], ['8x', 8]];
function renderSpeed() {
  $('speed').innerHTML = SPEEDS.map(([l, v]) => `<button data-s="${v}" class="${(v === 0 ? paused : !paused && speed === v) ? 'on' : ''}">${l}</button>`).join('') + '<button data-s="skip">Skip to result</button>';
}
$('speed').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const v = b.dataset.s;
  if (v === 'skip') { while (!S.over) { if (replaying) for (const c of calls) if (c.tick === S.tick) OMM.coachCall(S, c.team, c.type); OMM.step(S); oppCoach(); } }
  else if (+v === 0) paused = !paused; else { speed = +v; paused = false; }
  renderSpeed();
};
for (const b of document.querySelectorAll('[data-call]')) b.onclick = () => { doCall(0, b.dataset.call); updatePanel(); };

// ---------- Result ----------
function showResult() {
  if (!replaying) bumpPlayed();
  showPlayed();
  const win = S.winner === 0;
  const an = OMM.analyze(S, draft.picks);
  $('banner').className = 'banner' + (win ? '' : ' lose');
  $('banner').innerHTML = `<h1>${win ? 'Victory' : 'Defeat'}</h1><p style="font-size:17px;margin:8px 0 0">${win ? esc(MY) : esc(oppClub)} won in ${OMM.fmt(S.time)}${S.byPoints ? ' on points' : ''}. Kills ${S.teams[0].kills} to ${S.teams[1].kills}, towers ${S.teams[0].towers} to ${S.teams[1].towers}. MVP: <b>${an.mvp.def.name}</b> (${esc(an.mvp.player.name)}, ${an.mvp.kills}/${an.mvp.deaths}/${an.mvp.assists}).</p>`;
  $('stand').innerHTML = an.standouts.length ? an.standouts.map(r => `<li class="${r.team ? 'ember' : 'tide'}"><span style="color:var(--ink)">${esc(r.text)}</span></li>`).join('') : '<li class="mute">No single stat stood out this match.</li>';
  $('why').innerHTML = an.reasons.map(r => `<li class="${r.team == null ? '' : r.team ? 'ember' : 'tide'}"><span style="color:var(--ink)">${esc(r.text)}</span></li>`).join('');
  const keys = S.events.filter(e => ['fight', 'objective', 'tower', 'end', 'call'].includes(e.type));
  const fb = S.events.find(e => e.type === 'kill');
  if (fb) keys.unshift(Object.assign({}, fb, { text: 'First blood: ' + fb.text }));
  keys.sort((a, b) => a.t - b.t);
  $('moments').innerHTML = keys.map(e => `<div style="padding:4px 0;border-bottom:1px solid var(--line)"><span class="mute" style="font-variant-numeric:tabular-nums">${OMM.fmt(e.t)}</span> <span class="${e.type === 'objective' ? '' : e.team === 0 ? 'tide' : e.team === 1 ? 'ember' : ''}">${esc(e.text)}</span></div>`).join('');
  $('stats').innerHTML = '<tr><th>Champion</th><th>Player</th><th>K/D/A</th><th>Damage</th><th>Healing</th><th>Gold</th><th>Lvl</th></tr>' +
    S.champs.map(c => `<tr><td class="${c.team ? 'ember' : 'tide'}">${c.def.name}</td><td>${esc(c.player.name)}</td><td>${c.kills}/${c.deaths}/${c.assists}</td><td>${Math.round(c.dmgDealt / 100) / 10}k</td><td>${Math.round(c.healed / 100) / 10}k</td><td>${Math.round(c.gold / 100) / 10}k</td><td>${c.level}</td></tr>`).join('');
  show('s-result');
  drawGraph();
  if (EMBED && !replaying && EMBED.onResult) EMBED.onResult({ winner: S.winner, kills: [S.teams[0].kills, S.teams[1].kills],
    towers: [S.teams[0].towers, S.teams[1].towers], durationS: Math.round(S.time), byPoints: !!S.byPoints,
    mvp: { champion: an.mvp.def.name, player: an.mvp.player.name, team: an.mvp.team } });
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
if (EMBED) {
  // One server match per embed: no free rematches or opponent rerolls, and the shell owns the header.
  document.querySelector('header.top').style.display = 'none';
  $('rematch').hidden = true; $('newOpp').hidden = true;
  $('again').textContent = 'Back to the match lobby';
  for (const el of document.querySelectorAll('h3.tide, .score .tide.small')) if (el.textContent === 'Tide') el.textContent = MY;
  const hp = document.querySelectorAll('.hero p');
  hp[0].innerHTML = `You manage <b class="tide">${esc(MY)}</b> against <b class="ember">${esc(oppClub)}</b>. Ban and pick five champions, set your tactics, then watch the match. You get three coaching calls.`;
  hp[1].textContent = 'Exhibition vs CPU. Your starting five from the Team tab play. Only the first result counts.';
}
{
  // Hero preview: a real match, 50 seconds in.
  const r2 = OMM.makeRng(7);
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) OMM.applyDraft(d, OMM.aiChoice(d, OMM.DRAFT_ORDER[d.step][1], rosters, r2));
  const P = OMM.createMatch({ seed: 99, teams: [{ name: MY, roster: rosters[0], picks: d.picks[0], tactic: { aggr: 'balanced', focus: 'teamfight' } }, { name: oppClub, roster: rosters[1], picks: d.picks[1], tactic: { aggr: 'aggressive', focus: 'teamfight' } }] });
  OMM.runToEnd(P, 52);
  const hc = $('heroMap'); const g = hc.getContext('2d'); g.scale(0.6, 0.6); draw(g, P, 1);
}
}
