#!/usr/bin/env node
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

// Configuration
const DEFAULT_PORT = parseInt(process.env.PORT || '8080', 10);
const APK_CANDIDATES = [
  path.join(__dirname, 'release-outputs', 'android', 'iptv.apk'),
  path.join(__dirname, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  path.join(__dirname, 'release-outputs', 'android', 'iptv-android-tv-v1.0.0.apk')
];

// Dynamic APK Locator & Inspector
function getLatestApk() {
  for (const p of APK_CANDIDATES) {
    if (fs.existsSync(p)) {
      try {
        const stats = fs.statSync(p);
        if (stats.size > 0) {
          return {
            path: p,
            stats,
            sizeMB: (stats.size / (1024 * 1024)).toFixed(2),
            mtime: stats.mtime
          };
        }
      } catch (e) {}
    }
  }
  return null;
}

const initialApk = getLatestApk();
if (!initialApk) {
  console.warn('[Warning] No initial APK file found in release-outputs or app/build/outputs.');
}

// Detect best LAN IP (priority: en0, en*, Wi-Fi, then others, ignore bridge/virtual)
function getLocalIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        let score = 0;
        if (name === 'en0') score += 100;
        else if (name.startsWith('en')) score += 80;
        else if (name.startsWith('wl') || name.startsWith('eth')) score += 70;
        else if (name.startsWith('bridge') || name.startsWith('utun') || name.startsWith('vbox')) score -= 50;

        if (net.address.startsWith('192.168.')) score += 30;
        else if (net.address.startsWith('10.')) score += 20;

        candidates.push({ name, address: net.address, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length > 0 ? candidates[0].address : '127.0.0.1';
}

const primaryIp = getLocalIp();

// Generate HTML Download Page
function generateHtml(ip, port) {
  const apkInfo = getLatestApk();
  const apkSizeMB = apkInfo ? apkInfo.sizeMB : '21.5';
  const apkMtime = apkInfo ? apkInfo.mtime.toLocaleString() : 'Just now';
  const directApkUrl = `http://${ip}:${port}/apk`;
  const shortApkUrl = `http://${ip}:${port}/1`;
  const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent(directApkUrl)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Download Alborz IPTV for Android TV</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #07090e;
      --card-bg: rgba(18, 24, 38, 0.85);
      --border: rgba(255, 255, 255, 0.08);
      --accent: #0ea5e9;
      --accent-glow: rgba(14, 165, 233, 0.35);
      --accent-hover: #38bdf8;
      --text: #f8fafc;
      --text-muted: #94a3b8;
      --success: #10b981;
      --code-bg: #0a0f1d;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }

    body {
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      background: var(--bg);
      background-image: 
        radial-gradient(circle at 50% 0%, rgba(14, 165, 233, 0.15), transparent 50%),
        radial-gradient(circle at 80% 80%, rgba(56, 189, 248, 0.05), transparent 40%);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 30px 20px;
    }

    .container {
      width: 100%;
      max-width: 680px;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 40px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.6), 0 0 40px var(--accent-glow);
      backdrop-filter: blur(16px);
      text-align: center;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      background: rgba(14, 165, 233, 0.12);
      border: 1px solid rgba(14, 165, 233, 0.3);
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      color: var(--accent-hover);
      margin-bottom: 20px;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }

    .badge-dot {
      width: 8px;
      height: 8px;
      background: var(--success);
      border-radius: 50%;
      box-shadow: 0 0 10px var(--success);
    }

    h1 {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.5px;
      margin-bottom: 8px;
      background: linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    p.subtitle {
      font-size: 15px;
      color: var(--text-muted);
      margin-bottom: 30px;
      line-height: 1.5;
    }

    .tv-url-box {
      background: var(--code-bg);
      border: 2px dashed rgba(14, 165, 233, 0.4);
      border-radius: 18px;
      padding: 24px 20px;
      margin-bottom: 28px;
      position: relative;
    }

    .tv-url-label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
      font-weight: 700;
      color: var(--accent-hover);
      margin-bottom: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }

    .tv-url-text {
      font-family: 'JetBrains Mono', monospace;
      font-size: 22px;
      font-weight: 700;
      color: #38bdf8;
      word-break: break-all;
      user-select: all;
      cursor: pointer;
      display: inline-block;
      padding: 6px 12px;
      border-radius: 8px;
      background: rgba(14, 165, 233, 0.08);
      transition: all 0.2s ease;
    }

    .tv-url-text:hover {
      background: rgba(14, 165, 233, 0.16);
      transform: scale(1.02);
    }

    .tv-url-hint {
      font-size: 12px;
      color: var(--text-muted);
      margin-top: 10px;
    }

    .btn-download {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      width: 100%;
      padding: 18px 28px;
      background: linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%);
      color: #ffffff;
      font-size: 17px;
      font-weight: 700;
      text-decoration: none;
      border-radius: 14px;
      box-shadow: 0 10px 25px -5px rgba(14, 165, 233, 0.5);
      transition: all 0.2s ease;
      cursor: pointer;
      border: none;
    }

    .btn-download:hover {
      background: linear-gradient(135deg, #0369a1 0%, #0284c7 100%);
      transform: translateY(-2px);
      box-shadow: 0 15px 30px -5px rgba(14, 165, 233, 0.6);
    }

    .btn-download:active {
      transform: translateY(0);
    }

    .instructions-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-top: 32px;
      text-align: left;
    }

    @media (max-width: 600px) {
      .instructions-grid {
        grid-template-columns: 1fr;
      }
      .container {
        padding: 24px 16px;
      }
      .tv-url-text {
        font-size: 18px;
      }
    }

    .card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
    }

    .card h3 {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .card ol {
      padding-left: 20px;
      font-size: 13px;
      color: var(--text-muted);
      line-height: 1.6;
    }

    .card ol li strong {
      color: var(--text);
    }

    .qr-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
    }

    .qr-img {
      width: 170px;
      height: 170px;
      border-radius: 12px;
      background: #ffffff;
      padding: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      margin-bottom: 10px;
    }

    .meta-footer {
      margin-top: 28px;
      font-size: 12px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      border-top: 1px solid var(--border);
      padding-top: 18px;
    }

    .meta-footer a {
      color: var(--accent-hover);
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="badge">
      <span class="badge-dot"></span>
      Alborz IPTV • TV Download Server Active
    </div>

    <h1>Download Latest APK</h1>
    <p class="subtitle">Install directly on Android TV, Google TV, Fire TV, or mobile device on your local Wi-Fi.</p>

    <div class="tv-url-box">
      <div class="tv-url-label">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>
        Enter This URL into "Downloader" App on TV
      </div>
      <div class="tv-url-text" onclick="navigator.clipboard?.writeText('${shortApkUrl}'); alert('URL copied to clipboard!');">${shortApkUrl}</div>
      <div class="tv-url-hint">Fastest to type on TV remote (or use: <code style="color: #7dd3fc;">${directApkUrl}</code>)</div>
    </div>

    <a href="/apk" class="btn-download" download="iptv.apk">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
      Download APK Directly (${apkSizeMB} MB)
    </a>

    <div class="instructions-grid">
      <div class="card">
        <h3>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>
          Android TV / Fire TV Steps
        </h3>
        <ol>
          <li>Open the <strong>Downloader</strong> app on your TV (available free on Google Play Store).</li>
          <li>In the URL field, type: <strong style="color: #38bdf8;">${shortApkUrl}</strong></li>
          <li>Click <strong>Go</strong> to instantly download and install!</li>
        </ol>
      </div>

      <div class="card qr-card">
        <img class="qr-img" src="${qrApiUrl}" alt="Scan QR Code to Download APK" onerror="this.style.display='none'; document.getElementById('qr-fallback').style.display='block';" />
        <div id="qr-fallback" style="display:none; font-size:11px; color:#94a3b8; padding: 20px 0;">QR Code requires internet access.<br>Use the URL above directly.</div>
        <div style="font-size: 12px; color: var(--text-muted); font-weight: 600;">Scan with Phone / TV to Download</div>
      </div>
    </div>

    <div class="meta-footer">
      <span>File: <strong>iptv.apk</strong> (${apkSizeMB} MB)</span>
      <span>Updated: <strong>${apkMtime}</strong></span>
    </div>
  </div>
</body>
</html>`;
}

let rememberedTvHost = process.env.TV_HOST || '192.168.11.51:9876';

// HTTP Server
const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname.toLowerCase();

  // CORS & Private Network Access headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API Info endpoint
  if (pathname === '/api/info') {
    const apkInfo = getLatestApk();
    if (!apkInfo) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No APK found' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      version: '1.2.0',
      filename: path.basename(apkInfo.path),
      sizeBytes: apkInfo.stats.size,
      sizeMB: apkInfo.sizeMB,
      mtime: apkInfo.mtime,
      ip: primaryIp,
      port: DEFAULT_PORT,
      apkUrl: `http://${primaryIp}:${DEFAULT_PORT}/apk`
    }, null, 2));
    return;
  }

  // Health check
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }

  // Remote Control Reverse Proxy (/api/remote/*)
  // Transparently forwards laptop browser requests to the Android TV without CORS/PNA restrictions
  if (pathname.startsWith('/api/remote')) {
    let targetTv = req.headers['x-tv-host'] || parsedUrl.searchParams.get('tv') || rememberedTvHost;
    if (targetTv) {
      targetTv = targetTv.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      if (!targetTv.includes(':')) targetTv += ':9876';
      rememberedTvHost = targetTv;
    }
    const [tvHost, tvPortStr] = rememberedTvHost.split(':');
    const tvPort = parseInt(tvPortStr || '9876', 10);

    const cleanUrl = req.url.replace(/([?&])tv=[^&]*(&|$)/, '$1').replace(/[?&]$/, '');

    const proxyReq = http.request({
      hostname: tvHost,
      port: tvPort,
      path: cleanUrl,
      method: req.method,
      headers: {
        'Content-Type': req.headers['content-type'] || 'application/json',
        'Content-Length': req.headers['content-length'] || 0
      },
      timeout: 3500
    }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 200, {
        'Content-Type': proxyRes.headers['content-type'] || 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Private-Network': 'true'
      });
      proxyRes.pipe(res);
    });

    proxyReq.on('error', (err) => {
      res.writeHead(502, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Private-Network': 'true'
      });
      res.end(JSON.stringify({ status: 'offline', error: `TV at ${rememberedTvHost} unreachable: ${err.message}` }));
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      res.writeHead(504, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Private-Network': 'true'
      });
      res.end(JSON.stringify({ status: 'offline', error: `TV at ${rememberedTvHost} timed out` }));
    });

    req.pipe(proxyReq);
    return;
  }

  // Wireless Remote Controller Endpoint (/remote, /keyboard)
  if (['/remote', '/keyboard', '/remote.html'].includes(pathname)) {
    const remotePath = path.join(__dirname, 'app', 'src', 'main', 'assets', 'web', 'remote.html');
    if (fs.existsSync(remotePath)) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=UTF-8',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(remotePath).pipe(res);
      return;
    }
  }

  // Download APK endpoint (/apk, /1, /a, /d, /tv, /iptv.apk, /download, /app.apk)
  if (['/apk', '/1', '/a', '/d', '/tv', '/iptv.apk', '/download', '/app.apk', '/app-debug.apk'].includes(pathname)) {
    const apkInfo = getLatestApk();
    if (!apkInfo) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('APK not found on server. Please rebuild or place iptv.apk in release-outputs/android/.');
      return;
    }

    const range = req.headers.range;
    const totalSize = apkInfo.stats.size;

    console.log(`[${new Date().toLocaleTimeString()}] 📥 Download requested by ${req.socket.remoteAddress || 'client'} (Size: ${apkInfo.sizeMB} MB, ${totalSize} bytes)`);

    // Support HTTP Range requests (crucial for TV DownloadManager and Downloader apps)
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

      if (start >= totalSize || end >= totalSize) {
        res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
        res.end();
        return;
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="iptv.apk"',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      });

      fs.createReadStream(apkInfo.path, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': totalSize,
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="iptv.apk"',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      });

      fs.createReadStream(apkInfo.path).pipe(res);
    }
    return;
  }

  // Default: HTML Download Landing Page
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=UTF-8',
    'Cache-Control': 'no-cache'
  });
  res.end(generateHtml(primaryIp, DEFAULT_PORT));
});

// Start listening
server.listen(DEFAULT_PORT, '0.0.0.0', () => {
  const directApkUrl = `http://${primaryIp}:${DEFAULT_PORT}/apk`;
  const shortApkUrl = `http://${primaryIp}:${DEFAULT_PORT}/1`;
  const webUrl = `http://${primaryIp}:${DEFAULT_PORT}/`;

  console.log('\n========================================================================');
  console.log('  🏔️   ALBORZ IPTV — ANDROID TV DOWNLOAD SERVER');
  console.log('========================================================================\n');
  console.log('  📺  IN "DOWNLOADER" APP ON YOUR TV, TYPE THIS SHORT URL:');
  console.log(`      👉  ${shortApkUrl}`);
  console.log(`      (or: ${directApkUrl})\n`);
  console.log('  🌐  OR OPEN IN ANY TV BROWSER / PHONE:');
  console.log(`      👉  ${webUrl}\n`);
  console.log('  📦  Serving: ' + (initialApk ? initialApk.path : 'None'));
  console.log(`  📊  Size: ${initialApk ? initialApk.sizeMB : '0'} MB  |  Port: ${DEFAULT_PORT}  |  IP: ${primaryIp}`);
  console.log('========================================================================\n');
  console.log('Ready and listening for downloads from TV. Press Ctrl+C to stop.\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[Error] Port ${DEFAULT_PORT} is currently in use. Run with PORT=8888 node server-tv.js`);
  } else {
    console.error('[Error] Server error:', err.message);
  }
});
