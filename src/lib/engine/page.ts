/**
 * In-app compatibility engine for files Apple's player can't open (MKV & friends).
 *
 * Runs inside a WebView: Mediabunny reads the file over HTTP range requests, rewraps the
 * video (no re-encoding) into fragmented MP4 and feeds it to the system decoder through
 * (Managed)MediaSource. Audio the system can't decode (DTS, TrueHD, …) is converted to AAC with
 * Mediabunny's WASM add-ons, which are only downloaded when a file needs them.
 *
 * Messages to React Native (JSON): ready, time {t,d}, buffering, ended, fullscreen {on},
 * unsupported {reason, codec}, error {message}.
 */
import { MEDIABUNNY_SOURCE, MEDIABUNNY_VERSION } from './mediabunny.generated';

const PLAYER_JS = String.raw`
(function () {
  var CFG = window.__CFG || {};
  var MB = window.Mediabunny;
  var MS = window.ManagedMediaSource || window.MediaSource;
  var video = document.getElementById('v');
  var CDN = 'https://cdn.jsdelivr.net/npm/@mediabunny/';
  var VER = '${MEDIABUNNY_VERSION}';

  function post(m) { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function aborted() { var e = new Error('aborted'); e.name = 'AbortError'; return e; }
  function isAbort(e) { return e && (e.name === 'AbortError' || /abort|cancel/i.test(String(e.message || e))); }
  function fail(e) { if (!isAbort(e)) post({ type: 'error', message: String((e && e.message) || e) }); }

  window.addEventListener('error', function (e) { fail(e.error || e.message); });
  window.addEventListener('unhandledrejection', function (e) { fail(e.reason); });

  if (!MB) return post({ type: 'unsupported', reason: 'engine' });
  if (!MS) return post({ type: 'unsupported', reason: 'mse' });

  // ------------------------------------------------------------ optional codec add-ons
  var ADDONS = {
    dts: ['dts', 'MediabunnyDts', 'registerDtsDecoder'],
    ac3: ['ac3', 'MediabunnyAc3', 'registerAc3Decoder'],
    eac3: ['ac3', 'MediabunnyAc3', 'registerAc3Decoder'],
    truehd: ['truehd', 'MediabunnyTrueHd', 'registerTrueHdDecoder'],
    aac: ['aac-encoder', 'MediabunnyAacEncoder', 'registerAacEncoder'],
  };
  var loaded = {};
  function addon(key) {
    var a = ADDONS[key];
    if (!a) return Promise.resolve(false);
    if (loaded[a[0]]) return loaded[a[0]];
    loaded[a[0]] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = CDN + a[0] + '@' + VER + '/dist/bundles/mediabunny-' + a[0] + '.min.js';
      s.onload = function () {
        try { window[a[1]][a[2]](); resolve(true); } catch (e) { reject(e); }
      };
      s.onerror = function () { reject(new Error('Could not load the ' + a[0] + ' decoder')); };
      document.head.appendChild(s);
    });
    return loaded[a[0]];
  }

  // ------------------------------------------------------------ state
  var input = null, vTrack = null, aTrack = null, audioOpts = null, duration = 0, mimeType = '';
  var ms = null, sb = null, session = 0, conversion = null, internalSeek = false;
  var readySent = false, lastTimePost = 0, seekTimer = null;

  function bufferedAhead() {
    var t = video.currentTime, b = video.buffered;
    for (var i = 0; i < b.length; i++) if (t >= b.start(i) - 0.3 && t <= b.end(i)) return b.end(i) - t;
    return 0;
  }
  function inBuffered(t) {
    var b = video.buffered;
    for (var i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i) - 0.5) return true;
    return false;
  }
  function sbIdle() {
    if (!sb || !sb.updating) return Promise.resolve();
    return new Promise(function (r) { sb.addEventListener('updateend', r, { once: true }); });
  }
  function sbRun(fn) {
    return sbIdle().then(function () {
      return new Promise(function (resolve, reject) {
        function done() { cleanup(); resolve(); }
        function err() { cleanup(); reject(new Error('SourceBuffer error')); }
        function cleanup() { sb.removeEventListener('updateend', done); sb.removeEventListener('error', err); }
        sb.addEventListener('updateend', done);
        sb.addEventListener('error', err);
        try { fn(); } catch (e) { cleanup(); reject(e); }
      });
    });
  }
  function evictBehind(force) {
    var b = video.buffered;
    if (!sb || !b.length) return Promise.resolve();
    var keepFrom = video.currentTime - (force ? 10 : 30);
    if (b.start(0) < keepFrom - (force ? 0 : 30)) return sbRun(function () { sb.remove(0, keepFrom); });
    return Promise.resolve();
  }
  function append(data) {
    return sbRun(function () { sb.appendBuffer(data); }).catch(function (e) {
      if (e && e.name === 'QuotaExceededError') return evictBehind(true).then(function () { return sleep(500); }).then(function () { return append(data); });
      throw e;
    });
  }
  async function waitRoom(id) {
    for (;;) {
      if (id !== session) throw aborted();
      var ahead = bufferedAhead();
      var streaming = ms && 'streaming' in ms ? ms.streaming : true;
      if (ahead < 20 || (streaming && ahead < 75)) break;
      await sleep(300);
    }
    await evictBehind(false);
  }

  // ------------------------------------------------------------ probing
  async function probe() {
    input = new MB.Input({
      source: new MB.UrlSource(CFG.url, { requestInit: { headers: CFG.headers || {} } }),
      formats: MB.ALL_FORMATS,
    });
    vTrack = await input.getPrimaryVideoTrack();
    aTrack = await input.getPrimaryAudioTrack();
    if (!vTrack) { post({ type: 'unsupported', reason: 'no-video' }); return false; }
    var vstr = await vTrack.getCodecParameterString();
    if (!vstr || !MS.isTypeSupported('video/mp4; codecs="' + vstr + '"')) {
      post({ type: 'unsupported', reason: 'video-codec', codec: vTrack.codec });
      return false;
    }
    audioOpts = null;
    if (aTrack) {
      var astr = await aTrack.getCodecParameterString();
      if (astr && MS.isTypeSupported('audio/mp4; codecs="' + astr + '"')) {
        audioOpts = {};
      } else {
        try {
          await addon(aTrack.codec);
          if (!(await MB.canEncodeAudio('aac'))) await addon('aac');
          audioOpts = { codec: 'aac', bitrate: 192000, numberOfChannels: 2 };
        } catch (e) {
          audioOpts = null; // play the picture without sound rather than nothing
          post({ type: 'warning', message: 'audio: ' + String(e && e.message) });
        }
      }
    }
    duration = await input.computeDuration();
    // Known up front, so the SourceBuffer can be created on the first write without waiting on the
    // muxer (asking it then would deadlock: it needs that write to finish first).
    var codecs = [vstr];
    if (audioOpts) codecs.push(audioOpts.codec === 'aac' ? 'mp4a.40.2' : await aTrack.getCodecParameterString());
    mimeType = 'video/mp4; codecs="' + codecs.join(', ') + '"';
    return true;
  }

  // ------------------------------------------------------------ conversion (re)start
  async function start(at) {
    var id = ++session;
    if (conversion) { var old = conversion; conversion = null; old.cancel().catch(function () {}); }
    if (sb) {
      await sbIdle();
      try { if (ms.readyState === 'open') sb.abort(); } catch (e) {}
      if (video.buffered.length) await sbRun(function () { sb.remove(0, ms.duration > 0 && isFinite(ms.duration) ? ms.duration : 1e9); }).catch(function () {});
    }
    if (id !== session) return;
    var offsetSet = false;
    var output = new MB.Output({
      format: new MB.Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1 }),
      target: new MB.StreamTarget(new WritableStream({
        write: async function (chunk) {
          if (id !== session) throw aborted();
          if (!sb) {
            sb = ms.addSourceBuffer(mimeType);
            sb.mode = 'segments';
          }
          if (!offsetSet) {
            await sbIdle();
            sb.timestampOffset = at > 0.5 ? at : 0;
            offsetSet = true;
          }
          await waitRoom(id);
          await append(chunk.data);
        },
      })),
    });
    var conv = await MB.Conversion.init({
      input: input,
      output: output,
      showWarnings: false,
      video: function (t) { return t === vTrack ? {} : { discard: true }; },
      audio: function (t) { return audioOpts && t === aTrack ? audioOpts : { discard: true }; },
      trim: at > 0.5 ? { start: at } : undefined,
    });
    if (id !== session) { conv.cancel().catch(function () {}); return; }
    if (!conv.isValid) {
      post({ type: 'unsupported', reason: 'convert', codec: JSON.stringify(conv.discardedTracks.map(function (d) { return d.reason; })) });
      return;
    }
    conversion = conv;
    conv.execute().then(async function () {
      if (id !== session) return;
      await sbIdle();
      try { if (ms.readyState === 'open') ms.endOfStream(); } catch (e) {}
    }).catch(function (e) { if (id === session) fail(e); });
  }

  // ------------------------------------------------------------ video element wiring
  video.disableRemotePlayback = true; // required by ManagedMediaSource
  video.addEventListener('playing', function () {
    if (!readySent) { readySent = true; post({ type: 'ready', d: duration }); }
  });
  video.addEventListener('waiting', function () { post({ type: 'buffering' }); });
  video.addEventListener('ended', function () { post({ type: 'ended' }); });
  video.addEventListener('timeupdate', function () {
    var now = Date.now();
    if (now - lastTimePost > 5000) { lastTimePost = now; post({ type: 'time', t: video.currentTime, d: duration }); }
  });
  video.addEventListener('pause', function () { post({ type: 'time', t: video.currentTime, d: duration }); });
  video.addEventListener('error', function () { fail(new Error((video.error && video.error.message) || 'Playback error')); });
  video.addEventListener('webkitbeginfullscreen', function () { post({ type: 'fullscreen', on: true }); });
  video.addEventListener('webkitendfullscreen', function () { post({ type: 'fullscreen', on: false }); });
  video.addEventListener('seeking', function () {
    if (internalSeek) { internalSeek = false; return; }
    var t = video.currentTime;
    if (inBuffered(t)) return;
    clearTimeout(seekTimer);
    seekTimer = setTimeout(function () { start(t).catch(fail); }, 200);
  });

  // ------------------------------------------------------------ go
  (async function () {
    try {
      if (!(await probe())) return;
      ms = new MS();
      video.src = URL.createObjectURL(ms);
      await new Promise(function (r) { ms.addEventListener('sourceopen', r, { once: true }); });
      if (duration > 0) ms.duration = duration;
      var at = CFG.start > 5 && CFG.start < duration - 30 ? CFG.start : 0;
      await start(at);
      if (at) { internalSeek = true; video.currentTime = at; }
      video.play().catch(function () {});
    } catch (e) { fail(e); }
  })();

  window.__kanal = {
    play: function () { video.play(); },
    pause: function () { video.pause(); },
  };
})();
`;

/** Full HTML page for the engine WebView. */
export function engineHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;background:#000;object-fit:contain}</style>
</head><body><video id="v" playsinline webkit-playsinline controls autoplay preload="auto"></video>
<script>${MEDIABUNNY_SOURCE}</script>
<script>${PLAYER_JS}</script>
</body></html>`;
}
