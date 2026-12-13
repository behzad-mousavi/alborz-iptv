const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { spawn } = require('child_process');

let PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
];

const CACHE_ROOT = process.env.CACHE_DIR || path.join(__dirname, '.cache');
const USER_DATA_ROOT = process.env.USER_DATA_DIR || (process.env.CACHE_DIR ? path.dirname(process.env.CACHE_DIR) : path.join(__dirname, '.cache'));
const ACCOUNTS_FILE = path.join(USER_DATA_ROOT, 'accounts.json');

const SERIES_CACHE_DIR = path.join(CACHE_ROOT, 'series');
if (!fs.existsSync(SERIES_CACHE_DIR)) {
  try { fs.mkdirSync(SERIES_CACHE_DIR, { recursive: true }); } catch (e) {}
}

const MOVIES_CACHE_DIR = path.join(CACHE_ROOT, 'movies');
if (!fs.existsSync(MOVIES_CACHE_DIR)) {
  try { fs.mkdirSync(MOVIES_CACHE_DIR, { recursive: true }); } catch (e) {}
}

const API_CACHE_DIR = path.join(CACHE_ROOT, 'api');
if (!fs.existsSync(API_CACHE_DIR)) {
  try { fs.mkdirSync(API_CACHE_DIR, { recursive: true }); } catch (e) {}
}

let seriesDurationsMap = null;

function getSeriesDurationsMap() {
  if (seriesDurationsMap) return seriesDurationsMap;
  const result = {};
  try {
    if (fs.existsSync(SERIES_CACHE_DIR)) {
      const files = fs.readdirSync(SERIES_CACHE_DIR).filter(f => f.endsWith('.json'));
      for (const f of files) {
        try {
          const content = fs.readFileSync(path.join(SERIES_CACHE_DIR, f), 'utf8');
          const d = JSON.parse(content);
          const eps = d.episodes || {};
          let totalSecs = 0;
          let count = 0;
          for (const s in eps) {
            const list = Array.isArray(eps[s]) ? eps[s] : [];
            for (const ep of list) {
              const dur = ep.info?.duration_secs || ep.duration_secs;
              if (dur > 0) {
                totalSecs += parseInt(dur, 10);
                count++;
              }
            }
          }
          if (totalSecs > 0) {
            const h = Math.floor(totalSecs / 3600);
            const m = Math.floor((totalSecs % 3600) / 60);
            const formatted = h > 0 ? (h + 'h ' + (m > 0 ? m + 'm' : '')).trim() : m + 'm';
            const avgMin = count > 0 ? Math.round(totalSecs / count / 60) : 0;
            const sId = f.replace('.json', '');
            result[sId] = { total: formatted, avgMin };
          }
        } catch (e) {}
      }
    }
  } catch (err) {}
  seriesDurationsMap = result;
  return seriesDurationsMap;
}

function updateSeriesDurationInMap(sId, data) {
  try {
    const eps = data.episodes || {};
    let totalSecs = 0;
    let count = 0;
    for (const s in eps) {
      const list = Array.isArray(eps[s]) ? eps[s] : [];
      for (const ep of list) {
        const dur = ep.info?.duration_secs || ep.duration_secs;
        if (dur > 0) {
          totalSecs += parseInt(dur, 10);
          count++;
        }
      }
    }
    if (totalSecs > 0) {
      const h = Math.floor(totalSecs / 3600);
      const m = Math.floor((totalSecs % 3600) / 60);
      const formatted = h > 0 ? (h + 'h ' + (m > 0 ? m + 'm' : '')).trim() : m + 'm';
      const avgMin = count > 0 ? Math.round(totalSecs / count / 60) : 0;
      if (!seriesDurationsMap) seriesDurationsMap = {};
      seriesDurationsMap[sId] = { total: formatted, avgMin };
    }
  } catch (e) {}
}

function getApiCachePath(targetUrl) {
  if (!targetUrl || !targetUrl.includes('action=')) return null;
  try {
    const parsed = new URL(targetUrl);
    const action = parsed.searchParams.get('action');
    if (!action) return null;
    const seriesId = parsed.searchParams.get('series_id');
    const vodId = parsed.searchParams.get('vod_id');
    const user = parsed.searchParams.get('username') || 'user';
    if (action === 'get_series_info' && seriesId) {
      return path.join(SERIES_CACHE_DIR, `${seriesId}.json`);
    }
    if (action === 'get_vod_info' && vodId) {
      return path.join(MOVIES_CACHE_DIR, `${vodId}.json`);
    }
    const id = seriesId || vodId || '';
    const safeKey = `${user}_${action}${id ? '_' + id : ''}.json`;
    return path.join(API_CACHE_DIR, safeKey);
  } catch (e) {
    return null;
  }
}

function isCacheValid(filePath, maxAgeMs = 12 * 60 * 60 * 1000) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (stat.size < 10) return false;
    // Series and movie details rarely change; retain them for 30 days
    if (filePath.includes('/series/') || filePath.includes('/movies/')) {
      return (Date.now() - stat.mtimeMs) < (30 * 24 * 60 * 60 * 1000);
    }
    return (Date.now() - stat.mtimeMs) < maxAgeMs;
  } catch (e) {
    return false;
  }
}

let providerRateLimitedUntil = 0;

function forwardHttpRequest(targetUrl, clientRes, redirectCount = 0, clientReq = null) {
  if (redirectCount > 5) {
    if (!clientRes.headersSent) {
      clientRes.writeHead(508, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      clientRes.end(JSON.stringify({ error: 'Too many redirects' }));
    }
    return;
  }

  const isPlayerApi = targetUrl && targetUrl.includes('player_api.php');
  const cachePath = getApiCachePath(targetUrl);

  // If provider recently rate-limited us, protect connection and serve cache or back off
  if (Date.now() < providerRateLimitedUntil && isPlayerApi) {
    if (cachePath && fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10) {
      if (!clientRes.headersSent) {
        clientRes.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'X-Cache': 'STALE-HIT'
        });
        fs.createReadStream(cachePath).pipe(clientRes);
      }
      return;
    }

    const remainingSecs = Math.ceil((providerRateLimitedUntil - Date.now()) / 1000);
    if (!clientRes.headersSent) {
      clientRes.writeHead(429, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Retry-After': remainingSecs
      });
      clientRes.end(JSON.stringify({
        error: `Provider rate-limit cooldown active (${remainingSecs}s remaining). Please wait a moment and retry.`,
        rateLimited: true,
        retryAfter: remainingSecs
      }));
    }
    return;
  }

  try {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;

    const reqHeaders = {
      'User-Agent': 'IPTVSmartersPro/3.1.5.1 (Linux; Android 10; TV) AppleWebKit/537.36',
      'Accept': '*/*'
    };
    if (clientReq && clientReq.headers && clientReq.headers.range) {
      reqHeaders['range'] = clientReq.headers.range;
    }

    const options = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: clientReq ? clientReq.method : 'GET',
      headers: reqHeaders
    };

    const req = client.request(options, (remoteRes) => {
      const statusCode = remoteRes.statusCode || 200;

      if (statusCode >= 300 && statusCode < 400 && remoteRes.headers.location) {
        const redirectUrl = new URL(remoteRes.headers.location, targetUrl).href;
        remoteRes.resume();
        return forwardHttpRequest(redirectUrl, clientRes, redirectCount + 1, clientReq);
      }

      // If this is an API call, buffer response to ensure we NEVER send empty 0-byte or HTML bodies to JSON clients
      if (isPlayerApi) {
        const chunks = [];
        remoteRes.on('data', chunk => chunks.push(chunk));
        remoteRes.on('end', () => {
          const body = Buffer.concat(chunks);
          const bodyStr = body.toString('utf8').trim();

          // Check if provider returned 404/503/429 or empty body or HTML error
          if (statusCode === 404 || statusCode === 503 || statusCode === 429 || body.length === 0 || bodyStr.startsWith('<')) {
            providerRateLimitedUntil = Date.now() + 60000;

            // Fall back to stale cache if available
            if (cachePath && fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10) {
              if (!clientRes.headersSent) {
                clientRes.writeHead(200, {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
                  'X-Cache': 'STALE-FALLBACK'
                });
                fs.createReadStream(cachePath).pipe(clientRes);
              }
              return;
            }

            if (!clientRes.headersSent) {
              clientRes.writeHead(statusCode >= 400 ? statusCode : 503, {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
              });
              clientRes.end(JSON.stringify({
                error: `Provider temporarily unavailable or rate-limited (HTTP ${statusCode}). Cooldown active for 60s.`,
                rateLimited: true,
                statusCode: statusCode >= 400 ? statusCode : 503
              }));
            }
            return;
          }

          // Valid JSON response: cache on disk
          if (cachePath && statusCode === 200 && (bodyStr.startsWith('{') || bodyStr.startsWith('['))) {
            try {
              fs.writeFileSync(cachePath, body);
              if (cachePath.includes(path.sep + 'series' + path.sep)) {
                const sId = path.basename(cachePath, '.json');
                try {
                  const parsedJson = JSON.parse(bodyStr);
                  updateSeriesDurationInMap(sId, parsedJson);
                } catch (e) {}
              }
            } catch (err) {}
          }

          if (!clientRes.headersSent) {
            clientRes.writeHead(statusCode, {
              'Content-Type': 'application/json; charset=UTF-8',
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
              'Access-Control-Allow-Headers': '*',
              'Cache-Control': 'no-cache, no-store, must-revalidate'
            });
            clientRes.end(body);
          }
        });
        return;
      }

      // Non-API streaming / media passthrough
      req.setTimeout(0);

      const safeHeaders = { ...remoteRes.headers };
      HOP_BY_HOP_HEADERS.forEach(h => delete safeHeaders[h]);

      safeHeaders['access-control-allow-origin'] = '*';
      safeHeaders['access-control-allow-methods'] = 'GET, POST, OPTIONS';
      safeHeaders['access-control-allow-headers'] = '*';
      safeHeaders['cache-control'] = 'no-cache, no-store, must-revalidate';

      clientRes.writeHead(statusCode, safeHeaders);
      if (clientRes.socket) clientRes.socket.setNoDelay(true);

      remoteRes.pipe(clientRes);
    });

    clientRes.on('close', () => {
      req.destroy();
    });

    req.on('error', (err) => {
      console.error('[API Proxy Error]:', err.message);
      if (isPlayerApi && cachePath && fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10) {
        if (!clientRes.headersSent) {
          clientRes.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'X-Cache': 'STALE-ERROR-FALLBACK'
          });
          fs.createReadStream(cachePath).pipe(clientRes);
        }
        return;
      }
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        clientRes.end(JSON.stringify({ error: 'Proxy error: ' + err.message }));
      }
    });

    // 90 second timeout for large channel/movie lists
    req.setTimeout(90000, () => req.destroy(new Error('Timed out')));
    req.end();
  } catch (err) {
    if (!clientRes.headersSent) {
      clientRes.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      clientRes.end(JSON.stringify({ error: 'Invalid URL: ' + err.message }));
    }
  }
}

const HLS_DIR = path.join('/tmp', 'iptv_hls');
if (!fs.existsSync(HLS_DIR)) fs.mkdirSync(HLS_DIR, { recursive: true });

let activeHls = {
  url: null,
  process: null,
  timer: null,
  audioDelayMs: 0
};

function stopHls() {
  if (activeHls.process) {
    console.log('[HLS Engine] Stopping ffmpeg process');
    try { activeHls.process.kill('SIGKILL'); } catch (e) {}
    activeHls.process = null;
  }
  activeHls.url = null;
  if (activeHls.timer) {
    clearTimeout(activeHls.timer);
    activeHls.timer = null;
  }
}

function resetHlsInactivityTimer() {
  if (activeHls.timer) clearTimeout(activeHls.timer);
  activeHls.timer = setTimeout(() => {
    console.log('[HLS Engine] Inactivity timeout (20s), stopping stream.');
    stopHls();
  }, 20000);
}

function startHls(targetUrl, audioDelayMs, callback) {
  if (activeHls.url === targetUrl && activeHls.process && activeHls.audioDelayMs === audioDelayMs) {
    resetHlsInactivityTimer();
    const manifestPath = path.join(HLS_DIR, 'stream.m3u8');
    if (fs.existsSync(manifestPath)) {
      return callback(null, manifestPath);
    }
  }

  stopHls();

  try {
    fs.readdirSync(HLS_DIR).forEach(f => fs.unlinkSync(path.join(HLS_DIR, f)));
  } catch (e) {}

  activeHls.url = targetUrl;
  activeHls.audioDelayMs = audioDelayMs;
  console.log(`[HLS Engine] Starting HLS stream for: ${targetUrl} (audio delay: ${audioDelayMs}ms)`);

  const manifestPath = path.join(HLS_DIR, 'stream.m3u8');

  // Positive delay pushes audio later (fixes audio running AHEAD of video);
  // negative pulls audio earlier (fixes audio lagging BEHIND video).
  let audioFilters = 'aresample=async=1000:first_pts=0';
  if (audioDelayMs) {
    audioFilters += `,asetpts=PTS+${audioDelayMs}/1000/TB`;
  }

  activeHls.process = spawn('ffmpeg', [
    '-hide_banner',
    '-loglevel', 'error',
    '-err_detect', 'ignore_err',
    '-i', targetUrl,
    // Video: re-encoded (not copied). The SD international sources carry corrupt /
    // duplicate video packets — copy mode passes them to the browser decoder, which
    // shows as pixel-block glitching. Decoding repairs/conceals the corruption and
    // re-encoding emits clean timestamps. setpts=N/(FRAME_RATE*TB) rebuilds video
    // PTS from the frame count, discarding the broken source timestamps entirely
    // (some channels carry a ~60s A/V PTS offset). Audio: aresample=async with
    // first_pts=0 restarts the audio clock at 0, locking it to the rebuilt video.
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-tune', 'zerolatency',
    '-b:v', '2000k',
    '-maxrate', '2600k',
    '-bufsize', '5200k',
    '-g', '50',
    '-pix_fmt', 'yuv420p',
    '-vf', 'setpts=N/(FRAME_RATE*TB)',
    '-c:a', 'aac',
    '-af', audioFilters,
    '-f', 'hls',
    '-hls_time', '2',
    '-hls_list_size', '6',
    '-hls_flags', 'delete_segments+temp_file+independent_segments',
    manifestPath
  ]);

  activeHls.process.stderr.resume();

  activeHls.process.on('close', (code) => {
    console.log('[HLS Engine] FFmpeg exited with code', code);
    if (activeHls.url === targetUrl) {
      activeHls.process = null;
      activeHls.url = null;
    }
  });

  resetHlsInactivityTimer();

  let checks = 0;
  const interval = setInterval(() => {
    checks++;
    if (fs.existsSync(manifestPath)) {
      const content = fs.readFileSync(manifestPath, 'utf8');
      if (content.includes('.ts')) {
        clearInterval(interval);
        return callback(null, manifestPath);
      }
    }
    if (checks > 50) {
      clearInterval(interval);
      callback(new Error('HLS manifest generation timed out'));
    }
  }, 100);
}

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*'
    });
    res.end();
    return;
  }

  // HLS Stream Endpoint
  if (parsedUrl.pathname.startsWith('/api/hls/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    const subPath = parsedUrl.pathname.replace('/api/hls/', '');

    if (subPath === 'stream.m3u8') {
      const targetUrl = parsedUrl.query.url;
      const audioDelayMs = parseInt(parsedUrl.query.adelay, 10) || 0;
      if (!targetUrl && !activeHls.url) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        return res.end('Missing target stream url');
      }

      startHls(targetUrl || activeHls.url, audioDelayMs, (err, manifestPath) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          return res.end(err.message);
        }
        resetHlsInactivityTimer();
        fs.readFile(manifestPath, (err, data) => {
          if (err) {
            res.writeHead(500);
            return res.end('Failed to read manifest');
          }
          res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
          res.end(data);
        });
      });
      return;
    }

    if (subPath.endsWith('.ts')) {
      resetHlsInactivityTimer();
      const segPath = path.join(HLS_DIR, subPath);
      fs.readFile(segPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          return res.end('Segment not found');
        }
        res.writeHead(200, { 'Content-Type': 'video/mp2t' });
        res.end(data);
      });
      return;
    }
  }

  // Live Stream Remuxing Endpoint with Fully Automatic Hardware A/V Lock
  if (parsedUrl.pathname === '/api/stream') {
    const targetUrl = parsedUrl.query.url;
    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
      res.end('Missing url');
      return;
    }

    console.log(`[Stream Remuxer] Starting auto-synced stream: ${targetUrl}`);

    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Connection': 'keep-alive'
    });

    if (res.socket) res.socket.setNoDelay(true);

    // Fully automatic A/V synchronization:
    // - -c:v copy (lossless video copy, 0% CPU)
    // - -c:a aac with aresample=async=1000:first_pts=0 (locks audio PTS directly to video clock)
    // - -loglevel error + stderr.resume() to prevent Node.js pipe buffer deadlock
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner',
      '-loglevel', 'error',
      '-fflags', '+genpts+discardcorrupt',
      '-i', targetUrl,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-af', 'aresample=async=1000:first_pts=0',
      '-f', 'mp4',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    ]);

    // Drain stderr to prevent pipe backpressure deadlocks
    ffmpeg.stderr.resume();

    ffmpeg.stdout.pipe(res);

    req.on('close', () => {
      console.log(`[Stream Remuxer] Client disconnected, killing ffmpeg.`);
      ffmpeg.kill('SIGKILL');
    });

    ffmpeg.on('error', (err) => {
      console.error('[FFmpeg Process Error]:', err.message);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end();
      }
    });

    return;
  }

  // Persistent Accounts endpoint (survives port shifts and browser origin changes)
  if (parsedUrl.pathname === '/api/accounts') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      try {
        if (fs.existsSync(ACCOUNTS_FILE)) {
          const content = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=UTF-8',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-cache'
          });
          res.end(content);
          return;
        }
      } catch (e) {
        console.warn('[Accounts API] Read notice:', e.message);
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=UTF-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache'
      });
      res.end('[]');
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (Array.isArray(parsed)) {
            const dir = path.dirname(ACCOUNTS_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(parsed, null, 2), 'utf8');
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=UTF-8',
              'Access-Control-Allow-Origin': '*'
            });
            res.end(JSON.stringify({ success: true, count: parsed.length }));
            return;
          }
        } catch (e) {
          console.warn('[Accounts API] Save notice:', e.message);
        }
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ error: 'Invalid accounts payload' }));
      });
      return;
    }
  }

  // Pre-calculated Series Durations endpoint for instant grid & search rendering
  if (parsedUrl.pathname === '/api/series-durations') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=UTF-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify(getSeriesDurationsMap()));
    return;
  }

  // Xtream Codes API Proxy
  // Lightweight HEAD health-check (used to pre-validate party-mode backdrop photos)
  if (parsedUrl.pathname === '/api/head') {
    const targetUrl = parsedUrl.query.url;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    const headCheck = (u, depth, cb) => {
      if (!u || depth > 3) return cb(false);
      const lib = u.startsWith('https') ? require('https') : require('http');
      const r = lib.request(u, { method: 'HEAD', timeout: 8000, headers: { 'User-Agent': 'AlborzIPTV/1.2' } }, (up) => {
        const loc = up.headers && up.headers.location;
        if (loc && (up.statusCode === 301 || up.statusCode === 302)) { up.resume(); return headCheck(loc, depth + 1, cb); }
        up.resume();
        cb(up.statusCode >= 200 && up.statusCode < 400);
      });
      r.on('error', () => cb(false));
      r.on('timeout', () => r.destroy());
      r.end();
    };
    if (!targetUrl) { res.writeHead(400, cors); res.end(JSON.stringify({ error: 'Missing url' })); return; }
    headCheck(targetUrl, 0, (ok) => {
      if (!res.headersSent) {
        res.writeHead(ok ? 200 : 502, cors);
        res.end(JSON.stringify({ ok: !!ok }));
      }
    });
    return;
  }

  if (parsedUrl.pathname === '/api/proxy') {
    const targetUrl = parsedUrl.query.url;
    if (!targetUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ error: 'Missing url' }));
      return;
    }

    // Serve cached API responses from local disk cache if available
    const cacheFile = getApiCachePath(targetUrl);
    if (cacheFile && fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 10) {
      if (isCacheValid(cacheFile) || Date.now() < providerRateLimitedUntil) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'X-Cache': isCacheValid(cacheFile) ? 'HIT' : 'STALE-HIT'
        });
        fs.createReadStream(cacheFile).pipe(res);
        return;
      }
    }

    forwardHttpRequest(targetUrl, res, 0, req);
    return;
  }

  // Static files
  let reqPath = parsedUrl.pathname;
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
  if (reqPath === '/remote' || reqPath === '/keyboard') reqPath = '/remote.html';

  const filePath = path.join(__dirname, reqPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'text/plain';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

function listenWithFallback(targetPort) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      const nextPort = targetPort === 3000 ? 34567 : (targetPort < 34600 ? targetPort + 1 : 0);
      console.warn(`[Proxy Server] Port ${targetPort} is in use (${err.message}), falling back to port ${nextPort}...`);
      listenWithFallback(nextPort);
    } else {
      console.error('[Proxy Server] Server error:', err);
    }
  });

  server.listen(targetPort, '127.0.0.1', () => {
    PORT = server.address().port;
    process.env.PORT = PORT.toString();
    console.log(`[Alborz IPTV] Local streaming proxy server running at http://127.0.0.1:${PORT}`);
  });
}

listenWithFallback(PORT);

module.exports = { server };
