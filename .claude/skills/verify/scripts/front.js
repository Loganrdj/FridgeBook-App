// Serves the production build and proxies /api, /auth, /profile to the API (like netlify.toml)
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2];
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".wasm": "application/wasm" };
http.createServer((req, res) => {
  if (/^\/(api|auth)\//.test(req.url) || req.url.startsWith("/profile")) {
    const p = http.request({ host: "127.0.0.1", port: 8080, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on("error", (e) => { res.writeHead(502); res.end(e.message); });
    return req.pipe(p);
  }
  let f = path.join(root, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(3000, "127.0.0.1", () => console.log("front on 3000"));
