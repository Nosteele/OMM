// Champion guide: what each champion does in a match. A list (the Champions tab) and a detail page that opens on top of
// anything (the player sheet, the draft plan editor). Numbers come from champions.json, which build-match.js writes from
// prototype/phase0/src/sim.js, so cooldowns, ranges, power, class stats, counters and builds stay in step with the sim.
// The written parts (when the AI casts, strengths, weaknesses) describe tryAbility() and the class tables in sim.js;
// keep them in step when those change. The stage at the top plays the match's own animations (sprites.js + anims.js).
// Uses no shell globals; needs champions.json, sprites.js, anims.js and item-icons.js.
const ChampionGuide = (() => {
  let data = null, C = {}, I = {};
  const ROLES = ['Top', 'Jungle', 'Mid', 'Carry', 'Support'];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function load() {
    if (data) return data;
    data = await fetch('/champions.json').then(r => r.json());
    C = Object.fromEntries(data.champions.map(c => [c.id, c]));
    I = Object.fromEntries(data.items.map(i => [i.id, i]));
    return data;
  }
  // The player DB still uses placeholder champion ids (champ_<role>_<n>); map them as the server's sim runner does.
  function simId(id) {
    if (C[id]) return id;
    const m = /^champ_([a-z]+)_(\d+)$/.exec(id || ''); if (!m) return null;
    const role = m[1][0].toUpperCase() + m[1].slice(1);
    const pool = data.champions.filter(c => c.roles.includes(role));
    return pool.length ? pool[(+m[2] - 1) % pool.length].id : null;
  }

  // ---------- written guide ----------
  const PLAYS = {
    tollgate: 'The wall. Soaks the first hits of every fight and drags enemies off your carries.',
    ferra: 'A duelist who heals off her own hits and never needs to go home.',
    mothwick: 'A finisher. Waits for someone to get low, then crosses the map to end them.',
    burrowgast: 'The jungle engage. Pops up under the nearest enemy and knocks them flat.',
    inkwell: 'Zone control. Floods choke points with ink and gets scarier the richer he gets.',
    orrery: 'Teamfight burst. One Conjunction on a clumped team swings the fight.',
    harpa: 'Pick-off marksman. Pins one target in place so the rest of the team can collect.',
    cogsley: 'The late-game carry. Shaky early, the most damage on the map once the items are in.',
    pell: 'The healer. Every ally nearby gets topped up, so long fights go your way.',
    galefinch: 'The bodyguard. Throws a wind shield on whoever is about to die, every 7 seconds.',
    sam: 'Pure burst. Pounces the weakest enemy in reach for the biggest single hit in the game.',
    krit: 'Frontline that locks down groups. Grave Rise stuns everyone around the target.',
    dirtydom: 'Relentless poke. Fires a hexfire lance every 5 seconds, the shortest cooldown in the game.',
    rennet: 'The siege marksman. Hits towers 25% harder and splashes clumped enemies.',
    vell: 'Longest reach. The hawk strikes from 370 away, well outside most return fire.',
    clatterclaw: 'Team engage. Cannonballs onto the biggest cluster and stuns everyone it lands on.',
    ursel: 'Charging bruiser. Chops in, knocks the target down and keeps swinging.',
    chime: 'Area lockdown. A 2 second root on everyone under the bell, the longest hold in the game.',
    fizzle: 'Hyper-scaling mage. Weak puddles early; with gold, the puddle becomes a no-go zone.',
    gloam: 'The biggest shield on the shortest timer. Keeps one ally alive through anything.',
  };
  const PROS = {
    tollgate: ['Tankiest frame in the game (Tank: 1,050 HP, 34 armor) plus a 420 shield', 'Taunt pulls every enemy within 110 onto him for 1.4 s'],
    ferra: ['Heals for 60% of Undertow\'s damage', '8 s cooldown, the fastest gap-closer'],
    mothwick: ['360 range blink, the longest reach of any dash', 'Double damage on anyone under 40% health'],
    burrowgast: ['1 s stun on a 240 range dash', 'Fighter frame: sturdy enough to dive and survive'],
    inkwell: ['Items count 1.25x for him', 'The ink pool burns for 4 s and hits minions too: great wave clear'],
    orrery: ['140 instant damage to every enemy in the blast', 'Strong into Tanks and Fighters (Mage counters)'],
    harpa: ['1.3 s root from 280 away sets up kills', 'Ranged and safe: can play Carry or Support'],
    cogsley: ['Items count 1.35x for him', 'Overwind doubles his attack speed for 4 s'],
    pell: ['Heals 180 to every ally within 230 at once', 'Strong into Assassins (Support counters)'],
    galefinch: ['320 shield on the ally in most danger', '7 s cooldown: up in almost every skirmish'],
    sam: ['205 power, the biggest single-target hit', 'Always goes for the lowest-health enemy in reach'],
    krit: ['1 s stun on every enemy around the target', 'Fighter frame with a lifesteal core item'],
    dirtydom: ['125 damage every 5 s from 330 away', 'Mage damage cuts through Tanks and Fighters'],
    rennet: ['1.25x damage to towers: ends games fast', 'Rockslide splashes everything in the area, minions included'],
    vell: ['370 range Stoop every 7 s', 'Marksman: strong into Tanks'],
    clatterclaw: ['1.1 s stun on everyone in the landing zone', 'Tank frame: survives the dive'],
    ursel: ['230 range charge with a 0.8 s stun', '10 s cooldown with solid damage (95 power)'],
    chime: ['2 s root on everyone within 80 of the target', 'Strong into Assassins (Support counters)'],
    fizzle: ['Items count 1.3x for her', 'Biggest burn: 48 per second for 4 s'],
    gloam: ['330 shield, the biggest in the game', '6 s cooldown, the fastest protective spell'],
  };
  const CONS = {
    tollgate: ['Low damage (40 base) and the slowest move speed', 'Only casts once he\'s taken a hit (below 90% health)'],
    ferra: ['No stun or root: can\'t hold anyone in place', 'Tanks and Mages hit Fighters 12% harder'],
    mothwick: ['Fragile: 660 HP, 14 armor', 'Holds the blink unless the target is killable or 2 allies are close'],
    burrowgast: ['Always dives the nearest enemy, not the best one', 'Moderate damage once the stun is spent'],
    inkwell: ['Damage is spread over time; enemies can walk out', 'Squishy mage frame (580 HP)'],
    orrery: ['No crowd control', 'Assassins hit Mages 12% harder'],
    harpa: ['The root does little damage (60 power)', 'Fighters and Assassins hit Marksmen 12% harder'],
    cogsley: ['Hits 7% softer early on (0.93x base damage)', 'Needs farm: wants the Carry role and time'],
    pell: ['Barely any damage (30 base)', 'Only heals once an ally drops under 70%'],
    galefinch: ['Shields one ally at a time', 'No damage or crowd control of its own'],
    sam: ['Holds the pounce unless the target is killable or 2 allies are close', 'Fragile: 660 HP, 14 armor'],
    krit: ['Needs 2+ enemies grouped, ally backup, or a low target to commit', 'Won\'t slam under an enemy tower without 3 allies'],
    dirtydom: ['Always hits the nearest enemy: can\'t reach the backline', 'Single target, no crowd control'],
    rennet: ['No crowd control or escape', 'Fighters and Assassins hit Marksmen 12% harder'],
    vell: ['Single target, always the nearest enemy', 'No crowd control or escape'],
    clatterclaw: ['Low damage (40 base)', 'Mages and Marksmen hit Tanks 12% harder'],
    ursel: ['Always charges the nearest enemy', 'Tanks and Mages hit Fighters 12% harder'],
    chime: ['Low damage (30 base)', 'Fighters hit Supports 12% harder'],
    fizzle: ['Weak until she has items', 'Only one role: Mid'],
    gloam: ['Shields one ally at a time', 'No damage or crowd control of his own'],
  };
  // What the ability does, with the sim's numbers, and when the match AI casts it (sim.js tryAbility).
  function abilityText(c) {
    const a = c.ab, p = a.power;
    switch (a.k) {
      case 'fortify': return [`Gains a ${a.shield} shield and taunts every enemy within ${a.radius} onto himself for ${a.taunt} s.`, 'When enemies are close and he has taken some damage (below 90% health).'];
      case 'dash': return [`Dashes up to ${a.range} into the nearest enemy for ${p} damage${a.stun ? ` and a ${a.stun} s stun` : ''}${a.heal ? `, healing for ${Math.round(a.heal * 100)}% of the damage dealt` : ''}.`, 'On the nearest enemy in range. Won\'t dive under an enemy tower unless the target is killable.'];
      case 'blink': return [`Blinks up to ${a.range} onto the lowest-health enemy for ${p} damage${a.execute ? ', doubled on targets under 40% health' : ''}.`, 'Only when the target is killable or at least two allies are close by. Not under an enemy tower unless it kills.'];
      case 'slam': return [`Leaps onto a group up to ${a.range} away: ${p} damage and a ${a.stun} s stun to every enemy within ${a.radius}.`, 'On the biggest cluster, when it catches 2+ enemies, allies are close, or the target is low. Not under an enemy tower without 3 allies.'];
      case 'nuke': return [`Hits every enemy within ${a.radius} of a spot up to ${a.range} away for ${p} damage.`, 'On the biggest cluster of enemies in range.'];
      case 'field': return [`Leaves a pool (radius ${a.radius}) up to ${a.range} away that burns enemies inside for ${p} per second over ${a.dur} s.`, 'On the biggest cluster of enemies in range.'];
      case 'bolt': return [`Strikes the nearest enemy up to ${a.range} away for ${p} damage.`, 'Whenever an enemy is in range.'];
      case 'root': return [`Roots ${a.aoe ? `every enemy within ${a.aoe} of the nearest enemy` : 'the nearest enemy'} (range ${a.range}) for ${a.dur} s and deals ${p} damage.`, 'Whenever an enemy is in range.'];
      case 'rapid': return [`Attacks ${a.mult}x as fast for ${a.dur} s.`, 'When an enemy is in attack range.'];
      case 'heal': return [`Heals every ally within ${a.radius} (including itself) for ${p}.`, 'When an ally nearby is below 70% health, in a fight or when two are hurt.'];
      case 'shield': return [`Shields the most-hurt ally within ${a.range} for ${p}.`, 'In a fight, on the ally in the most danger (below 75% health).'];
    }
    return [c.desc, ''];
  }
  const STAT_ROWS = [['hp', 'Health'], ['dmg', 'Attack'], ['armor', 'Armor'], ['range', 'Range'], ['as', 'Attack speed'], ['ms', 'Move speed']];
  const ITEM_STAT = { hp: v => `+${v} HP`, dmg: v => `+${v} attack`, ap: v => `+${Math.round(v * 100)}% ability`, as: v => `+${Math.round(v * 100)}% att. speed`,
    armor: v => `+${v} armor`, ms: v => `+${v} speed`, ls: v => `${Math.round(v * 100)}% lifesteal` };

  // ---------- styles ----------
  const css = `
  .cg-list { padding: 10px 12px 90px; }
  .cg-intro { color: var(--dim); font-size: 13px; margin: 2px 2px 10px; }
  .cg-filters { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
  .cg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .cg-card { display: grid; grid-template-columns: 48px 1fr; gap: 8px; align-items: center; text-align: left; padding: 8px; background: var(--panel);
    border: 1px solid var(--line); border-radius: 10px; color: var(--text); }
  .cg-card:active { background: var(--panel2); }
  .cg-card b { display: block; font-size: 14px; }
  .cg-card .sub { display: block; }
  .cg-art { position: relative; display: block; width: 48px; height: 48px; border-radius: 8px; overflow: hidden; background: var(--bgc, var(--panel2)); }
  .cg-art img { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
  .cg-dots { display: flex; gap: 3px; margin-top: 3px; }
  .cg-dots i { width: 8px; height: 8px; border-radius: 2px; }
  .cg-page { position: fixed; inset: 0; z-index: 40; background: rgba(0,0,0,.6); display: flex; justify-content: center; }
  .cg-page[hidden] { display: none; }
  .cg-inner { width: 100%; max-width: 460px; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
    padding-bottom: calc(24px + env(safe-area-inset-bottom)); }
  .cg-top { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 10px; padding: calc(10px + env(safe-area-inset-top)) 12px 10px;
    background: var(--bg); border-bottom: 1px solid var(--line); }
  .cg-top h2 { margin: 0; font-size: 18px; flex: 1; }
  .cg-top button { min-height: 36px; }
  .cg-nav { display: flex; gap: 4px; }
  .cg-nav button { width: 36px; padding: 0; }
  .cg-stage { position: relative; background: #111; }
  .cg-stage canvas { display: block; width: 100%; height: auto; aspect-ratio: 400/150; image-rendering: pixelated; }
  .cg-play { display: flex; gap: 6px; padding: 8px 12px 0; }
  .cg-play button { flex: 1; font-size: 13px; min-height: 36px; }
  .cg-play button.on { border-color: var(--accent); color: var(--accent); font-weight: 600; }
  .cg-body { padding: 4px 12px 0; }
  .cg-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 10px 0 4px; }
  .cg-pill { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--panel2); border: 1px solid var(--line); }
  .cg-pill.cg-role { color: #111; border: 0; }
  .cg-pill.cg-tag { font-weight: 500; color: var(--dim); }
  .cg-desc { color: var(--dim); font-size: 13px; margin: 6px 0 10px; }
  .cg-plays { font-size: 14px; margin: 0 0 12px; }
  .cg-body .card h3 { margin: 0 0 6px; font-size: 15px; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .cg-body .card h3 .sub { font-weight: 400; }
  .cg-body .card p { margin: 4px 0; font-size: 13px; line-height: 1.45; }
  .cg-when { color: var(--dim); }
  .cg-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
  .cg-two .card { margin: 0; }
  .cg-two ul { margin: 0; padding: 0; list-style: none; font-size: 12px; line-height: 1.4; }
  .cg-two li { padding-left: 14px; position: relative; margin: 5px 0; }
  .cg-two li::before { position: absolute; left: 0; font-weight: 800; }
  .cg-pro li::before { content: '+'; color: var(--good); }
  .cg-con li::before { content: '−'; color: var(--bad); }
  @media (max-width: 360px) { .cg-two { grid-template-columns: 1fr; } }
  .cg-mu { margin: 6px 0 2px; font-size: 12px; color: var(--dim); }
  .cg-mu b { color: var(--text); }
  .cg-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 8px; }
  .cg-mini { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px 2px 2px; border-radius: 999px; background: var(--panel2); border: 1px solid var(--line); font-size: 12px; color: var(--text); }
  .cg-mini .cg-art { width: 24px; height: 24px; border-radius: 999px; }
  .cg-build { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin: 6px 0 8px; }
  .cg-item { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10px; color: var(--dim); text-align: center; line-height: 1.1; }
  .cg-item img { width: 36px; height: 36px; image-rendering: pixelated; background: var(--panel2); border: 1px solid var(--line); border-radius: 6px; padding: 2px; }
  .cg-item.t3 img { border-color: #6b5420; }
  .cg-items { font-size: 12px; }
  .cg-items div { display: grid; grid-template-columns: 18px 1fr auto; gap: 6px; padding: 4px 0; border-top: 1px solid var(--line); align-items: baseline; }
  .cg-items .n { color: var(--dim); font-variant-numeric: tabular-nums; }
  .cg-items .s { color: var(--dim); text-align: right; }
  .cg-bars { display: grid; grid-template-columns: auto 1fr auto; gap: 6px 8px; align-items: center; font-size: 12px; }
  .cg-bars .bar { margin: 0; height: 6px; }
  .cg-bars span:last-child, .cg-bars .v { color: var(--dim); font-variant-numeric: tabular-nums; text-align: right; }
  `;
  function injectCss() { if (document.getElementById('cg-css')) return; const s = document.createElement('style'); s.id = 'cg-css'; s.textContent = css; document.head.appendChild(s); }

  const art = (c, cls = '') => `<span class="cg-art ${cls}" style="--bgc:${c.color}55">${window.SPR && SPR.has(c.id) ? `<img src="${SPR.champ(c.id).url}" alt="">` : ''}</span>`;
  const roleVar = r => `var(--${r.toLowerCase()})`;

  // ---------- list (Champions tab) ----------
  let listRole = '', listQ = '';
  async function renderList(el) {
    injectCss(); await load();
    if (!el.dataset.built) {
      el.dataset.built = '1';
      el.innerHTML = `<div class="cg-list"><div class="cg-intro">What every champion does in a match: their ability, when the AI uses it, what they're good and bad at, and the items they buy. Tap one to see it in action.</div>
        <div class="cg-filters"><div class="chips" id="cgRoles">${['', ...ROLES].map(r => `<button class="chip ${r === listRole ? 'on' : ''}" data-r="${r}">${r || 'All'}</button>`).join('')}</div>
        <input id="cgQ" placeholder="Search champion, class or ability" autocomplete="off"></div>
        <div class="cg-grid" id="cgGrid"></div></div>`;
      el.querySelector('#cgRoles').onclick = e => { const b = e.target.closest('button[data-r]'); if (!b) return; listRole = b.dataset.r; window.buzz?.('light');
        for (const x of el.querySelectorAll('#cgRoles button')) x.classList.toggle('on', x === b); fill(el); };
      el.querySelector('#cgQ').oninput = e => { listQ = e.target.value.trim().toLowerCase(); fill(el); };
      el.querySelector('#cgGrid').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { window.buzz?.('light'); open(b.dataset.c, visible); } };
    }
    fill(el);
  }
  let visible = [];
  function fill(el) {
    const list = data.champions.filter(c => (!listRole || c.roles.includes(listRole)) &&
      (!listQ || [c.name, c.cls, c.ab.name, ...c.tags, ...c.roles].some(s => s.toLowerCase().includes(listQ))));
    visible = list.map(c => c.id);
    el.querySelector('#cgGrid').innerHTML = list.length ? list.map(c => `<button class="cg-card" data-c="${c.id}">${art(c)}<span><b>${esc(c.name)}</b>
      <span class="sub">${c.cls} · ${esc(c.ab.name)}</span><span class="cg-dots">${c.roles.map(r => `<i style="background:${roleVar(r)}" title="${r}"></i>`).join('')}</span></span></button>`).join('')
      : '<div class="empty" style="grid-column:1/-1">No champion matches.</div>';
  }

  // ---------- detail page ----------
  let page = null, cur = null, order = [], stage = null, raf = 0;
  function ensurePage() {
    if (page) return page;
    page = document.createElement('div'); page.className = 'cg-page'; page.hidden = true; page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true');
    page.innerHTML = '<div class="cg-inner" id="cgInner"></div>';
    page.onclick = e => {
      if (e.target === page || e.target.closest('[data-cg-close]')) return close();
      const nav = e.target.closest('[data-cg-step]'); if (nav) { window.buzz?.('light'); return step(+nav.dataset.cgStep); }
      const c = e.target.closest('[data-c]'); if (c) { window.buzz?.('light'); return show(c.dataset.c); }
      const p = e.target.closest('[data-play]'); if (p && stage) { window.buzz?.('light'); stage.play(p.dataset.play); for (const b of page.querySelectorAll('[data-play]')) b.classList.toggle('on', b === p && p.dataset.play === 'loop'); }
    };
    document.addEventListener('keydown', e => { if (!page.hidden && e.key === 'Escape') close(); });
    document.body.appendChild(page);
    return page;
  }
  async function open(id, ids) {
    injectCss(); await load();
    id = simId(id); if (!id) return;
    order = ids && ids.length ? ids.slice() : data.champions.map(c => c.id);
    ensurePage().hidden = false; document.documentElement.style.overflow = 'hidden';
    show(id);
  }
  function close() { if (!page) return; page.hidden = true; document.documentElement.style.overflow = ''; cancelAnimationFrame(raf); stage = null; }
  function step(d) { const i = order.indexOf(cur); show(order[(i + d + order.length) % order.length]); }
  function show(id) {
    const c = C[id]; if (!c) return; cur = id;
    if (!order.includes(id)) order = data.champions.map(x => x.id);
    const cls = data.classes[c.cls], [what, when] = abilityText(c);
    const beats = data.counters[c.cls] || [], beatenBy = Object.keys(data.counters).filter(k => data.counters[k].includes(c.cls));
    const champsOf = classes => data.champions.filter(o => classes.includes(o.cls) && o.id !== c.id);
    const mini = o => `<button class="cg-mini" data-c="${o.id}">${art(o)}${esc(o.name)}</button>`;
    const build = data.builds[c.cls] || [];
    const quirks = [];
    if (c.scale > 1) quirks.push(`Items count ${c.scale}x for ${c.name}: the stats from every item (attack and ability power) are multiplied, so they grow faster than anyone of their class.`);
    if (c.early < 1) quirks.push(`Base attack is ${Math.round((1 - c.early) * 100)}% lower than other ${c.cls}s, so the early game is rough.`);
    if (c.siege > 1) quirks.push(`Deals ${c.siege}x damage to towers and cores.`);
    const maxOf = k => Math.max(...Object.values(data.classes).map(x => x[k]));
    const shown = { hp: v => v.toLocaleString(), dmg: v => v, armor: v => v, range: v => v < 60 ? 'Melee' : v, as: v => v.toFixed(2) + '/s', ms: v => v };
    const ranged = cls.range > 60;
    const inner = page.querySelector('#cgInner');
    inner.innerHTML = `
      <div class="cg-top"><button data-cg-close aria-label="Back">←</button><h2>${esc(c.name)}</h2>
        <div class="cg-nav"><button data-cg-step="-1" aria-label="Previous champion">‹</button><button data-cg-step="1" aria-label="Next champion">›</button></div></div>
      <div class="cg-stage"><canvas width="400" height="150" aria-label="${esc(c.name)} attacking and casting ${esc(c.ab.name)}"></canvas></div>
      <div class="cg-play"><button data-play="atk">Attack</button><button data-play="cast">Ability</button><button data-play="loop" class="on">Loop</button></div>
      <div class="cg-body">
        <div class="cg-head"><span class="cg-pill">${c.cls}</span>${c.roles.map(r => `<span class="cg-pill cg-role" style="background:${roleVar(r)}">${r}</span>`).join('')}
          <span class="cg-pill cg-tag">${ranged ? 'Ranged' : 'Melee'}</span>${c.tags.map(t => `<span class="cg-pill cg-tag">${esc(t)}</span>`).join('')}</div>
        <p class="cg-desc">${esc(c.desc)}</p>
        <p class="cg-plays">${esc(PLAYS[c.id] || '')}</p>
        <div class="card"><h3>${esc(c.ab.name)} <span class="sub">${c.ab.cd} s cooldown</span></h3>
          <p>${esc(what)}</p>${when ? `<p class="cg-when"><b>When the AI uses it:</b> ${esc(when)}</p>` : ''}
          <p class="cg-when">Ability damage, heals and shields grow with level and ability power from items.</p></div>
        ${quirks.length ? `<div class="card"><h3>Special</h3>${quirks.map(q => `<p>${esc(q)}</p>`).join('')}</div>` : ''}
        <div class="cg-two"><div class="card cg-pro"><h3>Strengths</h3><ul>${(PROS[c.id] || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <div class="card cg-con"><h3>Weaknesses</h3><ul>${(CONS[c.id] || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div></div>
        <div class="card"><h3>Matchups <span class="sub">12% more damage</span></h3>
          <p class="cg-mu"><b>Strong against</b> ${beats.join(' and ') || 'no class'}</p><div class="cg-row">${champsOf(beats).map(mini).join('')}</div>
          <p class="cg-mu"><b>Weak against</b> ${beatenBy.join(' and ') || 'no class'}</p><div class="cg-row">${champsOf(beatenBy).map(mini).join('')}</div></div>
        <div class="card"><h3>Build <span class="sub">${c.cls} order</span></h3>
          <div class="cg-build">${build.map(id => { const it = I[id]; return `<span class="cg-item ${it.tier >= 3 ? 't3' : ''}">${window.ITEMICON ? `<img src="${ITEMICON.url(id)}" alt="">` : ''}</span>`; }).join('')}</div>
          <div class="cg-items">${build.map((id, n) => { const it = I[id]; return `<div><span class="n">${n + 1}</span><span><b>${esc(it.name)}</b> <span class="sub">${it.cost}g</span></span>
            <span class="s">${Object.entries(it.s).map(([k, v]) => ITEM_STAT[k] ? ITEM_STAT[k](v) : '').join(', ')}</span></div>`; }).join('')}</div>
          <p class="cg-when" style="margin-top:6px">Bought in this order at the fountain. High Macro players shop as soon as they can afford the next piece.</p></div>
        <div class="card"><h3>Base stats <span class="sub">${c.cls}, level 1</span></h3><div class="cg-bars">${STAT_ROWS.map(([k, n]) =>
          `<span>${n}</span><div class="bar"><i style="width:${Math.round(100 * cls[k] / maxOf(k))}%"></i></div><span class="v">${shown[k](cls[k])}</span>`).join('')}</div></div>
      </div>`;
    inner.scrollTop = 0;
    startStage(inner.querySelector('canvas'), c);
  }

  // ---------- stage: the match's own attack and ability animations against a dummy (as in the animation review) ----------
  const ALLY_CAST = { pell: 1, galefinch: 1, gloam: 1 };
  const SELF = { tollgate: 1, cogsley: 1, pell: 1, krit: 1, clatterclaw: 1, rennet: 1, fizzle: 1 }, AT_SELF = { tollgate: 1, cogsley: 1, pell: 1 };
  const LOOP = [{ k: 'atk', t: 0.3 }, { k: 'atk', t: 1.1 }, { k: 'cast', t: 2.0 }], LEN = 4.4, TEAM = ['#3a9cff', '#ff5b3d'];
  let bg = null;
  function background() {
    if (bg) return bg;
    const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    bg = document.createElement('canvas'); bg.width = 200; bg.height = 75;
    const b = bg.getContext('2d'), img = b.createImageData(200, 75), d = img.data;
    const G = [[54, 95, 53], [56, 98, 54], [52, 92, 51], [58, 101, 56]], DI = [[110, 90, 60], [118, 98, 63], [102, 83, 58], [125, 104, 69]];
    for (let y = 0; y < 75; y++) for (let x = 0; x < 200; x++) { const n = hash(x, y); let col = (y > 46 && y < 70) ? DI[(n * 4) | 0] : G[(n * 4) | 0]; if (y === 46 || y === 70) col = [75, 63, 44]; const i = (y * 200 + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; }
    b.putImageData(img, 0, 0); return bg;
  }
  function startStage(cv, c) {
    cancelAnimationFrame(raf);
    const id = c.id, g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    if (!window.ANIM || !ANIM.has(id) || !window.SPR) { g.fillStyle = '#171c25'; g.fillRect(0, 0, 400, 150); if (window.SPR && SPR.has(id)) g.drawImage(SPR.champ(id).f[0][0], 168, 43, 64, 64); stage = null; return; }
    const A = ANIM.get(id), a = c.ab, ranged = data.classes[c.cls].range > 60;
    const jump = ['dash', 'blink', 'slam'].includes(a.k), stun = !!a.stun, rootAoe = a.k === 'root' && a.aoe;
    const home = { x: 130, y: 112 }, foeX = ranged ? 330 : 196;
    const me = { uid: 1, team: 0, def: { id }, stunT: 0, tauntT: 0, rapidT: 0 };
    const foe = { uid: 2, team: 1, def: { id: id === 'tollgate' ? 'mothwick' : 'tollgate' }, stunT: 0, tauntT: 0, tauntBy: null };
    const ally = { uid: 3, team: 0, def: { id: id === 'harpa' ? 'cogsley' : 'harpa' } };
    let clock = 0, last = performance.now(), loop = true, events = [];
    const r = a.radius || a.aoe || 22;
    stage = { play(k) { loop = k === 'loop'; if (!loop) events = [{ k, t: clock + 0.1 }]; } };
    const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function frame(t) {
      if (loop) { const base = Math.floor(t / LEN) * LEN; events = []; for (const b of [base - LEN, base]) for (const e of LOOP) events.push({ k: e.k, t: b + e.t }); }
      const foeP = { x: foeX, y: home.y }, allyP = { x: 52, y: home.y };
      let meP = { x: home.x, y: home.y };
      const fx = [];
      me.rapidT = 0; foe.stunT = 0; foe.rootT = 0; foe.tauntT = 0; foe.tauntBy = null;
      const castTarget = ALLY_CAST[id] ? 3 : (SELF[id] ? null : 2);
      for (const e of events) {
        const age = t - e.t; if (age < 0) continue;
        if (e.k === 'atk' && age < A.life.atk) fx.push({ k: 'atk', src: 1, tgt: 2, x: home.x, y: home.y, tx: foeP.x, ty: foeP.y, t: e.t, ranged });
        if (e.k === 'cast') {
          if (jump && age < 1.6) meP = { x: age < 1.2 ? foeP.x - 30 : foeP.x - 30 + (home.x - foeP.x + 30) * Math.min(1, (age - 1.2) / 0.4), y: home.y };
          if (a.k === 'fortify' && age >= 0.35 && age < 1.75) { foe.tauntT = 1; foe.tauntBy = me; }
          if (stun && age >= 0.3 && age < 1.3) foe.stunT = 1;
          if (rootAoe && age >= 0.3 && age < 2.3) foe.rootT = 1;
          if (a.k === 'rapid' && age < 4) me.rapidT = 1;
          if (age < A.life.cast) {
            const tgtP = castTarget === 3 ? allyP : castTarget === 2 ? foeP : (AT_SELF[id] ? home : foeP);
            fx.push({ k: 'cast', id, src: 1, tgt: castTarget, sx: home.x, sy: home.y, x: tgtP.x, y: tgtP.y, t: e.t, r, label: a.name });
          }
        }
      }
      g.drawImage(background(), 0, 0, 400, 150);
      if (a.k === 'field' && A.field) for (const e of events) { const age = t - e.t; if (e.k === 'cast' && age >= 0.3 && age < 4.3) A.field(g, { x: foeP.x, y: foeP.y + 10, r: 70 }, t); }
      const acts = {}, flash = new Set();
      for (const f of fx) { const age = t - f.t; if (acts[f.k] == null || age < acts[f.k]) acts[f.k] = age; if (f.tgt != null && ANIM.flash(id, f, age)) flash.add(f.tgt); }
      const units = [[ally, allyP, 0], [me, meP, 0], [foe, foeP, 1]];
      const pos = new Map(), byUid = new Map(units.map(([u]) => [u.uid, u]));
      for (const [u, p, fl] of units) {
        let x = p.x, y = p.y, pose = null;
        if (u === me && (acts.atk != null || acts.cast != null)) { pose = A.pose(acts.atk ?? null, acts.cast ?? null); const o = ANIM.offset(pose, fl); x += o.dx; y += o.dy; }
        pos.set(u.uid, { x, y, fl });
        g.fillStyle = '#0d1118aa'; g.beginPath(); g.ellipse(p.x, p.y + 16, 24, 9, 0, 0, 7); g.fill();
        g.strokeStyle = TEAM[u.team]; g.lineWidth = 4; g.beginPath(); g.ellipse(p.x, p.y + 16, 22, 8, 0, 0, 7); g.stroke();
        if (u.stunT > 0 || u.rootT > 0 || (u === foe && a.k === 'root' && !rootAoe && fx.some(f => f.k === 'cast' && t - f.t > 0.3 && t - f.t < 1.3))) { g.strokeStyle = '#f2c14e'; g.lineWidth = 3; g.beginPath(); g.ellipse(p.x, p.y + 16, 30, 12, 0, 0, 7); g.stroke(); }
        const fr = Math.floor(t * 2.5 + u.uid * 0.37) & 1;
        let sp = (u === me && ANIM.sprite(id, fl, pose)) || SPR.champ(u.def.id).f[fl][fr];
        if (u === me) ANIM.aura(g, id, acts.cast, me, sp, x, y);
        if (flash.has(u.uid)) sp = ANIM.white(sp);
        g.drawImage(sp, Math.round(x - 32), Math.round(y + 22 - 64), 64, 64);
      }
      for (const f of fx) A.draw(g, f, t - f.t, pos.get(1), f.tgt != null ? pos.get(f.tgt) : null, { byUid, pos });
    }
    const me0 = stage;
    function tick() {
      if (stage !== me0 || !cv.isConnected) return;
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
      try { frame(clock); } catch (e) { console.warn('champion guide stage', e); return; }
      raf = requestAnimationFrame(tick);
    }
    if (reduced) { loop = false; events = []; frame(0.5); stage.play = k => { if (k === 'loop') return; events = [{ k, t: clock + 0.1 }]; last = performance.now(); raf = requestAnimationFrame(tick); }; return; }
    raf = requestAnimationFrame(tick);
  }

  return { load, renderList, open, close, simId };
})();
window.ChampionGuide = ChampionGuide;
