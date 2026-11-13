// Saldo desktop: serves the built app on a fixed local address so saved data persists between launches.
const { app, BrowserWindow } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "dist", "client");
const PORT = 47321;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2" };

function serve() {
  return new Promise((resolve) => {
    http.createServer((req, res) => {
      const url = decodeURIComponent((req.url || "/").split("?")[0]);
      let file = path.join(ROOT, url);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, "_shell.html");
      res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
      fs.createReadStream(file).pipe(res);
    }).listen(PORT, "127.0.0.1", resolve);
  });
}

app.whenReady().then(async () => {
  await serve();
  const win = new BrowserWindow({ width: 1280, height: 900, title: "Saldo", autoHideMenuBar: true, webPreferences: { contextIsolation: true, nodeIntegration: false } });
  win.loadURL(`http://127.0.0.1:${PORT}/`);
});
app.on("window-all-closed", () => app.quit());
