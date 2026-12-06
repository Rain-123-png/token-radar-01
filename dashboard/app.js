// Token Radar (model radar-2). Reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, a per-protocol detail view with the valuation waterfall, live comparables and the
// farm plan, the calibration table behind the model, and a sandbox that re-ranks the board under
// different constants. No network: every byte it shows is in data.js.
(function () {
  'use strict';
  var R = window.RADAR;
  var main = document.getElementById('board');
  if (!R || !main) return;

  /* ---------- formatting ---------- */
  function money(v) {
    if (v === null || v === undefined) return '—';
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(v);
  }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }
  function x3(v) { return '×' + v.toFixed(2); }
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function txt(s) { return document.createTextNode(s); }

  /* ---------- farm plan: the same derivation main.ts writes into board.json ---------- */
  function chainKit(chain) {
    var c = (chain || '').toLowerCase();
    if (c.indexOf('solana') >= 0) return { gas: 'SOL', stable: 'USDC' };
    if (c.indexOf('bsc') >= 0 || c.indexOf('bnb') >= 0 || c.indexOf('binance') >= 0) return { gas: 'BNB', stable: 'USDT' };
    if (c.indexOf('tron') >= 0) return { gas: 'TRX', stable: 'USDT' };
    if (c.indexOf('sui') >= 0) return { gas: 'SUI', stable: 'USDC' };
    if (c.indexOf('aptos') >= 0) return { gas: 'APT', stable: 'USDC' };
    if (c.indexOf('near') >= 0) return { gas: 'NEAR', stable: 'USDC' };
    if (c.indexOf('cosmos') >= 0 || c.indexOf('osmosis') >= 0) return { gas: 'ATOM', stable: 'USDC' };
    if (c.indexOf('bitcoin') >= 0) return { gas: 'BTC', stable: 'USDT' };
    if (c.indexOf('hyperliquid') >= 0) return { gas: 'HYPE', stable: 'USDC' };
    if (c.indexOf('monad') >= 0) return { gas: 'MON', stable: 'USDC' };
    if (c.indexOf('stellar') >= 0) return { gas: 'XLM', stable: 'USDC' };
    if (c.indexOf('flare') >= 0) return { gas: 'FLR', stable: 'USDC' };
    if (c.indexOf('ripple') >= 0 || c.indexOf('xrp') >= 0) return { gas: 'XRP', stable: 'USDC' };
    if (c.indexOf('starknet') >= 0) return { gas: 'STRK', stable: 'USDC' };
    if (c.indexOf('algorand') >= 0) return { gas: 'ALGO', stable: 'USDC' };
    if (c.indexOf('bittensor') >= 0) return { gas: 'TAO', stable: 'USDT' };
    if (c.indexOf('ethereum') >= 0 || c.indexOf('base') >= 0 || c.indexOf('arbitrum') >= 0 || c.indexOf('optimism') >= 0 || c.indexOf('ink') >= 0 || c.indexOf('linea') >= 0 || c.indexOf('scroll') >= 0 || c.indexOf('zksync') >= 0 || c.indexOf('blast') >= 0 || c.indexOf('mode') >= 0 || c.indexOf('abstract') >= 0) return { gas: 'ETH', stable: 'USDC' };
    if (c.indexOf('polygon') >= 0) return { gas: 'POL', stable: 'USDC' };
    if (c.indexOf('avalanche') >= 0) return { gas: 'AVAX', stable: 'USDC' };
    if (c.indexOf('fantom') >= 0) return { gas: 'FTM', stable: 'USDC' };
    if (c.indexOf('celo') >= 0) return { gas: 'CELO', stable: 'USDC' };
    if (c.indexOf('injective') >= 0) return { gas: 'INJ', stable: 'USDC' };
    if (c.indexOf('sei') >= 0) return { gas: 'SEI', stable: 'USDC' };
    if (c.indexOf('berachain') >= 0) return { gas: 'BERA', stable: 'USDC' };
    return { gas: null, stable: 'USDC' };
  }
  function capitalFor(tvl) {
    if (tvl >= 5e9) return 250; if (tvl >= 1e9) return 150; if (tvl >= 1e8) return 100; return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60; if (age < 365) return 45; return 30;
  }
  function playbookFor(p) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return {
      action: function (ch, k, cap) { return 'Supply $' + cap + ' of ' + k.stable + ' to ' + name + ' on ' + ch + ', then borrow about 30% of it back and repay within the week so both sides of the market see the wallet.'; },
      second: 'Keep the health factor above 2.0 and add collateral rather than repaying if the market drops.',
      risk: 'Liquidation is the risk: a sharp price move against thin collateral closes the position at a penalty.' };
    if (c.indexOf('dex') >= 0) return {
      action: function (ch, k, cap) { return 'Provide $' + cap + ' split between ' + k.stable + ' and the chain\u2019s main asset in ' + name + '\u2019s core pool on ' + ch + ', and make two small swaps through the same interface.'; },
      second: 'Rebalance the position once a month instead of chasing pools; a steady position reads as a user, not a mercenary.',
      risk: 'Impermanent loss is the risk: if the pair diverges, the position can be worth less than holding the two assets.' };
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('option') >= 0) return {
      action: function (ch, k, cap) { return 'Deposit $' + cap + ' of ' + k.stable + ' as margin on ' + name + ' and open one small hedged pair (long and short of similar size) so the account trades without directional exposure.'; },
      second: 'Close and reopen a small position each week; volume over time counts more than one large trade.',
      risk: 'Funding and liquidation are the risks: a hedged pair still pays funding, and leverage can close a leg in a spike.' };
    if (c.indexOf('bridge') >= 0) return {
      action: function (ch, k, cap) { return 'Bridge $' + cap + ' of ' + k.stable + ' through ' + name + ' to ' + ch + ', then use the bridged funds in one app on the far side instead of bridging straight back.'; },
      second: 'Repeat the crossing in the other direction two weeks later; round trips spread over time read as real usage.',
      risk: 'Bridge contracts are the risk: they are the most-hacked contracts in the sector, so keep the farmed amount small.' };
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return {
      action: function (ch, k, cap) { return 'Stake about $' + cap + ' of the chain\u2019s staking asset through ' + name + ' on ' + ch + ' and keep the receipt token in the same wallet.'; },
      second: 'Put the receipt token to work in one lending or liquidity app that accepts it, so the wallet shows two layers of activity.',
      risk: 'Lockup and slashing are the risks: unstaking can take days, and a validator fault can cost part of the stake.' };
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return {
      action: function (ch, k, cap) { return 'Deposit $' + cap + ' of ' + k.stable + ' into one of ' + name + '\u2019s vaults on ' + ch + ' and keep the vault shares untouched.'; },
      second: 'After a month, move a quarter of the position into a second vault of the same curator so the wallet holds a history with both.',
      risk: 'Curator risk is the risk: the vault lends where the curator chooses, so a bad underlying market reaches your deposit.' };
    if (c.indexOf('prediction') >= 0) return {
      action: function (ch, k, cap) { return 'Fund $' + cap + ' on ' + name + ' and take small positions in at least five different markets over two weeks rather than one large bet.'; },
      second: 'Let some positions settle instead of selling out early; settled history is the activity a rewards program can count.',
      risk: 'The stake itself is the risk: a wrong market loses the amount placed, so size every position as a cost, not an investment.' };
    if (c.indexOf('rwa') >= 0) return {
      action: function (ch, k, cap) { return 'Complete ' + name + '\u2019s onboarding on ' + ch + ' and mint about $' + cap + ' of its yield asset, then hold it in the same wallet.'; },
      second: 'Check whether the asset pays out on a schedule and leave the first payout untouched so the holding period is provable.',
      risk: 'Access is the risk: real-world-asset products can require identity checks and can restrict redemptions by region.' };
    if (c.indexOf('insurance') >= 0) return {
      action: function (ch, k, cap) { return 'Buy about $' + cap + ' of cover from ' + name + ' on ' + ch + ' for a position you actually hold, and keep the policy to expiry.'; },
      second: 'Renew the cover once when it expires; a second policy period is the cheapest qualifying history there is.',
      risk: 'Payout terms are the risk: cover pays only on the events and evidence the policy names, so read them before relying on it.' };
    if (c.indexOf('stable') >= 0) return {
      action: function (ch, k, cap) { return 'Mint or deposit about $' + cap + ' of the stable asset through ' + name + ' on ' + ch + ' and hold the minted balance.'; },
      second: 'Use the stable asset in one payment or pool inside the same ecosystem so the wallet shows circulation, not just a mint.',
      risk: 'Depeg is the risk: a stable asset that loses its peg takes the position with it, so watch the price during stress.' };
    return {
      action: function (ch, k, cap) { return 'Deposit $' + cap + ' of ' + k.stable + ' into ' + name + ' on ' + ch + ' and keep the position open.'; },
      second: 'Make one qualifying action each week, such as a deposit, a withdrawal of a small part, a swap or a vote.',
      risk: 'Smart-contract risk is the risk: unaudited or freshly upgraded contracts can lose funds, so keep the amount farm-sized.' };
  }
  function farmSteps(p) {
    var chain = p.chains && p.chains.length ? p.chains[0] : 'its main chain';
    var kit = chainKit(chain), cap = capitalFor(p.tvl_usd), hold = holdDaysFor(p.age_days), book = playbookFor(p);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm. Fund it with ' + (kit.gas === null ? 'a little of ' + chain + '\u2019s gas token' : 'a little ' + kit.gas) + ' on ' + chain + ' for gas, and keep its seed phrase offline.', cost: 'under $3 of gas to set up', time: '5 minutes' },
      { text: book.action(chain, kit, cap), cost: '$' + cap + ' of capital and about $' + (cap >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: book.second, cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot, and keep the weekly action going for the whole window.', cost: 'the $' + cap + ' stays in the position', time: hold + ' days' },
      { text: book.risk, cost: 'nothing to read, a position if ignored', time: '10 minutes to review' },
      { text: 'Before you withdraw, open the protocol\u2019s own points or rewards page and claim only from the link it publishes; then write the wallet, the dates and every transaction in a farm log.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' }
    ];
  }

  /* ---------- model recompute (sandbox + detail waterfall) ---------- */
  var M = R.model, CAL = R.calibration;
  var catStat = {};
  CAL.categories.forEach(function (c) { catStat[c.category] = c; });
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function appliedMultiple(category, K) {
    var s = category ? catStat[category] : null;
    if (!s) return CAL.global_median;
    var w = s.peers / (s.peers + K);
    return clamp(w * s.median + (1 - w) * CAL.global_median, 0.02, 2.5);
  }
  function score(row, gw, K) {
    var mult = appliedMultiple(row.category, K);
    var g = clamp(row.change_7d === null ? 0 : row.change_7d, M.growth_floor, M.growth_cap);
    var gm = 1 + (g / 100) * gw;
    var age = row.age_days === null ? M.unknown_age_days : row.age_days;
    var mm = M.maturity_floor + (clamp(age, 0, M.maturity_days) / M.maturity_days) * M.maturity_range;
    return { value: Math.max(1, Math.round(row.tvl_usd * mult * gm * mm)), mult: mult, gm: gm, mm: mm };
  }

  /* ---------- state ---------- */
  var state = { view: 'board', q: '', category: '', chain: '', sort: 'value', gw: M.growth_weight, K: 6, sandboxed: false };

  var sourceLabel = String(R.source).replace(/https?:\/\/\S+/, 'api.llama.fi/protocols').replace(/,? fetched .*/, '');
  var asOfLabel = String(R.as_of);

  /* ---------- static chrome ---------- */
  var hero = el('div', { 'class': 'hero' }, [
    el('div', { 'class': 'kicker', text: 'Token launch radar · model ' + R.model_version }),
    el('h1', { html: 'Who launches next, <span class="thin">and what it is worth</span>' }),
    el('p', { 'class': 'lede', html: 'Every protocol in the snapshot that has <strong>no token yet</strong>, ranked by the value a launch would plausibly carry. The multiple is not a guess: it is <strong>learned from the ' + CAL.live_peers + ' protocols in this same snapshot that already trade</strong>, category by category. Select any row for its valuation, its traded peers, and a farm plan for the airdrop window.' }),
    el('div', { 'class': 'stats' }, [
      stat(R.board_size, 'protocols ranked'), stat(R.watchlist_size, 'on the watchlist'), stat(R.early_size, 'early finds below $50M'),
      stat(CAL.live_peers, 'live peers calibrate'), stat('×' + CAL.global_median.toFixed(2), 'median launch multiple')
    ]),
    el('div', { 'class': 'meta', text: 'Snapshot: ' + sourceLabel + ' · as of ' + asOfLabel + ' · floor $' + (R.floor_usd / 1e6) + 'M TVL · values are model estimates, not prices' })
  ]);
  function stat(v, label) { return el('div', { 'class': 'stat' }, [el('b', { text: String(v) }), el('span', { text: label })]); }

  /* ---------- insight cards: the board at a glance, all figures from the official ranking ---------- */
  function insightCards() {
    var rows = R.rows.slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; });
    var total = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var top = rows[0];
    var riser = rows.filter(function (r) { return r.change_7d !== null && r.tvl_usd >= 1e7; }).sort(function (a, b) { return b.change_7d - a.change_7d; })[0];
    var sleeper = rows.slice(0, 60).map(function (r) { return { r: r, m: appliedMultiple(r.category, 6) }; }).sort(function (a, b) { return b.m - a.m; })[0];
    function card(label, big, small) {
      return el('div', { 'class': 'stat' }, [el('b', { text: big }), el('span', { text: label }), el('div', { 'class': 'sub2', text: small })]);
    }
    return el('div', { 'class': 'stats insights' }, [
      card('Board total, implied', money(total), rows.length + ' launches priced'),
      card('Top of the board', top.name, money(top.implied_value_usd) + ' implied · ' + money(top.tvl_usd) + ' TVL'),
      card('Fastest riser, 7d', riser.name, pct(riser.change_7d) + ' TVL this week'),
      card('Richest multiple in the top 60', sleeper.r.name, x3(sleeper.m) + ' — ' + (sleeper.r.category || 'uncategorised'))
    ]);
  }

  var search = el('input', { type: 'search', placeholder: 'Search protocols…', 'aria-label': 'Search protocols' });
  search.addEventListener('input', function () { state.q = search.value.toLowerCase(); render(); });
  var rowCats = {};
  R.rows.forEach(function (r) { if (r.category) rowCats[r.category] = 1; });
  var catSel = el('select', { 'aria-label': 'Filter by category' }, [el('option', { value: '', text: 'All categories' })]
    .concat(Object.keys(rowCats).sort().map(function (c) { return el('option', { value: c, text: c }); }))
    .concat(R.rows.some(function (r) { return !r.category; }) ? [el('option', { value: '(none)', text: '(no category)' })] : []));
  catSel.addEventListener('change', function () { state.category = catSel.value; render(); });
  var chainSet = {};
  R.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainSet[c] = 1; }); });
  var chainSel = el('select', { 'aria-label': 'Filter by chain' }, [el('option', { value: '', text: 'All chains' })]
    .concat(Object.keys(chainSet).sort().map(function (c) { return el('option', { value: c, text: c }); })));
  chainSel.addEventListener('change', function () { state.chain = chainSel.value; render(); });
  var sortSel = el('select', { 'aria-label': 'Sort the board' }, [
    el('option', { value: 'value', text: 'Sort: implied value' }),
    el('option', { value: 'tvl', text: 'Sort: TVL' }),
    el('option', { value: 'change', text: 'Sort: 7d change' }),
    el('option', { value: 'mult', text: 'Sort: category multiple' })
  ]);
  sortSel.addEventListener('change', function () { state.sort = sortSel.value; render(); });
  function tab(id, label) {
    var b = el('button', { type: 'button', 'aria-pressed': state.view === id ? 'true' : 'false', text: label });
    b.addEventListener('click', function () { state.view = id; render(); });
    return b;
  }
  var controls = el('div', { 'class': 'controls' });
  var countLine = el('div', { 'class': 'count' });
  var boardWrap = el('div');
  var dialog = el('dialog');
  document.body.appendChild(dialog);

  /* ---------- method + sandbox ---------- */
  function methodSection() {
    var rows = CAL.categories.filter(function (c) { return c.peers >= 2; }).map(function (c) {
      return el('tr', null, [td(c.category, 'l'), td(String(c.peers)), td(x3(c.median)), td(x3(c.applied))]);
    });
    var table = el('table', { 'class': 'mini' }, [
      el('thead', null, [el('tr', null, [th('Category', 'l'), th('Traded peers'), th('Median mcap / TVL'), th('Applied (shrunk)')])]),
      el('tbody', null, rows)
    ]);
    var gwOut = el('output', { text: state.gw.toFixed(2) });
    var gw = el('input', { type: 'range', min: '0', max: '0.8', step: '0.05', value: String(state.gw) });
    gw.addEventListener('input', function () { state.gw = parseFloat(gw.value); state.sandboxed = true; gwOut.textContent = state.gw.toFixed(2); render(); });
    var kOut = el('output', { text: String(state.K) });
    var kIn = el('input', { type: 'range', min: '1', max: '20', step: '1', value: String(state.K) });
    kIn.addEventListener('input', function () { state.K = parseInt(kIn.value, 10); state.sandboxed = true; kOut.textContent = String(state.K); render(); });
    return el('section', { 'class': 'block' }, [
      el('h2', { text: 'How the radar prices a launch' }),
      el('p', { html: 'A flat multiple prices a liquid-staking protocol like a bridge, and the market does not. So the radar <strong>learns the multiple from the snapshot itself</strong>: every already-traded protocol contributes one observed market-cap-to-TVL ratio, and a category\u2019s multiple is the <strong>median of its own peers</strong>, shrunk toward the global median (×' + CAL.global_median.toFixed(2) + ') by n/(n+K) so two lucky peers cannot run away with the board. Each peer\u2019s ratio is first capped at the snapshot\u2019s own 90th percentile, so a traded token with a near-zero attributed TVL cannot mint a fantasy multiple for its whole category. Momentum and track record then adjust the base: a week of TVL growth is evidence, but noisy evidence, so it is clamped and weighted at ' + M.growth_weight + '; age earns up to +40% over three years.' }),
      el('div', { 'class': 'formula', text: 'implied value  =  TVL  ×  category multiple (learned, shrunk)  ×  growth factor  ×  maturity factor' }),
      el('h3', { text: 'The learned multiples' }), el('div', { 'class': 'tblwrap' }, [table]),
      el('p', { 'class': 'note', text: 'Categories with fewer than two traded peers fall back toward the global median. Curator and allocator TVL is attributed by the source, not owned outright, so read those multiples as the market pricing the curator\u2019s whole franchise against its attributed slice.' }),
      el('h3', { text: 'Model sandbox' }),
      el('p', { text: 'Move the constants and the board above re-ranks live. The submitted board.json always uses growth weight ' + M.growth_weight + ' and K = 6; the sandbox changes nothing outside this page.' }),
      el('div', { 'class': 'sliders' }, [
        el('div', { 'class': 'slider' }, [el('label', null, [txt('Growth weight'), gwOut]), gw]),
        el('div', { 'class': 'slider' }, [el('label', null, [txt('Shrinkage K (trust in small categories)'), kOut]), kIn])
      ])
    ]);
  }
  function th(t, cls) { var n = el('th', { text: t }); if (cls) n.setAttribute('class', cls); return n; }
  function td(t, cls) { var n = el('td', { text: t }); if (cls) n.setAttribute('class', cls); return n; }

  /* ---------- board rendering ---------- */
  function visibleRows() {
    var rows = R.rows.slice();
    if (state.view === 'early') rows = rows.filter(function (r) { return !r.watchlist; });
    if (state.view === 'watch') rows = rows.filter(function (r) { return r.watchlist; });
    if (state.category) rows = rows.filter(function (r) { return state.category === '(none)' ? !r.category : r.category === state.category; });
    if (state.chain) rows = rows.filter(function (r) { return (r.chains || []).indexOf(state.chain) >= 0; });
    if (state.q) rows = rows.filter(function (r) { return r.name.toLowerCase().indexOf(state.q) >= 0 || (r.category || '').toLowerCase().indexOf(state.q) >= 0; });
    var scored = rows.map(function (r) { return { r: r, s: state.sandboxed ? score(r, state.gw, state.K) : { value: r.implied_value_usd, mult: appliedMultiple(r.category, 6), gm: r.growth_multiplier, mm: r.maturity_multiplier } }; });
    var key = state.sort;
    scored.sort(function (a, b) {
      if (key === 'tvl') return b.r.tvl_usd - a.r.tvl_usd;
      if (key === 'change') return (b.r.change_7d || -1e9) - (a.r.change_7d || -1e9);
      if (key === 'mult') return b.s.mult - a.s.mult || b.s.value - a.s.value;
      return b.s.value - a.s.value;
    });
    return scored;
  }
  function boardTable() {
    var rows = visibleRows();
    var max = rows.length ? rows[0].s.value : 1;
    if (state.sort !== 'value') max = Math.max.apply(null, rows.map(function (x) { return x.s.value; }).concat([1]));
    countLine.textContent = rows.length + ' protocols' + (state.sandboxed ? ' · sandbox ranking (growth ' + state.gw.toFixed(2) + ', K ' + state.K + ')' : ' · ranked by implied value');
    var body = rows.map(function (x, i) {
      var r = x.r;
      var chg = el('td', { 'class': r.change_7d === null ? 'flat' : (r.change_7d >= 0 ? 'up' : 'down') });
      if (r.change_7d === null) { chg.textContent = '—'; } else {
        var w = Math.round(Math.min(60, Math.abs(r.change_7d)) / 60 * 26);
        var mom = el('span', { 'class': 'mom' }, [el('i', { 'class': r.change_7d >= 0 ? 'r' : 'l', style: 'width:' + w + 'px' })]);
        chg.appendChild(mom); chg.appendChild(txt(pct(r.change_7d)));
      }
      var badge = r.watchlist ? el('span', { 'class': 'chip wl', text: 'watchlist' }) : el('span', { 'class': 'chip early', text: 'early' });
      var nameCell = el('td', { 'class': 'l' }, [el('span', { 'class': 'name', text: r.name }), badge,
        el('div', { 'class': 'chains', text: (r.category || 'Uncategorised') + ' · ' + ((r.chains || []).slice(0, 3).join(', ') || '—') + (r.chains && r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') })]);
      var bar = el('td', { 'class': 'bar' }, [el('i', { style: 'width:' + Math.max(4, Math.round(100 * x.s.value / max)) + '%' }), el('b', { text: money(x.s.value) })]);
      var tr = el('tr', { 'class': i === 0 && state.sort === 'value' ? 'top1' : '', tabindex: '0', role: 'button', 'aria-label': r.name + ' details' }, [
        el('td', { 'class': 'rank' }, [el('b', { text: String(i + 1) })]),
        nameCell,
        td(money(r.tvl_usd)), chg,
        el('td', { 'class': 'mult hideS', text: x3(x.s.mult) }),
        el('td', { 'class': 'hideS', text: r.age_days === null ? '—' : (r.age_days >= 365 ? (r.age_days / 365).toFixed(1) + 'y' : r.age_days + 'd') }),
        bar
      ]);
      function open() { openDetail(r, x.s); }
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      return tr;
    });
    return el('table', null, [
      el('caption', { text: state.view === 'live' ? '' : 'Pre-token protocols, strongest first. Select a row for its valuation, traded peers and farm plan.' }),
      el('thead', null, [el('tr', null, [th('#', 'l'), th('Protocol', 'l'), th('TVL'), th('7d'), th('Multiple', 'hideS'), th('Age', 'hideS'), th('Implied value')])]),
      el('tbody', null, body)
    ]);
  }
  function liveTable() {
    countLine.textContent = R.live.length + ' already-traded protocols — the market\u2019s own prices, and the radar\u2019s calibration set';
    var body = R.live.map(function (p) {
      return el('tr', null, [
        el('td', { 'class': 'l' }, [el('span', { 'class': 'name', text: p.name }), el('div', { 'class': 'chains', text: (p.category || 'Uncategorised') + ' · ' + ((p.chains || []).slice(0, 3).join(', ') || '—') })]),
        td(money(p.tvl_usd)), td(money(p.mcap_usd)),
        el('td', { 'class': 'mult', text: p.mcap_usd && p.tvl_usd ? x3(p.mcap_usd / p.tvl_usd) : '—' }),
        el('td', { 'class': p.change_7d === null ? 'flat' : (p.change_7d >= 0 ? 'up' : 'down'), text: pct(p.change_7d) })
      ]);
    });
    return el('table', null, [
      el('caption', { text: 'Already launched: shown for calibration, never mixed into the ranked board.' }),
      el('thead', null, [el('tr', null, [th('Protocol', 'l'), th('TVL'), th('Market cap'), th('mcap / TVL'), th('7d')])]),
      el('tbody', null, body)
    ]);
  }

  /* ---------- detail ---------- */
  function openDetail(r, s) {
    var steps = farmSteps(r);
    var peers = R.live.filter(function (p) { return p.category === r.category && p.mcap_usd; })
      .sort(function (a, b) { return b.mcap_usd - a.mcap_usd; }).slice(0, 5);
    var stat = r.category ? catStat[r.category] : null;
    var wf = el('table', { 'class': 'waterfall' }, [
      el('tr', null, [el('th', { text: 'TVL (snapshot)' }), td(money(r.tvl_usd))]),
      el('tr', null, [el('th', { text: '× category multiple — ' + (r.category || 'none') + (stat ? ' (median of ' + stat.peers + ' traded peer' + (stat.peers === 1 ? '' : 's') + ', shrunk toward the global median)' : ' (global median)') }), td(x3(s.mult))]),
      el('tr', null, [el('th', { text: '× growth — 7d TVL change ' + pct(r.change_7d) + ', clamped and weighted' }), td(x3(s.gm))]),
      el('tr', null, [el('th', { text: '× maturity — ' + (r.age_days === null ? 'age unlisted, treated as 1 year' : r.age_days + ' days listed') }), td(x3(s.mm))]),
      el('tr', { 'class': 'total' }, [el('th', { text: 'Implied launch value' }), td(money(s.value))])
    ]);
    var peerBlock = peers.length ? [
      el('h3', { text: 'Traded peers in ' + r.category }),
      el('table', { 'class': 'mini' }, [el('tbody', null, peers.map(function (p) {
        return el('tr', null, [td(p.name, 'l'), td(money(p.mcap_usd)), td(x3(p.mcap_usd / p.tvl_usd) + ' of TVL')]);
      }))])
    ] : [el('p', { 'class': 'note', text: stat && stat.peers > 0
        ? 'This category has ' + stat.peers + ' traded peer' + (stat.peers === 1 ? '' : 's') + ' in the snapshot, outside the live table\u2019s top 24 by market cap; the multiple above is its shrunk median.'
        : 'No traded peers in this category in the snapshot: the multiple falls back toward the global median.' })];
    var content = el('div', { 'class': 'dlg' }, [
      el('button', { 'class': 'x', type: 'button', text: 'Close', onclick: function () { dialog.close(); } }),
      el('div', { 'class': 'kicker', text: 'Rank #' + r.rank + ' · ' + (r.watchlist ? 'watchlist' : 'early radar') }),
      el('h2', { text: r.name }),
      el('p', { 'class': 'sub', text: (r.category || 'Uncategorised') + ' · ' + ((r.chains || []).join(', ') || 'no chains listed') + ' · pre-token' }),
      el('p', { 'class': 'verdict', text: 'Verdict: #' + r.rank + ' of ' + R.board_size + ' — ' + money(r.tvl_usd) + ' of TVL priced at a ' + x3(s.mult) + ' ' + (r.category || 'market') + ' multiple' + (r.change_7d === null ? '' : ', ' + (r.change_7d >= 0 ? 'with momentum building' : 'with momentum cooling') + ' (' + pct(r.change_7d) + ' this week)') + ', lands at ' + money(s.value) + '.' }),
      el('h3', { text: 'What a launch would be worth' }), el('div', { 'class': 'tblwrap' }, [wf])
    ].concat(peerBlock).concat([
      el('h3', { text: 'Farm plan — position for the airdrop window' }),
      el('ol', { 'class': 'steps' }, steps.map(function (st) {
        return el('li', null, [txt(st.text), el('span', { 'class': 'ct', text: 'Cost: ' + st.cost + ' · Time: ' + st.time })]);
      })),
      el('p', { 'class': 'note', text: 'A plan, not a promise: most protocols never announce a points program in advance, and no plan can make a launch happen. Amounts scale with the protocol\u2019s TVL so the position reads as a real user\u2019s.' })
    ]));
    dialog.innerHTML = '';
    dialog.appendChild(content);
    if (typeof dialog.showModal === 'function') dialog.showModal();
  }

  /* ---------- render ---------- */
  var method = methodSection();
  var foot = el('footer', { html: 'Built from one sealed snapshot (' + sourceLabel + ', as of ' + asOfLabel + '). Implied values are a model\u2019s estimates of what a token launch would be worth on launch day, derived only from figures inside that snapshot — not investment advice, and not a prediction that any protocol will launch. Farm plans are generic playbooks derived from each protocol\u2019s category, chains, TVL and age.' });
  var tabsBar = el('div', { 'class': 'tabs' });
  var tabBtns = [tab('board', 'Ranked board'), tab('watch', 'Watchlist'), tab('early', 'Early radar'), tab('live', 'Live tokens')];
  tabBtns.forEach(function (b) { tabsBar.appendChild(b); });
  controls.appendChild(tabsBar);
  controls.appendChild(search); controls.appendChild(catSel); controls.appendChild(chainSel); controls.appendChild(sortSel);
  main.appendChild(hero); main.appendChild(insightCards()); main.appendChild(controls); main.appendChild(countLine); main.appendChild(boardWrap);
  main.appendChild(method); main.appendChild(foot);
  main.setAttribute('aria-busy', 'false');
  function render() {
    tabBtns.forEach(function (b, i) { b.setAttribute('aria-pressed', ['board', 'watch', 'early', 'live'][i] === state.view ? 'true' : 'false'); });
    var live = state.view === 'live';
    [search, catSel, chainSel, sortSel].forEach(function (c) { c.style.display = live ? 'none' : ''; });
    boardWrap.innerHTML = '';
    var wrap = el('div', { 'class': 'tblwrap' });
    wrap.appendChild(live ? liveTable() : boardTable());
    boardWrap.appendChild(wrap);
  }
  render();
})();
