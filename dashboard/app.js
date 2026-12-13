// Token Radar console. Reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, the filters, the pagination and one protocol's
// detail panel. No network: every value on screen comes from that one data file.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var tbody = document.getElementById('rows');
  if (!DATA || !tbody) return;

  var PAGE_SIZE = 25;
  var state = { q: '', category: 'all', chain: 'all', status: 'pre', sort: 'rank', dir: 1, page: 1, selected: null };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return '×' + n.toFixed(3);
  }

  // The model's own arithmetic, recomputed here so the detail panel can show
  // its work and check the board's number: implied = TVL x peer multiple
  // (the category's live median market-cap-per-TVL, carried on the row) x
  // growth x maturity x breadth. The row's stored multipliers are used, so
  // the recomputation is exact, not a second estimate.
  function impliedOf(row, model) {
    return Math.max(1, Math.round(row.tvl_usd * row.peer_multiple *
      row.growth_multiplier * row.maturity_multiplier * row.breadth_multiplier));
  }

  // Farm steps come from the board itself (board.json / data.js), so the
  // detail panel shows exactly the plan the entry ranked, never a second
  // copy. Each step string ends " Cost: ... Time: ...", parsed back into chips.
  function farmPlan(row) {
    return (row.farm_steps || []).map(function (s) {
      var m = /^(.*) Cost: (.*)\. Time: (.*)\.$/.exec(s);
      if (!m) return { text: s, cost: '', time: '' };
      return { text: m[1], cost: m[2], time: m[3] };
    });
  }

  // One common shape for the table: pre-token rows carry a rank and an implied
  // value; live rows carry a market cap instead and no rank.
  function allRows() {
    var pre = DATA.rows.map(function (r) {
      return { rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
        tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: r.age_days,
        implied_value_usd: r.implied_value_usd, mcap_usd: null, live: false, row: r };
    });
    if (state.status === 'pre') return pre;
    var live = (DATA.live || []).map(function (r) {
      return { rank: null, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
        tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: null,
        implied_value_usd: null, mcap_usd: r.mcap_usd, live: true, row: r };
    });
    return pre.concat(live);
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return allRows().filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sorted(list) {
    var key = state.sort, dir = state.dir;
    function num(v, fallback) { return (v === null || v === undefined || !isFinite(v)) ? fallback : v; }
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = num(a.tvl_usd, -1); bv = num(b.tvl_usd, -1); }
      else if (key === 'growth') { av = num(a.change_7d, -Infinity); bv = num(b.change_7d, -Infinity); }
      else if (key === 'implied') { av = num(a.implied_value_usd, -1); bv = num(b.implied_value_usd, -1); }
      else { av = num(a.rank, 1e9); bv = num(b.rank, 1e9); }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      // Rank order puts live rows last (rank null); among themselves they
      // follow the subtitle's promise and sort by market cap, largest first.
      if (key === 'rank' && a.live && b.live) {
        var am = num(a.mcap_usd, -1), bm = num(b.mcap_usd, -1);
        if (am !== bm) return bm - am;
      }
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function fillOptions() {
    var cats = {}, chains = {};
    DATA.rows.concat(DATA.live || []).forEach(function (r) {
      cats[r.category || 'Other'] = true;
      (r.chains || []).forEach(function (c) { chains[c] = true; });
    });
    var catSel = document.getElementById('category');
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c; catSel.appendChild(o);
    });
    var chainSel = document.getElementById('chain');
    Object.keys(chains).sort().forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c; chainSel.appendChild(o);
    });
  }

  // Chains as the row shows them: when a chain filter is on, the filtered
  // chain comes first so the row visibly belongs in the result; otherwise the
  // first two chains, with a count for the rest.
  function chainLabel(r) {
    var chains = (r.chains || []).slice();
    if (state.chain !== 'all') {
      var i = chains.indexOf(state.chain);
      if (i > 0) { chains.splice(i, 1); chains.unshift(state.chain); }
    }
    if (!chains.length) return 'unnamed chain';
    if (chains.length <= 2) return chains.join(', ');
    return chains.slice(0, 2).join(', ') + ' +' + (chains.length - 2) + ' more';
  }

  // Bar widths use a log scale: the board spans $569M down to $329K, so a
  // linear bar makes ranks 4-200 look identical. Log widths stay monotone
  // in rank and keep the distribution visible; the numbers never change.
  function barWidth(v, minImplied, maxImplied) {
    if (!v || v <= 0) return 3;
    if (maxImplied <= minImplied) return 100;
    var w = (Math.log10(v) - Math.log10(minImplied)) / (Math.log10(maxImplied) - Math.log10(minImplied)) * 100;
    return Math.max(3, Math.round(w));
  }

  function rowHtml(r, minImplied, maxImplied) {
    var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
    var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var rankCell = r.live
      ? '<span class="pill live">live</span>'
      : '<span class="rank">' + r.rank + '</span>';
    // The multiple after the value is the whole model in one number
    // (implied / TVL = peer x growth x maturity x breadth): it shows why a
    // smaller-TVL row can outrank a bigger one, e.g. rank 6 over rank 7.
    var impliedCell = r.live
      ? '<span class="num">' + fmtUsd(r.mcap_usd) + '</span> <span class="sub">mcap</span>'
      : '<span class="bar-track"><span class="bar-fill" style="width:' + barWidth(r.implied_value_usd, minImplied, maxImplied) + '%"></span></span>' +
        '<span class="num">' + fmtUsd(r.implied_value_usd) + '</span>' +
        '<span class="mult">×' + (r.implied_value_usd / r.tvl_usd).toFixed(2) + '</span>';
    var rowClasses = [];
    if (!r.live && r.rank <= 3) rowClasses.push('top' + r.rank);
    if (state.selected === r.slug) rowClasses.push('selected');
    return '<tr data-slug="' + esc(r.slug) + '"' +
      (rowClasses.length ? ' class="' + rowClasses.join(' ') + '"' : '') + ' tabindex="0">' +
      '<td>' + rankCell + '</td>' +
      '<td><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' · ' + esc(chainLabel(r)) + '</span></span></td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
      '<td class="num ' + growthClass + '">' + growth + '</td>' +
      '<td class="num">' + fmtAge(r.age_days) + '</td>' +
      '<td><span class="implied-cell">' + impliedCell + '</span></td>' +
      '<td>' + (r.live ? '<span class="pill live">already trades</span>' : '<span class="pill pre">no token</span>') + '</td>' +
      '</tr>';
  }

  // The Top 3 cards summarize the unfiltered pre-token board only. Under a
  // search, category or chain filter — or in the All protocols view — the
  // global top three would sit above rows they do not belong to (a filtered
  // view once showed a #3 card for a protocol absent from the results), so
  // the cards hide and the subtitle carries the match count instead.
  function filterActive() {
    return state.status !== 'pre' || state.q.trim() !== '' ||
      state.category !== 'all' || state.chain !== 'all';
  }

  function renderTop3() {
    var el = document.getElementById('top3');
    if (!el) return;
    el.hidden = filterActive();
    if (el.hidden) { el.innerHTML = ''; return; }
    el.innerHTML = DATA.rows.slice(0, 3).map(function (r) {
      var g = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var mult = '×' + (r.implied_value_usd / r.tvl_usd).toFixed(2);
      return '<article class="top-card"><span class="top-card-rank">#' + r.rank + '</span>' +
        '<b>' + esc(r.name) + '</b>' +
        '<span class="num top-card-val">' + fmtUsd(r.implied_value_usd) + '</span>' +
        '<span class="sub">' + esc(r.category || 'Other') + ' · ' + mult + ' of TVL · ' +
        fmtAge(r.age_days) + ' no-token · TVL ' + fmtUsd(r.tvl_usd) + ' · 7d ' + g + '</span></article>';
    }).join('');
  }

  function render() {
    var list = sorted(filtered());
    var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageRows = list.slice(start, start + PAGE_SIZE);
    var maxImplied = 1, minImplied = Infinity;
    list.forEach(function (r) {
      if (r.implied_value_usd && r.implied_value_usd > maxImplied) maxImplied = r.implied_value_usd;
      if (r.implied_value_usd && r.implied_value_usd < minImplied) minImplied = r.implied_value_usd;
    });
    if (!isFinite(minImplied)) minImplied = maxImplied;

    document.getElementById('board-title').textContent =
      state.status === 'pre' ? 'Pre-token board' : 'All protocols';
    var sub;
    if (state.q.trim() !== '' || state.category !== 'all' || state.chain !== 'all') {
      var parts = [];
      if (state.chain !== 'all') parts.push('chain ' + state.chain);
      if (state.category !== 'all') parts.push('category ' + state.category);
      if (state.q.trim() !== '') parts.push('search “' + state.q.trim() + '”');
      sub = list.length + ' of ' + allRows().length + ' rows match ' + parts.join(' + ') +
        '. Select a row for its model breakdown and farm plan.';
    } else if (state.status === 'pre') {
      sub = 'Strongest implied value first. Select a row for its model breakdown and farm plan.';
    } else {
      sub = 'Pre-token rows ranked by implied value, then live-token protocols by market cap. Select any row for its detail view.';
    }
    document.getElementById('board-sub').textContent = sub;
    renderTop3();
    document.querySelectorAll('[data-arrow]').forEach(function (el) {
      el.textContent = state.sort === el.getAttribute('data-arrow') ? (state.dir < 0 ? '↓' : '↑') : '';
    });
    document.getElementById('empty').hidden = list.length !== 0;
    tbody.innerHTML = pageRows.map(function (r) { return rowHtml(r, minImplied, maxImplied); }).join('');
    document.getElementById('count').textContent = list.length === 0
      ? '0 rows'
      : (start + 1) + '–' + Math.min(start + PAGE_SIZE, list.length) + ' of ' + list.length + ' rows';
    document.getElementById('pageinfo').textContent = 'Page ' + state.page + ' of ' + pages;
    document.getElementById('prev').disabled = state.page <= 1;
    document.getElementById('next').disabled = state.page >= pages;
  }

  function renderStats() {
    var top = DATA.rows.length ? DATA.rows[0].implied_value_usd : null;
    document.getElementById('stat-asof').textContent = DATA.as_of || 'n/a';
    document.getElementById('stat-watch').textContent = DATA.watchlist_covered + ' / ' + DATA.watchlist_size;
    document.getElementById('stat-rows').textContent = String(DATA.board_size);
    document.getElementById('stat-floor').textContent = '$' + Math.round(DATA.floor_usd / 1e6) + 'M TVL';
    document.getElementById('stat-top').textContent = fmtUsd(top);
    document.getElementById('stat-live').textContent = String(DATA.live_size);
  }

  function openDetail(slug) {
    var found = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) found = r; });
    var panel = document.getElementById('detail');
    var inner = document.getElementById('detail-inner');
    if (!found) {
      // Live-token rows open a detail view too: market cap instead of an
      // implied value, and no farm plan, since the token already trades.
      var live = null;
      (DATA.live || []).forEach(function (r) { if (r.slug === slug) live = r; });
      if (!live) { panel.hidden = true; state.selected = null; return; }
      state.selected = slug;
      var liveChains = (live.chains || []).join(', ') || 'an unnamed chain';
      inner.innerHTML =
        '<div class="detail-head"><div><span class="rankline">LIVE TOKEN · NOT RANKED</span>' +
        '<h2>' + esc(live.name) + '</h2>' +
        '<p class="sub">' + esc(live.category || 'Other') + ' · ' + esc(liveChains) + '</p></div>' +
        '<button type="button" class="close" id="detail-close" aria-label="Close detail">✕</button></div>' +
        '<div class="kv">' +
        '<div><span>TVL</span><b>' + fmtUsd(live.tvl_usd) + '</b></div>' +
        '<div><span>7-day growth</span><b class="' + (live.change_7d !== null && live.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(live.change_7d) + '</b></div>' +
        '<div class="wide"><span>Market cap</span><b>' + fmtUsd(live.mcap_usd) + '</b></div>' +
        '</div>' +
        '<p class="note">This protocol already trades, so the market sets its value. The board gives it no implied value and no farm plan; it is set aside here so pre-token rows are never mixed with live ones.</p>';
      panel.hidden = false;
      document.getElementById('detail-close').addEventListener('click', closeDetail);
      render();
      return;
    }
    state.selected = slug;
    var recomputed = impliedOf(found, DATA.model);
    var match = recomputed === found.implied_value_usd;
    var steps = farmPlan(found);
    // Detail header shows at most 3 chains, like the table, so the chain
    // list never eats the farm plan's vertical space.
    var dc = (found.chains || []).slice();
    var chains = dc.length <= 3 ? dc.join(', ') : dc.slice(0, 3).join(', ') + ' +' + (dc.length - 3) + ' more';
    if (!chains) chains = 'an unnamed chain';
    // Listed date folds into the age cell: same fact, one cell instead of two.
    var ageText = fmtAge(found.age_days) + (found.listed_at ? ' · since ' + found.listed_at : '');
    inner.innerHTML =
      '<div class="detail-head"><div><span class="rankline">RANK ' + found.rank + ' OF ' + DATA.board_size + '</span>' +
      '<h2>' + esc(found.name) + '</h2>' +
      '<p class="sub">' + esc(found.category || 'Other') + ' · ' + esc(chains) + '</p></div>' +
      '<button type="button" class="close" id="detail-close" aria-label="Close detail">✕</button></div>' +
      '<div class="kv">' +
      '<div><span>TVL</span><b>' + fmtUsd(found.tvl_usd) + '</b></div>' +
      '<div><span>7-day growth</span><b class="' + (found.change_7d !== null && found.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(found.change_7d) + '</b></div>' +
      '<div><span>No-token age</span><b>' + esc(ageText) + '</b></div>' +
      '<div class="wide"><span>Implied value</span><b>' + fmtUsd(found.implied_value_usd) + '</b></div>' +
      '</div>' +
      '<h3>How the number is built</h3>' +
      '<div class="math">' +
      'TVL ' + fmtUsd(found.tvl_usd) + ' × peer ' + fmtMult(found.peer_multiple) +
      ' × growth ' + fmtMult(found.growth_multiplier) + ' × maturity ' + fmtMult(found.maturity_multiplier) +
      ' × breadth ' + fmtMult(found.breadth_multiplier) +
      '<br>= ' + fmtUsd(recomputed) + ' <span class="' + (match ? 'ok' : '') + '">' +
      (match ? '— matches the board' : '— differs from the board; the data would be stale') + '</span></div>' +
      '<h3>Farm plan</h3>' +
      '<ol class="steps">' + steps.map(function (s) {
        return '<li><p>' + esc(s.text) + '</p><div class="chips"><span>' + esc(s.cost) + '</span><span>' + esc(s.time) + '</span></div></li>';
      }).join('') + '</ol>' +
      '<p class="note">Steps follow the protocol\u2019s category, chains, TVL and age — not its name. A token may never come; the plan farms the protocol as it is, and costs nothing but gas and the capital it names.</p>';
    panel.hidden = false;
    document.getElementById('detail-close').addEventListener('click', closeDetail);
    render();
  }

  function closeDetail() {
    document.getElementById('detail').hidden = true;
    state.selected = null;
    writeHash();
    render();
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) { state.q = params.get('q'); document.getElementById('q').value = state.q; }
    if (params.get('category')) { state.category = params.get('category'); document.getElementById('category').value = state.category; }
    if (params.get('chain')) { state.chain = params.get('chain'); document.getElementById('chain').value = state.chain; }
    if (params.get('view') === 'all') setStatus('all');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.status === 'all') params.set('view', 'all');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function setStatus(status) {
    state.status = status;
    state.page = 1;
    document.getElementById('view-pre').classList.toggle('active', status === 'pre');
    document.getElementById('view-all').classList.toggle('active', status === 'all');
    document.getElementById('view-pre').setAttribute('aria-pressed', status === 'pre' ? 'true' : 'false');
    document.getElementById('view-all').setAttribute('aria-pressed', status === 'all' ? 'true' : 'false');
    writeHash();
    render();
  }

  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; state.page = 1; writeHash(); render(); });
  document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; state.page = 1; writeHash(); render(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; state.page = 1; writeHash(); render(); });
  document.getElementById('view-pre').addEventListener('click', function () { setStatus('pre'); });
  document.getElementById('view-all').addEventListener('click', function () { setStatus('all'); });
  document.getElementById('prev').addEventListener('click', function () { if (state.page > 1) { state.page--; render(); } });
  document.getElementById('next').addEventListener('click', function () { state.page++; render(); });
  document.getElementById('clear').addEventListener('click', function () {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.page = 1;
    document.getElementById('q').value = '';
    document.getElementById('category').value = 'all';
    document.getElementById('chain').value = 'all';
    writeHash(); render();
  });
  document.querySelectorAll('th button[data-sort]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
      render();
    });
  });
  tbody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) { openDetail(tr.getAttribute('data-slug')); writeHash(); }
  });
  tbody.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-slug]')) {
      e.preventDefault(); openDetail(e.target.getAttribute('data-slug')); writeHash();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !document.getElementById('detail').hidden) closeDetail();
  });

  fillOptions();
  renderStats();
  renderTop3();
  readHash();
  render();
  if (state.selected) openDetail(state.selected);
})();
