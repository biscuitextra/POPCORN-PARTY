// PopcornParty extras: Party tab, chat commands (/help), effects, vibe meter, titles
(() => {
  const P = window.__pp; if (!P || !P.socket) return;
  const S = P.socket, $ = (s) => document.querySelector(s);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const say = (t) => S.emit('chat', t);
  const fx = (kind, data) => S.emit('fx', { kind, data: data ?? '' });
  const names = () => [...P.users.values()].map((u) => u.name);
  const L = {
    roast: ['Tera mic sunke lagta hai tu dabbe ke andar se bol raha hai 📦', 'Movie dekhne aaya hai ya sirf popcorn khatam karne? 🍿', 'Tera internet itna slow hai ki buffering ko bhi tujhse jalan hoti hai 🐌', 'Spoiler dene wala dost sabse bada villain hota hai, aur tu wahi hai 🦹', 'Tera "5 min mein aata hoon" pichli baar 40 min ka tha ⏰', 'Tu itna bolta hai ki dialogues ko bhi royalty chahiye 🎤', 'Interval mein sabse pehle gayab hota hai, tujhe movie se zyada fridge pyara hai 🧊'],
    dare: ['Agle 2 minute robot ki tarah bolo 🤖', 'Apna sabse embarrassing gaana 20 second gao 🎤', 'Mic pe billi ki awaaz nikalo 🐱', 'Agle 5 minute har sentence ke end mein "bhai" lagao', '3 emoji mein apni life story chat mein likho', 'Kisi ek ko compliment do, villain ki awaaz mein 🦹', 'Agle 10 minute tumhara naam "Samosa Singh" 🥟'],
    wyr: ['Would you rather: ek hafte sirf Maggi ya sirf pizza?', 'Would you rather: hamesha 2x speed pe movie ya hamesha bina subtitles?', 'Would you rather: climax mein net chala jaye ya spoiler mil jaye?', 'Would you rather: Bollywood ka hero ya Hollywood ka villain?', 'Would you rather: popcorn kabhi nahi ya samosa kabhi nahi?', 'Would you rather: browser history sabko dikhao ya gallery?'],
    pitch: ['"Hera Pheri 4: Is baar WiFi ka bill"', '"Fast & Furious 99: Auto-rickshaw Drift"', '"Avengers: Mummy ne Bulaya Hai"', '"3 Idiots 2: Group Project"', '"Titanic 2: Jack ko Swimming Aati Thi"', '"Jurassic Park: Dinosaur ne Instagram Khola"'],
    genre: ['Horror 👻', 'Comedy 😂', 'Action 💥', 'Romance 💕', 'Thriller 🔪', 'Animation 🧸', 'Sci-Fi 🚀', 'Cringe Bollywood 🎭'],
  };
  const A = {
    roll: () => say(`🎲 ${P.me.name} rolled a ${1 + Math.floor(Math.random() * 6)}!`),
    flip: () => say(`🪙 ${P.me.name} flipped a coin: ${pick(['HEADS', 'TAILS'])}`),
    roast: () => say(`🔥 ROAST for ${pick(names())}: ${pick(L.roast)}`),
    dare: () => say(`😈 DARE for ${pick(names())}: ${pick(L.dare)}`),
    wyr: () => say('🤔 ' + pick(L.wyr)),
    pitch: () => say('🎬 Next movie pitch: ' + pick(L.pitch)),
    pay: () => say(`🍕 Aaj pizza ka bill ${pick(names())} ke naam 💸`),
    genre: () => say(`🎡 Wheel says: aaj dekhenge ${pick(L.genre)}`),
    rain: () => fx('rain'), disco: () => fx('disco'), confetti: () => fx('confetti'),
    break: (m) => fx('timer', Math.min(30, Math.max(1, parseInt(m, 10) || 5))),
    fire: () => fx('vibe', 'fire'), bore: () => fx('vibe', 'bore'),
  };
  // titles
  const T = [[25, '👑 Party Legend'], [10, '🤡 Chief Troublemaker'], [1, '🎪 Party Starter']];
  let used = 0; try { used = +localStorage.getItem('pp:used') || 0; } catch {}
  const title = () => (T.find((t) => used >= t[0]) || [0, '🥔 Couch Potato'])[1];
  const showTitle = () => { const e = $('#pTitle'); if (e) e.textContent = title(); };
  function run(k, arg) {
    A[k](arg); used++;
    try { localStorage.setItem('pp:used', used); } catch {}
    if (T.some((t) => t[0] === used)) P.toast('🏆 New title: ' + title());
    showTitle();
  }
  // panel
  const btn = (k, l, a = '') => `<button class="btn small" data-a="${k}" data-arg="${a}">${l}</button>`;
  $('#tab-party').innerHTML = `
    <div class="pcard"><h4>Your title: <span id="pTitle"></span></h4><small>Use the buttons below or type /help in chat. Every action earns you a better title.</small></div>
    <div class="pcard"><h4>🎲 Games</h4><div class="pgrid">${btn('roll', '🎲 Dice')}${btn('flip', '🪙 Coin')}${btn('pay', '🍕 Who pays?')}${btn('genre', '🎡 Genre wheel')}${btn('pitch', '🎬 Movie pitch')}${btn('wyr', '🤔 Would you rather')}</div></div>
    <div class="pcard"><h4>😈 Chaos</h4><div class="pgrid">${btn('roast', '🔥 Roast someone')}${btn('dare', '😈 Dare someone')}${btn('rain', '🍿 Popcorn rain')}${btn('confetti', '🎉 Confetti')}${btn('disco', '🪩 Disco mode')}${btn('break', '⏱️ 5 min break', 5)}</div></div>
    <div class="pcard"><h4>📊 Vibe meter</h4><div class="pgrid">${btn('fire', '🔥 Fire')}${btn('bore', '😴 Boring')}</div><div class="vibe-bar"><i id="vibeFill"></i></div><small id="vibeText">Nobody has voted yet.</small></div>`;
  showTitle();
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) run(b.dataset.a, b.dataset.arg); });
  // chat commands
  $('#chatForm').addEventListener('submit', (e) => {
    const v = $('#chatInput').value.trim(); if (v[0] !== '/') return;
    e.preventDefault(); e.stopImmediatePropagation(); $('#chatInput').value = '';
    const [c, arg] = v.slice(1).split(/\s+/);
    if (c === 'help') P.toast('Commands: /' + Object.keys(A).join(' /'));
    else if (A[c]) run(c, arg); else P.toast('Unknown command. Try /help');
  }, true);
  // effects
  const spawn = (chars, n) => { for (let i = 0; i < n; i++) { const e = document.createElement('span'); e.className = 'drop'; e.textContent = chars[i % chars.length]; e.style.left = Math.random() * 96 + 'vw'; e.style.animationDelay = Math.random() * 1.5 + 's'; document.body.append(e); setTimeout(() => e.remove(), 5200); } };
  const votes = new Map(); let brk = null;
  S.on('fx', ({ from, kind, data }) => {
    const who = P.users.get(from)?.name || 'Someone';
    if (kind === 'rain') { P.toast(`🍿 ${who} made it rain popcorn!`); spawn(['🍿'], 36); }
    else if (kind === 'confetti') spawn(['🎉', '🎊', '✨', '⭐'], 50);
    else if (kind === 'disco') {
      P.toast(`🪩 ${who} started disco mode!`);
      if (!$('#disco')) { const d = document.createElement('div'); d.id = 'disco'; document.body.append(d); setTimeout(() => d.remove(), 15000); }
    } else if (kind === 'vibe') {
      votes.set(from, data); const f = [...votes.values()].filter((v) => v === 'fire').length, n = votes.size;
      $('#vibeFill').style.width = (f / n) * 100 + '%';
      const r = f / n; $('#vibeText').textContent = `🔥 ${f}   😴 ${n - f}  ·  ` + (r >= 0.7 ? 'Party is on fire!' : r <= 0.3 ? 'Kya bakwaas laga di... 😬' : 'Theek-thaak 😐');
    } else if (kind === 'timer') {
      clearInterval(brk); const end = Date.now() + (+data || 5) * 60000; let el = $('#brk');
      if (!el) { el = document.createElement('div'); el.id = 'brk'; document.body.append(el); }
      const tick = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); el.textContent = `🍕 ${who}'s break: back in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (!s) { clearInterval(brk); el.remove(); P.toast('Break over! Back to the movie 🎬'); } };
      tick(); brk = setInterval(tick, 1000);
    }
  });
  // text size picker inside Settings
  const fp = $('#fontPick');
  if (fp) {
    const w = document.createElement('div'); w.className = 'size-pick';
    w.innerHTML = '<b>Text size</b>' + [['md', 'Normal'], ['lg', 'Large'], ['xl', 'Huge']].map(([v, l]) => `<button type="button" class="btn small" data-size="${v}">${l}</button>`).join('');
    fp.after(w);
    const mark = () => w.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.size === document.documentElement.dataset.size));
    w.onclick = (e) => { const v = e.target.dataset.size; if (!v) return; document.documentElement.dataset.size = v; try { localStorage.setItem('pp:size', v); } catch {} mark(); };
    mark();
  }
})();

// ---- Round 2: themes, mega party, polls, trivia overlay ----
(() => {
  const P = window.__pp; if (!P || !P.socket) return;
  const S = P.socket, $ = (s) => document.querySelector(s), root = $('#tab-party');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const card = (html) => { const d = document.createElement('div'); d.className = 'pcard'; d.innerHTML = html; root.append(d); return d; };
  const who = (id) => P.users.get(id)?.name || 'Someone';
  // themes
  const TH = [['', '🎬 Cinema'], ['neon', '💜 Neon'], ['retro', '📼 Retro'], ['sunset', '🌅 Sunset'], ['matcha', '🍵 Matcha']];
  const setTheme = (v) => { if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; try { localStorage.setItem('pp:theme', v); } catch {} };
  card(`<h4>🎨 Theme (changes the whole app)</h4><div class="pgrid">${TH.map(([v, l]) => `<button class="btn small" data-th="${v}">${l}</button>`).join('')}</div>`)
    .onclick = (e) => { const b = e.target.closest('[data-th]'); if (b) setTheme(b.dataset.th); };
  try { setTheme(localStorage.getItem('pp:theme') || ''); } catch {}
  // mega party
  card('<h4>🚀 Mega</h4><button class="btn small primary" id="mega" style="width:100%">🚀 FULL PARTY (rain + confetti + disco)</button>');
  $('#mega').onclick = () => { S.emit('fx', { kind: 'rain' }); setTimeout(() => S.emit('fx', { kind: 'confetti' }), 1100); setTimeout(() => S.emit('fx', { kind: 'disco' }), 2200); };
  // polls
  card('<h4>📊 Poll</h4><div id="pollView"><small>No poll yet. Start one!</small></div><input id="pq" maxlength="100" placeholder="Question, e.g. Next movie?"><input id="po" placeholder="Options, separated, by commas"><button class="btn small primary" id="pgo" style="margin-top:8px">Start poll</button>');
  let myVote = -1, lastQ = '';
  S.on('poll', (p) => {
    if (!p) return;
    if (p.q !== lastQ) { lastQ = p.q; myVote = -1; P.toast('📊 New poll: ' + p.q); $('.tab[data-tab="party"]')?.click(); }
    const tot = p.opts.reduce((a, o) => a + o.n, 0);
    $('#pollView').innerHTML = `<b>${esc(p.q)}</b> <small>by ${esc(p.by)}</small>` + p.opts.map((o, i) => `<button class="btn small pbtn${i === myVote ? ' on' : ''}" data-v="${i}"><span class="pfill" style="width:${tot ? (o.n / tot) * 100 : 0}%"></span><span class="ptxt">${esc(o.t)} · ${o.n}</span></button>`).join('');
  });
  $('#pollView').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { myVote = +b.dataset.v; S.emit('poll:vote', myVote); } };
  $('#pgo').onclick = () => { S.emit('poll:new', { q: $('#pq').value, opts: $('#po').value.split(',').map((s) => s.trim()) }); $('#pq').value = $('#po').value = ''; };
  // trivia
  const MOV = [
    ['Titanic (1997) ke director kaun hain?', ['Steven Spielberg', 'James Cameron', 'Christopher Nolan', 'Rajkumar Hirani'], 1],
    ['Sholay mein Gabbar Singh kisne banaya tha?', ['Amitabh Bachchan', 'Pran', 'Amjad Khan', 'Ajit'], 2],
    ['Popcorn kis anaaj se banta hai?', ['Gehu', 'Makai (corn)', 'Chawal', 'Bajra'], 1],
    ['3 Idiots mein Rancho ka asli naam kya tha?', ['Phunsukh Wangdu', 'Chatur Ramalingam', 'Raju Rastogi', 'Farhan Qureshi'], 0],
    ['Hera Pheri mein Baburao ka role kisne kiya?', ['Akshay Kumar', 'Suniel Shetty', 'Paresh Rawal', 'Johnny Lever'], 2],
    ['Harry Potter kis school mein padhta hai?', ['Hogwarts', 'Beauxbatons', 'Durmstrang', 'Xavier'], 0],
    ['Lion King mein Simba ke pita ka naam?', ['Scar', 'Mufasa', 'Zazu', 'Rafiki'], 1],
    ['Squid Game kis desh ki series hai?', ['Japan', 'China', 'South Korea', 'Thailand'], 2],
    ['Avengers mein Tony Stark ka superhero naam?', ['Thor', 'Hulk', 'Captain America', 'Iron Man'], 3],
    ['Mickey Mouse kis company ka mascot hai?', ['Pixar', 'Disney', 'DreamWorks', 'Warner'], 1],
    ['Jurassic Park mein dinosaur DNA kahan se mila?', ['Amber mein fanse mosquito', 'Barf', 'Ped ki jad', 'Samundar'], 0],
    ['Movie theatre mein "intermission" ka matlab?', ['Ending', 'Beech ka break', 'Trailer', 'Credits'], 1],
  ];
  const MOB = [
    ['BGMI ka full form kya hai?', ['Battlegrounds Mobile India', 'Best Gamers Mobile India', 'Battle Ground Mega India', 'Big Game Mobile India'], 0],
    ['Subway Surfers ke default character ka naam?', ['Tricky', 'Jake', 'Fresh', 'Spike'], 1],
    ['Clash of Clans kis company ne banaya?', ['Supercell', 'Tencent', 'King', 'Garena'], 0],
    ['Candy Crush Saga kis company ka game hai?', ['Zynga', 'Rovio', 'King', 'Niantic'], 2],
    ['Angry Birds mein birds kis se ladte hain?', ['Zombies', 'Green pigs', 'Cats', 'Robots'], 1],
    ['Pokémon GO kis company ne banaya?', ['Nintendo', 'Niantic', 'Sega', 'Supercell'], 1],
    ['Among Us mein fake players ko kya kehte hain?', ['Spies', 'Hunters', 'Impostors', 'Traitors'], 2],
    ['Free Fire kis company ka game hai?', ['Tencent', 'Krafton', 'Supercell', 'Garena'], 3],
    ['Temple Run mein tum kis se bhaagte ho?', ['Zombies', 'Demon monkeys', 'Police', 'Dinosaurs'], 1],
    ['Genshin Impact kis company ka game hai?', ['Tencent', 'Netease', 'miHoYo', 'Garena'], 2],
    ['Fruit Ninja mein kis cheez se bachna padta hai?', ['Banana', 'Ice', 'Knife', 'Bomb'], 3],
    ['Ludo King kis desh ka game hai?', ['India', 'China', 'USA', 'Japan'], 0],
    ['Call of Duty Mobile kis publisher ki franchise hai?', ['EA', 'Activision', 'Ubisoft', 'Rockstar'], 1],
  ];
  const PCG = [
    ['GTA V kis company ne banaya?', ['EA', 'Rockstar Games', 'Ubisoft', 'Valve'], 1],
    ['Valorant kis company ka game hai?', ['Valve', 'Epic', 'Riot Games', 'Blizzard'], 2],
    ['Counter-Strike kis company ne banaya?', ['Valve', 'Riot', 'Activision', 'EA'], 0],
    ['Minecraft ke creator kaun hain?', ['Gabe Newell', 'Markus "Notch" Persson', 'Hideo Kojima', 'Shigeru Miyamoto'], 1],
    ['Fortnite kis company ka game hai?', ['Valve', 'Riot', 'Epic Games', 'Bungie'], 2],
    ['Steam kis company ka platform hai?', ['Epic', 'Microsoft', 'Valve', 'Ubisoft'], 2],
    ['The Witcher 3 ka hero kaun hai?', ['Ezio', 'Kratos', 'Geralt of Rivia', 'Link'], 2],
    ['League of Legends kaunsa genre hai?', ['Battle Royale', 'MOBA', 'Racing', 'Sports'], 1],
    ['Dota 2 mein ek team mein kitne players hote hain?', ['3', '4', '5', '6'], 2],
    ['Skyrim kis series ka hissa hai?', ['Fallout', 'Mass Effect', 'Dragon Age', 'The Elder Scrolls'], 3],
    ['Half-Life ka hero kaun hai?', ['Gordon Freeman', 'Master Chief', 'Doomguy', 'Duke Nukem'], 0],
    ['Overwatch kis company ka game hai?', ['Riot', 'Valve', 'Blizzard', 'Epic'], 2],
    ['Cyberpunk 2077 kis studio ne banaya?', ['Bethesda', 'CD Projekt Red', 'Rockstar', 'Ubisoft'], 1],
    ['PUBG ka full form kya hai?', ['PlayerUnknown\'s Battlegrounds', 'Player United Battle Ground', 'Pro Ultimate Battle Game', 'Public Battle Grounds'], 0],
  ];
  const CON = [
    ['Mario ka sabse bada dushman kaun hai?', ['Ganon', 'Bowser', 'Eggman', 'Sephiroth'], 1],
    ['PlayStation kis company ka console hai?', ['Sony', 'Microsoft', 'Nintendo', 'Sega'], 0],
    ['Xbox kis company ka console hai?', ['Sony', 'Nintendo', 'Microsoft', 'Atari'], 2],
    ['Zelda series mein hero ka naam kya hai?', ['Zelda', 'Link', 'Ganon', 'Epona'], 1],
    ['Pikachu kis type ka Pokémon hai?', ['Fire', 'Water', 'Electric', 'Grass'], 2],
    ['Sonic kis jaanwar pe based hai?', ['Hedgehog', 'Fox', 'Rabbit', 'Squirrel'], 0],
    ['Tetris mein upar se kya girta hai?', ['Balls', 'Blocks', 'Coins', 'Stars'], 1],
    ['Nintendo ka mascot kaun hai?', ['Mario', 'Sonic', 'Crash', 'Kratos'], 0],
  ];
  const EMO = [
    ['🧱⛏️🌳 kaunsa game hai?', ['Minecraft', 'Among Us', 'Tetris', 'Subway Surfers'], 0],
    ['🐦🐷💥 kaunsa game hai?', ['Flappy Bird', 'Angry Birds', 'Fruit Ninja', 'Temple Run'], 1],
    ['🍬💥🍭 kaunsa game hai?', ['Ludo King', 'Clash Royale', 'Candy Crush', 'Cooking Fever'], 2],
    ['🍄👑🐢 kaunsa game hai?', ['Super Mario', 'Sonic', 'Zelda', 'Pac-Man'], 0],
    ['🟡👻 kaunsa game hai?', ['Tetris', 'Pac-Man', 'Snake', 'Space Invaders'], 1],
    ['🚗🔫🌴 kaunsa game hai?', ['FIFA', 'Forza', 'GTA', 'Need for Speed'], 2],
    ['🏃🚇🎨 kaunsa game hai?', ['Subway Surfers', 'Temple Run', 'Talking Tom', 'Hill Climb'], 0],
    ['🪂🔫🍗 kaunsa game hai?', ['Valorant', 'PUBG / BGMI', 'Minecraft', 'FIFA'], 1],
    ['⚡🐭🔴⚪ kaunsa game hai?', ['Digimon', 'Naruto', 'Dragon Ball', 'Pokémon'], 3],
  ];
  const Q = [...MOV, ...MOB, ...PCG, ...CON, ...EMO];
  const CAT = {}; let off = 0;
  [['movie', MOV], ['mobile', MOB], ['pc', PCG], ['con', CON], ['emoji', EMO]].forEach(([k, a]) => { CAT[k] = [off, off + a.length]; off += a.length; });
  CAT.mix = [CAT.mobile[0], off];
  card('<h4>🧠 Gaming &amp; Movie Quiz <small>pops up on everyone\'s screen</small></h4><div class="pgrid" id="tgo"><button class="btn small primary" data-cat="mobile">📱 Mobile Games</button><button class="btn small primary" data-cat="pc">🖥️ PC Games</button><button class="btn small primary" data-cat="con">🕹️ Console &amp; Classic</button><button class="btn small primary" data-cat="emoji">🧩 Emoji Guess</button><button class="btn small" data-cat="mix">🎲 All games mixed</button><button class="btn small" data-cat="movie">🎬 Movies</button></div><div id="tscore" style="margin-top:10px"><small>Scores appear here. First correct answer +50 🪙, others +25 🪙.</small></div>');
  const scores = new Map(); let cur = null, tmr = null, tint = null;
  $('#tgo').onclick = (ev) => { const b = ev.target.closest('[data-cat]'); if (!b) return; const [lo, hi] = CAT[b.dataset.cat]; S.emit('pg', { kind: 'tq', data: { i: lo + Math.floor(Math.random() * (hi - lo)) } }); };
  function closeTq() { clearTimeout(tmr); clearInterval(tint); $('#tq')?.remove(); cur = null; }
  function reveal() {
    if (!cur) return; clearInterval(tint);
    const [, opts, ans] = Q[cur.i]; let first = true;
    cur.got.forEach((c, id) => { if (c === ans) { scores.set(id, (scores.get(id) || 0) + (first ? 2 : 1)); if (id === P.me?.id && P.coins) P.coins.add(first ? 50 : 25, 'quiz'); first = false; } });
    $('#tq').querySelectorAll('[data-o]').forEach((b) => { b.disabled = true; b.classList.add(+b.dataset.o === ans ? 'ok' : 'no'); });
    $('#tleft').textContent = '✅ ' + opts[ans];
    const rows = [...scores].sort((a, b) => b[1] - a[1]).map(([id, n], k) => `${['🥇', '🥈', '🥉'][k] || '▫️'} ${esc(who(id))}: ${n}`).join('<br>');
    $('#tscore').innerHTML = rows || '<small>Nobody got it right 😬</small>';
    tmr = setTimeout(closeTq, 6000);
  }
  // shared mini-game events
  S.on('pg', ({ from, kind, data }) => {
    if (kind === 'tq' && Q[data.i]) {
      closeTq(); cur = { i: data.i, got: new Map() };
      const [q, opts] = Q[data.i], el = document.createElement('div'); el.id = 'tq';
      el.innerHTML = `<b>🧠 TRIVIA by ${esc(who(from))}</b> <small id="tleft">15s</small><h3>${esc(q)}</h3>` + opts.map((o, k) => `<button class="btn" data-o="${k}">${esc(o)}</button>`).join('');
      document.body.append(el);
      el.onclick = (e) => { const b = e.target.closest('[data-o]'); if (!b || cur.mine != null) return; cur.mine = +b.dataset.o; b.classList.add('primary'); el.querySelectorAll('[data-o]').forEach((x) => x.disabled = true); S.emit('pg', { kind: 'ta', data: { i: cur.i, c: cur.mine } }); };
      let t = 15; tint = setInterval(() => { t--; const l = $('#tleft'); if (l) l.textContent = t + 's'; }, 1000); tmr = setTimeout(reveal, 15000);
    } else if (kind === 'ta' && cur && cur.i === data.i) cur.got.set(from, data.c);
  });
})();
