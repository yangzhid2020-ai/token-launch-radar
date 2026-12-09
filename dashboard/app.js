// Token Launch Radar dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders: a sortable, filterable board of pre-token protocols ranked by implied value; a detail
// view per protocol with the model's factors and its farm plan; and the live-token anchors view.
// No network: every byte shown comes from data.js, produced by the same model that wrote board.json.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchOnly: false, tab: 'board', sort: 'rank', dir: 1, selected: null };

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function age(a) { if (a === null || a === undefined) return 'unknown'; if (a >= 365) return (a / 365).toFixed(1) + 'y'; return a + 'd'; }
  function mult(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(3) + 'x'; }

  var cats = {}, chains = {};
  D.rows.forEach(function (r) { if (r.category) cats[r.category] = 1; r.chains.forEach(function (c) { chains[c] = 1; }); });
  var catList = Object.keys(cats).sort(), chainList = Object.keys(chains).sort();

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return D.rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function sorted(rows) {
    var k = state.sort, dir = state.dir;
    var val = function (r) {
      if (k === 'name') return r.name.toLowerCase();
      if (k === 'tvl') return r.tvl_usd;
      if (k === 'change') return r.change_7d === null ? -1e18 : r.change_7d;
      if (k === 'age') return r.age_days === null ? -1 : r.age_days;
      if (k === 'multiple') return r.peer_multiple;
      if (k === 'implied') return r.implied_value_usd;
      return r.rank;
    };
    return rows.slice().sort(function (a, b) { var x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : (a.rank - b.rank)) * dir; });
  }

  function header() {
    var m = D.model;
    return '<h1>Token Launch Radar<span class="dot">.</span></h1>' +
      '<p class="sub"><b>' + D.board_size + ' pre-token protocols</b> ranked by implied launch value &middot; snapshot ' + esc(D.as_of) + ' &middot; model <b>' + esc(D.model_version) + '</b> &middot; a protocol is listed when its DefiLlama record carries no token; the record is not proof it has none.</p>' +
      '<div class="stats">' +
      '<div class="stat"><div class="k">Board rows</div><div class="v">' + D.board_size + '</div></div>' +
      '<div class="stat"><div class="k">Watchlist covered</div><div class="v">' + D.watchlist_size + ' / ' + D.watchlist_size + '</div></div>' +
      '<div class="stat"><div class="k">Early rows below floor</div><div class="v">' + D.early_size + '</div></div>' +
      '<div class="stat"><div class="k">Watchlist floor</div><div class="v">' + usd(D.floor_usd) + '</div></div>' +
      '<div class="stat"><div class="k">Global peer multiple</div><div class="v">' + mult(D.global_multiple) + '</div></div>' +
      '</div>' +
      '<section class="method"><h2>How a launch is priced</h2>' +
      '<p><code>implied = TVL x peerMultiple(category) x growthMult x maturityMult</code></p>' +
      '<p>peerMultiple is the median market-cap / TVL of the protocols in the same category whose token already trades (at least ' + m.min_peers + ' peers, else the global median ' + mult(D.global_multiple) + '), shrunk toward that global median by peer count so a thin category cannot dominate, and clamped to [' + m.multiple_floor + ', ' + m.multiple_cap + ']. growthMult = 1 + clamp(7d TVL change, ' + m.growth_floor + ', ' + m.growth_cap + ') x ' + m.growth_weight + '. maturityMult runs ' + m.maturity_floor + ' to ' + (m.maturity_floor + m.maturity_range).toFixed(2) + ' as the protocol\'s token-free record lengthens to ' + m.maturity_days + ' days. No name is special-cased; the same function scores every row, and each row\'s detail view shows its own factors.</p></section>';
  }

  function controls() {
    var co = catList.map(function (c) { return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var ch = chainList.map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    return '<div class="tabs"><button class="tab' + (state.tab === 'board' ? ' on' : '') + '" data-tab="board">Pre-token board</button>' +
      '<button class="tab' + (state.tab === 'live' ? ' on' : '') + '" data-tab="live">Live anchors (' + D.live_size + ')</button></div>' +
      (state.tab === 'board' ? '<div class="controls">' +
        '<input type="search" id="q" placeholder="Search name, slug, category" value="' + esc(state.q) + '">' +
        '<select id="cat"><option value="all">All categories</option>' + co + '</select>' +
        '<select id="chain"><option value="all">All chains</option>' + ch + '</select>' +
        '<label><input type="checkbox" id="watch"' + (state.watchOnly ? ' checked' : '') + '> Watchlist only</label>' +
        '</div>' : '');
  }

  function boardTable() {
    var rows = sorted(filtered());
    var head = [['rank', '#'], ['name', 'Protocol'], ['tvl', 'TVL'], ['change', '7d'], ['age', 'Token-free'], ['multiple', 'Peer x'], ['implied', 'Implied value']]
      .map(function (h) { return '<th data-sort="' + h[0] + '">' + h[1] + (state.sort === h[0] ? (state.dir === 1 ? ' &#9650;' : ' &#9660;') : '') + '</th>'; }).join('');
    var body = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '><td>' + r.rank + '</td>' +
        '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '') + '<br><span class="cat">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.slice(0, 3).join(', ') || 'no chain listed') + '</span></td>' +
        '<td>' + usd(r.tvl_usd) + '</td>' +
        '<td class="' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td>' +
        '<td>' + age(r.age_days) + '</td><td>' + mult(r.peer_multiple) + '</td><td>' + usd(r.implied_value_usd) + '</td></tr>';
    }).join('');
    return '<p class="count">Showing ' + rows.length + ' of ' + D.board_size + ' ranked protocols. Click a row for its detail view and farm plan.</p>' +
      '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  function liveTable() {
    var body = D.live.map(function (r) {
      return '<tr><td class="name">' + esc(r.name) + '<br><span class="cat">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.slice(0, 3).join(', ')) + '</span></td>' +
        '<td>' + usd(r.tvl_usd) + '</td><td>' + usd(r.mcap_usd) + '</td><td>' + mult(r.multiple) + '</td>' +
        '<td class="' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
    return '<p class="count">These protocols already trade a token, so the board never ranks them: their market-cap / TVL multiples are the anchors the model prices pre-token peers against (category medians, minimum ' + D.model.min_peers + ' peers).</p>' +
      '<table><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>Multiple</th><th>7d</th></tr></thead><tbody>' + body + '</tbody></table>';
  }

  function detail() {
    if (!state.selected) return '';
    var r = null;
    D.rows.forEach(function (x) { if (x.slug === state.selected) r = x; });
    if (!r) return '';
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<section class="detail"><button class="close" id="close">Close</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '') + '</h2>' +
      '<p class="meta">Rank #' + r.rank + ' of ' + D.board_size + ' &middot; ' + esc(r.category || 'Uncategorised') + ' &middot; chains: ' + esc(r.chains.join(', ') || 'none listed') + ' &middot; tracked since ' + esc(r.listed_at || 'unknown') + ' &middot; records no token in this snapshot</p>' +
      '<div class="factors">' +
      '<div class="factor"><div class="k">Implied value</div><div class="v">' + usd(r.implied_value_usd) + '</div></div>' +
      '<div class="factor"><div class="k">TVL</div><div class="v">' + usd(r.tvl_usd) + '</div></div>' +
      '<div class="factor"><div class="k">Peer multiple (' + r.peer_count + ' peers)</div><div class="v">' + mult(r.peer_multiple) + '</div></div>' +
      '<div class="factor"><div class="k">Growth x (' + pct(r.change_7d) + ' 7d)</div><div class="v">' + r.growth_multiplier.toFixed(3) + 'x</div></div>' +
      '<div class="factor"><div class="k">Maturity x (' + age(r.age_days) + ' token-free)</div><div class="v">' + r.maturity_multiplier.toFixed(3) + 'x</div></div>' +
      '</div>' +
      '<p class="formula">' + usd(r.tvl_usd) + ' x ' + r.peer_multiple.toFixed(4) + ' x ' + r.growth_multiplier.toFixed(4) + ' x ' + r.maturity_multiplier.toFixed(4) + ' = ' + usd(r.implied_value_usd) + '</p>' +
      '<h3>Farm plan</h3><ol>' + steps + '</ol></section>';
  }

  function render() {
    app.innerHTML = header() + controls() + detail() + (state.tab === 'board' ? boardTable() : liveTable()) +
      '<p class="foot">Source: ' + esc(D.source) + ' &middot; snapshot as of ' + esc(D.as_of) + '. Implied values are this entry\'s own model output, not a prediction that a token will be issued or what it would trade at.</p>';
    app.setAttribute('aria-busy', 'false');
    bind();
  }

  function bind() {
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () { state.q = q.value; render(); var nq = document.getElementById('q'); nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); });
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; render(); });
    var chain = document.getElementById('chain');
    if (chain) chain.addEventListener('change', function () { state.chain = chain.value; render(); });
    var watch = document.getElementById('watch');
    if (watch) watch.addEventListener('change', function () { state.watchOnly = watch.checked; render(); });
    Array.prototype.forEach.call(app.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () { state.tab = t.getAttribute('data-tab'); render(); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('th[data-sort]'), function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
        render();
      });
    });
    Array.prototype.forEach.call(app.querySelectorAll('tbody tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); render(); window.scrollTo(0, 0); });
    });
    var close = document.getElementById('close');
    if (close) close.addEventListener('click', function () { state.selected = null; render(); });
  }

  render();
})();
