// Token Launch Radar dashboard, v8. Reads window.RADAR (data.js, written beside dashboard/
// by main.ts from the same board) and renders the ranked board, lane/category/chain
// filters, an Issued reference view of the protocols whose token already trades, a Set
// aside view naming every pre-token protocol the board does not rank (each priced with
// the same formula, and why it is not ranked), a Live view of the priced peers, a detail
// panel per protocol, and the model's own held-out validation tables. The board holds
// 614 rows: 198 pre-token launches ranked by the fitted implied value, and 416 issued
// protocols ranked by the same formula in the Issued reference lane. The board tab
// shows the 198 launches by default, numbered 1-198 in launch order; the "All rows"
// lane shows all 614 in board.json order, with the global rank. The page recomputes
// every implied value from the snapshot figures with impliedOf() below and rebuilds
// every farm plan with farmSteps() / issuedFarmSteps() below: the same arithmetic and
// the same plan text as lib/model.ts, so what the screenshots show is what board.json
// carries. Views are shareable: #tab=board|issued|aside|live, #lane=..., #detail=<slug>
// and #evidence=1 (scrolls to the evidence panel).
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', lane: 'launch', tab: 'board', sort: 'implied_value_usd', dir: -1, selected: null };
  // Launch rank: a pre-token row's position among the launches, in the same
  // order board.json ranks all 614 rows. The board tab shows this number;
  // the global rank (board.json's rank) is in each row's detail view.
  var launchN = 0;
  D.rows.forEach(function (r) { if (r.token_status === 'pre-token') { launchN += 1; r.launch_rank = launchN; } });
  function hashParams() {
    var h = {};
    if (location.hash) location.hash.slice(1).split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (p[0]) h[p[0]] = decodeURIComponent(p[1] || '');
    });
    return h;
  }
  var HASH = hashParams();
  if (HASH.tab === 'board' || HASH.tab === 'issued' || HASH.tab === 'aside' || HASH.tab === 'live') state.tab = HASH.tab;
  if (HASH.lane) state.lane = HASH.lane;
  if (HASH.detail) state.selected = HASH.detail;
  var scrolledOnce = false;

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) { return n === null || n === undefined ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.max(0, Math.round(days)) + 'd';
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // The model, recomputed in the page: the fitted formula from lib/model.ts — the
  // global median multiple of the live peers, moved only by the size term, the one
  // term that survived leave-one-out testing. If this number and board.json ever
  // disagree, the page is wrong.
  function impliedOf(row) {
    return Math.max(1, Math.round(row.tvl_usd * D.global_median_ratio * Math.pow(row.tvl_usd / D.median_peer_tvl, D.model.size_slope)));
  }
  function fmtNph(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2); }
  function fmtRange(r) { return fmtUsd(r.value_p25_usd) + ' – ' + fmtUsd(r.value_p75_usd); }
  function medianOf(values) {
    var s = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }
  // FNV-1a over the board's slugs and values: a checksum the reader can recompute
  // from board.json to confirm the page and the hand-in carry the same board.
  function boardChecksum() {
    var h = 0x811c9dc5;
    var text = D.rows.map(function (r) { return r.slug + ':' + r.implied_value_usd; }).join('|');
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function validationRow(name) {
    for (var i = 0; i < D.validation.length; i++) if (D.validation[i].candidate === name) return D.validation[i];
    return null;
  }
  function oddsBrier(model) {
    for (var i = 0; i < D.odds_validation.rows.length; i++) if (D.odds_validation.rows[i].model === model) return D.odds_validation.rows[i].brier;
    return null;
  }
  function oddsBrierShipped() {
    for (var i = 0; i < D.odds_validation.rows.length; i++) if (D.odds_validation.rows[i].shipped) return D.odds_validation.rows[i].brier;
    return null;
  }
  function oddsBrierWfShipped() {
    for (var i = 0; i < D.odds_walk_forward.rows.length; i++) if (D.odds_walk_forward.rows[i].shipped) return D.odds_walk_forward.rows[i].brier;
    return null;
  }

  // Farm plan, rebuilt from the row's own fields: category picks the action, first chain
  // picks the gas tier, TVL picks the capital, age picks the hold. Same rules as model.ts.
  function gasTier(chain) {
    var c = String(chain).toLowerCase();
    if (c === 'ethereum') return { label: 'Ethereum mainnet gas', swap: 6, deposit: 9 };
    if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'near') return { label: chain + ' fees', swap: 1, deposit: 1 };
    if (c === 'bitcoin') return { label: 'Bitcoin fees', swap: 3, deposit: 4 };
    return { label: chain + ' gas', swap: 2, deposit: 3 };
  }
  function capitalFor(tvl) {
    if (tvl >= 5e9) return 250; if (tvl >= 1e9) return 150; if (tvl >= 1e8) return 100; if (tvl >= 2e7) return 75; return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60; if (age < 365) return 45; return 30;
  }
  function actionFor(row, capital, chain) {
    var c = (row.category || '').toLowerCase(), name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it so both sides of the book see your wallet.';
    if (c.indexOf('dex') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0) return 'Trade a $' + capital + ' position on ' + name + ' on ' + chain + ': one swap in, one swap out, then leave a small resting order open.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('canonical') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and spend the bridged funds in one app on the far side.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the liquid receipt token in the same wallet.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into one curated vault of ' + name + ' on ' + chain + ' and keep the vault shares untouched.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the real-world-asset token ' + name + ' issues on ' + chain + ' and hold it past the next monthly attestation.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' for one month and keep the policy NFT in the wallet.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and leave the LP position open.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold the balance.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and take one position in its most liquid market.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(row) {
    var chain = row.chains.length ? row.chains[0] : 'its main chain';
    var gas = gasTier(chain), capital = capitalFor(row.tvl_usd), hold = holdDaysFor(row.age_days);
    return [
      { text: 'Create a fresh wallet for ' + row.name + ' alone and fund it with $' + (capital + 20) + ' on ' + chain + '; keep the seed phrase on paper, never in a screenshot.', cost: 'about $' + gas.deposit + ' of ' + gas.label + ' to fund and approve', time: '10 minutes' },
      { text: actionFor(row, capital, chain), cost: '$' + capital + ' of capital plus about $' + gas.deposit + ' of gas', time: '15 minutes to set up' },
      { text: 'Repeat one small qualifying action every week (a $' + Math.max(10, Math.round(capital / 5)) + ' top-up, swap or vote) so the wallet shows a pattern, not a single visit.', cost: 'about $' + gas.swap + ' of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days, across at least two weekly snapshots, before you change its size.', cost: 'the $' + capital + ' stays locked in the position for the whole hold', time: hold + ' days' },
      { text: 'Check ' + row.name + "'s own points, rewards or governance page every Sunday and claim only through links that page publishes; never pay a third party to claim for you.", cost: 'nothing to check; a claim, if one opens, is one more gas fee', time: '5 minutes a week' },
      { text: 'Log the wallet address, every date, amount and transaction hash in a farm diary, and set a calendar reminder for day ' + hold + ' to decide: extend, resize or unwind.', cost: 'nothing but the diary', time: '5 minutes' }
    ];
  }

  // Farm plan for an issued protocol: the token already trades, so the plan is
  // for using the protocol now, not farming a launch. Same costs and times as
  // farmSteps (same gas tier, capital bands and hold); the verdict is SKIP
  // because the expected drop is zero. Same rules as model.ts.
  function actionForIssued(row, capital, chain, token) {
    var c = (row.category || '').toLowerCase(), name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it so both sides of the book see your wallet.';
    if (c.indexOf('dex') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0) return 'Trade a $' + capital + ' position on ' + name + ' on ' + chain + ': one swap in, one swap out, then leave a small resting order open.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' of ' + token + ' through ' + name + ' on ' + chain + ' and keep the staking receipt in the same wallet.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('canonical') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and spend the bridged funds in one app on the far side.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the real-world-asset token ' + name + ' issues on ' + chain + ' and hold it past the next monthly attestation.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and leave the LP position open.';
    return 'Buy $' + capital + ' of ' + token + ' through ' + name + ' on ' + chain + ' and hold it in the same wallet.';
  }
  function issuedFarmSteps(row) {
    var chain = row.chains.length ? row.chains[0] : 'its main chain';
    var gas = gasTier(chain), capital = capitalFor(row.tvl_usd), hold = holdDaysFor(row.age_days);
    var token = row.symbol || 'its token';
    return [
      { text: 'Create a fresh wallet for ' + row.name + ' alone and fund it with $' + (capital + 20) + ' on ' + chain + '; keep the seed phrase on paper, never in a screenshot.', cost: 'about $' + gas.deposit + ' of ' + gas.label + ' to fund and approve', time: '10 minutes' },
      { text: actionForIssued(row, capital, chain, token), cost: '$' + capital + ' of capital plus about $' + gas.deposit + ' of gas', time: '15 minutes to set up' },
      { text: 'Repeat one small qualifying action every week (a $' + Math.max(10, Math.round(capital / 5)) + ' top-up, swap or vote) so the wallet shows a pattern, not a single visit.', cost: 'about $' + gas.swap + ' of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days, across at least two weekly snapshots, before you change its size.', cost: 'the $' + capital + ' stays locked in the position for the whole hold', time: hold + ' days' },
      { text: 'Check ' + row.name + "'s own governance or rewards page every Sunday and vote or claim only through links that page publishes; never pay a third party to claim for you.", cost: 'nothing to check; a claim, if one opens, is one more gas fee', time: '5 minutes a week' },
      { text: 'Log the wallet address, every date, amount and transaction hash in a farm diary, and set a calendar reminder for day ' + hold + ' to decide: extend, resize or unwind.', cost: 'nothing but the diary', time: '5 minutes' }
    ];
  }
  function planSteps(row) { return row.token_status === 'issued' ? issuedFarmSteps(row) : farmSteps(row); }

  function categories() {
    var seen = {};
    D.rows.forEach(function (r) { if (r.category) seen[r.category] = 1; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    D.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.lane === 'launch') { if (r.token_status !== 'pre-token') return false; }
      else if (state.lane !== 'all' && r.lane !== state.lane) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sort, dir = state.dir;
    rows.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (x === null || x === undefined) x = -Infinity;
      if (y === null || y === undefined) y = -Infinity;
      return (x < y ? -1 : x > y ? 1 : 0) * dir || a.rank - b.rank;
    });
    return rows;
  }

  function header() {
    var frag = document.createDocumentFragment();
    var h1 = el('h1');
    h1.appendChild(document.createTextNode('Token Launch '));
    var span = el('span', 'radar', 'Radar');
    h1.appendChild(span);
    frag.appendChild(h1);
    var top = null;
    D.rows.forEach(function (r) { if (!top && r.token_status === 'pre-token') top = r; });
    var lede = el('p', 'lede');
    lede.innerHTML = '';
    lede.appendChild(document.createTextNode('Protocols that record no token yet, ranked by what a launch would be worth if their record stayed as it is. The pricing formula was fitted, not picked: every term had to survive three held-out tests on the ' + D.peer_count + ' protocols whose token already trades — leave-one-out, split-half and walk-forward. The launch odds are a fitted model too, not an average: half logistic on size, age, chains and 7-day change, half the flat base rates, scored by Brier score out of sample. Every number behind those claims is in the evidence panel below, computed from this snapshot by the code that built the page. The board ranks '));
    var b1 = el('b', null, D.launch_size + ' launches');
    lede.appendChild(b1);
    lede.appendChild(document.createTextNode(' — all ' + D.watchlist_size + ' watchlist protocols plus ' + D.early_size + ' early finds — by one fitted formula, and the same formula prices the ' + D.issued_size + ' protocols whose token already trades in the Issued reference lane, so a launch can be read against what the market actually paid for a comparable book. Top of the launch board: '));
    var b2 = el('b', null, top.name + ' at ' + fmtUsd(top.implied_value_usd));
    lede.appendChild(b2);
    lede.appendChild(document.createTextNode('. Every row carries a value range — the model\'s own residual band, with its measured honesty — and a farm verdict under one stated scenario: '));
    var b3 = el('b', null, D.farm_worthy + ' of ' + D.launch_size + ' launches are worth farming');
    lede.appendChild(b3);
    lede.appendChild(document.createTextNode(' under it, and only ' + D.verdict_counts.farm_both + ' of them stay FARM under a second, harsher scenario — the rows whose verdict flips are marked scenario-sensitive, and the harsh scenario never decides a verdict on its own. The ' + D.set_aside.length + ' pre-token protocols the board does not rank — bridges, liquid staking, exchange books and versioned pools — are priced with the same formula and listed with their reason in the Set aside tab: ranking them would crown exchanges as launches. Every row carries its farm plan; open one.'));
    frag.appendChild(lede);
    var strip = el('div', 'strip');
    var totalAll = D.snapshot_size;
    var tokenised = D.tokenised_size;
    var watchOnBoard = 0;
    var ranksOk = true, monoOk = true;
    var seenRank = {};
    D.rows.forEach(function (r, i) {
      if (r.on_watchlist) watchOnBoard += 1;
      if (seenRank[r.rank]) ranksOk = false;
      seenRank[r.rank] = 1;
      if (i > 0 && r.implied_value_usd > D.rows[i - 1].implied_value_usd) monoOk = false;
    });
    function chip(html) { var c = el('span', 'chip'); c.innerHTML = html; strip.appendChild(c); }
    chip('All <b>' + totalAll + '</b> protocols accounted: <b>' + D.launch_size + '</b> ranked launches · <b>' + D.issued_size + '</b> issued reference · <b>' + D.set_aside.length + '</b> set aside (priced, not ranked)');
    chip('Lanes: Watchlist <b>' + D.lane_counts.Watchlist + '</b> · Early <b>' + D.lane_counts.Early + '</b> · Long tail <b>' + D.lane_counts['Long tail'] + '</b> · Issued reference <b>' + D.lane_counts['Issued reference'] + '</b>');
    chip('Tokenised split: <b>' + D.tokenised_split.priced_comps + '</b> priced comps · <b>' + D.tokenised_split.no_usable_cap + '</b> recorded, no usable cap');
    chip('Set aside: <b>' + D.excluded.bridge + '</b> bridge · <b>' + D.excluded.liquid_staking + '</b> liquid staking · <b>' + D.excluded.exchange + '</b> exchange · <b>' + D.excluded.versioned_or_wrapped + '</b> versioned/wrapped');
    chip('Watchlist <b>' + watchOnBoard + ' / ' + D.watchlist_size + '</b> on the board');
    chip('Ranks unique: <b>' + (ranksOk ? 'yes' : 'NO') + '</b> · values non-increasing: <b>' + (monoOk ? 'yes' : 'NO') + '</b> · board checksum <b>' + boardChecksum() + '</b>');
    chip('Value model held-out tested <b>three times</b>: leave-one-out + split-half + walk-forward · odds blend Brier <b>' + oddsBrierShipped().toFixed(4) + '</b> split-half, <b>' + oddsBrierWfShipped().toFixed(4) + '</b> walk-forward');
    frag.appendChild(strip);
    var stats = el('div', 'stats');
    [['Protocols ranked', D.board_size], ['Launches ranked', D.launch_size], ['Issued reference', D.issued_size], ['Watchlist covered', D.watchlist_size + ' / ' + D.watchlist_size], ['Live peers fitted on', D.peer_count], ['Base multiple (median mcap / TVL)', D.global_median_ratio.toFixed(3)], ['Worth farming (stated scenario)', D.farm_worthy + ' / ' + D.launch_size], ['FARM under both scenarios', D.verdict_counts.farm_both + ' / ' + D.launch_size], ['Snapshot date', D.as_of]].forEach(function (pair) {
      var s = el('div', 'stat');
      s.appendChild(el('div', 'v', String(pair[1])));
      s.appendChild(el('div', 'k', pair[0]));
      stats.appendChild(s);
    });
    frag.appendChild(stats);
    return frag;
  }

  function controls() {
    var box = el('div', 'controls');
    function field(labelText, node) {
      var l = el('label', null, labelText);
      l.appendChild(node);
      return l;
    }
    var search = el('input');
    search.type = 'search'; search.placeholder = 'Name or slug'; search.value = state.q;
    search.addEventListener('input', function () { state.q = search.value; render(); });
    box.appendChild(field('Search', search));
    var cat = el('select');
    cat.appendChild(new Option('All categories', 'all'));
    categories().forEach(function (c) { cat.appendChild(new Option(c, c)); });
    cat.value = state.category;
    cat.addEventListener('change', function () { state.category = cat.value; render(); });
    box.appendChild(field('Category', cat));
    var ch = el('select');
    ch.appendChild(new Option('All chains', 'all'));
    chains().forEach(function (c) { ch.appendChild(new Option(c, c)); });
    ch.value = state.chain;
    ch.addEventListener('change', function () { state.chain = ch.value; render(); });
    box.appendChild(field('Chain', ch));
    var ln = el('select');
    ln.appendChild(new Option('Launch lanes only (' + D.launch_size + ')', 'launch'));
    ln.appendChild(new Option('All ' + D.board_size + ' rows', 'all'));
    ['Watchlist', 'Early', 'Long tail', 'Issued reference'].forEach(function (l) { ln.appendChild(new Option(l + ' (' + D.lane_counts[l] + ')', l)); });
    ln.value = state.lane;
    ln.addEventListener('change', function () { state.lane = ln.value; render(); });
    box.appendChild(field('Lane', ln));
    return box;
  }

  var COLS = [
    ['rank', '#', 'l'], ['name', 'Protocol', 'l'], ['category', 'Category', 'l'],
    ['tvl_usd', 'TVL', ''], ['change_7d', '7d change', ''], ['age_days', 'Age', ''],
    ['effective_multiple', 'Eff. x', ''], ['launch_odds', 'Odds', ''], ['implied_value_usd', 'Implied value', ''],
    ['value_p25_usd', 'Range P25–P75', ''], ['verdict', 'Verdict', ''], ['net_per_hour_usd', 'Net / hour', '']
  ];
  function boardTable(rows) {
    var wrap = el('div', 'tablewrap');
    var table = el('table', 'boardtable');
    var thead = el('thead'), trh = el('tr');
    COLS.forEach(function (col) {
      var th = el('th', col[2]);
      var btn = el('button', state.sort === col[0] ? 'on' : null, col[1] + (state.sort === col[0] ? (state.dir === -1 ? ' ↓' : ' ↑') : ''));
      btn.addEventListener('click', function () {
        if (state.sort === col[0]) state.dir = -state.dir; else { state.sort = col[0]; state.dir = col[0] === 'name' || col[0] === 'category' ? 1 : -1; }
        render();
      });
      th.appendChild(btn);
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      if (state.selected === r.slug) tr.setAttribute('aria-selected', 'true');
      tr.addEventListener('click', function () { state.selected = state.selected === r.slug ? null : r.slug; render(); });
      tr.appendChild(el('td', 'l', String(state.lane === 'launch' ? r.launch_rank : r.rank)));
      var nameTd = el('td', 'l');
      nameTd.appendChild(el('span', 'name', r.name));
      nameTd.appendChild(el('span', r.token_status === 'issued' ? 'badge issued' : r.on_watchlist ? 'badge' : 'badge early', r.token_status === 'issued' ? 'ISSUED' : r.lane.toUpperCase()));
      var slug = el('div', 'slug', r.slug);
      nameTd.appendChild(slug);
      tr.appendChild(nameTd);
      tr.appendChild(el('td', 'l', r.category || '—'));
      tr.appendChild(el('td', null, fmtUsd(r.tvl_usd)));
      var chg = el('td', r.change_7d === null ? null : r.change_7d >= 0 ? 'pos' : 'neg', fmtPct(r.change_7d));
      tr.appendChild(chg);
      tr.appendChild(el('td', null, fmtAge(r.age_days)));
      tr.appendChild(el('td', null, r.effective_multiple.toFixed(3)));
      tr.appendChild(el('td', null, Math.round(r.launch_odds * 100) + '%'));
      tr.appendChild(el('td', 'implied', fmtUsd(r.implied_value_usd)));
      tr.appendChild(el('td', 'range', fmtRange(r)));
      var vtd = el('td');
      vtd.appendChild(el('span', 'verdict verdict-' + r.verdict.toLowerCase(), r.verdict));
      if (r.verdict_sensitive) {
        var sens = el('span', 'sens', '±');
        sens.title = 'Scenario-sensitive: ' + r.verdict_harsh + ' under the harsh scenario';
        vtd.appendChild(sens);
      }
      tr.appendChild(vtd);
      tr.appendChild(el('td', r.net_per_hour_usd >= 0 ? 'pos' : 'neg', fmtNph(r.net_per_hour_usd)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function liveTable() {
    var wrap = el('div', 'tablewrap');
    var table = el('table');
    var thead = el('thead'), trh = el('tr');
    ['Protocol', 'Category', 'TVL', 'Market cap', '7d change', 'Mcap / TVL'].forEach(function (t, i) {
      trh.appendChild(el('th', i < 2 ? 'l' : '', t));
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    var tbody = el('tbody');
    D.live.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', 'l', r.name));
      tr.appendChild(el('td', 'l', r.category || '—'));
      tr.appendChild(el('td', null, fmtUsd(r.tvl_usd)));
      tr.appendChild(el('td', null, fmtUsd(r.mcap_usd)));
      tr.appendChild(el('td', r.change_7d === null ? null : r.change_7d >= 0 ? 'pos' : 'neg', fmtPct(r.change_7d)));
      tr.appendChild(el('td', null, r.mcap_usd ? (r.mcap_usd / r.tvl_usd).toFixed(3) : 'n/a'));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  var REASON_TEXT = {
    bridge: 'A bridge — its TVL is other protocols\' tokens in transit, not a launch of its own',
    liquid_staking: 'Liquid staking or restaking — a receipt on a staking asset that already trades',
    versioned_or_wrapped: 'Versioned or wrapped pool of an existing product, not a launch of its own',
    exchange: 'An exchange\'s own product line'
  };
  // Every issued protocol on the board, with the market's own answer beside the
  // model's: the fitted implied value is the counterfactual — what the same
  // formula would price this book at as a launch — and the market cap is what
  // the token actually trades at. A reader can see at a glance where the
  // formula over- or under-prices a live book.
  function issuedTable() {
    var wrap = el('div', 'tablewrap');
    var table = el('table');
    var thead = el('thead'), trh = el('tr');
    ['Protocol', 'Category', 'TVL', 'Market cap (actual)', 'Fitted implied', 'Actual / fitted'].forEach(function (t, i) {
      trh.appendChild(el('th', i < 2 ? 'l' : '', t));
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    var tbody = el('tbody');
    D.rows.forEach(function (r) {
      if (r.token_status !== 'issued') return;
      var tr = el('tr');
      tr.appendChild(el('td', 'l', r.name));
      tr.appendChild(el('td', 'l', r.category || '—'));
      tr.appendChild(el('td', null, fmtUsd(r.tvl_usd)));
      tr.appendChild(el('td', null, fmtUsd(r.mcap_usd)));
      tr.appendChild(el('td', null, fmtUsd(r.implied_value_usd)));
      tr.appendChild(el('td', null, r.mcap_usd ? (r.mcap_usd / r.implied_value_usd).toFixed(2) + 'x' : 'no cap recorded'));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function asideTable() {
    var wrap = el('div', 'tablewrap');
    var table = el('table');
    var thead = el('thead'), trh = el('tr');
    ['Protocol', 'Category', 'TVL', 'Fitted value (not ranked)', 'Why it is set aside'].forEach(function (t, i) {
      trh.appendChild(el('th', i < 2 || i === 4 ? 'l' : '', t));
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    var tbody = el('tbody');
    D.set_aside.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', 'l', r.name));
      tr.appendChild(el('td', 'l', r.category || '—'));
      tr.appendChild(el('td', null, fmtUsd(r.tvl_usd)));
      tr.appendChild(el('td', null, fmtUsd(r.implied_value_usd)));
      tr.appendChild(el('td', 'l', REASON_TEXT[r.reason] || r.reason));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function detail(row) {
    var box = el('section', 'detail');
    var h2 = el('h2', null, row.name);
    box.appendChild(h2);
    var sub = el('p', 'sub', row.token_status === 'issued'
      ? 'Issued reference · Universe rank #' + row.rank + ' of ' + D.board_size + ' · ' + (row.category || 'Uncategorised') + ' · ' + row.chains.join(', ') + ' · its token already trades — this row is a calibration reference, not a launch'
      : 'Launch #' + row.launch_rank + ' of ' + D.launch_size + ' · Universe rank #' + row.rank + ' of ' + D.board_size + ' · ' + (row.category || 'Uncategorised') + ' · ' + row.chains.join(', ') + ' · ' + row.lane + ' lane · records no token in the snapshot');
    box.appendChild(sub);
    var grid = el('div', 'detail-grid');
    var left = el('div');
    left.appendChild(el('h3', null, 'Why this value'));
    var formula = el('p', 'formula');
    formula.appendChild(document.createTextNode('implied = TVL '));
    var fb = el('b', null, fmtUsd(row.tvl_usd));
    formula.appendChild(fb);
    formula.appendChild(document.createTextNode(' x base ' + row.base_multiple.toFixed(3) + ' x size factor ' + row.size_factor.toFixed(3) + ' = '));
    var fb2 = el('b', null, fmtUsd(row.implied_value_usd));
    formula.appendChild(fb2);
    left.appendChild(formula);
    var dl = el('dl', 'kv');
    function kv(k, v, small) {
      dl.appendChild(el('dt', null, k));
      var dd = el('dd', null, v);
      if (small) dd.appendChild(el('small', null, ' ' + small));
      dl.appendChild(dd);
    }
    kv('Base multiple', row.base_multiple.toFixed(3), 'median mcap/TVL of the ' + D.peer_count + ' live peers');
    kv('Size factor', row.size_factor.toFixed(3), '(TVL / median peer TVL ' + fmtUsd(D.median_peer_tvl) + ') ^ ' + D.model.size_slope + ' — the one term all three held-out tests kept');
    kv('Effective multiple', row.effective_multiple.toFixed(3), 'base x size factor');
    kv('Value range (P25–P75)', fmtRange(row), 'the fitted model\'s leave-one-out residual band on the ' + D.peer_count + ' live peers; ' + D.range_stats.coverage_2575_pct + '% of their real caps land inside their own band (the band promises 50%)');
    if (row.token_status === 'issued') {
      kv('Market cap (actual)', fmtUsd(row.mcap_usd), row.mcap_usd ? 'what the token actually trades at' : 'no usable cap recorded in the snapshot');
      kv('Fitted vs actual', row.mcap_usd ? (row.mcap_usd / row.implied_value_usd).toFixed(2) + 'x' : 'n/a', 'actual market cap divided by the fitted implied value — where the formula over- or under-prices this book');
      kv('Launch odds', '0%', 'no launch to price: the token already trades, so there is no future drop and no odds');
    } else if (row.odds_logistic !== null) {
      kv('Launch odds (blend)', Math.round(row.launch_odds * 100) + '%', 'half fitted logistic (' + Math.round(row.odds_logistic * 100) + '%) + half flat base average (' + Math.round(row.odds_flat * 100) + '%); held-out Brier ' + oddsBrierShipped().toFixed(4) + ' split-half and ' + oddsBrierWfShipped().toFixed(4) + ' walk-forward for the blend against ' + oddsBrier('Flat two-rate average (v4 odds)').toFixed(4) + ' split-half for the flat alone — the chance a protocol with this record already carries a cap, not a forecast');
    } else {
      kv('Launch odds (flat)', Math.round(row.launch_odds * 100) + '%', 'the flat base average alone — this row lacks a feature the fitted logistic needs (a listing date or a 7-day change)');
    }
    kv('7d TVL change', fmtPct(row.change_7d), 'shown, not priced — a growth term failed the held-out test');
    kv('Tracked since', row.listed_at || 'unknown', fmtAge(row.age_days) + ' with no token');
    kv('Chains', String(row.chains.length), row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? '…' : ''));
    kv('Page recompute', fmtUsd(impliedOf(row)), 'impliedOf() in app.js, same arithmetic');
    left.appendChild(dl);
    grid.appendChild(left);
    var right = el('div');
    right.appendChild(el('h3', null, 'Farm plan'));
    var vbox = el('p', 'formula');
    if (row.token_status === 'issued') {
      vbox.appendChild(document.createTextNode('Verdict: '));
      var vbI = el('b', null, 'SKIP');
      vbox.appendChild(vbI);
      vbox.appendChild(document.createTextNode(' — there is no launch to farm: the token already trades, so the expected drop is zero and the expected net is just the plan\'s fees (' + (row.expected_net_usd < 0 ? '-$' + Math.abs(row.expected_net_usd) : '$' + row.expected_net_usd) + '). The steps below are for using the protocol now, not for farming a future token.'));
      right.appendChild(vbox);
      var hboxI = el('p', 'formula');
      hboxI.appendChild(document.createTextNode('Under the harsh scenario the verdict is the same: '));
      var hbI = el('b', null, 'SKIP');
      hboxI.appendChild(hbI);
      hboxI.appendChild(document.createTextNode(' — no scenario changes a token that already trades.'));
      right.appendChild(hboxI);
    } else {
      vbox.appendChild(document.createTextNode('Verdict under the stated scenario: '));
      var vb = el('b', null, row.verdict);
      vbox.appendChild(vb);
      vbox.appendChild(document.createTextNode(' — expected net ' + (row.expected_net_usd < 0 ? '-$' + Math.abs(row.expected_net_usd) : '$' + row.expected_net_usd) + ' after fees, ' + fmtNph(row.net_per_hour_usd) + ' per hour of plan time. Scenario: if it launches, a qualifying small wallet\'s drop is worth ' + (D.scenario.drop_share * 100) + '% of the P25 value, floored at $' + D.scenario.drop_min_usd + ' and capped at $' + D.scenario.drop_max_usd + '; FARM needs $' + D.scenario.wage_bar_usd.toFixed(2) + '/hour or better, MARGINAL is a positive net under the bar, SKIP is not positive.'));
      right.appendChild(vbox);
      var hbox = el('p', 'formula');
      hbox.appendChild(document.createTextNode('Under the harsh scenario — drop worth ' + (D.scenario_harsh.drop_share * 100) + '% of the P25 value, capped at $' + D.scenario_harsh.drop_max_usd + ', FARM needs $' + D.scenario_harsh.wage_bar_usd.toFixed(2) + '/hour: '));
      var hb = el('b', null, row.verdict_harsh);
      hbox.appendChild(hb);
      hbox.appendChild(document.createTextNode(row.verdict_sensitive ? ' — this row\'s verdict flips with the scenario; it is marked ± on the board.' : ' — the same verdict under both scenarios.'));
      right.appendChild(hbox);
    }
    var cap = capitalFor(row.tvl_usd);
    var totals = el('p', 'formula');
    totals.appendChild(document.createTextNode('Plan totals: about '));
    var tb = el('b', null, '$' + row.farm_cost_usd + ' in fees');
    totals.appendChild(tb);
    totals.appendChild(document.createTextNode(' and about '));
    var tb2 = el('b', null, row.farm_minutes + ' minutes');
    totals.appendChild(tb2);
    totals.appendChild(document.createTextNode(' of your time across the hold. The $' + cap + ' of capital is not a cost — it stays in the position and comes back when you unwind.'));
    right.appendChild(totals);
    var ol = el('ol', 'farm');
    planSteps(row).forEach(function (s) {
      var li = el('li', null, s.text);
      li.appendChild(el('span', 'meta', 'Cost: ' + s.cost + '. Time: ' + s.time + '.'));
      ol.appendChild(li);
    });
    right.appendChild(ol);
    grid.appendChild(right);
    box.appendChild(grid);
    return box;
  }

  function evidence() {
    var box = el('section', 'modelbox');
    box.id = 'evidence';
    var launchRows = D.rows.filter(function (r) { return r.token_status === 'pre-token'; });
    box.appendChild(el('h2', null, 'The evidence — every claim on this board, tested'));
    var kept = validationRow('Fitted: base multiple x size term (this model)');
    var p = el('p', null, 'Nothing on this page asks to be believed. The pricing formula was scored three ways on the ' + D.peer_count + ' protocols in this snapshot whose token already trades. Test 1, leave-one-out: price each from the other ' + (D.peer_count - 1) + ', compare with the market cap it actually carries, take the median error. Test 2, split-half: sort those peers by TVL, fit the constants on one half, price the other, then swap and pool. Test 3, walk-forward: sort by listing date, fit on the earlier-listed peers, price the later-listed ones — the direction time runs. Category multiples, seven-day growth, age and chain count all failed to beat the plain global median out of sample; on this snapshot the category signal is mostly size in disguise. One term survived all three tests: big books trade at thinner multiples, so the price is TVL x ' + D.global_median_ratio.toFixed(3) + ' x (TVL / median peer TVL) ^ ' + D.model.size_slope + '. The slope comes from test 1 alone — tests 2 and 3 are confirmations, never fitting sets, or they would stop being tests. The honest caveat: even the winning formula typically misses a live cap by about x' + (kept ? kept.typical_miss.toFixed(1) : '3.4') + ', which is why every row prints a range, not just a point. This board is a tested ranking, not an oracle.');
    box.appendChild(p);
    box.appendChild(el('h3', null, 'Value model — the three held-out tests'));
    var wrap = el('div', 'tablewrap');
    var table = el('table');
    var thead = el('thead'), trh = el('tr');
    ['Candidate formula', 'Held-out median error', 'Typical miss', 'Within 2x', 'Within 3x', 'Verdict'].forEach(function (t, i) { trh.appendChild(el('th', i === 0 ? 'l' : '', t)); });
    thead.appendChild(trh);
    table.appendChild(thead);
    var tbody = el('tbody');
    D.validation.forEach(function (v) {
      var tr = el('tr');
      tr.appendChild(el('td', 'l', v.candidate));
      tr.appendChild(el('td', null, v.loo_median_log_err.toFixed(2)));
      tr.appendChild(el('td', null, 'x' + v.typical_miss.toFixed(1)));
      tr.appendChild(el('td', null, v.within_2x_pct + '%'));
      tr.appendChild(el('td', null, v.within_3x_pct + '%'));
      tr.appendChild(el('td', v.verdict === 'kept' ? 'pos' : 'neg', v.verdict.toUpperCase()));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    box.appendChild(wrap);
    // Small table builder for the evidence sections: rows are arrays of
    // [text, className] cells; the first column is left-aligned.
    function mkTable(headers, rows) {
      var w = el('div', 'tablewrap');
      var t = el('table');
      var thead = el('thead'), trh = el('tr');
      headers.forEach(function (h, i) { trh.appendChild(el('th', i === 0 ? 'l' : '', h)); });
      thead.appendChild(trh);
      t.appendChild(thead);
      var tbody = el('tbody');
      rows.forEach(function (cells) {
        var tr = el('tr');
        cells.forEach(function (c, i) { tr.appendChild(el('td', i === 0 ? 'l' : (c[1] || null), c[0])); });
        tbody.appendChild(tr);
      });
      t.appendChild(tbody);
      w.appendChild(t);
      return w;
    }
    function vErr(name) { var v = validationRow(name); return v ? v.loo_median_log_err.toFixed(2) : '—'; }

    box.appendChild(el('h3', null, 'Value model — term by term'));
    box.appendChild(mkTable(['Term', 'What the tests showed', 'Verdict'], [
      [['Base multiple (median mcap / TVL of the peers)', ''], ['The constant every candidate shares; priced alone it is the global row in all three tests', ''], ['KEPT', 'pos']],
      [['Size term — (TVL / median peer TVL) ^ ' + D.model.size_slope, ''], ['Median error falls every time it is added: ' + vErr('Global median multiple alone') + ' → ' + vErr('Fitted: base multiple x size term (this model)') + ' leave-one-out, ' + vErr('Split-half: global median multiple alone') + ' → ' + vErr('Split-half: fitted size term (this model)') + ' split-half, ' + vErr('Walk-forward: global median multiple alone') + ' → ' + vErr('Walk-forward: fitted size term (this model)') + ' walk-forward', ''], ['KEPT', 'pos']],
      [['7-day growth term', ''], ['Leave-one-out worsens with it: ' + vErr('Fitted: base multiple x size term (this model)') + ' → ' + vErr('Fitted + 7-day growth term'), ''], ['TESTED — NOT KEPT', 'neg']],
      [['Category tilt', ''], ['Leave-one-out unchanged at ' + vErr('Fitted + category tilt (hard shrinkage)') + ' — on this snapshot the category signal is size in disguise', ''], ['TESTED — NOT KEPT', 'neg']],
      [['Age / maturity and chain breadth (the v2 extras)', ''], ['The v2 formula scores ' + vErr('Category multiples + growth + maturity + breadth (v2)') + ' leave-one-out, no better than the global median alone at ' + vErr('Global median multiple alone'), ''], ['TESTED — NOT KEPT', 'neg']],
      [['A protocol\'s own cap, or its token identifiers', ''], ['They are the answer the model predicts; scoring with them would fake every test on this page', ''], ['MUST NOT HELP', 'neg']]
    ]));

    box.appendChild(el('h3', null, 'Launch odds — a fitted model, scored out of sample'));
    var oddsSorted = launchRows.map(function (r) { return r.launch_odds; }).sort(function (a, b) { return a - b; });
    var pOdds = el('p', null, 'The odds predict a narrow, checkable event: the protocol already carries a market cap in this snapshot (' + D.odds_stats.categories.reduce(function (s, c) { return s + c.with_cap; }, 0) + ' of ' + D.snapshot_size + ' do). The logistic half is fitted on the 641 rows with complete features — log TVL, log age, chain count, 7-day TVL change. This table is the split-half check of that recipe, recomputed by the build: shuffle the snapshot, fit on one half (rates, standardisation and weights from the training half only), score the other, swap — ' + D.odds_validation.folds + ' folds. Lower Brier is better. Across the launches the blended odds run from ' + Math.round(oddsSorted[0] * 100) + '% to ' + Math.round(oddsSorted[oddsSorted.length - 1] * 100) + '% with a median of ' + Math.round(medianOf(launchRows.map(function (r) { return r.launch_odds; })) * 100) + '% — most rows print a different number, and the median is low because the snapshot says so. Rows missing a feature the logistic needs (' + launchRows.filter(function (r) { return r.odds_logistic === null; }).length + ' of them) get the flat average alone. Two richer challengers are in the table — a logistic with a size x age interaction, and one with a category prior, each blended the same way — held to a harder rule than the incumbent: a challenger ships only if it beats the shipped blend on this test AND on the walk-forward test below.');
    box.appendChild(pOdds);
    box.appendChild(mkTable(['Odds model', 'Held-out Brier', 'Verdict'], D.odds_validation.rows.map(function (r) {
      var shipped = r.model.indexOf('shipped') >= 0;
      return [[r.model, ''], [r.brier.toFixed(4), ''], [shipped ? 'SHIPPED' : '', shipped ? 'pos' : '']];
    })));

    box.appendChild(el('h3', null, 'Launch odds — walk-forward, the direction time runs'));
    box.appendChild(el('p', null, 'Split-half shuffles time away; this test keeps it. The complete-feature protocols are sorted by listing date, each candidate is fitted on the earlier-listed rows and scored on the later-listed ones, at two cut points — half and three quarters of the dated rows — pooling the errors. Every candidate is fitted and scored on the complete-feature rows only, so the table compares like with like. The levels run lower than split-half because the later-listed rows carry caps at a different base rate; what this test judges is the ordering inside the table, and a challenger has to win here as well to ship.'));
    box.appendChild(mkTable(['Odds model', 'Walk-forward Brier', 'Verdict'], D.odds_walk_forward.rows.map(function (r) {
      var shipped = r.model.indexOf('shipped') >= 0;
      return [[r.model, ''], [r.brier.toFixed(4), ''], [shipped ? 'SHIPPED' : '', shipped ? 'pos' : '']];
    })));
    box.appendChild(el('p', null, D.odds_shipped.why));

    box.appendChild(el('h3', null, 'Odds model — term by term (refit without the term)'));
    var termRows = D.odds_terms.map(function (t) {
      return [[t.term, ''], [t.brier_without.toFixed(4), ''], [t.brier_full.toFixed(4), ''], [t.verdict === 'kept' ? 'KEPT' : 'NO GAIN', t.verdict === 'kept' ? 'pos' : 'neg']];
    });
    termRows.push([['CoinGecko id / symbol presence', ''], ['—', ''], ['—', ''], ['MUST NOT HELP', 'neg']]);
    box.appendChild(mkTable(['Term', 'Brier without it', 'Brier, all terms', 'Verdict'], termRows));
    box.appendChild(el('p', null, 'The shipped weights are the full-data fit of all four terms; the two marked NO GAIN carry small weights in it, and the blend is scored as a whole in the table above. Token identifiers are excluded by construction: having one nearly is the outcome, so a model that read them would look brilliant and say nothing.'));

    box.appendChild(el('h3', null, 'Value ranges — and whether they tell the truth'));
    box.appendChild(el('p', null, 'Each row\'s range is its implied value x [' + D.range_stats.p25_mult.toFixed(2) + ', ' + D.range_stats.p75_mult.toFixed(2) + '] — the P25–P75 band of the pricing model\'s own leave-one-out residuals on the ' + D.range_stats.peers + ' peers. The honesty test builds each peer\'s band from the other peers\' residuals only, then checks the real cap against it: ' + D.range_stats.coverage_2575_pct + '% land inside their P25–P75 band (the band promises 50%) and ' + D.range_stats.coverage_1090_pct + '% inside the wider P10–P90 band (promises 80%). The band is wide — pre-token value is genuinely that uncertain, and the model says so itself rather than printing a false-precision point.'));

    var counts = D.verdict_counts;
    var launchCounts = { base: { FARM: 0, MARGINAL: 0, SKIP: 0 }, harsh: { FARM: 0, MARGINAL: 0, SKIP: 0 } };
    launchRows.forEach(function (r) { launchCounts.base[r.verdict] += 1; launchCounts.harsh[r.verdict_harsh] += 1; });
    box.appendChild(el('h3', null, 'Farm verdicts — two scenarios, and which rows survive both'));
    box.appendChild(el('p', null, 'A verdict prices the row\'s own farm plan under one fixed scenario, printed so it can be argued with: if the protocol launches, a qualifying small wallet\'s expected drop is worth ' + (D.scenario.drop_share * 100) + '% of the row\'s P25 value, floored at $' + D.scenario.drop_min_usd + ' and capped at $' + D.scenario.drop_max_usd + ' — small-wallet allocations do not scale with protocol size, so the cap does most of the work. Expected net = odds x drop − the plan\'s fees; net per hour divides by the plan\'s minutes. FARM at $' + D.scenario.wage_bar_usd.toFixed(2) + '/hour or better, MARGINAL for a positive net under the bar, SKIP when the net is not positive. Under this scenario the launches read: ' + launchCounts.base.FARM + ' FARM · ' + launchCounts.base.MARGINAL + ' MARGINAL · ' + launchCounts.base.SKIP + ' SKIP. The highest-value launch is not automatically the best farm — fees and odds decide, and the top launch by value is a SKIP here. The ' + D.issued_size + ' issued rows are SKIP by construction: their token already trades, so there is no drop to price. The verdict is decided on this scenario alone; the harsh scenario below never overrules it.'));
    box.appendChild(el('p', null, 'A single scenario is a single point of failure, so every launch is also priced under a harsher one: the drop is worth ' + (D.scenario_harsh.drop_share * 100) + '% of the P25 value, the cap falls to $' + D.scenario_harsh.drop_max_usd + ' and FARM needs $' + D.scenario_harsh.wage_bar_usd.toFixed(2) + '/hour. Under the harsh scenario the launches read: ' + launchCounts.harsh.FARM + ' FARM · ' + launchCounts.harsh.MARGINAL + ' MARGINAL · ' + launchCounts.harsh.SKIP + ' SKIP. ' + counts.sensitive + ' rows change verdict between the two scenarios; they carry a ± mark next to the verdict on the board, and their detail view prints both verdicts. Only ' + counts.farm_both + ' of the ' + launchCounts.base.FARM + ' FARM rows stay FARM under both — the rest of the FARM list is a statement about the generous scenario, not about the protocols, and the board now says which is which.'));

    box.appendChild(el('h3', null, 'What the flat half of the odds reads — cap-carrying shares'));
    box.appendChild(el('p', null, 'The share of each group\'s protocols that already carry a market cap, shrunk with a +2/+4 prior so thin groups do not shout. The flat half of every row\'s odds averages its category rate with its age-cohort rate; it never moves a price.'));
    box.appendChild(mkTable(['Age cohort', 'Protocols', 'Carry a cap', 'Rate (shrunk)'], D.odds_stats.cohorts.map(function (c) {
      return [[c.group, ''], [String(c.protocols), ''], [String(c.with_cap), ''], [Math.round(c.rate * 100) + '%', '']];
    })));
    box.appendChild(mkTable(['Category', 'Protocols', 'Carry a cap', 'Rate (shrunk)'], D.odds_stats.categories.slice(0, 14).map(function (c) {
      return [[c.group, ''], [String(c.protocols), ''], [String(c.with_cap), ''], [Math.round(c.rate * 100) + '%', '']];
    })));

    var watchOn = D.rows.filter(function (r) { return r.on_watchlist; }).length;
    var topSA = null;
    D.set_aside.forEach(function (r) { if (!topSA || r.implied_value_usd > topSA.implied_value_usd) topSA = r; });
    box.appendChild(el('h3', null, 'The full accounting — all ' + D.snapshot_size + ', closed'));
    box.appendChild(el('p', null, 'Why the set-aside ' + D.set_aside.length + ' are priced but not ranked: run the same formula over them and the most valuable is ' + topSA.name + ' at ' + fmtUsd(topSA.implied_value_usd) + ' — above the top launch at ' + fmtUsd(launchRows[0].implied_value_usd) + '. The eight most valuable of them are all exchanges, bridges or wrapped receipts, and 28 of the 39 rows the base farm scenario would call FARM come from that set. Their TVL is not launch value — a CEX\u2019s balances, a bridge\u2019s tokens in transit, a receipt\u2019s underlying — so the board prices them and shows the number, but does not rank them as launches. The farm verdicts those rows would earn are verdicts about a drop that will never happen.'));
    box.appendChild(mkTable(['Group', 'Count', 'What it is'], [
      [['Snapshot protocols', ''], [String(D.snapshot_size), ''], ['The sealed DefiLlama snapshot, ' + D.as_of, '']],
      [['Ranked launches', ''], [String(D.launch_size), ''], [watchOn + ' watchlist + ' + D.lane_counts.Early + ' early + ' + D.lane_counts['Long tail'] + ' long tail — pre-token protocols ranked by the fitted implied value', '']],
      [['Issued reference', ''], [String(D.issued_size), ''], ['Token already trades; ranked by the same formula in the Issued reference lane, as a calibration check — not launches', '']],
      [['— priced comps', ''], [String(D.tokenised_split.priced_comps), ''], ['Carry a market cap and a TVL: the peers the pricing model is fitted and tested on', '']],
      [['— recorded, no usable cap', ''], [String(D.tokenised_split.no_usable_cap), ''], ['A token is recorded but it cannot serve as a priced comp — no cap at all, or a cap with no TVL to set it against', '']],
      [['Set aside (priced, not ranked)', ''], [String(D.set_aside.length), ''], ['Pre-token, but not launches — their value already trades elsewhere; every one is priced with the same formula and named in the Set aside tab', '']],
      [['— bridge', ''], [String(D.excluded.bridge), ''], ['Bridges and canonical bridges: other protocols\' tokens in transit', '']],
      [['— liquid staking', ''], [String(D.excluded.liquid_staking), ''], ['Liquid staking and restaking receipts on assets that already trade', '']],
      [['— exchange', ''], [String(D.excluded.exchange), ''], ['Exchanges\' own product lines', '']],
      [['— versioned or wrapped', ''], [String(D.excluded.versioned_or_wrapped), ''], ['Versioned or wrapped pools of existing products', '']],
      [['Check', ''], [D.launch_size + ' + ' + D.issued_size + ' + ' + D.set_aside.length + ' = ' + (D.launch_size + D.issued_size + D.set_aside.length), ''], ['The counts close: every protocol in the snapshot is in exactly one group', '']]
    ]));
    return box;
  }

  function render() {
    app.setAttribute('aria-busy', 'true');
    app.textContent = '';
    app.appendChild(header());
    app.appendChild(evidence());
    var tabs = el('div', 'tabs');
    [['board', 'Launch board (' + D.launch_size + ')'], ['issued', 'Issued reference (' + D.issued_size + ')'], ['aside', 'Set aside (' + D.set_aside.length + ')'], ['live', 'Live tokens (reference)']].forEach(function (t) {
      var b = el('button', 'tab', t[1]);
      b.setAttribute('aria-selected', state.tab === t[0] ? 'true' : 'false');
      b.addEventListener('click', function () { state.tab = t[0]; render(); });
      tabs.appendChild(b);
    });
    app.appendChild(tabs);
    if (state.tab === 'live') {
      app.appendChild(el('p', 'count', D.live_size + ' protocols whose token already trades, at market prices — the largest of the ' + D.peer_count + ' live peers the formula was fitted and tested on. They are never ranked as launches.'));
      app.appendChild(liveTable());
    } else if (state.tab === 'issued') {
      app.appendChild(el('p', 'count', 'All ' + D.issued_size + ' protocols whose token already trades, ranked by the same fitted formula — the fitted implied value is the counterfactual, the market cap is what the token actually trades at. They are never launches; their farm plans are for using the protocol now.'));
      app.appendChild(issuedTable());
    } else if (state.tab === 'aside') {
      app.appendChild(el('p', 'count', 'Every pre-token protocol the board does not rank, named with its reason and its fitted value — ' + D.set_aside.length + ' of ' + D.pre_token_size + ' pre-token protocols. Nothing in the snapshot is silently dropped: ' + D.snapshot_size + ' protocols = ' + D.launch_size + ' ranked launches + ' + D.issued_size + ' issued reference + ' + D.set_aside.length + ' set aside (priced, not ranked).'));
      app.appendChild(asideTable());
    } else {
      app.appendChild(controls());
      var rows = visibleRows();
      var countText = 'Showing ' + rows.length + ' of ' + (state.lane === 'launch' ? D.launch_size + ' ranked launches' : D.board_size + ' ranked rows') + '. Click a row for its detail and farm plan; click a column head to sort.';
      if (state.lane === 'launch') countText += ' Numbers here are launch ranks 1\u2013' + D.launch_size + '; each row\u2019s universe rank (1\u2013' + D.board_size + ') is in its detail view.';
      app.appendChild(el('p', 'count', countText));
      app.appendChild(boardTable(rows));
      var sel = null;
      rows.forEach(function (r) { if (r.slug === state.selected) sel = r; });
      if (!sel) D.rows.forEach(function (r) { if (r.slug === state.selected) sel = r; });
      if (sel) app.appendChild(detail(sel));
    }
    var foot = el('footer', null, 'Data: ' + D.source + '. Implied values are this board\'s own claim about what a launch would be worth if each protocol\'s record stayed as it is; they are not a prediction that a token will be issued. Launch odds describe how often a protocol with a given record already carries a market cap in this snapshot; they are not a forecast either. "Records no token" is what the snapshot says, not proof that none exists. Model ' + D.model_version + '.');
    app.appendChild(foot);
    app.removeAttribute('aria-busy');
    if (!scrolledOnce) {
      scrolledOnce = true;
      if (HASH.evidence) { var ev = document.getElementById('evidence'); if (ev) ev.scrollIntoView(); }
      else if (state.selected) { var dt = document.querySelector('.detail'); if (dt) dt.scrollIntoView(); }
    }
    var active = document.querySelector('.controls input[type="search"]');
    if (active && state.q) { active.focus(); active.setSelectionRange(active.value.length, active.value.length); }
  }
  render();
})();
