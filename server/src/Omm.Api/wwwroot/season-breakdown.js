// Season breakdown: a full page for one league week (a Split) of a Season, opened from the History rows on the League
// tab and from the By Season rows on a player's Career tab. It shows the final standings with promotion and relegation,
// the playoff bracket, every fixture and result with replays, and the rules that applied. Weeks of the same Season
// switch with the chips under the title. Data: GET /api/leagues/{id}/breakdown (SeasonBreakdown.cs).
// Uses the shell's api(), esc(), ord() and when(); opens on top of anything, like the champion guide.
const SeasonBreakdown = (() => {
  const css = `
  .sb-page { position: fixed; inset: 0; z-index: 38; background: rgba(0,0,0,.6); display: flex; justify-content: center; }
  .sb-page[hidden] { display: none; }
  .sb-inner { width: 100%; max-width: 460px; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
    padding-bottom: calc(24px + env(safe-area-inset-bottom)); }
  .sb-top { position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--line); padding: calc(10px + env(safe-area-inset-top)) 12px 10px; }
  .sb-bar { display: flex; align-items: center; gap: 10px; }
  .sb-bar h2 { margin: 0; font-size: 18px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sb-bar button { min-height: 36px; }
  .sb-weeks { display: flex; gap: 6px; margin-top: 10px; overflow-x: auto; scrollbar-width: none; }
  .sb-weeks::-webkit-scrollbar { display: none; }
  .sb-weeks button { flex: 1 0 auto; min-width: 72px; padding: 6px 10px; text-align: left; line-height: 1.2; }
  .sb-weeks button b { display: block; font-size: 13px; }
  .sb-weeks button span { display: block; font-size: 11px; color: var(--dim); }
  .sb-weeks button.on { border-color: var(--accent); background: rgba(79,140,255,.12); }
  .sb-weeks button.on b { color: var(--accent); }
  .sb-body { padding: 12px; }
  .sb-body .card { margin-bottom: 12px; }
  .sb-out { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .sb-tbl td.mv { width: 20px; text-align: center; font-weight: 800; }
  .sb-tbl tr.up td.mv { color: var(--good); } .sb-tbl tr.dn td.mv { color: var(--bad); }
  .sb-tbl tr.up td:first-child { box-shadow: inset 3px 0 var(--good); } .sb-tbl tr.dn td:first-child { box-shadow: inset 3px 0 var(--bad); }
  .sb-tbl td .sub { font-weight: 400; }
  .sb-tbl .club { max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sb-fin { display: inline-block; font-size: 10px; font-weight: 700; padding: 0 5px; border-radius: 4px; margin-left: 4px; vertical-align: 1px; }
  .sb-fin.c1 { background: #f5c542; color: #1b1400; } .sb-fin.c2 { background: #c9d2e0; color: #11151c; } .sb-fin.c3 { background: #c98a52; color: #1b0f05; }
  .sb-series { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .sb-series:last-child { border-bottom: 0; padding-bottom: 2px; }
  .sb-series .eyebrow { margin-bottom: 6px; }
  .sb-side { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; padding: 3px 0; font-size: 14px; }
  .sb-side.lost { color: var(--dim); }
  .sb-side.won b.w { color: var(--good); }
  .sb-side b.w { font-size: 16px; font-variant-numeric: tabular-nums; min-width: 18px; text-align: right; }
  .sb-side.me { font-weight: 700; }
  .sb-games { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .sb-games button { font-size: 12px; padding: 4px 8px; color: var(--accent); border-color: rgba(79,140,255,.4); background: transparent; }
  .sb-games button span { color: var(--dim); }
  .sb-round { color: var(--dim); font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; margin: 12px 0 2px; }
  .sb-round:first-of-type { margin-top: 4px; }
  .sb-fx { display: grid; grid-template-columns: 1fr 58px 1fr 40px; gap: 6px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
  .sb-fx .h { text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sb-fx .a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sb-fx .sc { text-align: center; font-variant-numeric: tabular-nums; font-weight: 700; background: var(--panel2); border-radius: 6px; padding: 3px 0; }
  .sb-fx .sc.todo { font-weight: 400; color: var(--dim); font-size: 11px; background: none; }
  .sb-fx .won { font-weight: 700; }
  .sb-fx .me { color: var(--accent); }
  .sb-fx button { padding: 4px 0; font-size: 12px; color: var(--accent); border-color: rgba(79,140,255,.4); background: transparent; }
  .sb-rules { margin: 0; padding-left: 18px; font-size: 13px; color: var(--dim); }
  .sb-rules li { margin: 4px 0; }
  .sb-empty { padding: 40px 0; text-align: center; }
  .sb-tbl th, .sb-tbl td:not(.club) { white-space: nowrap; }
  @media (min-width: 900px) {
    body:not(.phone) .sb-inner { max-width: 920px; }
    body:not(.phone) .sb-top { padding-left: 18px; padding-right: 18px; }
    body:not(.phone) .sb-weeks button { flex: 0 0 160px; }
    body:not(.phone) .sb-body { padding: 16px 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
    body:not(.phone) .sb-body .card { margin-bottom: 0; }
    body:not(.phone) .sb-body > .hero, body:not(.phone) .sb-body > .sb-empty { grid-column: 1 / -1; }
    body:not(.phone) .sb-col { display: flex; flex-direction: column; gap: 14px; }
  }
  `;
  let page = null, opts = null, cur = null, mine = true, loading = 0;
  const short = n => String(n).replace(/ CPU$/, '');
  // A club to highlight: one of opts.clubIds, or a CPU side named in opts.names (a player's stand-in spells).
  const isMe = t => !!t && (t.clubId ? opts.clubIds.includes(t.clubId) : opts.names.includes(t.name));
  const signed = n => (n > 0 ? '+' : '') + n;

  function ensurePage() {
    if (page) return page;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    page = document.createElement('div'); page.className = 'sb-page'; page.hidden = true;
    page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true'); page.setAttribute('aria-label', 'Season breakdown');
    page.innerHTML = '<div class="sb-inner" id="sbInner"></div>';
    page.onclick = e => {
      if (e.target === page || e.target.closest('[data-sb-close]')) return close();
      const w = e.target.closest('[data-sb-week]'); if (w) { window.buzz?.('light'); return show(w.dataset.sbWeek); }
      const m = e.target.closest('[data-sb-mine]'); if (m) { mine = m.dataset.sbMine === '1'; return render(); }
      const g = e.target.closest('[data-sb-watch]'); if (g) { const id = g.dataset.sbWatch; close(); return opts.onWatch?.(id); }
    };
    document.addEventListener('keydown', e => { if (!page.hidden && e.key === 'Escape') close(); });
    document.body.appendChild(page);
    return page;
  }

  // leagueId: the week to show first. o.weeks: [{ leagueId, week, label }] of the same Season, oldest first (chips;
  // optional). o.season: Season number. o.clubIds / o.names: clubs to highlight (yours, or the teams a player played for).
  // o.onWatch(fixtureId): play a replay (the page closes first).
  function open(leagueId, o = {}) {
    opts = { weeks: [], clubIds: [], names: [], ...o };
    mine = opts.clubIds.length + opts.names.length > 0;
    ensurePage().hidden = false; document.documentElement.style.overflow = 'hidden';
    show(leagueId);
  }
  function close() { if (!page) return; page.hidden = true; document.documentElement.style.overflow = ''; }

  async function show(leagueId) {
    const n = ++loading;
    cur = { id: leagueId, data: null };
    render();
    try {
      const d = await api(`/leagues/${leagueId}/breakdown`);
      if (n !== loading) return;
      cur.data = d;
    } catch (e) { if (n !== loading) return; cur.error = e.message; }
    render();
    $('sbInner').scrollTop = 0;
  }

  function render() {
    const d = cur.data, L = d?.league;
    const season = L ? L.split.season : opts.season;
    const weeks = opts.weeks.length > 1 ? `<div class="sb-weeks" role="tablist">${opts.weeks.map(w =>
      `<button role="tab" aria-selected="${w.leagueId === cur.id}" class="${w.leagueId === cur.id ? 'on' : ''}" data-sb-week="${w.leagueId}"><b>Week ${w.week}</b><span>${esc(w.label)}</span></button>`).join('')}</div>` : '';
    const top = `<div class="sb-top"><div class="sb-bar"><button data-sb-close aria-label="Back">‹ Back</button>
      <h2>Season ${season ?? ''}${L ? ` · Week ${L.split.week}` : ''}</h2></div>${weeks}</div>`;
    let body;
    if (cur.error) body = `<div class="card sub">${esc(cur.error)}</div>`;
    else if (!d) body = '<div class="sub sb-empty">Loading the season…</div>';
    else body = heroHtml(d) + `<div class="sb-col">${tableHtml(d)}${playoffsHtml(d)}</div><div class="sb-col">${fixturesHtml(d)}${rulesHtml(d)}</div>`;
    $('sbInner').innerHTML = top + `<div class="sb-body">${body}</div>`;
  }

  // The highlighted club's week: league, final place, record and what happened next.
  function heroHtml(d) {
    const L = d.league, me = d.standings.find(r => isMe(r));
    const dates = `${new Date(L.split.startsAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${new Date(L.split.endsAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
    const badge = !me ? '' : me.move === 'up' ? `<span class="zone good">▲ ${esc(me.outcome)}</span>` : me.move === 'down' ? `<span class="zone bad">▼ ${esc(me.outcome)}</span>`
      : me.outcome ? `<span class="zone">${esc(me.outcome)}</span>` : '';
    const state = d.finished ? '' : `<span class="zone">${L.split.state === 'playoffs' ? 'Playoffs this weekend' : 'In progress'}</span>`;
    return `<div class="card hero"><div class="hero-top"><div class="grow1"><div class="eyebrow">${dates}${d.seasonBreak ? ' · Season break' : ''}</div>
        <div class="hero-title">${esc(L.name)}</div></div>${L.starter ? '' : `<span class="pill">Tier ${L.tier + 1} · ${esc(L.tierName)}</span>`}</div>
      ${me ? `<div class="hero-stats"><div class="place"><b>${ordSup(me.place)}</b><span>${me.finish ? esc(me.finish) : d.finished ? 'Final' : 'Now'}</span></div>
        <div><b>${me.wins}-${me.losses}</b><span>Record</span></div><div><b>${me.points}</b><span>Points</span></div>
        <div><b>${signed(me.killDiff)}</b><span>Kill diff</span></div></div>` : ''}
      <div class="sb-out">${badge}${state}${me && me.regularPlace !== me.place ? `<span class="sub">${ord(me.regularPlace)} in the regular season</span>` : ''}</div></div>`;
  }

  // Final standings: playoff places first, then the rest of the table. Arrows mark who went up or down.
  function tableHtml(d) {
    const fin = r => r.finish ? `<span class="sb-fin c${r.place}">${esc(r.finish)}</span>` : '';
    const rowCls = r => [r.move === 'up' ? 'up' : r.move === 'down' ? 'dn' : '', isMe(r) ? 'me' : ''].join(' ');
    const sub = r => r.outcome && r.move !== 'stay' ? esc(r.outcome) : r.regularPlace !== r.place ? `${ord(r.regularPlace)} in the table` : '';
    return `<div class="card"><h3>${d.finished ? 'Final standings' : 'Standings'}</h3>
      <table class="tbl sb-tbl"><tr><th>#</th><th>Club</th><th>W-L</th><th class="n">K±</th><th class="n">Pts</th><th></th></tr>
      ${d.standings.map(r => `<tr class="${rowCls(r)}"><td>${r.place}</td><td class="club">${esc(short(r.name))}${r.cpu ? '<span class="cpu">CPU</span>' : ''}${fin(r)}
          ${sub(r) ? `<div class="sub">${sub(r)}</div>` : ''}</td>
        <td>${r.wins}-${r.losses}</td><td class="n">${signed(r.killDiff)}</td><td class="n"><b>${r.points}</b></td>
        <td class="mv" aria-label="${r.move === 'up' ? 'Promoted' : r.move === 'down' ? 'Relegated' : ''}">${r.move === 'up' ? '▲' : r.move === 'down' ? '▼' : ''}</td></tr>`).join('')}</table>
      <div class="legend">${d.league.starter ? '<span>Places by the table: no playoffs.</span>'
        : `<span><i style="background:var(--good)"></i>Promoted</span><span><i class="lg-down"></i>Relegated</span><span>Places 1-4 come from the playoffs</span>`}</div></div>`;
  }

  // The playoff bracket from the league (GET /leagues/{id} playoffs): final and third place first, then the semis.
  function playoffsHtml(d) {
    const L = d.league, po = L.playoffs;
    if (L.starter || !po) return '';
    if (po.state === 'projected') return `<div class="card"><h3>Playoffs</h3><div class="sub">The top 4 meet on the weekend: semifinals Saturday, final and third place Sunday.</div></div>`;
    const byId = Object.fromEntries(L.fixtures.map(f => [f.id, f]));
    const order = { final: 0, third: 1, semi: 2 };
    const series = [...po.series].sort((a, b) => order[a.stage] - order[b.stage] || a.round - b.round);
    return `<div class="card"><h3>Playoffs</h3>${series.map(s => {
      const side = t => {
        if (!t) return '<div class="sb-side lost"><span>To be decided</span><b class="w"></b></div>';
        const won = s.winnerSeat === t.seat, lost = s.winnerSeat != null && !won;
        return `<div class="sb-side ${won ? 'won' : ''} ${lost ? 'lost' : ''} ${isMe(t) ? 'me' : ''}"><span>${t.seed ? `<span class="sub">${t.seed}</span> ` : ''}${esc(short(t.name))}${t.cpu ? '<span class="cpu">CPU</span>' : ''}${won && s.stage === 'final' ? ' 🏆' : ''}</span><b class="w">${s.bestOf > 1 ? t.wins : won ? 'W' : lost ? 'L' : ''}</b></div>`;
      };
      const games = s.games.map(id => byId[id]).filter(g => g && g.status === 'done').map(g => {
        const flip = s.home && g.home.seat !== s.home.seat, hk = flip ? g.awayKills : g.homeKills, ak = flip ? g.homeKills : g.awayKills;
        return `<button data-sb-watch="${g.id}" aria-label="Watch ${esc(s.name)} game ${g.game}">▶ ${s.bestOf > 1 ? `G${g.game} ` : ''}<span>${hk}-${ak}</span></button>`;
      }).join('');
      return `<div class="sb-series"><div class="eyebrow">${esc(s.name)}${s.bestOf > 1 ? ` · best of ${s.bestOf}` : ''}</div>
        ${side(s.home)}${side(s.away)}
        <div class="sb-games">${games}${!games && s.status !== 'done' ? `<span class="sub">${when(s.kickoffAt)}</span>` : ''}</div></div>`;
    }).join('')}</div>`;
  }

  // Every regular-season round, home on the left. "Your games" narrows it to the highlighted clubs.
  function fixturesHtml(d) {
    const all = d.league.fixtures.filter(f => f.stage === 'regular' && f.status !== 'skipped');
    const list = mine ? all.filter(f => isMe(f.home) || isMe(f.away)) : all;
    const rounds = [...new Set(list.map(f => f.round))].sort((a, b) => a - b);
    const seg = opts.clubIds.length + opts.names.length ? `<div class="seg" style="margin-bottom:6px"><button data-sb-mine="1" class="${mine ? 'on' : ''}">${esc(opts.mineLabel || 'Your games')}</button>
      <button data-sb-mine="0" class="${mine ? '' : 'on'}">All games</button></div>` : '';
    const fx = f => {
      const done = f.status === 'done';
      const team = t => esc(short(t.name));
      const hw = done && f.winner === 0, aw = done && f.winner === 1;
      return `<div class="sb-fx"><div class="h ${hw ? 'won' : ''} ${isMe(f.home) ? 'me' : ''}">${team(f.home)}</div>
        <div class="sc ${done ? '' : 'todo'}">${done ? `${f.homeKills}-${f.awayKills}` : when(f.kickoffAt)}</div>
        <div class="a ${aw ? 'won' : ''} ${isMe(f.away) ? 'me' : ''}">${team(f.away)}</div>
        ${done ? `<button data-sb-watch="${f.id}" aria-label="Watch ${esc(short(f.home.name))} v ${esc(short(f.away.name))}">▶</button>` : '<span></span>'}</div>`;
    };
    return `<div class="card"><h3>Fixtures and results</h3>${seg}${rounds.map(r => {
      const fs = list.filter(f => f.round === r);
      return `<div class="sb-round">Round ${r} · ${when(fs[0].kickoffAt)}</div>${fs.map(fx).join('')}`;
    }).join('') || '<div class="sub">No fixtures.</div>'}
      <div class="sub" style="margin-top:8px">Kills shown home first. Tap ▶ to watch the replay.</div></div>`;
  }

  function rulesHtml(d) {
    return `<div class="card"><h3>How this week worked</h3><ul class="sb-rules">${d.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  }

  return { open, close, get isOpen() { return !!page && !page.hidden; } };
})();
