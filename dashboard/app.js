// Token Launch Radar dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders: the held-out evidence strip first, then a sortable, filterable board of pre-token
// protocols ranked by expected value (value if launched x token odds), a detail view per
// protocol with its factors, farm plan and pro-rata economics, and the live-token anchors view.
// No network: every byte shown comes from data.js, produced by the same model that wrote board.json.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchOnly: false, farmOnly: false, tab: 'board', sort: 'rank', dir: 1, selected: null };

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
  function odds(n) { return Math.round(n * 100) + '%'; }
  function perHour(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2) + '/h'; }

  var cats = {}, chains = {};
  D.rows.forEach(function (r) { if (r.category) cats[r.category] = 1; r.chains.forEach(function (c) { chains[c] = 1; }); });
  var catList = Object.keys(cats).sort(), chainList = Object.keys(chains).sort();

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return D.rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.farmOnly && !(r.farm_net_per_hour_usd > 0)) return false;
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
      if (k === 'odds') return r.token_odds;
      if (k === 'value') return r.value_if_launched_usd;
      if (k === 'ev') return r.implied_value_usd;
      if (k === 'farm') return r.farm_net_per_hour_usd;
      return r.rank;
    };
    return rows.slice().sort(function (a, b) { var x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : (a.rank - b.rank)) * dir; });
  }

  function median(xs) { var s = xs.slice().sort(function (a, b) { return a - b; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // Decision layer: what can be acted on now, computed live from the same rows the board ranks.
  function actionable() {
    var pos = D.rows.filter(function (r) { return r.farm_net_per_hour_usd > 0; });
    var best = D.rows.slice().sort(function (a, b) { return b.farm_net_per_hour_usd - a.farm_net_per_hour_usd; })[0];
    var top10 = D.rows.slice(0, 10), top20 = D.rows.slice(0, 20);
    var watchTop = top20.filter(function (r) { return r.watchlist; }).length;
    return '<section class="actionable"><h2>Actionable now</h2><div class="stats">' +
      '<div class="stat"><div class="k">Farm-positive rows</div><div class="v">' + pos.length + ' / ' + D.board_size + '</div><div class="note">net $/h above gas + 4%/yr hurdle</div></div>' +
      '<div class="stat"><div class="k">Best farm net</div><div class="v">' + perHour(best.farm_net_per_hour_usd) + '</div><div class="note">' + esc(best.name) + ' (rank #' + best.rank + ')</div></div>' +
      '<div class="stat"><div class="k">Top-10 median expected value</div><div class="v">' + usd(median(top10.map(function (r) { return r.implied_value_usd; }))) + '</div><div class="note">value if launched x token odds</div></div>' +
      '<div class="stat"><div class="k">Watchlist in Top 20</div><div class="v">' + watchTop + ' / 20</div><div class="note">of ' + D.watchlist_size + ' watchlist protocols</div></div>' +
      '</div><p>Most top-ranked protocols are <b>not</b> worth farming today: their expected value is large but the pro-rata farm net is negative once gas and the hurdle are charged. The ' + pos.length + ' farm-positive rows are the actionable set — tick <b>Farm-positive only</b> below to see just those, each with its own plan and economics.</p></section>';
  }

  function scatter() {
    var W = 620, H = 360, L = 64, R = 16, T = 18, B = 44;
    var vals = D.rows.map(function (r) { return Math.log10(r.value_if_launched_usd); });
    var lo = Math.floor(Math.min.apply(null, vals)), hi = Math.ceil(Math.max.apply(null, vals));
    var X = function (o) { return L + o * (W - L - R); };
    var Y = function (v) { return T + (hi - Math.log10(v)) / (hi - lo) * (H - T - B); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter: token odds against value if launched">';
    for (var g = lo; g <= hi; g++) {
      var y = Y(Math.pow(10, g));
      s += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) + '" class="grid"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 4).toFixed(1) + '" class="ax" text-anchor="end">' + usd(Math.pow(10, g)) + '</text>';
    }
    [0, 0.25, 0.5, 0.75, 1].forEach(function (o) {
      s += '<text x="' + X(o).toFixed(1) + '" y="' + (H - B + 18) + '" class="ax" text-anchor="middle">' + Math.round(o * 100) + '%</text>';
    });
    s += '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" class="ax" text-anchor="middle">Token odds</text>' +
      '<text x="14" y="' + (H / 2) + '" class="ax" text-anchor="middle" transform="rotate(-90 14 ' + (H / 2) + ')">Value if launched (log)</text>';
    D.rows.forEach(function (r) {
      var posFarm = r.farm_net_per_hour_usd > 0;
      s += '<circle cx="' + X(r.token_odds).toFixed(1) + '" cy="' + Y(r.value_if_launched_usd).toFixed(1) + '" r="' + (r.rank <= 5 ? 5 : 3) + '" class="' + (posFarm ? 'pt-pos' : 'pt-neg') + '"><title>' + esc(r.name) + ' #' + r.rank + '</title></circle>';
    });
    D.rows.slice(0, 5).forEach(function (r, i) {
      var x = X(r.token_odds), y = Y(r.value_if_launched_usd);
      var dy = [-10, 16, -22, 28, -34][i];
      s += '<text x="' + Math.min(x + 8, W - 170).toFixed(1) + '" y="' + (y + dy).toFixed(1) + '" class="lbl">#' + r.rank + ' ' + esc(r.name) + '</text>';
    });
    return s + '</svg>';
  }

  function bars() {
    var top = D.rows.slice(0, 15), W = 620, rowH = 22, H = top.length * rowH + 34, L = 190, R = 74;
    var max = top[0].implied_value_usd;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Top 15 expected value bars">';
    top.forEach(function (r, i) {
      var y = 8 + i * rowH, w = Math.max(2, r.implied_value_usd / max * (W - L - R));
      s += '<text x="' + (L - 8) + '" y="' + (y + 13) + '" class="ax" text-anchor="end">#' + r.rank + ' ' + esc(r.name) + '</text>' +
        '<rect x="' + L + '" y="' + y + '" width="' + w.toFixed(1) + '" height="15" rx="3" class="' + (r.farm_net_per_hour_usd > 0 ? 'bar-pos' : 'bar') + '"/>' +
        '<text x="' + (L + w + 6).toFixed(1) + '" y="' + (y + 13) + '" class="ax">' + usd(r.implied_value_usd) + '</text>';
    });
    return s + '<text x="' + L + '" y="' + (H - 4) + '" class="ax">Teal bar = farm-positive</text></svg>';
  }

  function charts() {
    return '<section class="charts"><figure><figcaption>Token odds vs value if launched — every board row; teal dots clear the farm hurdle, red do not</figcaption>' + scatter() + '</figure>' +
      '<figure><figcaption>Top 15 by expected value</figcaption>' + bars() + '</figure></section>';
  }

  function header() {
    var v = D.validation, a = D.accounted;
    return '<h1>Token Launch Radar<span class="dot">.</span></h1>' +
      '<p class="sub"><b>' + D.board_size + ' pre-token protocols</b> ranked by <b>expected value = value if launched x token odds</b> &middot; snapshot ' + esc(D.as_of) + ' &middot; model <b>' + esc(D.model_version) + '</b> &middot; a protocol is listed when its DefiLlama record carries no token; the record is not proof it has none.</p>' +
      actionable() + charts() +
      '<section class="method evidence"><h2>Held-out evidence (recomputed by the program on every run)</h2>' +
      '<div class="stats">' +
      '<div class="stat"><div class="k">Value curve CV error</div><div class="v">' + v.value_cv_median_log10_err.toFixed(3) + '</div><div class="note">median |log10 err|, ' + v.value_peers + ' peers, 5-fold</div></div>' +
      '<div class="stat"><div class="k">Old peer-median CV error</div><div class="v">' + v.baseline_cv_median_log10_err.toFixed(3) + '</div><div class="note">same folds, previous model</div></div>' +
      '<div class="stat"><div class="k">Within 2x held-out</div><div class="v">' + Math.round(v.value_cv_within_2x * 100) + '%</div><div class="note">vs ' + Math.round(v.baseline_cv_within_2x * 100) + '% baseline</div></div>' +
      '<div class="stat"><div class="k">Token-odds CV AUC</div><div class="v">' + v.odds_cv_auc.toFixed(3) + '</div><div class="note">' + v.odds_pool + ' protocols, ' + v.odds_tokened + ' tokened</div></div>' +
      '<div class="stat"><div class="k">Odds Brier</div><div class="v">' + v.odds_cv_brier.toFixed(3) + '</div><div class="note">base rate ' + v.odds_base_brier.toFixed(3) + '</div></div>' +
      '<div class="stat"><div class="k">Watchlist covered</div><div class="v">' + D.watchlist_size + ' / ' + D.watchlist_size + '</div><div class="note">' + a.board + ' board + ' + a.odds_pool + ' odds pool of ' + D.snapshot_size + ' accounted</div></div>' +
      '</div>' +
      '<p><code>value = 10^(' + v.curve_beta[0].toFixed(2) + ' + ' + v.curve_beta[1].toFixed(2) + '*log10(TVL) ' + (v.curve_beta[2] < 0 ? '- ' : '+ ') + Math.abs(v.curve_beta[2]).toFixed(2) + '*growth ' + (v.curve_beta[3] < 0 ? '- ' : '+ ') + Math.abs(v.curve_beta[3]).toFixed(2) + '*ageFrac + categoryAdj)</code> &middot; <code>odds = logistic(size, age, growth, category token rate)</code></p>' +
      '<p>The size slope is ' + v.curve_beta[1].toFixed(2) + ', not 1: the market pays a falling multiple as TVL grows, so a flat peer multiple overprices giants. Every term was kept or dropped on the held-out tests above — the previous version\'s hand-set maturity lift failed them; the fitted age term is negative and the data sets the sign. Rank ranges are 200 bootstrap refits of both models. Farm $/h is pro-rata: a 5% airdrop pool of launch value shared by capital over assumed farmer capital (2% of TVL), odds-weighted, less gas and a 4%/yr T-bill hurdle, per hour of the plan\'s stated time.</p></section>';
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
        '<label><input type="checkbox" id="farmpos"' + (state.farmOnly ? ' checked' : '') + '> Farm-positive only</label>' +
        '</div>' : '');
  }

  function boardTable() {
    var rows = sorted(filtered());
    var head = [['rank', '# (bootstrap range)'], ['name', 'Protocol'], ['tvl', 'TVL'], ['odds', 'Token odds'], ['value', 'Value if launched'], ['ev', 'Expected value'], ['farm', 'Farm net']]
      .map(function (h) { return '<th data-sort="' + h[0] + '">' + h[1] + (state.sort === h[0] ? (state.dir === 1 ? ' &#9650;' : ' &#9660;') : '') + '</th>'; }).join('');
    var body = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '><td>' + r.rank + ' <span class="cat">(' + r.rank_lo + '&ndash;' + r.rank_hi + ')</span></td>' +
        '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '') + (r.farm_net_per_hour_usd > 0 ? '<span class="tag farm">farm +</span>' : '') + '<br><span class="cat">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.slice(0, 3).join(', ') || 'no chain listed') + ' &middot; ' + age(r.age_days) + ' token-free</span></td>' +
        '<td>' + usd(r.tvl_usd) + '</td><td>' + odds(r.token_odds) + '</td><td>' + usd(r.value_if_launched_usd) + '</td>' +
        '<td><b>' + usd(r.implied_value_usd) + '</b></td>' +
        '<td class="' + (r.farm_net_per_hour_usd >= 0 ? 'up' : 'down') + '">' + perHour(r.farm_net_per_hour_usd) + '</td></tr>';
    }).join('');
    return '<p class="count">Showing ' + rows.length + ' of ' + D.board_size + ' ranked protocols. Click a row for its detail view, farm plan and economics.</p>' +
      '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  function liveTable() {
    var body = D.live.map(function (r) {
      return '<tr><td class="name">' + esc(r.name) + '<br><span class="cat">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.slice(0, 3).join(', ')) + '</span></td>' +
        '<td>' + usd(r.tvl_usd) + '</td><td>' + usd(r.mcap_usd) + '</td><td>' + mult(r.multiple) + '</td>' +
        '<td class="' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
    return '<p class="count">These protocols already trade a token, so the board never ranks them: they are the evidence the size curve is fitted and held-out tested on (' + D.validation.value_peers + ' peers with a usable market cap).</p>' +
      '<table><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>Multiple</th><th>7d</th></tr></thead><tbody>' + body + '</tbody></table>';
  }

  // Sensitivity: expected value if the odds are 10 points off or the launch value halves/doubles.
  function sensitivity(r) {
    var clamp = function (o) { return Math.min(0.99, Math.max(0.01, o)); };
    var cell = function (o, mult) { return '<td>' + usd(r.value_if_launched_usd * mult * clamp(o)) + '</td>'; };
    var row = function (label, o) {
      return '<tr><td class="name">' + label + ' (' + odds(clamp(o)) + ')</td>' + cell(o, 0.5) + cell(o, 1) + cell(o, 2) + '</tr>';
    };
    return '<h3>Sensitivity — expected value if the model is off</h3>' +
      '<table class="sens"><thead><tr><th>Token odds</th><th>Value x0.5</th><th>Value as modelled</th><th>Value x2</th></tr></thead><tbody>' +
      row('Odds -10pp', r.token_odds - 0.10) + row('Odds as modelled', r.token_odds) + row('Odds +10pp', r.token_odds + 0.10) +
      '</tbody></table><p class="count">Read across for launch-value error, down for odds error; the centre cell is the board number. Even the worst cell keeps the ranking question honest: is this row still worth attention if both inputs are wrong against it?</p>';
  }

  function detail() {
    if (!state.selected) return '';
    var r = null;
    D.rows.forEach(function (x) { if (x.slug === state.selected) r = x; });
    if (!r) return '';
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<section class="detail"><button class="close" id="close">Close</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">watchlist</span>' : '') + '</h2>' +
      '<p class="meta">Rank #' + r.rank + ' of ' + D.board_size + ' (bootstrap range ' + r.rank_lo + '&ndash;' + r.rank_hi + ') &middot; ' + esc(r.category || 'Uncategorised') + ' &middot; chains: ' + esc(r.chains.join(', ') || 'none listed') + ' &middot; tracked since ' + esc(r.listed_at || 'unknown') + ' &middot; records no token in this snapshot</p>' +
      '<div class="factors">' +
      '<div class="factor"><div class="k">Expected value</div><div class="v">' + usd(r.implied_value_usd) + '</div></div>' +
      '<div class="factor"><div class="k">Value if launched</div><div class="v">' + usd(r.value_if_launched_usd) + '</div></div>' +
      '<div class="factor"><div class="k">Token odds</div><div class="v">' + odds(r.token_odds) + '</div></div>' +
      '<div class="factor"><div class="k">TVL</div><div class="v">' + usd(r.tvl_usd) + '</div></div>' +
      '<div class="factor"><div class="k">Category adj (' + r.peer_count + ' peers)</div><div class="v">' + (r.category_adj_log10 >= 0 ? '+' : '') + r.category_adj_log10.toFixed(3) + ' log10</div></div>' +
      '<div class="factor"><div class="k">Farm net (pro-rata)</div><div class="v">' + perHour(r.farm_net_per_hour_usd) + '</div></div>' +
      '</div>' +
      '<p class="formula">' + usd(r.value_if_launched_usd) + ' if launched x ' + odds(r.token_odds) + ' odds = ' + usd(r.implied_value_usd) + ' expected &middot; farm: $' + r.farm_capital_usd + ' capital, expected net ' + usd(r.farm_expected_net_usd) + ' after gas and the 4%/yr hurdle</p>' +
      sensitivity(r) +
      '<h3>Farm plan</h3><ol>' + steps + '</ol></section>';
  }

  function render() {
    app.innerHTML = header() + controls() + detail() + (state.tab === 'board' ? boardTable() : liveTable()) +
      '<p class="foot">Source: ' + esc(D.source) + ' &middot; snapshot as of ' + esc(D.as_of) + '. Expected values are this entry\'s own model output, not a prediction that a token will be issued or what it would trade at. Odds are fitted on which protocols record a token in this snapshot, not on launch announcements.</p>';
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
    var farmpos = document.getElementById('farmpos');
    if (farmpos) farmpos.addEventListener('change', function () { state.farmOnly = farmpos.checked; render(); });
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
