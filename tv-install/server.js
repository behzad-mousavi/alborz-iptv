// Simple LAN APK server: drop an .apk into ./apk/ and install it on your
// Android TV via a browser or the Downloader app at http://<mac-ip>:8000
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 8000;
const APK_DIR = path.join(__dirname, 'apk');
if (!fs.existsSync(APK_DIR)) fs.mkdirSync(APK_DIR, { recursive: true });

function localIp() {
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces) {
      if (i.family === 'IPv4' && !i.internal) return i.address;
    }
  }
  return '127.0.0.1';
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);

  if (urlPath === '/' || urlPath === '/index.html') {
    const apks = fs.readdirSync(APK_DIR).filter(f => f.endsWith('.apk'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>IPTV App Install</title>
<style>body{font-family:sans-serif;background:#0f172a;color:#e2e8f0;display:flex;flex-direction:column;align-items:center;padding:40px}
a.button{display:block;margin:10px;padding:18px 32px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-size:18px}
a.button:hover{background:#38bdf8;color:#0f172a}</style></head><body>
<h1>Android TV App Installer</h1>
${apks.length
  ? apks.map(f => `<a class="button" href="/${encodeURIComponent(f)}">Download ${f}</a>`).join('')
  : '<p>No APK found. Build in Android Studio and copy the .apk into the tv-install/apk folder.</p>'}
<p style="color:#94a3b8">After download completes, open the file on your TV to install (allow unknown sources if asked).</p>
</body></html>`);
    return;
  }

  const filePath = path.join(APK_DIR, path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, ''));
  if (filePath.startsWith(APK_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const size = fs.statSync(filePath).size;
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': size,
      'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`APK server running:  http://${localIp()}:${PORT}`);
  console.log(`Serving APKs from:   ${APK_DIR}`);
});
