const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const INDEX_FILE = path.join(PUBLIC_DIR, "index.html");

let nextId = 1;
const messages = [];

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function collectBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/") {
      const html = fs.readFileSync(INDEX_FILE, "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (req.method === "GET" && url.pathname === "/messages") {
      const after = Number(url.searchParams.get("after") || "0");
      const result = messages.filter((m) => m.id > after);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && url.pathname === "/messages") {
      const raw = await collectBody(req);
      let parsed;

      try {
        parsed = JSON.parse(raw || "{}");
      } catch {
        sendJson(res, 400, { error: "Invalid JSON" });
        return;
      }

      const user = String(parsed.user || "").trim().slice(0, 20);
      const text = String(parsed.text || "").trim().slice(0, 500);

      if (!user || !text) {
        sendJson(res, 400, { error: "user and text are required" });
        return;
      }

      const message = {
        id: nextId++,
        user,
        text,
        time: new Date().toISOString(),
      };

      messages.push(message);
      sendJson(res, 201, message);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 500, { error: "Server error", details: error.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Messenger started on http://localhost:${PORT}`);

  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        console.log(`LAN: http://${net.address}:${PORT}`);
      }
    }
  }
});
