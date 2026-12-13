'use strict';
const CLIENT_ID = '044ab4c46099410592766ae722613b2d';
const REDIRECT_URI = 'https://sakibulislamsazzad.github.io/qusicon/';
const SCOPES = 'user-read-currently-playing user-read-recently-played user-top-read';
const $ = id => document.getElementById(id);
const storage = sessionStorage;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let tokens = null, timer = null, active = false, currentId = null, progressMs = 0, durationMs = 0, observedAt = 0, collection = 'recent', generation = 0, motionOff = reduced.matches;
let retryDelay = 5000, refreshTask = null;
try { tokens = JSON.parse(storage.getItem('qusicon.tokens') || 'null'); } catch { storage.removeItem('qusicon.tokens'); }
function message(text) { $('message').textContent = text; }
function random() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join(''); }
function authUI(connected) { $('connect').hidden = connected; $('disconnect').hidden = !connected; }
function storeTokens(data) {
  if (!data.access_token || !data.expires_in) throw new Error('Spotify returned an incomplete authorization response. Please reconnect.');
  tokens = { access_token: data.access_token, refresh_token: data.refresh_token || tokens?.refresh_token, expires_at: Date.now() + data.expires_in * 1000 };
  storage.setItem('qusicon.tokens', JSON.stringify(tokens));
  authUI(true);
}
async function tokenRequest(params) {
  const response = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(20000) });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) { disconnect(); throw new Error('Spotify authorization expired or was rejected. Please reconnect.'); }
    throw new Error('Spotify authorization is temporarily unavailable. Please try again.');
  }
  return response.json();
}
async function refresh() {
  if (refreshTask) return refreshTask;
  refreshTask = (async () => {
    if (!tokens?.refresh_token) { disconnect(); throw new Error('Please connect Spotify again.'); }
    const epoch = generation;
    const data = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: CLIENT_ID });
    if (epoch !== generation) throw new Error('Connection closed.');
    storeTokens(data);
  })().finally(() => { refreshTask = null; });
  return refreshTask;
}
async function api(path, retried = false) {
  if (!tokens) throw new Error('Connect Spotify to load your listening data.');
  if (Date.now() >= tokens.expires_at - 60000) await refresh();
  const response = await fetch('https://api.spotify.com/v1/' + path, { headers: { Authorization: 'Bearer ' + tokens.access_token }, signal: AbortSignal.timeout(20000) });
  if (response.status === 401 && !retried) { await refresh(); return api(path, true); }
  if (response.status === 429) {
    retryDelay = Math.max(5000, (Number(response.headers.get('Retry-After')) || 30) * 1000);
    throw new Error('Spotify requested a pause. Retrying after ' + Math.ceil(retryDelay / 1000) + ' seconds.');
  }
  if (response.status === 403) throw new Error('Spotify denied access. Check your developer app account access and granted permissions, then reconnect.');
  if (!response.ok) throw new Error('Spotify request failed (' + response.status + '). Please try again.');
  if (response.status === 204) return null;
  return response.json();
}
async function connect() {
  $('connect').disabled = true;
  try {
    if (location.origin + location.pathname !== REDIRECT_URI) throw new Error('Connect Spotify from ' + REDIRECT_URI + ' after publishing the site.');
    const verifier = random(), state = random();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    storage.setItem('qusicon.auth', JSON.stringify({ verifier, state, created: Date.now() }));
    const query = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI, scope: SCOPES, state, code_challenge_method: 'S256', code_challenge: challenge });
    location.assign('https://accounts.spotify.com/authorize?' + query);
  } catch (error) { message(error.message); $('connect').disabled = false; }
}
function disconnect() {
  stopAudio();
  generation++; clearTimeout(timer); timer = null; tokens = null; active = false; currentId = null;
  storage.removeItem('qusicon.tokens'); storage.removeItem('qusicon.auth'); authUI(false);
  $('state').textContent = 'DISCONNECTED'; $('mode').textContent = 'AWAITING CONNECTION';
  $('title').textContent = 'Find your next frequency.'; $('artist').textContent = 'Your music lives here.';
  $('album').textContent = "Connect Spotify to see what you're listening to.";
  $('cover').hidden = true; $('cover').removeAttribute('src'); $('cover').alt = '';
  $('trackLink').href = 'https://open.spotify.com/'; progressMs = 0; durationMs = 0;
  $('cards').replaceChildren(empty('Connect Spotify to load your listening orbit.'));
  message('Disconnected. Listening data and authorization tokens were cleared from this page and session.');
}
function impact() {
  if (motionOff) return;
  const art = $('art'); art.classList.remove('impact'); void art.offsetWidth; art.classList.add('impact');
}
function safeSpotifyLink(url) {
  try { const parsed = new URL(url); return parsed.protocol === 'https:' && parsed.hostname === 'open.spotify.com' ? parsed.href : 'https://open.spotify.com/'; }
  catch { return 'https://open.spotify.com/'; }
}
function safeCover(url) {
  try { const parsed = new URL(url); return parsed.protocol === 'https:' && ['i.scdn.co', 'mosaic.scdn.co'].includes(parsed.hostname) ? parsed.href : ''; }
  catch { return ''; }
}
function showTrack(data) {
  const item = data?.item;
  if (!item || data.currently_playing_type !== 'track') {
    active = false; $('state').textContent = item ? 'NON-MUSIC PLAYBACK' : 'WAITING FOR MUSIC'; $('mode').textContent = 'CONNECTED';
    $('title').textContent = item ? 'Music signal on standby.' : 'Ready when you are.';
    $('artist').textContent = 'Open Spotify and play a song.'; $('album').textContent = '';
    $('cover').hidden = true; $('cover').removeAttribute('src'); $('trackLink').href = 'https://open.spotify.com/';
    currentId = null; progressMs = 0; durationMs = 0; return;
  }
  const changed = currentId !== (item.id || item.uri);
  currentId = item.id || item.uri; active = !!data.is_playing;
  progressMs = data.progress_ms || 0; durationMs = item.duration_ms || 0; observedAt = performance.now();
  $('title').textContent = item.name;
  $('artist').textContent = item.artists.map(artist => artist.name).join(', ');
  $('album').textContent = item.album.name;
  $('state').textContent = active ? 'PLAYING ON SPOTIFY' : 'PAUSED ON SPOTIFY'; $('mode').textContent = 'CONNECTED';
  const cover = safeCover(item.album.images?.[0]?.url);
  if (cover) { if ($('cover').getAttribute('src') !== cover) $('cover').src = cover; $('cover').hidden = false; $('cover').alt = item.album.name + ' album cover'; }
  else { $('cover').hidden = true; $('cover').removeAttribute('src'); }
  $('trackLink').href = safeSpotifyLink(item.external_urls?.spotify);
  if (changed) impact();
  return changed;
}
function empty(text) { const node = document.createElement('div'); node.className = 'empty'; node.textContent = text; return node; }
async function loadCollection() {
  if (!tokens) return;
  const selected = collection, epoch = generation;
  $('cards').replaceChildren(empty('Receiving your listening orbit…'));
  try {
    const data = await api(selected === 'recent' ? 'me/player/recently-played?limit=24' : 'me/top/tracks?limit=12&time_range=medium_term');
    if (selected !== collection || epoch !== generation) return;
    const seen = new Set();
    const items = (selected === 'recent' ? data.items.map(item => item.track) : data.items).filter(track => {
      if (!track || seen.has(track.id || track.uri)) return false;
      seen.add(track.id || track.uri); return true;
    }).slice(0,12);
    const cards = items.map(track => {
      const link = document.createElement('a'); link.className = 'card'; link.href = safeSpotifyLink(track.external_urls?.spotify); link.target = '_blank'; link.rel = 'noopener noreferrer';
      const cover = safeCover(track.album.images?.[0]?.url);
      if (cover) { const image = document.createElement('img'); image.src = cover; image.alt = track.album.name + ' album cover'; image.loading = 'lazy'; link.append(image); }
      const title = document.createElement('strong'); title.textContent = track.name;
      const artist = document.createElement('small'); artist.textContent = track.artists.map(artist => artist.name).join(', ');
      link.append(title,artist); return link;
    });
    $('cards').replaceChildren(...(cards.length ? cards : [empty('No listening data available yet. Play some music on Spotify and return here.')]));
  } catch (error) {
    if (selected === collection && epoch === generation) $('cards').replaceChildren(empty(error.message));
  }
}
let lastCollectionLoad = 0, pollSequence = 0;
async function poll() {
  clearTimeout(timer);
  if (!tokens || document.hidden) return;
  const epoch = generation, sequence = ++pollSequence;
  try {
    const data = await api('me/player/currently-playing');
    if (epoch !== generation || sequence !== pollSequence) return;
    const changed = showTrack(data);
    retryDelay = 5000;
    message(active ? '' : 'Connected to Spotify. Start or resume a song in the Spotify app.');
    if (changed && collection === 'recent' && Date.now() - lastCollectionLoad > 30000) { lastCollectionLoad = Date.now(); void loadCollection(); }
  } catch (error) { if (epoch !== generation || sequence !== pollSequence) return; active = false; $('state').textContent = 'SIGNAL INTERRUPTED'; message(error.message); }
  if (tokens && epoch === generation && sequence === pollSequence && !document.hidden) timer = setTimeout(poll, retryDelay);
}
function setCollection(value) {
  collection = value; $('recent').setAttribute('aria-pressed', String(value === 'recent')); $('top').setAttribute('aria-pressed', String(value === 'top'));
  void loadCollection();
}
$('connect').addEventListener('click', connect); $('disconnect').addEventListener('click', disconnect);
$('recent').addEventListener('click', () => setCollection('recent')); $('top').addEventListener('click', () => setCollection('top'));
$('cover').addEventListener('error', () => { $('cover').hidden = true; });
function updateMotion() { document.body.classList.toggle('motion-off', motionOff); $('motion').setAttribute('aria-pressed', String(motionOff)); $('motion').textContent = motionOff ? 'Motion reduced' : 'Reduce motion'; }
$('motion').addEventListener('click', () => { motionOff = !motionOff; updateMotion(); });
reduced.addEventListener('change', event => { motionOff = event.matches; updateMotion(); }); updateMotion();
let previewUntil = 0;
$('demo').addEventListener('click', () => { if (!motionOff) { impact(); previewUntil = performance.now() + 5000; message('Previewing decorative effects for 5 seconds. No Spotify audio is playing through this page.'); } else message('Motion is reduced. Turn it on to preview the decorative effects.'); });
document.addEventListener('visibilitychange', () => {
  clearTimeout(timer); if (!document.hidden && tokens) void poll();
});
const canvas = $('equalizer'), ctx = canvas.getContext('2d');
const background = $('rainbow'), bg = background.getContext('2d');
let audioContext = null, audioStream = null, analyser = null, spectrum = null, audioSource = null, audioEpoch = 0;
let bands = new Float32Array(80);
function stopAudio() {
  audioEpoch++;
  if (audioSource) audioSource.disconnect();
  audioStream?.getTracks().forEach(track => track.stop());
  if (audioContext) void audioContext.close().catch(() => {});
  audioContext = audioStream = analyser = spectrum = audioSource = null;
  $('audio').textContent = 'Use microphone';
  $('audio').setAttribute('aria-pressed', 'false');
  $('audioNote').textContent = '';
}
async function toggleAudio() {
  if (audioStream) { stopAudio(); return; }
  const epoch = ++audioEpoch;
  $('audio').disabled = true;
  $('audioNote').textContent = 'Allow microphone access to react to nearby music. Audio stays on your device.';
  let stream = null, context = null;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone input is unavailable in this browser.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
    if (epoch !== audioEpoch) { stream.getTracks().forEach(track => track.stop()); return; }
    context = new AudioContext();
    await context.resume();
    if (epoch !== audioEpoch) { stream.getTracks().forEach(track => track.stop()); await context.close(); return; }
    audioStream = stream; audioContext = context;
    analyser = context.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = .78;
    spectrum = new Uint8Array(analyser.frequencyBinCount);
    audioSource = context.createMediaStreamSource(stream); audioSource.connect(analyser);
    stream.getAudioTracks()[0].addEventListener('ended', stopAudio);
    $('audio').textContent = 'Stop microphone';
    $('audio').setAttribute('aria-pressed', 'true');
    $('audioNote').textContent = 'Reacting to microphone sound. With headphones, use speakers for the microphone to hear your music.';
  } catch (error) {
    stream?.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    if (epoch === audioEpoch) {
      stopAudio();
      $('audioNote').textContent = error.name === 'NotAllowedError' ? 'Microphone access was declined. The rainbow uses ambient animation.' : 'Could not start microphone input. The rainbow uses ambient animation.';
    }
  } finally { $('audio').disabled = false; }
}
$('audio').addEventListener('click', toggleAudio);
window.addEventListener('pagehide', stopAudio);
function spectrumLevel(column, count) {
  if (!spectrum || !audioContext) return 0;
  const low = 55, high = Math.min(14000, audioContext.sampleRate / 2);
  const start = Math.max(1, Math.floor(low * Math.pow(high / low, column / count) * analyser.fftSize / audioContext.sampleRate));
  const end = Math.min(spectrum.length, Math.max(start + 1, Math.ceil(low * Math.pow(high / low, (column + 1) / count) * analyser.fftSize / audioContext.sampleRate)));
  let sum = 0; for (let i = start; i < end; i++) sum += spectrum[i];
  return end > start ? Math.pow(sum / (end - start) / 255, 1.35) : 0;
}
function drawBackground(now, scale) {
  const width = window.innerWidth, height = window.innerHeight;
  if (background.width !== Math.round(width * scale) || background.height !== Math.round(height * scale)) {
    background.width = Math.round(width * scale); background.height = Math.round(height * scale);
  }
  bg.setTransform(scale,0,0,scale,0,0); bg.clearRect(0,0,width,height);
  const gap = width < 600 ? 14 : 17, columns = Math.ceil(width/gap), rows = Math.ceil(height/gap);
  if (bands.length !== columns) bands = new Float32Array(columns);
  if (analyser) analyser.getByteFrequencyData(spectrum);
  for (let x = 0; x < columns; x++) {
    const ambient = .15 + .35 * Math.abs(Math.sin(now/1400+x*.13) * Math.cos(now/2100-x*.19));
    const target = motionOff ? .24 : analyser ? spectrumLevel(x,columns) : ambient * (active || now < previewUntil ? 1.8 : .65);
    bands[x] += (target-bands[x]) * (target > bands[x] ? .65 : .18);
    const lit = Math.max(0, Math.floor(Math.min(1,bands[x])*rows));
    const hue = x/columns*300;
    for (let y = 0; y < rows; y++) {
      const on = y < lit;
      bg.fillStyle = on ? 'hsla('+hue+',95%,65%,.58)' : 'hsla('+hue+',65%,60%,.09)';
      bg.beginPath(); bg.arc(x*gap+gap/2,height-y*gap-gap/2,on?2.1:1.1,0,Math.PI*2); bg.fill();
    }
  }
}
function time(ms) { const seconds = Math.max(0,Math.floor(ms / 1000)); return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0'); }
let lastFrame = 0;
function draw(now) {
  requestAnimationFrame(draw);
  if (document.hidden || now - lastFrame < (motionOff ? 500 : 50)) return; lastFrame = now;
  const rect = canvas.getBoundingClientRect(), scale = Math.min(devicePixelRatio || 1,2);
  drawBackground(now, scale);
  if (canvas.width !== Math.round(rect.width * scale) || canvas.height !== Math.round(rect.height * scale)) { canvas.width = Math.round(rect.width * scale); canvas.height = Math.round(rect.height * scale); }
  ctx.setTransform(scale,0,0,scale,0,0); ctx.clearRect(0,0,rect.width,rect.height);
  const columns = Math.max(12,Math.floor(rect.width/9)), rows = 13, on = active || now < previewUntil;
  for (let x=0;x<columns;x++) {
    const wave = motionOff ? .3 : .15 + .7 * Math.abs(Math.sin(now/600+x*.37)*Math.cos(now/1100-x*.17));
    const height = on ? Math.floor(rows * wave) : 1;
    for(let y=0;y<rows;y++) { ctx.fillStyle = y < height ? '#ff414c' : '#ff414c18'; ctx.beginPath(); ctx.arc(4+x*rect.width/columns,rect.height-7-y*9,2,0,Math.PI*2); ctx.fill(); }
  }
  const elapsed = Math.min(durationMs,progressMs+(active ? now-observedAt : 0));
  $('elapsed').textContent = time(elapsed); $('duration').textContent = time(durationMs);
  const percent = durationMs ? elapsed/durationMs*100 : 0;
  $('progress').style.width = percent+'%'; document.querySelector('[role=progressbar]').setAttribute('aria-valuenow',String(Math.round(percent)));
}
requestAnimationFrame(draw);
async function init() {
  authUI(!!tokens);
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error')) {
    let pending = null;
    try { pending = JSON.parse(storage.getItem('qusicon.auth') || 'null'); } catch {}
    history.replaceState({},'',location.pathname);
    storage.removeItem('qusicon.auth');
    if (!pending || pending.state !== query.get('state') || Date.now()-pending.created > 600000) { message('Authorization could not be verified or has expired. Please connect again from this tab.'); return; }
    if (query.has('error')) { message('Spotify authorization was declined. You can connect again when ready.'); return; }
    message('Completing your Spotify connection…');
    try { storeTokens(await tokenRequest({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: REDIRECT_URI, client_id: CLIENT_ID, code_verifier: pending.verifier })); }
    catch(error) { message(error.message); return; }
  }
  if (tokens) { void loadCollection(); void poll(); }
}
init().catch(error => message(error.message));
