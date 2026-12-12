// PopcornParty v5: real sections (rail nav), coins economy, casino, room bets, shop
(() => {
  const P = window.__pp; if (!P || !P.socket) return;
  const S = P.socket, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const mk = (html) => { const d = document.createElement('div'); d.className = 'pcard'; d.innerHTML = html; return d; };
  // old cartoon themes are gone (the app is soft-UI now)
  delete document.documentElement.dataset.theme; try { localStorage.removeItem('pp:theme'); } catch {}
  // ---- coins
  let coins = ls.get('pp:coins', 500);
  const paint = () => $$('.coinval').forEach((e) => (e.textContent = coins.toLocaleString()));
  const C = (P.coins = { get: () => coins, add(n, msg) { coins = Math.max(0, coins + n); ls.set('pp:coins', coins); paint(); if (msg) P.toast(`${n > 0 ? '+' : ''}${n} 🪙 ${msg}`); } });
  // ---- rail + pages
  const app = $('#app');
  const NAV = [['theater', '🎭', 'Theater'], ['screen', '🖥️', 'Screen'], ['file', '🎞️', 'Movie'], ['yt', '▶️', 'YouTube'], ['games', '🎮', 'Games'], ['casino', '🎰', 'Casino'], ['shop', '🛍️', 'Shop'], ['party', '🎉', 'Party']];
  const rail = document.createElement('nav'); rail.id = 'rail';
  rail.innerHTML = '<div class="coinchip">🪙 <b class="coinval"></b></div>' + NAV.map(([k, i, l]) => `<button class="rbtn" data-go="${k}"><span>${i}</span>${l}</button>`).join('');
  app.prepend(rail);
  const views = document.createElement('section'); views.id = 'views'; $('.theater').after(views);
  const pages = {};
  const page = (k, title, sub) => { const d = document.createElement('div'); d.className = 'vpage'; d.hidden = true; d.innerHTML = `<div class="vhead"><div><h2>${title}</h2><p>${sub}</p></div><div class="coinchip">🪙 <b class="coinval"></b></div></div><div class="vgrid"></div>`; views.append(d); pages[k] = d; return $('.vgrid', d); };
  const go = (k) => { app.classList.toggle('in-view', k !== 'theater'); for (const p in pages) pages[p].hidden = p !== k; $$('.rbtn', rail).forEach((b) => b.classList.toggle('on', b.dataset.go === k)); };
  rail.onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); };
  S.on('stage', (s) => { if (s.mode !== 'idle') go('theater'); });
  // ---- watch sources: one page each
  const SRC = {
    screen: ['🖥️ Screen Share', 'Share a screen, window or browser tab, with sound.', 'srcScreen', '🖥️ Start sharing', ['Netflix, Prime and Hotstar show a black screen (DRM). Use Movie File for those.', '"Share computer sound" sends ALL your PC audio, so friends may hear their own voice back.', 'Slow upload? Choose HD in Settings → Stream quality.']],
    file: ['🎞️ Movie File', "Play a video from your PC for everybody, in the file's own quality.", 'srcFile', '🎞️ Pick a video file', ['MP4 or WebM is best. MKV only if your browser can play it.', 'No echo problem. Best mode for movies.', 'You upload to every friend: 5 friends × 8 Mbps ≈ 40 Mbps upload.']],
    yt: ['▶️ YouTube', 'Everyone plays it on their own internet in full quality. Play, pause and seek stay synced.', 'srcYT', '▶️ Paste a YouTube link', ['Anyone in the room can pause or seek.', 'You can also paste a YouTube link in chat and press "Play on Big Screen".']],
  };
  for (const [k, [t, d, btn, label, tips]] of Object.entries(SRC)) {
    const c = mk(`<button class="btn big primary" data-click="${btn}">${label}</button><h4 style="margin-top:16px">Good to know</h4><ul>${tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><button class="btn small" data-click="settingsBtn">⚙️ Stream quality &amp; audio settings</button>` + (k === 'yt' ? '<h4 style="margin-top:16px">Recent links</h4><div id="ytHist"><small>Nothing yet.</small></div>' : ''));
    c.classList.add('hero');
    c.onclick = (e) => { const b = e.target.closest('[data-click]'); if (b) $('#' + b.dataset.click)?.click(); const h = e.target.closest('[data-yt]'); if (h) { $('#ytInput').value = h.dataset.yt; $('#srcYT').click(); } };
    page(k, t, d).append(c);
  }
  const drawHist = () => { const h = ls.get('pp:yt', []); if ($('#ytHist') && h.length) $('#ytHist').innerHTML = h.map((u) => `<button class="btn small" data-yt="${esc(u)}">${esc(u)}</button>`).join(''); };
  $('#ytGo')?.addEventListener('click', () => { const v = $('#ytInput').value.trim(); if (v) { ls.set('pp:yt', [v, ...ls.get('pp:yt', []).filter((x) => x !== v)].slice(0, 8)); drawHist(); } });
  drawHist();
  // ---- games (cards built in extras.js move here) + tap frenzy
  const take = (sel) => $(sel)?.closest('.pcard');
  const gg = page('games', '🎮 Games', 'Play together, earn coins.');
  const tap = mk('<h4>🍿 Tap Frenzy · earn coins</h4><small>Tap as fast as you can for 10 seconds. 1 coin per 2 taps (max 80). One round every 30 seconds.</small><button class="btn big primary" id="tapBtn" style="margin-top:12px">▶ Start</button>');
  let taps = 0, tapOn = 0;
  $('#tapBtn', tap).onclick = () => { const b = $('#tapBtn'); if (tapOn) { taps++; b.textContent = `🍿 ${taps}`; return; } const left = ls.get('pp:tap', 0) + 30000 - Date.now(); if (left > 0) return P.toast(`Wait ${Math.ceil(left / 1000)}s`); tapOn = 1; taps = 0; b.textContent = '🍿 TAP!'; setTimeout(() => { tapOn = 0; ls.set('pp:tap', Date.now()); b.textContent = '▶ Start'; C.add(Math.min(80, Math.floor(taps / 2)), `Tap Frenzy (${taps} taps)`); }, 10000); };
  const rt = mk('<h4>⚡ Reaction Test · earn coins</h4><small>Wait for GREEN, then tap as fast as you can. Under 250 ms = 80 🪙. One try every 20 seconds.</small><button class="btn big" id="rtBtn" style="margin-top:12px">▶ Start</button>');
  let rs = 0, rt0 = 0, rtm = 0;
  $('#rtBtn', rt).onclick = () => { const b = $('#rtBtn');
    if (rs === 1) { clearTimeout(rtm); rs = 0; b.style.background = ''; b.textContent = '▶ Too early! Try again'; ls.set('pp:rt', Date.now()); return; }
    if (rs === 2) { const ms = Math.round(performance.now() - rt0); rs = 0; b.style.background = ''; b.textContent = `⚡ ${ms} ms · ▶ again`; ls.set('pp:rt', Date.now()); return C.add(ms < 250 ? 80 : ms < 350 ? 50 : ms < 500 ? 25 : 10, `${ms} ms`); }
    const left = ls.get('pp:rt', 0) + 20000 - Date.now(); if (left > 0) return P.toast(`Wait ${Math.ceil(left / 1000)}s`);
    rs = 1; b.textContent = 'Wait for green…'; b.style.background = '#f0617a'; rtm = setTimeout(() => { rs = 2; rt0 = performance.now(); b.style.background = '#35c98f'; b.textContent = 'TAP NOW!'; }, 1500 + rnd(2500)); };
  gg.append(...['#tgo'].map(take).filter(Boolean), tap, rt);
  const pt = page('party', '🎉 Party', 'Chaos, polls and the room mood.');
  pt.append(...['#pTitle', '[data-a="roast"]', '#vibeFill', '#pollView', '#mega', '[data-a="roll"]'].map(take).filter(Boolean));
  take('[data-th]')?.remove(); $('.tab[data-tab="party"]')?.remove(); $('#tab-party')?.remove();
  // ---- casino (every game has its OWN bet amount)
  let busy = 0;
  const cg = page('casino', '🎰 Casino', 'Every game has its own bet. Win more or lose it all. Coins only exist inside this app.');
  const log = (t) => { const l = $('#clog'); l.insertAdjacentHTML('afterbegin', `<div>${t}</div>`); while (l.children.length > 6) l.lastChild.remove(); };
  const amt = (c) => { const a = Math.floor(+$('.amt', c).value); if (!(a >= 1)) { log('Enter a bet of 1 or more'); return 0; } if (a > coins) { log('Not enough coins 😬'); return 0; } return a; };
  const bet = (d = 50) => `<label class="betrow">Bet <input class="amt" type="number" min="1" value="${d}"></label><div class="chips">${[10, 50, 100, 500].map((n) => `<button class="btn small" data-bet="${n}">${n}</button>`).join('')}<button class="btn small" data-bet="max">All in 💀</button></div>`;
  cg.addEventListener('click', (e) => { const b = e.target.closest('[data-bet]'); if (b) $('.amt', b.closest('.pcard')).value = b.dataset.bet === 'max' ? coins : b.dataset.bet; });
  const lc = mk('<h4>🧾 Results</h4><button class="btn small primary" id="daily">🎁 Daily bonus +500</button><div id="clog" class="clog"><small>Your wins and losses show here.</small></div>');
  $('#daily', lc).onclick = () => { const l = ls.get('pp:daily', 0), w = 864e5 - (Date.now() - l); if (w > 0) return log(`Next daily bonus in ~${Math.ceil(w / 36e5)}h`); ls.set('pp:daily', Date.now()); C.add(500, 'daily bonus'); };
  const fc = mk(`<h4>🪙 Coin Flip · pays 2×</h4>${bet()}<div class="reels"><div class="reel" id="coin">🪙</div></div><div class="pgrid"><button class="btn small primary" data-flip="heads">Heads</button><button class="btn small primary" data-flip="tails">Tails</button></div>`);
  fc.onclick = (e) => { const b = e.target.closest('[data-flip]'); if (!b || busy) return; const a = amt(fc); if (!a) return; busy = 1; C.add(-a); $('#coin').classList.add('spin'); setTimeout(() => { $('#coin').classList.remove('spin'); const r = rnd(2) ? 'heads' : 'tails'; if (r === b.dataset.flip) { C.add(a * 2); log(`🪙 ${r}! You won ${a} 🪙`); } else log(`🪙 ${r}. You lost ${a} 🪙`); busy = 0; }, 900); };
  const SY = ['🍒', '🍋', '🔔', '💎', '7️⃣'];
  const sc = mk(`<h4>🎰 Slots · 3 match = 10×, 2 match = bet back</h4>${bet(20)}<div class="reels"><div class="reel" id="r0">🍒</div><div class="reel" id="r1">🍋</div><div class="reel" id="r2">🔔</div></div><button class="btn big primary" id="spin">SPIN</button>`);
  $('#spin', sc).onclick = () => { if (busy) return; const a = amt(sc); if (!a) return; busy = 1; C.add(-a); const t = setInterval(() => [0, 1, 2].forEach((i) => ($('#r' + i).textContent = SY[rnd(5)])), 80);
    setTimeout(() => { clearInterval(t); const r = [rnd(5), rnd(5), rnd(5)]; r.forEach((v, i) => ($('#r' + i).textContent = SY[v])); const u = new Set(r).size;
      if (u === 1) { C.add(a * 10); log(`🎰 JACKPOT! +${a * 9} 🪙`); } else if (u === 2) { C.add(a); log('🎰 Two match: bet returned'); } else log(`🎰 No match. Lost ${a} 🪙`); busy = 0; }, 1000); };
  const rc = mk(`<h4>🎲 Room Bet · everybody in the room can join</h4><div id="betView"><small>No open bet. Start one, e.g. "Hero marega?" with options Yes, No.</small></div>${bet()}<input id="bq" maxlength="100" placeholder="What are we betting on?"><input id="bo" placeholder="Options, separated, by commas"><button class="btn small primary" id="bgo" style="margin-top:8px">Start bet</button>`);
  let myBet = null, cur = null;
  const drawBet = () => { const b = cur, v = $('#betView'); if (!b) { v.innerHTML = '<small>No open bet.</small>'; return; } const tot = b.opts.reduce((a, o) => a + o.pool, 0), mine = b.byId === P.me?.id;
    v.innerHTML = `<b>${esc(b.q)}</b> <small>by ${esc(b.by)} · pot ${tot} 🪙</small>` + b.opts.map((o, i) => `<button class="btn small pbtn${myBet?.i === i ? ' on' : ''}" data-bi="${i}"><span class="pfill" style="width:${tot ? (o.pool / tot) * 100 : 0}%"></span><span class="ptxt">${esc(o.t)} · ${o.pool} 🪙 (${o.n})</span></button>`).join('')
      + `<p>${myBet ? `Your bet: ${myBet.amt} 🪙` : 'Set your stake below, then tap an option.'}</p>` + (mine ? '<h4>Who won?</h4><div class="pgrid">' + b.opts.map((o, i) => `<button class="btn small" data-win="${i}">${esc(o.t)}</button>`).join('') + '</div>' : ''); };
  rc.onclick = (e) => { const t = e.target.closest('[data-bi]'), w = e.target.closest('[data-win]');
    if (t) { if (myBet || !cur?.open) return log('You already bet, or it is closed'); const a = amt(rc), i = +t.dataset.bi; if (a) S.emit('bet:place', { i, amt: a }, (r) => { if (r?.ok) { C.add(-a); myBet = { i, amt: a }; drawBet(); } else log(esc(r?.error || 'Bet failed')); }); }
    if (w) S.emit('bet:resolve', +w.dataset.win); };
  $('#bgo', rc).onclick = () => { S.emit('bet:new', { q: $('#bq', rc).value, opts: $('#bo', rc).value.split(',').map((s) => s.trim()) }); $('#bq', rc).value = $('#bo', rc).value = ''; };
  S.on('bet', (b) => { if (b?.id !== cur?.id) { myBet = null; if (b && b.byId !== P.me?.id) P.toast('🎲 New bet: ' + b.q); } cur = b; drawBet(); });
  S.on('bet:end', ({ win, payouts, refunded }) => { const m = payouts?.[P.me?.id]; if (myBet) { if (m) { C.add(m); log(refunded ? `🎲 Nobody picked "${esc(win)}": stake returned` : `🎲 You WON ${m} 🪙 (${esc(win)})`); } else log(`🎲 "${esc(win)}" won. You lost ${myBet.amt} 🪙`); } myBet = null; P.toast('🎲 Bet over: ' + win); });
  cg.append(lc, fc, sc, rc);
  // ---- shop (premium look, animated Mythic avatars + banners at 10,000+)
  const AV = [['🐺', 'Wolf', 'Rare', 300], ['🦁', 'Lion', 'Rare', 300], ['🐯', 'Tiger', 'Rare', 300], ['🦉', 'Owl', 'Rare', 300], ['🥷', 'Ninja', 'Epic', 900], ['🧙', 'Wizard', 'Epic', 900], ['🧛', 'Vampire', 'Epic', 900], ['🧜', 'Merperson', 'Epic', 900], ['🐉', 'Dragon', 'Legendary', 2500], ['👑', 'Crown', 'Legendary', 3000], ['🛸', 'UFO', 'Legendary', 3500], ['🧞', 'Genie', 'Legendary', 4000], ['💎', 'Diamond', 'Legendary', 5000]];
  const AX = { fire: ['🐲', 'Inferno Dragon', 12000], oracle: ['🔮', 'Cosmic Oracle', 15000], peacock: ['🦚', 'Royal Peacock', 18000], pixel: ['👾', 'Pixel Invader', 11000], thunder: ['⚡', 'Thunder Lord', 14000], galaxy: ['🌌', 'Galaxy Soul', 25000] };
  const BN = { sunrise: ['Sunrise', 'Rare', 400], ocean: ['Ocean', 'Rare', 400], neon: ['Neon Pulse', 'Epic', 1200], gold: ['Gold Rush', 'Legendary', 3000], galaxy: ['Galaxy', 'Legendary', 4500] };
  const BX = { aurora: ['Aurora Borealis', 10000], lava: ['Lava Flow', 11000], cyber: ['Cyber Grid', 13000], holo: ['Holo Foil', 15000], stars: ['Starfield', 18000], royal: ['Royal Gold', 22000] };
  let own = new Set(ls.get('pp:own', [])), eq = { avatar: '', aura: '', banner: '', ...ls.get('pp:eq', {}) }, base = '', lastId = null;
  const sg = page('shop', '🛍️ Shop', 'Earn coins in Games and Casino. Mythic items are animated and cost 10,000+.');
  pages.shop.classList.add('shop');
  const TINTS = [['', '🩶 Soft'], ['warm', '🧡 Warm'], ['mint', '💚 Mint'], ['lav', '💜 Lavender']];
  const setTint = (v) => { if (v) document.documentElement.dataset.tint = v; else delete document.documentElement.dataset.tint; ls.set('pp:tint', v); };
  setTint(ls.get('pp:tint', ''));
  sg.append(mk('<h4>✨ Mythic Avatars <small>animated · 10,000+</small></h4><div class="shopgrid" id="axGrid"></div>'), mk('<h4>🌈 Mythic Banners <small>animated · 10,000+</small></h4><div class="shopgrid" id="bxGrid"></div>'),
    mk('<h4>🐾 Classic Avatars</h4><div class="shopgrid" id="avGrid"></div>'), mk('<h4>🎌 Classic Banners</h4><div class="shopgrid" id="bnGrid"></div>'),
    mk('<h4>🎨 App colour (free)</h4><div class="pgrid">' + TINTS.map(([v, l]) => `<button class="btn small" data-tint="${v}">${l}</button>`).join('') + '</div><button class="btn small" data-k="reset:" style="margin-top:10px">↩ Remove my avatar &amp; banner</button>'));
  const act = (k, p, on) => on ? '<button class="btn small" disabled>✔ Equipped</button>' : own.has(k) ? `<button class="btn small primary" data-k="${k}" data-p="0">Equip</button>` : `<button class="btn small" data-k="${k}" data-p="${p}">🪙 ${p.toLocaleString()}</button>`;
  const item = (cls, pv, n, tag, btn) => `<div class="item ${cls}">${pv}<b>${n}</b><small>${tag}</small>${btn}</div>`;
  const drawShop = () => {
    $('#axGrid').innerHTML = Object.entries(AX).map(([k, [e, n, p]]) => item('Mythic', `<div class="avatar pv" data-fx="${k}">${e}</div>`, n, '✨ Mythic · animated', act('ax:' + k, p, eq.aura === k))).join('');
    $('#bxGrid').innerHTML = Object.entries(BX).map(([k, [n, p]]) => item('Mythic', `<div class="bnpv" data-bn="${k}">Your Name</div>`, n, '✨ Mythic · animated', act('bx:' + k, p, eq.banner === k))).join('');
    $('#avGrid').innerHTML = AV.map(([e, n, r, p]) => item(r, `<div class="avatar pv">${e}</div>`, n, r, act('av:' + e, p, eq.avatar === e && !eq.aura))).join('');
    $('#bnGrid').innerHTML = Object.entries(BN).map(([k, [n, r, p]]) => item(r, `<div class="bnpv" data-bn="${k}">Your Name</div>`, n, r, act('bn:' + k, p, eq.banner === k))).join('');
  };
  const look = () => { if (P.me) S.emit('profile', { avatar: eq.avatar || base, banner: eq.banner, aura: eq.aura }); };
  sg.onclick = (e) => {
    const t2 = e.target.closest('[data-tint]'); if (t2) return setTint(t2.dataset.tint);
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, i = k.indexOf(':'), t = k.slice(0, i), v = k.slice(i + 1), p = +b.dataset.p;
    if (t === 'reset') eq = { avatar: '', aura: '', banner: '' };
    else {
      if (!own.has(k)) { if (coins < p) return P.toast(`Need ${(p - coins).toLocaleString()} more coins 🪙`); C.add(-p); own.add(k); ls.set('pp:own', [...own]); P.toast('🎉 Unlocked!'); }
      if (t === 'av') { eq.avatar = v; eq.aura = ''; } else if (t === 'ax') { eq.avatar = AX[v][0]; eq.aura = v; } else eq.banner = v;
    }
    ls.set('pp:eq', eq); look(); drawShop();
  };
  S.on('profile', ({ id, avatar, banner, aura }) => { const u = P.users.get(id); if (u) { u.avatar = avatar; u.banner = banner; u.aura = aura; P.renderMembers(); } });
  const applyLook = () => {
    $$('#memberList .member').forEach((li) => { const u = P.users.get(li.dataset.id); li.dataset.bn = u?.banner || ''; const a = $('.avatar', li); if (a) a.dataset.fx = u?.aura || ''; });
    $$('#couch .buddy').forEach((b) => { const u = P.users.get(b.dataset.id), d = $('.body', b); if (d) d.dataset.fx = u?.aura || ''; });
  };
  const mo = new MutationObserver(applyLook); mo.observe($('#memberList'), { childList: true }); mo.observe($('#couch'), { childList: true });
  setInterval(() => { if (P.me?.id && P.me.id !== lastId) { lastId = P.me.id; base = P.me.avatar; if (eq.avatar || eq.banner) look(); } }, 1000);
  // ---- font controls in Settings (size row is added by extras.js)
  const sp = $('.size-pick');
  if (sp) {
    const row = (label, key, opts, attr) => { const d = document.createElement('div'); d.className = 'size-pick'; d.innerHTML = `<b>${label}</b>` + opts.map(([v, l]) => `<button type="button" class="btn small" data-v="${v}">${l}</button>`).join('');
      const apply = (v) => { if (v) document.documentElement.dataset[attr] = v; else delete document.documentElement.dataset[attr]; ls.set(key, v); d.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); };
      d.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) apply(b.dataset.v); }; apply(ls.get(key, opts[0][0])); return d; };
    sp.after(row('Font', 'pp:ff', [['', 'Segoe UI'], ['verdana', 'Verdana'], ['arial', 'Arial'], ['tahoma', 'Tahoma']], 'ff'), row('Weight', 'pp:wt', [['bold', 'Bold'], ['normal', 'Normal']], 'weight'));
  }
  drawShop(); paint(); go('theater');
})();
