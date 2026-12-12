// Draft plan editor (League tab). A club's standing orders for the drafts the server runs at kickoff:
// which role to secure first, a champion priority list per role, "if they pick X, take Y" answers, and a ban list
// that is kept ready for when the draft gets ban phases. The server cleans and stores the plan; sim.js follows it.
// Uses the shell's globals: $, esc, api, toast, state, ROLES, roleBadge, closeSheet. Needs champions.json and sprites.js.
const DraftPlan = (() => {
  let data = null;          // champions.json: { champions, counters, limits, roles, hasBans }
  let C = {};               // id -> champion
  let plan = null, club = null, dirty = false, onSaved = null, isNew = false, guided = false;
  const cards = {};         // player id -> public card (the club roster has no champion pools)

  async function load() {
    if (data) return data;
    data = await fetch('/champions.json').then(r => r.json());
    C = Object.fromEntries(data.champions.map(c => [c.id, c]));
    return data;
  }
  const empty = () => ({ v: 1, order: ROLES.slice(), roles: Object.fromEntries(ROLES.map(r => [r, []])), answers: [], bans: [], avoidCountered: true });
  const clone = p => JSON.parse(JSON.stringify(p));
  const art = (c, size = 40) => `<span class="dp-art" style="--bgc:${c.color}55;width:${size}px;height:${size}px">${window.SPR && SPR.has(c.id) ? `<img src="${SPR.champ(c.id).url}" alt="">` : esc(c.name[0])}</span>`;
  const countersOf = c => data.champions.filter(o => (data.counters[c.cls] || []).includes(o.cls)).map(o => o.name);
  const counteredBy = c => data.champions.filter(o => (data.counters[o.cls] || []).includes(c.cls)).map(o => o.name);

  // The player DB still uses placeholder champion ids (champ_<role>_<n>); map them as the server's sim runner does.
  function simChamp(id) {
    if (C[id]) return id;
    const m = /^champ_([a-z]+)_(\d+)$/.exec(id); if (!m) return null;
    const role = m[1][0].toUpperCase() + m[1].slice(1);
    const pool = data.champions.filter(c => c.roles.includes(role));
    return pool.length ? pool[(+m[2] - 1) % pool.length].id : null;
  }
  // Starter per role and the champions they play (best first), same rule as the sim: mastery 50+, top 3.
  function starters() {
    return Object.fromEntries(ROLES.map((r, i) => {
      const p = club && club.roster.find(x => x.id === club.lineup[i]);
      if (!p) return [r, null];
      const best = {};
      for (const m of (cards[p.id] && cards[p.id].mastery) || []) { const id = simChamp(m.championId); if (id && !(best[id] >= m.value)) best[id] = m.value; }
      const ids = Object.keys(best).sort((a, b) => best[b] - best[a]);
      let keep = ids.filter(id => best[id] >= 50).slice(0, 3); if (!keep.length) keep = ids.slice(0, 1);
      return [r, { p, mast: Object.fromEntries(keep.map(id => [id, best[id]])) }];
    }));
  }

  // One-line summary for the League card.
  function summary(p) {
    if (!p) return 'Not set: the draft AI picks for you.';
    const listed = ROLES.reduce((a, r) => a + p.roles[r].length, 0);
    if (!listed && !p.answers.length && !p.bans.length) return 'Not set: the draft AI picks for you.';
    const bits = [`${p.order[0]} first`, `${listed} champion${listed === 1 ? '' : 's'} listed`];
    if (p.answers.length) bits.push(`${p.answers.length} answer${p.answers.length === 1 ? '' : 's'}`);
    if (p.bans.length) bits.push(`${p.bans.length} ban${p.bans.length === 1 ? '' : 's'} ready`);
    return bits.join(' · ');
  }
  function cardHtml(p) {
    const first = p ? ROLES.map(r => p.roles[r][0]).filter(Boolean) : [];
    return `<div class="card"><div class="row spread"><h3>Draft plan</h3><button id="dpOpen">Edit</button></div>
      <div class="sub">${esc(summary(p))}</div>
      ${first.length ? `<div class="row" style="margin-top:8px;gap:6px">${first.map(id => C[id] ? art(C[id], 34) : '').join('')}</div>` : ''}
      <div class="sub" style="margin-top:6px">Drafts for you in every league match. Anything the plan doesn't cover, the draft AI picks.</div></div>`;
  }

  // Presets fill the editor; nothing is saved until Save.
  function presetComfort() {
    const st = starters(), p = empty();
    p.answers = plan.answers.slice(); p.bans = plan.bans.slice(); p.avoidCountered = plan.avoidCountered;
    // Secure the best player's role first, then down the OVR list.
    p.order = ROLES.slice().sort((a, b) => (st[b] ? st[b].p.ovr : 0) - (st[a] ? st[a].p.ovr : 0));
    const firsts = new Set();   // a champion already first choice for an earlier role goes to the back of this one
    for (const r of p.order) {
      const mast = st[r] ? st[r].mast : {};
      const own = Object.keys(mast).filter(id => C[id].roles.includes(r)).sort((a, b) => mast[b] - mast[a]);
      p.roles[r] = own.concat(data.champions.filter(c => c.roles.includes(r) && !own.includes(c.id)).sort((a, b) => a.roles.length - b.roles.length).map(c => c.id))
        .slice(0, Math.max(2, own.length)).sort((a, b) => firsts.has(a) - firsts.has(b));
      if (p.roles[r][0]) firsts.add(p.roles[r][0]);
    }
    return p;
  }

  function render() {
    const st = starters(), L = data.limits;
    const roleRow = r => {
      const s = st[r], list = plan.roles[r];
      return `<div class="dp-role">${roleBadge(r)}<div class="dp-grow">
        <div class="sub">${s ? `${esc(s.p.handle)} · ${s.p.ovr}` : 'No starter'}</div>
        <div class="dp-list">${list.map((id, i) => chip(id, i, `roles.${r}`, s && s.mast[id])).join('')}
          ${list.length < L.perRole ? `<button class="dp-add" data-add="role" data-role="${r}" aria-label="Add a ${r} champion">+</button>` : ''}
          ${list.length ? '' : '<span class="sub">Auto</span>'}</div></div></div>`;
    };
    const chip = (id, i, path, star) => `<div class="dp-chip" data-path="${path}" data-i="${i}">
      <span class="dp-n">${i + 1}</span>${art(C[id], 36)}${star ? '<span class="dp-star" title="Your player knows this champion">★</span>' : ''}
      <span class="dp-name">${esc(C[id].name)}</span>
      <span class="dp-ops">${i > 0 ? `<button data-op="up" aria-label="Move ${esc(C[id].name)} up">‹</button>` : ''}<button data-op="del" aria-label="Remove ${esc(C[id].name)}">✕</button></span></div>`;
    const sheet = $('sheet'), keep = sheet.scrollTop;
    sheet.classList.remove('player'); sheet.innerHTML = `
      <div class="dp-head"><div class="row spread"><h2>Draft plan</h2><div class="row"><button id="dpCancel">Close</button><button class="primary" id="dpSave" ${dirty || isNew ? '' : 'disabled'}>Save</button></div></div></div>
      ${guided ? `<div class="dp-tip" id="dpTip"><b>Quick start:</b> tap <b>Fill from my starters</b>, then <b>Save</b>. Fine-tune it any time from the League tab.</div>` : ''}
      <div class="sub">Drafts for you in league matches. It checks your answers first, then fills roles in pick order from your lists. Anything left, the draft AI picks.</div>
      <div class="chips" style="margin-top:10px"><button class="chip ${guided && !dirty ? 'tut-spot' : ''}" id="dpComfort">Fill from my starters</button><button class="chip" id="dpClear">Clear all</button></div>

      <div class="section">Pick order</div>
      <div class="sub">Your next pick goes to the first role here that is still open. Tap a role to move it earlier.</div>
      <div class="dp-order" id="dpOrder">${plan.order.map((r, i) => `<button data-r="${r}"><span class="dp-n">${i + 1}</span>${r}</button>`).join('')}</div>

      <div class="section">Champion priority by role</div>
      <div class="sub">Best first. ★ = your starter plays it. A role with no list is left to the AI.</div>
      ${ROLES.map(roleRow).join('')}

      <div class="section">Answers</div>
      <div class="sub">If they have picked the first champion, take the second (if it fills an open role). Checked before your lists.</div>
      <div id="dpAnswers">${plan.answers.map((a, i) => `<div class="dp-ans" data-i="${i}">
          <span class="sub">If they pick</span>${art(C[a.if], 30)}<b>${esc(C[a.if].name)}</b><span class="sub">→</span>${art(C[a.then], 30)}<b>${esc(C[a.then].name)}</b>
          <button data-op="del-ans" aria-label="Remove answer">✕</button></div>`).join('') || '<div class="sub" style="padding:6px 0">None.</div>'}</div>
      ${plan.answers.length < L.answers ? '<button id="dpAddAns">+ Add answer</button>' : ''}

      <div class="section">Bans</div>
      <div class="sub">${data.hasBans ? 'Banned in this order when available. After the list, the AI bans their best players\' comfort picks.'
        : 'The draft has no bans yet (every champion gets picked). This list is saved and used as soon as bans arrive. After the list, the AI bans their best players\' comfort picks.'}</div>
      <div class="dp-list">${plan.bans.map((id, i) => chip(id, i, 'bans')).join('')}
        ${plan.bans.length < L.bans ? '<button class="dp-add" data-add="ban" aria-label="Add a ban">+</button>' : ''}</div>

      <div class="section">Counters</div>
      <label class="row dp-toggle"><input type="checkbox" id="dpAvoid" ${plan.avoidCountered ? 'checked' : ''}>
        <span>Skip a listed champion their picks already counter, if the list has another option</span></label>`;
    sheet.scrollTop = keep;   // edits redraw the sheet: stay where the manager was
    wire();
  }

  function wire() {
    const set = p => { plan = p; dirty = true; render(); };
    $('dpCancel').onclick = () => { if (!dirty || confirmLeave()) closeSheet(); };
    $('dpSave').onclick = save;
    $('dpComfort').onclick = () => set(presetComfort());
    $('dpClear').onclick = () => set(empty());
    $('dpAvoid').onchange = e => { plan.avoidCountered = e.target.checked; dirty = true; $('dpSave').disabled = false; };
    $('dpOrder').onclick = e => {
      const b = e.target.closest('button[data-r]'); if (!b) return;
      const i = plan.order.indexOf(b.dataset.r); if (i <= 0) return;
      const o = plan.order.slice(); [o[i - 1], o[i]] = [o[i], o[i - 1]]; set(Object.assign(plan, { order: o }));
    };
    $('sheet').querySelectorAll('.dp-chip button').forEach(b => b.onclick = () => {
      const chip = b.closest('.dp-chip'), i = +chip.dataset.i, path = chip.dataset.path;
      const list = path === 'bans' ? plan.bans : plan.roles[path.split('.')[1]];
      if (b.dataset.op === 'del') list.splice(i, 1); else if (i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      set(plan);
    });
    $('sheet').querySelectorAll('[data-op="del-ans"]').forEach(b => b.onclick = () => { plan.answers.splice(+b.closest('.dp-ans').dataset.i, 1); set(plan); });
    $('sheet').querySelectorAll('.dp-add').forEach(b => b.onclick = () => {
      if (b.dataset.add === 'ban') openPicker({ title: 'Add a ban', exclude: plan.bans, done: id => { plan.bans.push(id); set(plan); } });
      else { const r = b.dataset.role;
        openPicker({ title: `Add a ${r} champion`, role: r, exclude: plan.roles[r], mast: starters()[r]?.mast,
          done: id => { plan.roles[r].push(id); set(plan); } }); }
    });
    $('dpAddAns') && ($('dpAddAns').onclick = () => openPicker({ title: 'If they pick…', exclude: [], done: a =>
      openPicker({ title: `…answer ${C[a].name} with`, exclude: [a], hint: C[a], done: b => {
        plan.answers = plan.answers.filter(x => x.if !== a); plan.answers.push({ if: a, then: b }); set(plan); } }) }));
  }
  const confirmLeave = () => window.confirm('Discard your changes to the draft plan?');

  // Champion picker, drawn over the editor. It lives on <body>, not in the sheet: the sheet slides with a CSS transform,
  // and a fixed overlay inside a transformed element is pinned to that element instead of the screen (it showed up
  // halfway down the editor, scrolled with it and hid its own Cancel button).
  function host() {
    let h = $('dpPicker');
    if (!h) { h = document.createElement('div'); h.id = 'dpPicker'; document.body.appendChild(h); }
    return h;
  }
  function closePicker() { const h = $('dpPicker'); if (h) h.innerHTML = ''; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('dpPicker')?.firstChild) closePicker(); });
  // role: only that role's champions. hint: sort counters of that champion first.
  function openPicker(o) {
    let tab = o.role || 'All';
    const h = host();
    const draw = () => {
      let list = data.champions.filter(c => tab === 'All' || c.roles.includes(tab));
      if (o.hint) { const beats = c => (data.counters[c.cls] || []).includes(o.hint.cls); list = list.slice().sort((a, b) => beats(b) - beats(a)); }
      const keep = h.querySelector('.dp-pick-in')?.scrollTop || 0;
      h.innerHTML = `<div class="dp-pick"><div class="dp-pick-in" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
        <div class="row spread"><h3 style="margin:0">${esc(o.title)}</h3><div class="row">${window.ChampionGuide ? '<button id="dpGuide">Guide</button>' : ''}<button id="dpPickX">Cancel</button></div></div>
        ${window.ChampionGuide ? '<div class="sub" style="margin-top:4px">Press and hold a champion to read what it does.</div>' : ''}
        ${o.role ? '' : `<div class="chips" id="dpTabs" style="margin:8px 0">${['All'].concat(ROLES).map(r => `<button class="chip ${r === tab ? 'on' : ''}" data-r="${r}">${r}</button>`).join('')}</div>`}
        <div class="dp-grid">${list.map(c => { const off = o.exclude.includes(c.id), beats = o.hint && (data.counters[c.cls] || []).includes(o.hint.cls);
          return `<button class="dp-cell" data-id="${c.id}" ${off ? 'disabled' : ''}>${art(c, 48)}<b>${esc(c.name)}</b>
            <span class="sub">${esc(c.cls)} · ${c.roles.map(r => r.slice(0, 3)).join('/')}</span>
            ${o.mast && o.mast[c.id] ? `<span class="dp-tagline">★ Mastery ${o.mast[c.id]}</span>` : ''}
            ${beats ? `<span class="dp-tagline good">Counters ${esc(o.hint.name)}</span>` : ''}
            <span class="dp-tagline">Beats ${esc(countersOf(c).slice(0, 3).join(', ') || '–')}</span></button>`; }).join('')}</div></div></div>`;
      if (o.keepTab === tab) h.querySelector('.dp-pick-in').scrollTop = keep;
      o.keepTab = tab;
      $('dpPickX').onclick = closePicker;
      h.querySelector('.dp-pick').onclick = e => { if (e.target.classList.contains('dp-pick')) closePicker(); };   // tap outside
      $('dpTabs') && ($('dpTabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.r; draw(); } });
      // Press and hold opens the champion guide (as in the match draft); a hold doesn't pick.
      const grid = h.querySelector('.dp-grid'), ids = list.map(c => c.id);
      let hold = null, held = false;
      $('dpGuide') && ($('dpGuide').onclick = () => ChampionGuide.open(ids[0], ids));
      grid.onpointerdown = e => { const b = e.target.closest('button[data-id]'); held = false; clearTimeout(hold); if (!b || !window.ChampionGuide) return;
        hold = setTimeout(() => { held = true; window.buzz?.('light'); ChampionGuide.open(b.dataset.id, ids); }, 500); };
      grid.onpointerup = grid.onpointercancel = grid.onpointerleave = () => clearTimeout(hold);
      grid.oncontextmenu = e => { if (e.target.closest('button[data-id]')) e.preventDefault(); };
      grid.onclick = e => { const b = e.target.closest('button[data-id]'); if (!b || b.disabled) return;
        if (held) { held = false; return; }
        closePicker(); o.done(b.dataset.id); };
    };
    draw();
  }

  async function save() {
    $('dpSave').disabled = true;
    try {
      plan = await api(`/clubs/${club.id}/draft-plan`, { method: 'PUT', body: JSON.stringify(plan) });
      dirty = false; isNew = false; toast('Draft plan saved.', 'good'); closeSheet(); onSaved && onSaved(plan);
    } catch (e) { toast(e.message, 'bad'); $('dpSave').disabled = false; }
  }

  // saved: the stored plan, or null for none yet (Save is ready straight away then: the defaults are a plan too).
  // opts.fresh: nothing stored yet (GET fills in defaults). opts.guided: opened from the tutorial, so it shows the quick-start tip.
  let opening = 0;
  async function open(c, saved, cb, opts = {}) {
    const n = ++opening;
    club = c; onSaved = cb; dirty = false; isNew = !saved || !!opts.fresh; guided = !!opts.guided;
    closePicker();
    // Slide the sheet up at once with a placeholder, so the tap answers straight away on a slow connection.
    $('sheet').classList.remove('player');
    $('sheet').innerHTML = '<div class="dp-head"><div class="row spread"><h2>Draft plan</h2></div></div><div class="sub" style="padding:24px 0">Loading your starters…</div>';
    $('sheet').scrollTop = 0;
    $('scrim').classList.add('open'); $('sheet').classList.add('open');
    await load();
    await Promise.all(c.lineup.filter(id => id && !cards[id]).map(id => api('/players/' + id).then(p => { cards[id] = p; }).catch(() => {})));
    if (n !== opening || !$('sheet').classList.contains('open')) return;   // closed or reopened while loading
    plan = saved ? clone(saved) : empty();
    render();
  }
  return { load, open, closePicker, cardHtml, summary, empty, simChamp: id => (data ? simChamp(id) : null), get isOpen() { return $('sheet').classList.contains('open') && !!$('dpSave'); }, get dirty() { return dirty; } };
})();
