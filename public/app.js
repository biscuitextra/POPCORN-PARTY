/* ================================================================
   PopcornParty client
   Voice: WebRTC mesh (everyone ↔ everyone), mic routed through WebAudio
   Big Screen: screen/tab share, local movie file stream, or synced YouTube
   ================================================================ */
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  // ---------------------------------------------------------------- data
  const AVATARS = ['🐸', '🐼', '🦊', '🐙', '🦄', '🐵', '🐱', '🐶', '🐧', '🦖', '👽', '🤖', '🥟', '🍕'];
  const COLORS = ['#ffd23f', '#ff5d73', '#3ddc97', '#4cc9f0', '#9b5de5', '#ff9f1c', '#f15bb5', '#a7c957'];
  const REACTIONS = ['😂', '🔥', '😱', '❤️', '👏', '💀', '🍿', '🤡'];
  const TAGLINES = [
    'Movie night with friends, no couch sharing required.',
    'Your popcorn. Everyone\'s screen.',
    'You are allowed to mute the spoiler guy. 😇',
    'Bro, when is the interval?',
    'Now "I\'ll watch it too" friends actually have to watch it.',
  ];
  const JOIN_LINES = [
    (n) => `${n} jumped onto the couch 🛋️`,
    (n) => `${n} brought popcorn 🍿`,
    (n) => `${n} is here, start the movie!`,
    (n) => `A wild ${n} appeared 👀`,
    (n) => `${n} made an entrance. Cue the music 🎵`,
  ];
  const LEAVE_LINES = [
    (n) => `${n} probably fell asleep 😴`,
    (n) => `${n} left. Their popcorn is ours now 🍿`,
    (n) => `${n} rage quit 🚪`,
    (n) => `${n} got called for dinner 📞`,
  ];
  const TIPS = [
    '🎧 Wear headphones, otherwise the movie audio echoes through your mic.',
    '🖥️ When sharing a tab, keep "Share tab audio" turned ON.',
    '🍿 Click a friend\'s avatar on the couch to throw popcorn at them.',
    '⌨️ Shortcuts: M = mute, D = deafen, T = theater, F = fullscreen.',
    '🎬 Movie file mode gives the best quality, straight from your PC.',
    '📶 Slow internet? Set stream quality to HD in Settings.',
    '🙊 Turn on push-to-talk if your room is noisy.',
    '🗑️ Right-click one of your own chat messages to delete it.',
  ];
  const IS_DESKTOP = /Electron\//.test(navigator.userAgent); // running inside the PopcornParty desktop app
  const QUALITY = {
    hd: { w: 1280, h: 720, fps: 30, bitrate: 3_000_000 },
    fhd: { w: 1920, h: 1080, fps: 60, bitrate: 8_000_000 },
    ultra: { w: 2560, h: 1440, fps: 60, bitrate: 16_000_000 },
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---------------------------------------------------------------- settings
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pp:' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('pp:' + k, JSON.stringify(v)); } catch {} },
  };
  const settings = {
    name: store.get('name', ''),
    avatar: store.get('avatar', pick(AVATARS)),
    color: store.get('color', pick(COLORS)),
    micId: store.get('micId', ''),
    speakerId: store.get('speakerId', ''),
    inputGain: store.get('inputGain', 1),
    outputVol: store.get('outputVol', 1),
    noise: store.get('noise', true),
    echo: store.get('echo', true),
    agc: store.get('agc', true),
    ptt: store.get('ptt', false),
    quality: store.get('quality', 'fhd'),
    userVol: store.get('userVol', {}),
    fontStyle: store.get('fontStyle', 'crisp'), // 'crisp' = system font for reading text, 'cartoon' = Fredoka everywhere
  };
  const save = (k, v) => { settings[k] = v; store.set(k, v); };
  const applyFontStyle = () => { document.documentElement.dataset.font = settings.fontStyle === 'cartoon' ? 'cartoon' : 'crisp'; };
  applyFontStyle();

  // Private id that proves "this message is mine", even after a reconnect or an app restart.
  // (socket.id changes every reconnect, so it cannot be used for that.) The server never shares it.
  const clientId = (() => {
    let v = store.get('cid', '');
    if (!v) {
      v = (window.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`);
      store.set('cid', v);
    }
    return v;
  })();

  // ---------------------------------------------------------------- state
  const socket = io({ autoConnect: false });
  let me = null;
  let roomId = '';
  let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  const users = new Map(); // id -> user
  const peers = new Map(); // id -> peer
  let stage = { mode: 'idle' };
  let localStage = null; // { stream, mode, cleanup }
  let muted = false, deafened = false, pttDown = false;
  const speaking = new Set();
  const newIds = new Set();

  // ---------------------------------------------------------------- audio pipeline
  let actx, micSource, rawMic, inputGainNode, gateNode, micAnalyser, micDest, loopbackOn = false;

  function setupAudioGraph() {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    inputGainNode = actx.createGain();
    inputGainNode.gain.value = settings.inputGain;
    gateNode = actx.createGain();
    micAnalyser = actx.createAnalyser();
    micAnalyser.fftSize = 512;
    micDest = actx.createMediaStreamDestination();
    inputGainNode.connect(micAnalyser);
    inputGainNode.connect(gateNode).connect(micDest);
    if (settings.speakerId && actx.setSinkId) actx.setSinkId(settings.speakerId).catch(() => {});
  }

  async function openMic() {
    rawMic?.getTracks().forEach((t) => t.stop());
    micSource?.disconnect();
    try {
      rawMic = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: settings.micId ? { exact: settings.micId } : undefined,
          echoCancellation: settings.echo,
          noiseSuppression: settings.noise,
          autoGainControl: settings.agc,
          channelCount: 1,
        },
      });
    } catch (e) {
      if (settings.micId) { save('micId', ''); return openMic(); }
      toast('🎙️ No microphone found or permission denied. You can still listen.');
      rawMic = null;
      return false;
    }
    micSource = actx.createMediaStreamSource(rawMic);
    micSource.connect(inputGainNode);
    return true;
  }

  function updateGate() {
    const open = !muted && !deafened && (!settings.ptt || pttDown);
    gateNode?.gain.setTargetAtTime(open ? 1 : 0, actx.currentTime, 0.015);
    $('#muteBtn').classList.toggle('off', muted || deafened);
    $('#deafBtn').classList.toggle('off', deafened);
    $('#meStatus').textContent = deafened ? 'Deafened 🙉' : muted ? 'Muted 🤐' : settings.ptt ? (pttDown ? 'Talking 🗣️' : 'Hold V to talk') : 'Voice connected';
    $('#meStatus').style.color = deafened || muted ? '#c9184a' : '#1b9e63';
  }

  function level(analyser) {
    const buf = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
    return Math.sqrt(sum / buf.length);
  }

  function speakingLoop() {
    if (!me) return;
    const lv = level(micAnalyser);
    $('#micMeter').style.width = Math.min(100, lv * 400) + '%';
    const meOpen = !muted && !deafened && (!settings.ptt || pttDown);
    setSpeaking(me.id, meOpen && lv > 0.025);
    for (const [id, p] of peers) {
      if (p.analyser) setSpeaking(id, level(p.analyser) > 0.02);
    }
  }

  function setSpeaking(id, on) {
    if (on === speaking.has(id)) return;
    on ? speaking.add(id) : speaking.delete(id);
    $$(`[data-id="${CSS.escape(id)}"]`).forEach((el) => el.classList.toggle('speaking', on));
  }

  // ---------------------------------------------------------------- WebRTC
  function mungeSdp(sdp) {
    // 1) high quality stereo Opus (important for movie audio)
    // 2) start video at a higher bitrate so the movie looks sharp within seconds
    const opus = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i)?.[1];
    const video = new Set([...sdp.matchAll(/a=rtpmap:(\d+) (VP8|VP9|H264|AV1)\/90000/gi)].map((m) => m[1]));
    const patch = (line, pt, drop, add) => {
      const params = line.slice(`a=fmtp:${pt} `.length).split(';').map((s) => s.trim()).filter((s) => s && !drop.test(s));
      return `a=fmtp:${pt} ${[...params, ...add].join(';')}`;
    };
    const hasFmtp = new Set([...sdp.matchAll(/a=fmtp:(\d+) /g)].map((m) => m[1]));
    return sdp.split('\r\n').map((line) => {
      const rtp = line.match(/^a=rtpmap:(\d+) /)?.[1];
      if (rtp && video.has(rtp) && !hasFmtp.has(rtp)) return `${line}\r\na=fmtp:${rtp} x-google-start-bitrate=2500`;
      const pt = line.match(/^a=fmtp:(\d+) /)?.[1];
      if (!pt) return line;
      if (pt === opus) return patch(line, pt, /^(stereo|sprop-stereo|maxaveragebitrate)=/, ['stereo=1', 'sprop-stereo=1', 'maxaveragebitrate=256000']);
      if (video.has(pt)) return patch(line, pt, /^x-google-start-bitrate=/, ['x-google-start-bitrate=2500']);
      return line;
    }).join('\r\n');
  }

  const sendSignal = (to, data) => socket.emit('signal', { to, data });

  function getPeer(id, initiator = false) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection({ iceServers });
    const p = {
      id, pc, polite: me.id > id, makingOffer: false, ignoreOffer: false, tracksAdded: false,
      queue: Promise.resolve(), streams: new Map(), stageSenders: [], audioEl: null, analyser: null,
    };
    peers.set(id, p);

    pc.onnegotiationneeded = async () => {
      try {
        p.makingOffer = true;
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        offer.sdp = mungeSdp(offer.sdp);
        await pc.setLocalDescription(offer);
        sendSignal(id, { description: pc.localDescription });
      } catch (e) {
        console.warn('offer failed', e);
      } finally {
        p.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => candidate && sendSignal(id, { candidate });
    pc.ontrack = (ev) => onRemoteTrack(p, ev);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce?.();
      if (pc.connectionState === 'connected') tuneSenders(p);
    };

    if (initiator) addLocalTracks(p);
    return p;
  }

  function addLocalTracks(p) {
    if (p.tracksAdded) return;
    p.tracksAdded = true;
    p.pc.addTrack(micDest.stream.getAudioTracks()[0], micDest.stream);
    if (localStage) addStageTracks(p);
  }

  function addStageTracks(p) {
    const { stream } = localStage;
    for (const track of stream.getTracks()) {
      p.stageSenders.push(p.pc.addTrack(track, stream));
    }
    tuneSenders(p);
  }

  async function tuneSenders(p) {
    const q = QUALITY[settings.quality] || QUALITY.fhd;
    for (const sender of p.stageSenders) {
      if (!sender.track) continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || !params.encodings.length) params.encodings = [{}];
        if (sender.track.kind === 'video') {
          params.encodings[0].maxBitrate = q.bitrate;
          params.encodings[0].maxFramerate = q.fps;
          params.degradationPreference = 'balanced';
        } else {
          params.encodings[0].maxBitrate = 256000;
        }
        await sender.setParameters(params);
      } catch { /* not negotiated yet, will retry on connect */ }
    }
  }

  function removeStageTracks(p) {
    for (const s of p.stageSenders) { try { p.pc.removeTrack(s); } catch {} }
    p.stageSenders = [];
  }

  function onRemoteTrack(p, ev) {
    const stream = ev.streams[0] || new MediaStream([ev.track]);
    const u = users.get(p.id);
    const isMic = u && stream.id === u.micStreamId;
    if (isMic || (!u?.micStreamId && ev.track.kind === 'audio' && !p.audioEl)) {
      attachVoice(p, stream);
    } else {
      p.streams.set(stream.id, stream);
      if (stage.ownerId === p.id) renderStage();
    }
  }

  function attachVoice(p, stream) {
    if (!p.audioEl) {
      p.audioEl = document.createElement('audio');
      p.audioEl.autoplay = true;
      document.body.appendChild(p.audioEl);
    }
    p.audioEl.srcObject = stream;
    applyVoiceVolume(p);
    if (settings.speakerId && p.audioEl.setSinkId) p.audioEl.setSinkId(settings.speakerId).catch(() => {});
    p.audioEl.play().catch(() => {});
    try {
      const src = actx.createMediaStreamSource(stream);
      p.analyser = actx.createAnalyser();
      p.analyser.fftSize = 512;
      src.connect(p.analyser);
    } catch {}
  }

  function applyVoiceVolume(p) {
    if (!p.audioEl) return;
    const u = users.get(p.id);
    const uv = u ? (settings.userVol[u.name] ?? 1) : 1;
    p.audioEl.volume = Math.max(0, Math.min(1, uv * settings.outputVol));
    p.audioEl.muted = deafened;
  }

  async function handleSignal({ from, data }) {
    const p = getPeer(from);
    const pc = p.pc;
    try {
      if (data.description) {
        const d = data.description;
        const collision = d.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
        p.ignoreOffer = !p.polite && collision;
        if (p.ignoreOffer) return;
        await pc.setRemoteDescription(d);
        if (d.type === 'offer') {
          addLocalTracks(p); // reuses the offered transceiver → no extra round trip
          const answer = await pc.createAnswer();
          answer.sdp = mungeSdp(answer.sdp);
          await pc.setLocalDescription(answer);
          sendSignal(from, { description: pc.localDescription });
        }
        tuneSenders(p);
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (e) { if (!p.ignoreOffer) console.warn(e); }
      }
    } catch (e) {
      console.warn('signal error', e);
    }
  }

  function closePeer(id) {
    const p = peers.get(id);
    if (!p) return;
    p.pc.close();
    p.audioEl?.remove();
    peers.delete(id);
    speaking.delete(id);
  }

  // ---------------------------------------------------------------- lobby
  function initLobby() {
    $('#tagline').textContent = pick(TAGLINES);
    $('#nameInput').value = settings.name;
    const hashRoom = new URLSearchParams(location.hash.slice(1)).get('room');
    $('#roomInput').value = hashRoom || store.get('lastRoom', '') || randomRoom();

    const ap = $('#avatarPicker');
    AVATARS.forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = a;
      b.classList.toggle('sel', a === settings.avatar);
      b.onclick = () => { save('avatar', a); $$('#avatarPicker button').forEach((x) => x.classList.toggle('sel', x === b)); };
      ap.appendChild(b);
    });
    const cp = $('#colorPicker');
    COLORS.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.style.background = c; b.title = c;
      b.classList.toggle('sel', c === settings.color);
      b.onclick = () => { save('color', c); $$('#colorPicker button').forEach((x) => x.classList.toggle('sel', x === b)); };
      cp.appendChild(b);
    });
    $('#diceBtn').onclick = () => { $('#roomInput').value = randomRoom(); };
    $('#joinBtn').onclick = join;
    [$('#nameInput'), $('#roomInput')].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && join()));
  }

  function randomRoom() {
    const a = ['spicy', 'crispy', 'sleepy', 'cosmic', 'cheesy', 'turbo', 'golden', 'fluffy', 'sneaky', 'mighty'];
    const b = ['samosa', 'popcorn', 'waffle', 'panda', 'couch', 'taco', 'donut', 'nacho', 'pickle', 'muffin'];
    return `${pick(a)}-${pick(b)}-${Math.floor(Math.random() * 90 + 10)}`;
  }

  let joining = false;
  async function join() {
    if (joining) return;
    const name = $('#nameInput').value.trim();
    const room = $('#roomInput').value.trim();
    if (!name) { $('#lobbyError').textContent = 'Please enter your name 😅'; $('#nameInput').focus(); return; }
    if (!room) { $('#lobbyError').textContent = 'Enter a room code or press 🎲'; return; }
    joining = true;
    $('#joinBtn').textContent = 'Heating up the popcorn... 🍿';
    save('name', name);
    Sounds.unlock();

    try { iceServers = (await (await fetch('/config')).json()).iceServers || iceServers; } catch {}
    setupAudioGraph();
    await openMic();
    if (actx.state === 'suspended') await actx.resume();

    socket.connect();
    socket.once('connect', () => emitJoin(room));
  }

  function emitJoin(room) {
    socket.emit('join', {
      room, name: settings.name, avatar: settings.avatar, color: settings.color,
      micStreamId: micDest.stream.id, muted, cid: clientId,
    }, (res) => {
      joining = false;
      if (res?.error) {
        $('#lobbyError').textContent = res.error;
        $('#joinBtn').textContent = 'Join the couch 🛋️';
        socket.disconnect();
        return;
      }
      onJoined(res);
    });
  }

  function onJoined(res) {
    const first = !me;
    me = res.you;
    roomId = res.room;
    store.set('lastRoom', roomId);
    history.replaceState(null, '', '#room=' + encodeURIComponent(roomId));

    users.clear();
    res.users.forEach((u) => users.set(u.id, u));
    for (const id of [...peers.keys()]) closePeer(id);
    for (const u of res.users) if (u.id !== me.id) getPeer(u.id, true);

    if (first) {
      $('#lobby').classList.remove('active');
      $('#app').classList.add('active');
      initApp();
      $('#chatList').innerHTML = '';
      res.chat.forEach(addChat);
      systemMsg(`Welcome to ${roomId}! ${res.users.length > 1 ? `${res.users.length - 1} friend${res.users.length > 2 ? 's are' : ' is'} already here 🎉` : 'You are alone here. Send the invite link 🔗'}`);
      Sounds.blip('join');
    }
    stage = res.stage;
    renderMembers();
    renderStage();
  }

  // ---------------------------------------------------------------- socket events
  socket.on('signal', (msg) => {
    const p = getPeer(msg.from);
    p.queue = p.queue.then(() => handleSignal(msg));
  });

  socket.on('user-joined', (u) => {
    users.set(u.id, u);
    newIds.add(u.id);
    renderMembers();
    systemMsg(pick(JOIN_LINES)(u.name));
    Sounds.blip('join');
  });

  socket.on('user-left', ({ id, name }) => {
    users.delete(id);
    closePeer(id);
    renderMembers();
    if (name) systemMsg(pick(LEAVE_LINES)(name));
    Sounds.blip('leave');
  });

  socket.on('user-state', ({ id, muted: m, deafened: d }) => {
    const u = users.get(id);
    if (!u) return;
    u.muted = m; u.deafened = d;
    renderMembers();
  });

  socket.on('chat', (msg) => {
    addChat(msg);
    if (msg.from !== me?.id) Sounds.blip('msg');
  });

  socket.on('chat:deleted', ({ id }) => {
    const li = $(`#chatList .msg[data-id="${CSS.escape(String(id))}"]`);
    if (!li) return;
    if (li === menuLi) hideMsgMenu();
    li.classList.add('removing');
    setTimeout(() => li.remove(), 180);
  });

  socket.on('reaction', ({ from, emoji }) => flyEmoji(emoji, users.get(from)?.name));
  socket.on('sound', ({ from, sound }) => {
    Sounds.play(sound);
    const s = Sounds.lib[sound];
    if (s) flyEmoji(s.emoji, users.get(from)?.name);
  });
  socket.on('poke', ({ from, to }) => throwPopcorn(from, to));

  socket.on('stage', (s) => {
    const prev = stage;
    stage = s;
    if (s.mode !== 'idle' && (prev.mode !== s.mode || prev.ownerId !== s.ownerId) && s.ownerId !== me?.id) {
      toast(`${s.ownerName} put something on the Big Screen! 🎬`);
      Sounds.play('tada');
    }
    renderMembers();
    renderStage();
  });

  socket.on('stage:taken', ({ by }) => {
    toast(`${by} took over the Big Screen 😤`);
    stopLocalStage(false);
  });

  socket.on('yt:control', ({ action, time, by }) => applyYT(action, time, by));
  socket.on('yt:heartbeat', ({ time, playing }) => ytHeartbeat(time, playing));

  socket.on('disconnect', () => { if (me) toast('📡 Connection lost... reconnecting'); });
  socket.io.on('reconnect', () => {
    if (!me) return;
    stopLocalStage(false);
    emitJoin(roomId);
    toast('✅ Reconnected!');
  });

  // ---------------------------------------------------------------- app ui
  let appReady = false;
  function initApp() {
    if (appReady) return;
    appReady = true;

    $('#roomName').textContent = roomId;
    $('#meAvatar').textContent = me.avatar;
    $('#meAvatar').style.setProperty('--c', me.color);
    $('#meAvatar').dataset.id = me.id;
    $('#meName').textContent = me.name;
    setTimeout(() => $('#stage').classList.add('open'), 300);

    // tips
    let tipI = 0;
    const showTip = () => { $('#tipBox').textContent = TIPS[tipI++ % TIPS.length]; };
    showTip(); setInterval(showTip, 12000);

    // controls
    $('#muteBtn').onclick = toggleMute;
    $('#deafBtn').onclick = toggleDeafen;
    $('#leaveBtn').onclick = () => { location.reload(); };
    $('#settingsBtn').onclick = openSettings;
    $('#copyInvite').onclick = async () => {
      const link = `${location.origin}${location.pathname}#room=${encodeURIComponent(roomId)}`;
      const soloTest = IS_DESKTOP && ['127.0.0.1', 'localhost'].includes(location.hostname);
      try {
        await navigator.clipboard.writeText(link);
        toast(soloTest ? '🔗 Copied, but this solo-test link only works on your own PC.'
          : IS_DESKTOP ? `🔗 Link copied. Friends who have the app can just type the room code: ${roomId}`
          : '🔗 Invite link copied. Send it to your friends!');
      }
      catch { prompt('Copy this invite link:', link); }
    };

    // reactions
    REACTIONS.forEach((r) => {
      const b = document.createElement('button');
      b.textContent = r; b.title = 'React';
      b.onclick = () => socket.emit('reaction', r);
      $('#reactionBar').appendChild(b);
    });

    // soundboard
    Object.entries(Sounds.lib).forEach(([id, s]) => {
      const b = document.createElement('button');
      b.className = 'sound-btn';
      b.innerHTML = `<span>${s.emoji}</span>${s.label}`;
      b.onclick = () => {
        socket.emit('sound', id);
        $$('.sound-btn').forEach((x) => x.classList.add('cooldown'));
        setTimeout(() => $$('.sound-btn').forEach((x) => x.classList.remove('cooldown')), 2500);
      };
      $('#soundGrid').appendChild(b);
    });

    // tabs
    $$('.tab').forEach((t) => (t.onclick = () => {
      $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
      $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + t.dataset.tab));
    }));

    // chat
    $('#chatForm').onsubmit = (e) => {
      e.preventDefault();
      const t = $('#chatInput').value.trim();
      if (!t) return;
      socket.emit('chat', t);
      $('#chatInput').value = '';
    };

    // right-click a chat message → Copy / Delete (delete only on your own messages)
    $('#chatList').addEventListener('contextmenu', (e) => {
      const li = e.target.closest('.msg:not(.system)');
      if (!li) return;
      e.preventDefault();
      showMsgMenu(li, e.clientX, e.clientY);
    });
    msgMenu.addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act;
      const li = menuLi, selected = menuSelection;
      hideMsgMenu();
      if (!li || !act) return;
      if (act === 'copy') copyText(selected || li.querySelector('.text').textContent);
      else if (act === 'delete') socket.emit('chat:delete', li.dataset.id, (res) => { if (res?.error) toast('🗑️ ' + res.error); });
    });
    msgMenu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...msgMenu.querySelectorAll('button:not([hidden])')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    });
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#msgMenu')) hideMsgMenu(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideMsgMenu(); });
    $('#chatList').addEventListener('scroll', hideMsgMenu);
    window.addEventListener('resize', hideMsgMenu);
    window.addEventListener('blur', hideMsgMenu);

    // stage sources
    $('#srcScreen').onclick = startScreenShare;
    $('#srcFile').onclick = () => $('#fileInput').click();
    $('#fileInput').onchange = (e) => { const f = e.target.files[0]; if (f) startFile(f); e.target.value = ''; };
    $('#srcYT').onclick = () => { $('#ytModal').hidden = false; $('#ytError').textContent = ''; $('#ytInput').focus(); };
    $('#ytGo').onclick = startYouTubeFromInput;
    $('#ytInput').addEventListener('keydown', (e) => e.key === 'Enter' && startYouTubeFromInput());
    $('#stopStageBtn').onclick = () => stopLocalStage(true);
    $('#fullscreenBtn').onclick = toggleFullscreen;
    $('#theaterBtn').onclick = () => document.body.classList.toggle('theater-mode');
    $('#stageVolume').oninput = (e) => setStageVolume(+e.target.value);
    $('#unmuteOverlay').onclick = () => {
      $('#stageVideo').muted = false;
      $('#stageVideo').play().catch(() => {});
      $('#unmuteOverlay').hidden = true;
    };

    // modals close
    $$('[data-close]').forEach((b) => (b.onclick = () => (b.closest('.modal-back').hidden = true)));
    $$('.modal-back').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));

    // keyboard
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select')) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'v' && settings.ptt && !e.repeat) { pttDown = true; updateGate(); }
      else if (k === 'm') toggleMute();
      else if (k === 'd') toggleDeafen();
      else if (k === 't') document.body.classList.toggle('theater-mode');
      else if (k === 'f') toggleFullscreen();
      else if (k === 'escape') { $$('.modal-back').forEach((m) => (m.hidden = true)); $('#volPop').hidden = true; }
    });
    document.addEventListener('keyup', (e) => {
      if (e.key.toLowerCase() === 'v' && settings.ptt) { pttDown = false; updateGate(); }
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#volPop, .member, .buddy')) $('#volPop').hidden = true;
    });

    initSettingsUI();
    updateGate();
    setInterval(speakingLoop, 120);
  }

  function toggleMute() {
    if (deafened) { toggleDeafen(); return; }
    muted = !muted;
    Sounds.blip(muted ? 'mute' : 'unmute');
    updateGate();
    socket.emit('state', { muted, deafened });
  }

  function toggleDeafen() {
    deafened = !deafened;
    Sounds.blip(deafened ? 'mute' : 'unmute');
    peers.forEach(applyVoiceVolume);
    updateGate();
    socket.emit('state', { muted, deafened });
  }

  // members + couch
  function renderMembers() {
    const list = $('#memberList');
    const couch = $('#couch');
    list.innerHTML = '';
    couch.innerHTML = '';
    const all = [...users.values()];
    $('#memberCount').textContent = all.length;
    all.forEach((u, i) => {
      const isMe = u.id === me?.id;
      const live = stage.ownerId === u.id && stage.mode !== 'idle';
      const li = document.createElement('li');
      li.className = 'member' + (speaking.has(u.id) ? ' speaking' : '') + (newIds.has(u.id) ? ' new' : '');
      li.dataset.id = u.id;
      li.innerHTML = `<div class="avatar sm"></div><span class="name"></span><span class="badges"></span>`;
      li.querySelector('.avatar').textContent = u.avatar;
      li.querySelector('.avatar').style.setProperty('--c', u.color);
      li.querySelector('.name').textContent = u.name + (isMe ? ' (you)' : '');
      const badges = li.querySelector('.badges');
      if (live) badges.insertAdjacentHTML('beforeend', '<span class="live">LIVE</span>');
      if (u.deafened) badges.insertAdjacentHTML('beforeend', '<span title="Deafened">🙉</span>');
      else if (u.muted) badges.insertAdjacentHTML('beforeend', '<span title="Muted">🔇</span>');
      if (!isMe) li.onclick = (e) => openUserPop(u, e);
      list.appendChild(li);

      const b = document.createElement('div');
      b.className = 'buddy' + (speaking.has(u.id) ? ' speaking' : '') + (newIds.has(u.id) ? ' new pop-in' : '');
      b.dataset.id = u.id;
      b.style.setProperty('--c', u.color);
      b.style.setProperty('--d', `${(i * 0.37) % 2}s`);
      b.innerHTML = `<div class="body"></div><div class="tag"></div><div class="status-ico"></div>`;
      b.querySelector('.body').textContent = u.avatar;
      b.querySelector('.tag').textContent = isMe ? 'You' : u.name;
      b.querySelector('.status-ico').textContent = live ? '📺' : u.deafened ? '🙉' : u.muted ? '🤐' : '';
      b.title = isMe ? 'That\'s you!' : `Throw popcorn at ${u.name} 🍿`;
      b.onclick = (e) => { if (!isMe) { e.stopPropagation(); socket.emit('poke', { to: u.id, kind: 'popcorn' }); } };
      couch.appendChild(b);
    });
    if (all.length === 1) couch.insertAdjacentHTML('beforeend', '<div class="empty">The couch is empty... invite your friends! 🔗</div>');
    newIds.clear();
  }

  function openUserPop(u, e) {
    const pop = $('#volPop');
    const vol = settings.userVol[u.name] ?? 1;
    pop.innerHTML = `<h4></h4><label>Volume <b id="uvVal">${Math.round(vol * 100)}%</b></label>
      <input type="range" min="0" max="1" step="0.01" value="${vol}" id="uvRange" />
      <button class="btn small" id="uvPoke">🍿 Throw popcorn</button>`;
    pop.querySelector('h4').textContent = `${u.avatar} ${u.name}`;
    pop.querySelector('#uvRange').oninput = (ev) => {
      settings.userVol[u.name] = +ev.target.value;
      save('userVol', settings.userVol);
      pop.querySelector('#uvVal').textContent = Math.round(ev.target.value * 100) + '%';
      const p = peers.get(u.id); if (p) applyVoiceVolume(p);
    };
    pop.querySelector('#uvPoke').onclick = () => socket.emit('poke', { to: u.id, kind: 'popcorn' });
    pop.hidden = false;
    const r = e.currentTarget.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 230, r.right + 8) + 'px';
    pop.style.top = Math.min(window.innerHeight - 170, r.top) + 'px';
  }

  function throwPopcorn(fromId, toId) {
    const from = $(`.buddy[data-id="${CSS.escape(fromId)}"] .body`);
    const to = $(`.buddy[data-id="${CSS.escape(toId)}"]`);
    if (!from || !to) return;
    const a = from.getBoundingClientRect();
    const b = to.querySelector('.body').getBoundingClientRect();
    const p = document.createElement('div');
    p.className = 'projectile';
    p.textContent = '🍿';
    p.style.left = a.left + a.width / 2 - 14 + 'px';
    p.style.top = a.top + 'px';
    document.body.appendChild(p);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      p.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px) rotate(720deg)`;
    }));
    setTimeout(() => {
      p.remove();
      to.classList.remove('bonk'); void to.offsetWidth; to.classList.add('bonk');
      Sounds.play('bonk');
      if (toId === me.id) toast(`${users.get(fromId)?.name || 'Someone'} threw popcorn at you! 🍿`);
    }, 720);
  }

  // chat
  const msgMenu = $('#msgMenu');
  let menuLi = null, menuSelection = '';

  function hideMsgMenu() {
    msgMenu.hidden = true;
    menuLi?.classList.remove('ctx-active');
    menuLi = null;
    menuSelection = '';
  }

  function showMsgMenu(li, x, y) {
    hideMsgMenu();
    menuLi = li;
    li.classList.add('ctx-active');
    // if some words of this message are selected, "Copy" copies just those
    const sel = window.getSelection();
    menuSelection = sel && !sel.isCollapsed && li.contains(sel.anchorNode) ? sel.toString() : '';
    msgMenu.querySelector('[data-act="delete"]').hidden = li.dataset.mine !== '1';
    msgMenu.hidden = false; // must be visible to measure it
    const w = msgMenu.offsetWidth, h = msgMenu.offsetHeight;
    msgMenu.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + 'px';
    msgMenu.style.top = Math.max(8, Math.min(y, window.innerHeight - h - 8)) + 'px';
    msgMenu.querySelector('button:not([hidden])').focus({ preventScroll: true });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
    }
    toast('📋 Copied!');
  }

  function addChat(msg) {
    const li = document.createElement('li');
    const mine = !!msg.mine || msg.from === me?.id; // history says "mine" via the private id; live messages via socket id
    li.className = 'msg' + (mine ? ' mine' : '');
    li.dataset.id = msg.id;
    if (mine) li.dataset.mine = '1';
    const time = new Date(msg.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    li.innerHTML = `<div class="avatar sm"></div><div class="bubble"><div class="who"><span></span><time>${time}</time></div><div class="text"></div></div>`;
    li.querySelector('.avatar').textContent = msg.avatar;
    li.querySelector('.avatar').style.setProperty('--c', msg.color);
    li.querySelector('.who span').textContent = msg.name;
    li.querySelector('.who span').style.color = shade(msg.color);
    li.querySelector('.text').textContent = msg.text;
    const vid = parseYouTube(msg.text);
    if (vid) {
      const b = document.createElement('button');
      b.className = 'btn small primary'; b.style.marginTop = '6px';
      b.textContent = '▶️ Play on Big Screen';
      b.onclick = () => startYouTube(vid);
      li.querySelector('.bubble').appendChild(b);
    }
    appendChat(li);
  }

  function systemMsg(text) {
    const li = document.createElement('li');
    li.className = 'msg system';
    li.textContent = text;
    appendChat(li);
  }

  function appendChat(li) {
    const list = $('#chatList');
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    list.appendChild(li);
    while (list.children.length > 150) list.firstChild.remove();
    if (atBottom) list.scrollTop = list.scrollHeight;
  }

  function shade(hex) {
    // darken color for readable names on white
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.round(c * 0.55);
    return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  }

  function flyEmoji(emoji, who) {
    const el = document.createElement('div');
    el.className = 'flying';
    el.textContent = emoji;
    if (who) { const s = document.createElement('small'); s.textContent = who; el.appendChild(s); }
    el.style.left = 8 + Math.random() * 84 + '%';
    el.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
    el.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
    $('#reactionLayer').appendChild(el);
    setTimeout(() => el.remove(), 3100);
  }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3200);
  }

  // ---------------------------------------------------------------- Big Screen
  async function startScreenShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) return toast('Screen sharing is not supported in this browser. Please use Chrome or Edge.');
    const q = QUALITY[settings.quality];
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: q.fps, max: q.fps } },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: 'include',
        surfaceSwitching: 'include',
        selfBrowserSurface: 'exclude',
      });
    } catch {
      return toast('Screen share cancelled 🤷');
    }
    const vt = stream.getVideoTracks()[0];
    if (vt) {
      vt.contentHint = 'motion';
      vt.onended = () => stopLocalStage(true);
    }
    if (!stream.getAudioTracks().length) {
      toast(IS_DESKTOP
        ? '🔇 Computer sound is not being shared. Tick "Share computer sound" when you pick the screen.'
        : '⚠️ No audio is being shared. Pick a tab and turn ON "Share tab audio".');
    }
    publishStage(stream, 'screen', vt?.label || 'Screen share', () => stream.getTracks().forEach((t) => t.stop()));
  }

  async function startFile(file) {
    const v = $('#fileVideo');
    const url = URL.createObjectURL(file);
    v.src = url;
    v.hidden = false;
    v.volume = +$('#stageVolume').value;
    try { await v.play(); } catch {
      URL.revokeObjectURL(url);
      v.hidden = true;
      return toast('😵 Your browser can\'t play this file. Try MP4 (H.264) or WebM.');
    }
    const cap = v.captureStream ? v.captureStream() : v.mozCaptureStream?.();
    if (!cap) return toast('Movie streaming is not supported in this browser. Please use Chrome or Edge.');
    // tracks appear a moment after playback starts
    for (let i = 0; i < 40 && !cap.getVideoTracks().length; i++) await new Promise((r) => setTimeout(r, 75));
    if (!cap.getVideoTracks().length) return toast('No video track found in this file 😕');
    cap.getVideoTracks()[0].contentHint = 'motion';
    const title = file.name.replace(/\.[^.]+$/, '');
    publishStage(cap, 'file', title, () => { v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); });
  }

  function publishStage(stream, mode, title, cleanup) {
    if (localStage) stopLocalStage(false);
    localStage = { stream, mode, cleanup };
    peers.forEach((p) => { if (p.tracksAdded) addStageTracks(p); });
    socket.emit('stage:start', { mode, title, streamId: stream.id });
  }

  function startYouTubeFromInput() {
    const id = parseYouTube($('#ytInput').value);
    if (!id) { $('#ytError').textContent = 'That doesn\'t look like a valid YouTube link 🤔'; return; }
    $('#ytModal').hidden = true;
    $('#ytInput').value = '';
    startYouTube(id);
  }

  function startYouTube(videoId) {
    if (localStage) stopLocalStage(false);
    socket.emit('stage:start', { mode: 'youtube', title: 'YouTube video', videoId });
  }

  function stopLocalStage(emit) {
    if (localStage) {
      peers.forEach(removeStageTracks);
      localStage.cleanup?.();
      localStage = null;
    }
    if (emit && stage.ownerId === me?.id) socket.emit('stage:stop');
    renderStage();
  }

  function parseYouTube(text) {
    const s = String(text || '').trim();
    const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/|music\.youtube\.com\/watch\?v=)([\w-]{11})/i);
    if (m) return m[1];
    if (/^[\w-]{11}$/.test(s)) return s;
    return null;
  }

  function setStageVolume(v) {
    $('#stageVideo').volume = v;
    $('#fileVideo').volume = v;
    ytPlayer?.setVolume?.(v * 100);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#stage').requestFullscreen?.().catch(() => {});
  }

  function renderStage() {
    const s = stage;
    const mine = s.ownerId && s.ownerId === me?.id;
    const sv = $('#stageVideo'), fv = $('#fileVideo'), yw = $('#ytWrap');
    const idle = s.mode === 'idle';
    $('#stage').classList.toggle('playing', !idle);
    $('#stageIdle').hidden = !idle;
    $('#npDot').classList.toggle('live', !idle);
    $('#stopStageBtn').hidden = !mine;
    const label = { screen: '🖥️', file: '🎬', youtube: '▶️' }[s.mode];
    $('#npText').textContent = idle ? 'The Big Screen is empty' : `${label} ${s.title || ''} · ${mine ? 'shared by you' : 'shared by ' + s.ownerName}`;

    // local file owner keeps their own <video> with controls
    fv.hidden = !(mine && s.mode === 'file' && localStage?.mode === 'file');
    if (s.mode !== 'youtube') { yw.hidden = true; try { ytPlayer?.stopVideo?.(); } catch {} clearInterval(ytBeat); }

    if (idle) {
      sv.hidden = true; sv.srcObject = null; $('#unmuteOverlay').hidden = true;
      return;
    }

    if (s.mode === 'youtube') {
      sv.hidden = true; sv.srcObject = null; fv.hidden = true;
      yw.hidden = false;
      showYouTube(s);
      return;
    }

    if (mine) {
      if (s.mode === 'screen' && localStage) {
        sv.hidden = false; sv.muted = true; sv.srcObject = localStage.stream; sv.play().catch(() => {});
      } else sv.hidden = true;
      return;
    }

    const p = peers.get(s.ownerId);
    const stream = p?.streams.get(s.streamId);
    sv.hidden = false;
    if (stream && sv.srcObject !== stream) {
      sv.srcObject = stream;
      sv.muted = false;
      sv.volume = +$('#stageVolume').value;
      if (settings.speakerId && sv.setSinkId) sv.setSinkId(settings.speakerId).catch(() => {});
      sv.play().then(() => { $('#unmuteOverlay').hidden = true; }).catch(() => {
        sv.muted = true; sv.play().catch(() => {});
        $('#unmuteOverlay').hidden = false;
      });
    } else if (!stream) {
      sv.srcObject = null;
      $('#npText').textContent += ' · connecting...';
    }
  }

  // ---------------------------------------------------------------- YouTube sync
  let ytPlayer = null, ytReady = false, ytApiPromise = null, ytApplying = 0, ytBeat = null, ytCurrent = null;

  function loadYTApi() {
    if (ytApiPromise) return ytApiPromise;
    ytApiPromise = new Promise((resolve) => {
      window.onYouTubeIframeAPIReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
    });
    return ytApiPromise;
  }

  function expectedTime(yt) {
    return yt.playing ? yt.time + Math.max(0, (Date.now() - yt.at) / 1000) : yt.time;
  }

  async function showYouTube(s) {
    await loadYTApi();
    if (stage !== s) return;
    const startAt = expectedTime(s.yt);
    if (!ytPlayer) {
      guard(3000);
      ytPlayer = new YT.Player('ytPlayer', {
        videoId: s.yt.videoId,
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, start: Math.floor(startAt) },
        events: {
          onReady: () => {
            ytReady = true;
            if (stage.mode !== 'youtube') { ytPlayer.stopVideo(); return; }
            ytPlayer.setVolume(+$('#stageVolume').value * 100);
            syncTo(stage.yt);
          },
          onStateChange: onYTState,
          onError: (e) => {
            const msg = [101, 150, 152].includes(e.data) ? 'The owner of this video has disabled embedding 😭 Use screen share instead.' : 'YouTube error: ' + e.data;
            toast(msg);
          },
        },
      });
      ytCurrent = s.yt.videoId;
    } else if (ytReady) {
      if (ytCurrent !== s.yt.videoId) {
        ytCurrent = s.yt.videoId;
        guard(3000);
        ytPlayer.loadVideoById({ videoId: s.yt.videoId, startSeconds: startAt });
      } else syncTo(s.yt);
    }
    clearInterval(ytBeat);
    if (s.ownerId === me.id) {
      ytBeat = setInterval(() => {
        if (!ytReady || stage.mode !== 'youtube') return;
        const st = ytPlayer.getPlayerState();
        socket.emit('yt:heartbeat', { time: ytPlayer.getCurrentTime(), playing: st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING });
      }, 2000);
    }
  }

  const guard = (ms = 900) => { ytApplying = Date.now() + ms; };

  function syncTo(yt) {
    if (!ytReady || !yt) return;
    const t = expectedTime(yt);
    guard();
    if (Math.abs(ytPlayer.getCurrentTime() - t) > 1) ytPlayer.seekTo(t, true);
    yt.playing ? ytPlayer.playVideo() : ytPlayer.pauseVideo();
  }

  let ytLocalAction = 0;
  function onYTState(e) {
    if (Date.now() < ytApplying) return;
    if ([YT.PlayerState.PLAYING, YT.PlayerState.PAUSED, YT.PlayerState.ENDED].includes(e.data)) ytLocalAction = Date.now();
    if (e.data === YT.PlayerState.PLAYING) socket.emit('yt:control', { action: 'play', time: ytPlayer.getCurrentTime() });
    else if (e.data === YT.PlayerState.PAUSED) socket.emit('yt:control', { action: 'pause', time: ytPlayer.getCurrentTime() });
    else if (e.data === YT.PlayerState.ENDED) socket.emit('yt:control', { action: 'pause', time: ytPlayer.getDuration() });
  }

  function applyYT(action, time, by) {
    if (stage.mode !== 'youtube' || !stage.yt) return;
    Object.assign(stage.yt, { time, at: Date.now(), playing: action === 'seek' ? stage.yt.playing : action === 'play' });
    if (!ytReady) return;
    guard();
    if (Math.abs(ytPlayer.getCurrentTime() - time) > 0.8) ytPlayer.seekTo(time, true);
    if (action === 'play') ytPlayer.playVideo();
    if (action === 'pause') { ytPlayer.pauseVideo(); toast(`⏸️ ${by} paused the video`); }
  }

  function ytHeartbeat(time, playing) {
    if (stage.mode !== 'youtube' || !stage.yt) return;
    Object.assign(stage.yt, { time, playing, at: Date.now() });
    if (!ytReady || Date.now() < ytApplying || Date.now() - ytLocalAction < 2500) return;
    const st = ytPlayer.getPlayerState();
    const localPlaying = st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING;
    if (Math.abs(ytPlayer.getCurrentTime() - time) > 1.5) { guard(); ytPlayer.seekTo(time, true); }
    if (playing !== localPlaying) { guard(); playing ? ytPlayer.playVideo() : ytPlayer.pauseVideo(); }
  }

  // ---------------------------------------------------------------- settings modal
  function initSettingsUI() {
    $('#inputGain').value = settings.inputGain;
    $('#outputVol').value = settings.outputVol;
    $('#optNoise').checked = settings.noise;
    $('#optEcho').checked = settings.echo;
    $('#optAgc').checked = settings.agc;
    $('#optPtt').checked = settings.ptt;
    $$('#qualityPick input').forEach((i) => (i.checked = i.value === settings.quality));
    $$('#fontPick input').forEach((i) => {
      i.checked = i.value === settings.fontStyle;
      i.onchange = () => { save('fontStyle', i.value); applyFontStyle(); };
    });
    if (!('setSinkId' in HTMLMediaElement.prototype)) {
      $('#sinkHint').textContent = 'Your browser does not allow changing the output device here. Pick your headphones in your system sound settings, or use Chrome or Edge.';
      $('#speakerSelect').disabled = true;
    }

    $('#micSelect').onchange = async (e) => { save('micId', e.target.value); await openMic(); toast('🎙️ Microphone changed'); };
    $('#speakerSelect').onchange = (e) => setSpeaker(e.target.value);
    $('#inputGain').oninput = (e) => { save('inputGain', +e.target.value); inputGainNode.gain.value = +e.target.value; };
    $('#outputVol').oninput = (e) => { save('outputVol', +e.target.value); peers.forEach(applyVoiceVolume); Sounds.setVolume(0.8 * e.target.value); };
    $('#optNoise').onchange = (e) => { save('noise', e.target.checked); openMic(); };
    $('#optEcho').onchange = (e) => { save('echo', e.target.checked); openMic(); };
    $('#optAgc').onchange = (e) => { save('agc', e.target.checked); openMic(); };
    $('#optPtt').onchange = (e) => { save('ptt', e.target.checked); updateGate(); };
    $$('#qualityPick input').forEach((i) => (i.onchange = () => {
      save('quality', i.value);
      peers.forEach(tuneSenders);
      const vt = localStage?.mode === 'screen' && localStage.stream.getVideoTracks()[0];
      const q = QUALITY[i.value];
      vt?.applyConstraints({ width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: q.fps, max: q.fps } }).catch(() => {});
      toast(`📺 Quality: ${i.parentElement.querySelector('b').textContent}`);
    }));
    $('#micTestBtn').onclick = () => {
      loopbackOn = !loopbackOn;
      if (loopbackOn) { inputGainNode.connect(actx.destination); $('#micTestBtn').textContent = '⏹ Stop mic test'; toast('🎧 Use headphones for this test to avoid feedback!'); }
      else { try { inputGainNode.disconnect(actx.destination); } catch {} $('#micTestBtn').textContent = '🔁 Hear yourself (mic test)'; }
    };
    $('#speakerTestBtn').onclick = () => Sounds.play('ding');
    Sounds.setSink(settings.speakerId);
    Sounds.setVolume(0.8 * settings.outputVol);
    navigator.mediaDevices.addEventListener?.('devicechange', fillDevices);
  }

  async function fillDevices() {
    let devices = [];
    try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
    const fill = (sel, kind, current, fallback) => {
      sel.innerHTML = '';
      const list = devices.filter((d) => d.kind === kind && d.deviceId !== 'communications');
      if (!list.length) sel.innerHTML = `<option value="">${fallback}</option>`;
      list.forEach((d, i) => {
        const o = document.createElement('option');
        o.value = d.deviceId === 'default' ? '' : d.deviceId;
        o.textContent = d.label || `${kind === 'audioinput' ? 'Mic' : 'Speaker'} ${i + 1}`;
        if (o.value === current) o.selected = true;
        sel.appendChild(o);
      });
    };
    fill($('#micSelect'), 'audioinput', settings.micId, 'No microphone found');
    fill($('#speakerSelect'), 'audiooutput', settings.speakerId, 'System default');
  }

  function setSpeaker(id) {
    save('speakerId', id);
    peers.forEach((p) => p.audioEl?.setSinkId?.(id).catch(() => {}));
    [$('#stageVideo'), $('#fileVideo')].forEach((v) => v.setSinkId?.(id).catch(() => {}));
    actx.setSinkId?.(id).catch(() => {});
    Sounds.setSink(id);
    Sounds.play('ding');
    toast('🎧 Output device changed');
  }

  function openSettings() {
    $('#settingsModal').hidden = false;
    fillDevices();
  }

  // ---------------------------------------------------------------- boot
  initLobby();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__pp = { socket, toast, flyEmoji, renderMembers, peers, users, get stage() { return stage; }, get me() { return me; } }; // debug handle
})();
