// PopcornParty server
// - Serves the web app (public/)
// - Keeps track of rooms, members, the shared "Big Screen" state and chat
// - Relays WebRTC signaling between friends (voice + video go peer-to-peer)
//
// Run it online (Render etc.):   node server.js
// The desktop app can also run it inside itself:   require('./server').start(0, '127.0.0.1')

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX_USERS_PER_ROOM = Number(process.env.MAX_USERS || 10);
const CHAT_HISTORY = 80;

// ICE servers: STUN is enough on most home networks. For friends behind strict
// NAT / mobile data, add a TURN server via the ICE_SERVERS env var (JSON array).
let ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
if (process.env.ICE_SERVERS) {
  try {
    ICE_SERVERS = JSON.parse(process.env.ICE_SERVERS);
  } catch (e) {
    console.warn('ICE_SERVERS is not valid JSON, using default STUN only');
  }
}

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    // fonts never change → let the browser/desktop app keep them
    if (file.endsWith('.woff2')) res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
  },
}));
app.get('/config', (_req, res) => res.json({ iceServers: ICE_SERVERS }));
app.get('/health', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, app: 'popcorn-party', rooms: rooms.size });
});

/** rooms: id -> { users: Map<socketId, user>, stage, chat: [] } */
const rooms = new Map();

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const cleanRoom = (s) => clean(s, 40).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
const newId = () => crypto.randomBytes(9).toString('base64url');

function idleStage() {
  return { mode: 'idle', ownerId: null, ownerName: null, title: '', streamId: null, yt: null };
}

function getRoom(id) {
  if (!rooms.has(id)) rooms.set(id, { users: new Map(), stage: idleStage(), chat: [] });
  return rooms.get(id);
}

function publicUsers(room) {
  return [...room.users.values()];
}

function pushChat(room, msg) {
  room.chat.push(msg);
  if (room.chat.length > CHAT_HISTORY) room.chat.shift();
}

// A stored chat message carries a private `cid` (the sender's persistent client id).
// It proves ownership for deleting, and is never sent to anybody.
function publicMsg(m, viewerCid) {
  const { cid, ...rest } = m;
  return { ...rest, mine: !!viewerCid && cid === viewerCid };
}

function pollView(room) {
  const p = room.poll;
  return p ? { q: p.q, by: p.by, opts: p.opts.map((o) => ({ t: o.t, n: o.v.size })) } : null;
}

function betView(room) {
  const b = room.bet;
  if (!b) return null;
  const st = [...b.stakes.values()];
  return { id: b.id, q: b.q, by: b.by, byId: b.byId, open: b.open, opts: b.opts.map((t, i) => { const x = st.filter((y) => y.i === i); return { t, pool: x.reduce((a, y) => a + y.amt, 0), n: x.length }; }) };
}

io.on('connection', (socket) => {
  let roomId = null;
  let cid = null; // persistent per-install secret id (survives reconnects, unlike socket.id)
  let lastSound = 0;
  let lastFx = 0;
  let lastPg = 0;

  socket.on('join', (data, ack) => {
    const id = cleanRoom(data?.room);
    if (!id) return ack?.({ error: 'Room code is empty 😅' });
    const room = getRoom(id);
    if (room.users.size >= MAX_USERS_PER_ROOM) return ack?.({ error: `The couch is full! Max ${MAX_USERS_PER_ROOM} people 🛋️` });

    roomId = id;
    cid = clean(data?.cid, 64) || newId(); // fallback must be unguessable (socket.id is public)
    socket.join(id);
    const user = {
      id: socket.id,
      name: clean(data?.name, 24) || 'Mystery Guest',
      avatar: clean(data?.avatar, 8) || '🐸',
      color: /^#[0-9a-f]{6}$/i.test(data?.color) ? data.color : '#ffb703',
      micStreamId: clean(data?.micStreamId, 100),
      muted: !!data?.muted,
      deafened: false,
    };
    room.users.set(socket.id, user);

    ack?.({ you: user, room: id, users: publicUsers(room), stage: room.stage, chat: room.chat.map((m) => publicMsg(m, cid)) });
    socket.to(id).emit('user-joined', user);
    if (room.poll) socket.emit('poll', pollView(room)); // late joiners see the live poll
    if (room.bet) socket.emit('bet', betView(room));
  });

  // WebRTC signaling relay (only inside the same room)
  socket.on('signal', ({ to, data }) => {
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room?.users.has(to)) return;
    io.to(to).emit('signal', { from: socket.id, data });
  });

  socket.on('state', (patch) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!user) return;
    if ('muted' in patch) user.muted = !!patch.muted;
    if ('deafened' in patch) user.deafened = !!patch.deafened;
    io.to(roomId).emit('user-state', { id: socket.id, muted: user.muted, deafened: user.deafened });
  });

  socket.on('chat', (text) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    const t = clean(text, 500);
    if (!user || !t) return;
    const msg = { id: newId(), cid, from: user.id, name: user.name, avatar: user.avatar, color: user.color, text: t, at: Date.now() };
    pushChat(room, msg);
    io.to(roomId).emit('chat', publicMsg(msg, null));
  });

  // Delete one of your own messages (for everybody, and from the room history)
  socket.on('chat:delete', (id, ack) => {
    const reply = (r) => { if (typeof ack === 'function') ack(r); };
    const room = roomId && rooms.get(roomId);
    if (!room || !room.users.has(socket.id) || typeof id !== 'string') return reply({ error: 'Could not delete that message' });
    const i = room.chat.findIndex((m) => m.id === id);
    if (i === -1) return reply({ error: 'That message is already gone' });
    if (room.chat[i].cid !== cid) return reply({ error: 'You can only delete your own messages' });
    room.chat.splice(i, 1);
    io.to(roomId).emit('chat:deleted', { id });
    reply({ ok: true });
  });

  socket.on('reaction', (emoji) => {
    if (!roomId) return;
    io.to(roomId).emit('reaction', { from: socket.id, emoji: clean(emoji, 8) });
  });

  socket.on('sound', (soundId) => {
    if (!roomId) return;
    const now = Date.now();
    if (now - lastSound < 2500) return; // anti-spam cooldown
    lastSound = now;
    io.to(roomId).emit('sound', { from: socket.id, sound: clean(soundId, 20) });
  });

  // Party effects: the server only relays them (1s cooldown against spam)
  socket.on('fx', ({ kind, data } = {}) => {
    if (!roomId || !['rain', 'disco', 'confetti', 'vibe', 'timer'].includes(kind)) return;
    const now = Date.now();
    if (now - lastFx < 1000) return;
    lastFx = now;
    io.to(roomId).emit('fx', { from: socket.id, kind, data: clean(data, 20) });
  });

  // Polls live on the server, so late joiners see them too
  socket.on('poll:new', ({ q, opts } = {}) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    const o = (Array.isArray(opts) ? opts : []).slice(0, 6).map((t) => clean(t, 40)).filter(Boolean);
    const qq = clean(q, 100);
    if (!user || !qq || o.length < 2) return;
    room.poll = { q: qq, by: user.name, opts: o.map((t) => ({ t, v: new Set() })) };
    io.to(roomId).emit('poll', pollView(room));
  });
  socket.on('poll:vote', (i) => {
    const room = roomId && rooms.get(roomId);
    const p = room?.poll;
    if (!p || !Number.isInteger(i) || !p.opts[i]) return;
    p.opts.forEach((o) => o.v.delete(socket.id));
    p.opts[i].v.add(socket.id);
    io.to(roomId).emit('poll', pollView(room));
  });

  // Mini-games (trivia, bingo): relay only, clients keep score
  socket.on('pg', ({ kind, data } = {}) => {
    if (!roomId || !['bingo', 'tq', 'ta'].includes(kind)) return;
    const now = Date.now();
    if (now - lastPg < 250) return;
    lastPg = now;
    io.to(roomId).emit('pg', { from: socket.id, kind, data: { i: Number(data?.i) | 0, c: Number(data?.c) | 0 } });
  });

  // Avatar / banner bought in the shop
  socket.on('profile', ({ avatar, banner, aura } = {}) => {
    const room = roomId && rooms.get(roomId);
    const u = room?.users.get(socket.id);
    if (!u) return;
    if (typeof avatar === 'string') u.avatar = clean(avatar, 8) || u.avatar;
    u.banner = clean(banner, 12);
    u.aura = clean(aura, 12);
    io.to(roomId).emit('profile', { id: socket.id, avatar: u.avatar, banner: u.banner, aura: u.aura });
  });

  // Room bets: everybody stakes coins on an option, the creator says who won, winners split the pot.
  // (Coin balances live in each player's own app, the server only runs the pot.)
  socket.on('bet:new', ({ q, opts } = {}) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    const o = (Array.isArray(opts) ? opts : []).slice(0, 5).map((t) => clean(t, 30)).filter(Boolean);
    const qq = clean(q, 100);
    if (!user || room.bet || !qq || o.length < 2) return;
    room.bet = { id: newId(), q: qq, by: user.name, byId: socket.id, open: true, opts: o, stakes: new Map() };
    io.to(roomId).emit('bet', betView(room));
  });
  socket.on('bet:place', ({ i, amt } = {}, ack) => {
    const reply = (r) => typeof ack === 'function' && ack(r);
    const room = roomId && rooms.get(roomId);
    const b = room?.bet;
    if (!b || !b.open) return reply({ error: 'No open bet' });
    if (!Number.isInteger(i) || !b.opts[i]) return reply({ error: 'Pick an option' });
    if (!Number.isInteger(amt) || amt < 1 || amt > 1e6) return reply({ error: 'Bad amount' });
    if (b.stakes.has(socket.id)) return reply({ error: 'You already bet on this one' });
    b.stakes.set(socket.id, { i, amt });
    reply({ ok: true });
    io.to(roomId).emit('bet', betView(room));
  });
  socket.on('bet:resolve', (i) => {
    const room = roomId && rooms.get(roomId);
    const b = room?.bet;
    if (!b || !b.open || !Number.isInteger(i) || !b.opts[i]) return;
    if (room.users.has(b.byId) && b.byId !== socket.id) return; // only the creator (or anyone, if the creator left)
    b.open = false;
    const all = [...b.stakes.entries()];
    const pot = all.reduce((a, [, s]) => a + s.amt, 0);
    const win = all.filter(([, s]) => s.i === i);
    const wp = win.reduce((a, [, s]) => a + s.amt, 0);
    const payouts = {};
    if (!wp) all.forEach(([id, s]) => (payouts[id] = s.amt)); // nobody picked it: everybody gets their stake back
    else win.forEach(([id, s]) => (payouts[id] = Math.floor((s.amt * pot) / wp)));
    io.to(roomId).emit('bet:end', { q: b.q, win: b.opts[i], payouts, refunded: !wp });
    room.bet = null;
    io.to(roomId).emit('bet', null);
  });

  socket.on('poke', ({ to, kind }) => {
    const room = roomId && rooms.get(roomId);
    if (!room?.users.has(to)) return;
    io.to(roomId).emit('poke', { from: socket.id, to, kind: clean(kind, 12) || 'popcorn' });
  });

  // ---- Big Screen ----
  socket.on('stage:start', ({ mode, title, streamId, videoId }) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!user || !['screen', 'file', 'youtube'].includes(mode)) return;
    const prevOwner = room.stage.ownerId;
    room.stage = {
      mode,
      ownerId: socket.id,
      ownerName: user.name,
      title: clean(title, 120),
      streamId: clean(streamId, 100) || null,
      yt: mode === 'youtube' ? { videoId: clean(videoId, 20), playing: true, time: 0, at: Date.now() } : null,
    };
    if (prevOwner && prevOwner !== socket.id) io.to(prevOwner).emit('stage:taken', { by: user.name });
    io.to(roomId).emit('stage', room.stage);
  });

  socket.on('stage:stop', () => {
    const room = roomId && rooms.get(roomId);
    if (!room || room.stage.ownerId !== socket.id) return;
    room.stage = idleStage();
    io.to(roomId).emit('stage', room.stage);
  });

  // YouTube sync: anyone can play/pause/seek (party rules 🎉)
  socket.on('yt:control', ({ action, time }) => {
    const room = roomId && rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!user || room.stage.mode !== 'youtube' || !room.stage.yt) return;
    const t = Math.max(0, Number(time) || 0);
    const yt = room.stage.yt;
    if (action === 'play') Object.assign(yt, { playing: true, time: t, at: Date.now() });
    else if (action === 'pause') Object.assign(yt, { playing: false, time: t, at: Date.now() });
    else if (action === 'seek') Object.assign(yt, { time: t, at: Date.now() });
    else return;
    socket.to(roomId).emit('yt:control', { action, time: t, by: user.name });
  });

  // Owner heartbeat keeps everybody within ~1s of each other
  socket.on('yt:heartbeat', ({ time, playing }) => {
    const room = roomId && rooms.get(roomId);
    if (!room || room.stage.mode !== 'youtube' || room.stage.ownerId !== socket.id) return;
    Object.assign(room.stage.yt, { time: Math.max(0, Number(time) || 0), playing: !!playing, at: Date.now() });
    socket.to(roomId).emit('yt:heartbeat', { time: room.stage.yt.time, playing: room.stage.yt.playing });
  });

  socket.on('disconnect', () => {
    const room = roomId && rooms.get(roomId);
    if (!room) return;
    const user = room.users.get(socket.id);
    room.users.delete(socket.id);
    socket.to(roomId).emit('user-left', { id: socket.id, name: user?.name });
    if (room.stage.ownerId === socket.id) {
      room.stage = idleStage();
      io.to(roomId).emit('stage', room.stage);
    }
    if (room.users.size === 0) rooms.delete(roomId);
  });
});

/** Start listening. Resolves with the real port (pass 0 to let the OS pick a free one). */
function start(port = PORT, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    const done = () => { server.removeListener('error', reject); resolve(server.address().port); };
    if (host) server.listen(port, host, done); else server.listen(port, done);
  });
}

if (require.main === module) {
  start().then((p) => console.log(`🍿 PopcornParty running on http://localhost:${p}`));
}

module.exports = { start, server, io };
