// Servidor de sinalização: só ajuda os dois aparelhos a se encontrarem.
// O vídeo em si vai direto de um aparelho para o outro (WebRTC).
const express = require("express");
const http = require("http");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.ACCESS_PASSWORD || "";

if (!PASSWORD) {
  console.warn(
    "\n⚠️  ACCESS_PASSWORD não definida. Qualquer pessoa com o link poderia usar o app.\n" +
      "   Defina uma senha nas variáveis de ambiente antes de publicar.\n"
  );
}

const app = express();
app.disable("x-powered-by");
// Aceita os arquivos tanto dentro da pasta "public" quanto soltos na raiz
// (acontece quando se envia os arquivos um por um pelo site do GitHub).
const WEB_FILES = ["index.html", "app.js", "style.css", "manifest.json", "sw.js", "icon-192.png", "icon-512.png"];
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, "public", "index.html")) ? path.join(__dirname, "public") : __dirname;
if (!fs.existsSync(path.join(PUBLIC_DIR, "index.html"))) {
  console.error("❌ index.html não encontrado. Envie index.html, app.js, style.css, manifest.json, sw.js e os icones.");
}
app.get("/", (req, res) => {
  const f = path.join(PUBLIC_DIR, "index.html");
  if (fs.existsSync(f)) return res.sendFile(f);
  res.status(500).send("Faltou o arquivo index.html no GitHub. Envie todos os arquivos da pasta public e publique de novo.");
});
app.get("/:file", (req, res, next) => {
  if (!WEB_FILES.includes(req.params.file)) return next();
  const f = path.join(PUBLIC_DIR, req.params.file);
  fs.existsSync(f) ? res.sendFile(f) : next();
});

// Servidores usados para furar firewall/roteador (STUN grátis + TURN opcional)
app.get("/config", (req, res) => {
  const iceServers = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL.split(",").map((s) => s.trim()),
      username: process.env.TURN_USER || "",
      credential: process.env.TURN_PASS || "",
    });
  }
  res.json({ iceServers, needsPassword: !!PASSWORD });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });

// rooms: Map<codigo, { sender: ws|null, viewers: Map<id, ws> }>
const rooms = new Map();

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
const send = (ws, obj) => ws && ws.readyState === 1 && ws.send(JSON.stringify(obj));

wss.on("connection", (ws) => {
  ws.id = crypto.randomBytes(6).toString("hex");
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }

    if (m.type === "join") {
      if (PASSWORD && !safeEqual(m.password || "", PASSWORD)) {
        send(ws, { type: "error", message: "Senha incorreta." });
        return ws.close();
      }
      const code = String(m.room || "").trim().toLowerCase().slice(0, 40);
      if (!code) return send(ws, { type: "error", message: "Informe um código da sala." });

      ws.room = code;
      ws.role = m.role === "sender" ? "sender" : "viewer";
      let room = rooms.get(code);
      if (!room) rooms.set(code, (room = { sender: null, viewers: new Map() }));

      if (ws.role === "sender") {
        if (room.sender && room.sender.readyState === 1) {
          send(room.sender, { type: "kicked" });
          room.sender.close();
        }
        room.sender = ws;
        send(ws, { type: "joined", role: "sender", id: ws.id });
        // avisa quem já estava assistindo esperando
        for (const [vid] of room.viewers) send(ws, { type: "viewer-joined", id: vid });
        for (const v of room.viewers.values()) send(v, { type: "sender-online" });
      } else {
        room.viewers.set(ws.id, ws);
        send(ws, { type: "joined", role: "viewer", id: ws.id, senderOnline: !!room.sender });
        if (room.sender) send(room.sender, { type: "viewer-joined", id: ws.id });
      }
      return;
    }

    const room = rooms.get(ws.room);
    if (!room) return;

    // Repassa mensagens de negociação (offer/answer/candidate) e pedidos de qualidade
    if (ws.role === "sender" && m.to) {
      const target = room.viewers.get(m.to);
      send(target, { ...m, from: ws.id });
    } else if (ws.role === "viewer") {
      send(room.sender, { ...m, from: ws.id });
    }
  });

  ws.on("close", () => {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === "sender" && room.sender === ws) {
      room.sender = null;
      for (const v of room.viewers.values()) send(v, { type: "sender-offline" });
    } else if (ws.role === "viewer") {
      room.viewers.delete(ws.id);
      send(room.sender, { type: "viewer-left", id: ws.id });
    }
    if (!room.sender && room.viewers.size === 0) rooms.delete(ws.room);
  });
});

// Mantém conexões vivas (hospedagens gratuitas derrubam conexões ociosas)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log(`Tela Remota rodando na porta ${PORT}`));
