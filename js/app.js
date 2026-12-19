const BUFFER_TARGET_SECONDS = 60;
const YOUTUBE_URL_REGEX = /(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

const els = {
  form: document.getElementById('source-form'),
  urlInput: document.getElementById('url-input'),
  section: document.getElementById('player-section'),
  stage: document.getElementById('stage'),
  video: document.getElementById('video'),
  ytMount: document.getElementById('yt-mount'),
  spinner: document.getElementById('spinner'),
  feedbackLeft: document.getElementById('feedback-left'),
  feedbackRight: document.getElementById('feedback-right'),
  playBtn: document.getElementById('play-btn'),
  seekBar: document.getElementById('seek-bar'),
  bufferBar: document.getElementById('buffer-bar'),
  playedBar: document.getElementById('played-bar'),
  timeDisplay: document.getElementById('time-display'),
  ccBtn: document.getElementById('cc-btn'),
  audioSelect: document.getElementById('audio-track-select'),
  muteBtn: document.getElementById('mute-btn'),
  volume: document.getElementById('volume-slider'),
  fullscreenBtn: document.getElementById('fullscreen-btn'),
  bufferStatus: document.getElementById('buffer-status'),
  sourceStatus: document.getElementById('source-status'),
};

const state = {
  type: null,
  ytPlayer: null,
  ytReady: false,
  duration: 0,
  seeking: false,
  pollTimer: null,
  ccEnabled: false,
};

let ytApiPromise = null;
let controlsHideTimer = null;
let lastTapTime = 0;
let lastTapX = 0;
let singleTapTimer = null;

function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(tag);
    });
  }
  return ytApiPromise;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return (h > 0 ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

function setSpinner(visible) {
  els.spinner.classList.toggle('hidden', !visible);
}

function setSourceStatus(message, isError) {
  els.sourceStatus.textContent = message || '';
  els.sourceStatus.classList.toggle('error', Boolean(isError));
}

function updatePlayButton(playing) {
  els.playBtn.innerHTML = playing ? '&#10073;&#10073;' : '&#9654;';
  if (playing) scheduleControlsHide();
  else showControls();
}

function isPlaying() {
  if (state.type === 'youtube' && state.ytReady) {
    return state.ytPlayer.getPlayerState() === window.YT.PlayerState.PLAYING;
  }
  if (state.type === 'native') return !els.video.paused && !els.video.ended;
  return false;
}

function showControls() {
  els.stage.classList.remove('controls-hidden');
  scheduleControlsHide();
}

function scheduleControlsHide() {
  clearTimeout(controlsHideTimer);
  if (state.type && isPlaying()) {
    controlsHideTimer = setTimeout(() => els.stage.classList.add('controls-hidden'), 3000);
  }
}

function showSeekFeedback(direction) {
  const el = direction < 0 ? els.feedbackLeft : els.feedbackRight;
  el.textContent = direction < 0 ? '⏪ 10' : '10 ⏩';
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

function renderProgress(currentTime, duration, loadedSeconds) {
  state.duration = duration;
  const playedPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const loadedPct = duration > 0 ? Math.min(100, (loadedSeconds / duration) * 100) : 0;
  if (!state.seeking) {
    els.playedBar.style.width = playedPct + '%';
    els.timeDisplay.textContent = formatTime(currentTime) + ' / ' + formatTime(duration);
  }
  els.bufferBar.style.width = loadedPct + '%';
  const ahead = Math.max(0, loadedSeconds - currentTime);
  const low = ahead < BUFFER_TARGET_SECONDS;
  els.bufferStatus.textContent =
    'Buffer ahead: ' + Math.floor(ahead) + 's (target ' + BUFFER_TARGET_SECONDS + 's)' +
    (low ? ' — buffering' : '');
}

function resetControls() {
  els.playedBar.style.width = '0';
  els.bufferBar.style.width = '0';
  els.timeDisplay.textContent = '0:00 / 0:00';
  els.bufferStatus.textContent = '';
  updatePlayButton(false);
  state.ccEnabled = false;
  els.ccBtn.classList.remove('active');
}

function clearCurrent() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  if (state.ytPlayer) {
    try { state.ytPlayer.destroy(); } catch (e) {}
    state.ytPlayer = null;
  }
  state.ytReady = false;
  state.type = null;
  state.duration = 0;
  els.video.pause();
  els.video.removeAttribute('src');
  els.video.load();
  els.ytMount.innerHTML = '';
  resetControls();
}

async function loadSource(rawUrl) {
  const url = rawUrl.trim();
  if (!url) return;
  clearCurrent();
  els.section.classList.remove('hidden');
  setSpinner(true);
  setSourceStatus('');
  const match = url.match(YOUTUBE_URL_REGEX);
  if (match) {
    try {
      await loadYouTube(match[1]);
    } catch (e) {
      setSpinner(false);
      setSourceStatus(e.message, true);
    }
  } else {
    loadNative(url);
  }
}

function loadNative(url) {
  state.type = 'native';
  els.ytMount.classList.add('hidden');
  els.video.classList.remove('hidden');
  configureTrackButtons();
  els.video.src = url;
  els.video.preload = 'auto';
  els.video.load();
  setSourceStatus('Source: direct video file');
}

async function loadYouTube(videoId) {
  state.type = 'youtube';
  els.video.classList.add('hidden');
  els.ytMount.classList.remove('hidden');
  configureTrackButtons();
  setSourceStatus('Source: YouTube');
  await loadYouTubeApi();
  const mount = document.createElement('div');
  els.ytMount.appendChild(mount);
  state.ytPlayer = new window.YT.Player(mount, {
    videoId: videoId,
    playerVars: {
      controls: 0,
      disablekb: 0,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
    },
    events: {
      onReady: onYouTubeReady,
      onStateChange: onYouTubeStateChange,
      onError: () => {
        setSpinner(false);
        setSourceStatus('YouTube error: video unavailable or embed disallowed', true);
      },
    },
  });
}

function onYouTubeReady() {
  state.ytReady = true;
  state.duration = state.ytPlayer.getDuration() || 0;
  setSpinner(false);
  updatePlayButton(false);
}

function onYouTubeStateChange(event) {
  const YT = window.YT;
  if (event.data === YT.PlayerState.BUFFERING) {
    setSpinner(true);
  } else if (event.data === YT.PlayerState.PLAYING) {
    setSpinner(false);
    updatePlayButton(true);
    startPolling();
  } else if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) {
    setSpinner(false);
    updatePlayButton(false);
    stopPolling();
    if (event.data === YT.PlayerState.ENDED) pollYouTube();
  }
}

function startPolling() {
  stopPolling();
  state.pollTimer = setInterval(pollYouTube, 250);
}

function stopPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function pollYouTube() {
  if (!state.ytReady || !state.ytPlayer) return;
  const currentTime = state.ytPlayer.getCurrentTime() || 0;
  const duration = state.ytPlayer.getDuration() || 0;
  const fraction = state.ytPlayer.getVideoLoadedFraction() || 0;
  renderProgress(currentTime, duration, fraction * duration);
}

function togglePlay() {
  if (state.type === 'youtube' && state.ytReady) {
    if (state.ytPlayer.getPlayerState() === window.YT.PlayerState.PLAYING) {
      state.ytPlayer.pauseVideo();
    } else {
      state.ytPlayer.playVideo();
    }
  } else if (state.type === 'native') {
    if (els.video.paused) {
      els.video.play().catch(() => setSourceStatus('Playback failed: ' + (els.video.error ? els.video.error.message : 'unknown error'), true));
    } else {
      els.video.pause();
    }
  }
}

function getCurrentTime() {
  if (state.type === 'youtube' && state.ytReady) return state.ytPlayer.getCurrentTime() || 0;
  if (state.type === 'native') return els.video.currentTime;
  return 0;
}

function seekToTime(time) {
  if (state.type === 'youtube' && state.ytReady) {
    state.ytPlayer.seekTo(time, true);
  } else if (state.type === 'native') {
    els.video.currentTime = time;
  }
}

function seekBy(seconds) {
  if (!state.duration) return;
  seekToTime(Math.min(state.duration, Math.max(0, getCurrentTime() + seconds)));
}

function seekToRatio(ratio) {
  if (!state.duration) return;
  seekToTime(Math.max(0, Math.min(1, ratio)) * state.duration);
}

function ratioFromPointerEvent(event) {
  const rect = els.seekBar.getBoundingClientRect();
  return (event.clientX - rect.left) / rect.width;
}

function setupSeekBar() {
  els.seekBar.addEventListener('pointerdown', (event) => {
    if (!state.duration) return;
    state.seeking = true;
    els.seekBar.setPointerCapture(event.pointerId);
    const ratio = ratioFromPointerEvent(event);
    els.playedBar.style.width = Math.min(100, ratio * 100) + '%';
    els.timeDisplay.textContent = formatTime(ratio * state.duration) + ' / ' + formatTime(state.duration);
  });
  els.seekBar.addEventListener('pointermove', (event) => {
    if (!state.seeking) return;
    const ratio = ratioFromPointerEvent(event);
    els.playedBar.style.width = Math.min(100, ratio * 100) + '%';
    els.timeDisplay.textContent = formatTime(ratio * state.duration) + ' / ' + formatTime(state.duration);
  });
  els.seekBar.addEventListener('pointerup', (event) => {
    if (!state.seeking) return;
    state.seeking = false;
    seekToRatio(ratioFromPointerEvent(event));
  });
}

function configureTrackButtons() {
  els.audioSelect.innerHTML = '';
  const option = document.createElement('option');
  option.textContent = 'Default track';
  els.audioSelect.appendChild(option);
  if (state.type === 'youtube') {
    els.ccBtn.disabled = true;
    els.ccBtn.title = 'YouTube embeds do not expose caption tracks via the API — focus the player and press C for CC';
    els.audioSelect.disabled = true;
    els.audioSelect.title = 'YouTube API does not expose alternative audio tracks';
  } else {
    els.ccBtn.disabled = true;
    els.ccBtn.title = 'Closed captions (C)';
    els.audioSelect.disabled = true;
    els.audioSelect.title = 'Sound track';
  }
}

function setupNativeTextTracks() {
  const tracks = els.video.textTracks;
  for (let i = 0; i < tracks.length; i++) {
    tracks[i].mode = 'hidden';
  }
  state.ccEnabled = false;
  els.ccBtn.classList.remove('active');
  els.ccBtn.disabled = tracks.length === 0;
  els.ccBtn.title = tracks.length === 0
    ? 'No captions available for this source'
    : 'Closed captions (C) — currently off';
}

function toggleCc() {
  if (state.type !== 'native') return;
  const tracks = els.video.textTracks;
  if (tracks.length === 0) return;
  state.ccEnabled = !state.ccEnabled;
  for (let i = 0; i < tracks.length; i++) {
    tracks[i].mode = state.ccEnabled && i === 0 ? 'showing' : 'hidden';
  }
  els.ccBtn.classList.toggle('active', state.ccEnabled);
  els.ccBtn.title = 'Closed captions (C) — currently ' + (state.ccEnabled ? 'on' : 'off');
}

function setupNativeAudioTracks() {
  const tracks = els.video.audioTracks;
  els.audioSelect.innerHTML = '';
  if (tracks && tracks.length > 0) {
    for (let i = 0; i < tracks.length; i++) {
      const option = document.createElement('option');
      option.value = String(i);
      option.textContent = tracks[i].label || 'Track ' + (i + 1);
      els.audioSelect.appendChild(option);
      if (tracks[i].enabled) option.selected = true;
    }
    els.audioSelect.disabled = false;
  } else {
    const option = document.createElement('option');
    option.textContent = 'Default track';
    els.audioSelect.appendChild(option);
    els.audioSelect.disabled = true;
    els.audioSelect.title = 'This source exposes no alternative audio tracks';
  }
}

function setVolume(value) {
  if (state.type === 'youtube' && state.ytReady) {
    state.ytPlayer.setVolume(value);
    if (value === 0) state.ytPlayer.mute();
    else state.ytPlayer.unMute();
  } else if (state.type === 'native') {
    els.video.volume = value / 100;
    els.video.muted = value === 0;
  }
}

function toggleMute() {
  if (state.type === 'youtube' && state.ytReady) {
    if (state.ytPlayer.isMuted()) {
      state.ytPlayer.unMute();
      els.volume.value = String(state.ytPlayer.getVolume());
    } else {
      state.ytPlayer.mute();
    }
  } else if (state.type === 'native') {
    els.video.muted = !els.video.muted;
  }
  syncVolumeUi();
}

function syncVolumeUi() {
  let volume = 100;
  let muted = false;
  if (state.type === 'youtube' && state.ytReady) {
    volume = state.ytPlayer.getVolume();
    muted = state.ytPlayer.isMuted();
  } else if (state.type === 'native') {
    volume = Math.round(els.video.volume * 100);
    muted = els.video.muted;
  }
  els.volume.value = String(muted ? 0 : volume);
  els.muteBtn.innerHTML = muted || volume === 0 ? '&#128263;' : '&#128266;';
  els.muteBtn.style.opacity = muted || volume === 0 ? '0.5' : '1';
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else if (els.section.requestFullscreen) {
    els.section.requestFullscreen();
  }
}

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  loadSource(els.urlInput.value);
});

els.playBtn.addEventListener('click', togglePlay);
els.ccBtn.addEventListener('click', toggleCc);
els.muteBtn.addEventListener('click', toggleMute);
els.fullscreenBtn.addEventListener('click', toggleFullscreen);
els.volume.addEventListener('input', () => setVolume(Number(els.volume.value)));

els.audioSelect.addEventListener('change', () => {
  if (state.type !== 'native' || !els.video.audioTracks) return;
  const selected = Number(els.audioSelect.value);
  const tracks = els.video.audioTracks;
  for (let i = 0; i < tracks.length; i++) {
    tracks[i].enabled = i === selected;
  }
});

els.video.addEventListener('loadedmetadata', () => {
  state.duration = els.video.duration;
  setupNativeTextTracks();
  setupNativeAudioTracks();
  setSpinner(false);
});
function updateNativeProgress() {
  if (state.type !== 'native') return;
  let loadedSeconds = 0;
  const buffered = els.video.buffered;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= els.video.currentTime && buffered.end(i) >= els.video.currentTime) {
      loadedSeconds = buffered.end(i);
      break;
    }
    if (buffered.start(i) > els.video.currentTime) break;
    loadedSeconds = buffered.end(i);
  }
  renderProgress(els.video.currentTime, els.video.duration || 0, loadedSeconds);
}
els.video.addEventListener('timeupdate', updateNativeProgress);
els.video.addEventListener('progress', updateNativeProgress);
els.video.addEventListener('play', () => updatePlayButton(true));
els.video.addEventListener('pause', () => updatePlayButton(false));
els.video.addEventListener('waiting', () => setSpinner(true));
els.video.addEventListener('playing', () => setSpinner(false));
els.video.addEventListener('canplay', () => setSpinner(false));
els.video.addEventListener('volumechange', syncVolumeUi);
els.video.addEventListener('error', () => {
  if (state.type !== 'native') return;
  setSpinner(false);
  setSourceStatus('Failed to load video source', true);
});
if (els.video.textTracks && els.video.textTracks.addEventListener) {
  els.video.textTracks.addEventListener('addtrack', setupNativeTextTracks);
}

document.addEventListener('keydown', (event) => {
  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || !state.type) return;
  if (event.code === 'Space' || event.key === 'k') {
    event.preventDefault();
    togglePlay();
  } else if (event.key === 'm') {
    toggleMute();
  } else if (event.key === 'f') {
    toggleFullscreen();
  } else if (event.key === 'c') {
    toggleCc();
  } else if (event.key === 'ArrowLeft') {
    seekBy(-10);
    showSeekFeedback(-1);
  } else if (event.key === 'ArrowRight') {
    seekBy(10);
    showSeekFeedback(1);
  }
});

function setupStageInteractions() {
  els.stage.addEventListener('pointermove', showControls);
  els.stage.addEventListener('pointerup', (event) => {
    if (!state.type || event.target.closest('.controls')) return;
    showControls();
    const now = Date.now();
    const isDouble = now - lastTapTime < 300 && Math.abs(event.clientX - lastTapX) < 40;
    if (isDouble) {
      clearTimeout(singleTapTimer);
      singleTapTimer = null;
      lastTapTime = 0;
      const rect = els.stage.getBoundingClientRect();
      const direction = event.clientX - rect.left < rect.width / 2 ? -1 : 1;
      seekBy(10 * direction);
      showSeekFeedback(direction);
    } else {
      lastTapTime = now;
      lastTapX = event.clientX;
      singleTapTimer = setTimeout(() => {
        singleTapTimer = null;
        togglePlay();
      }, 300);
    }
  });
}

setupSeekBar();
setupStageInteractions();
