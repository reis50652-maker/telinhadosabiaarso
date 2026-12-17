// ===== Tela Remota — cliente (WebRTC) =====
const $ = (id) => document.getElementById(id);

// Presets: resolução, fps e taxa de dados (bits por segundo)
const PRESETS = {
  "480p30":  { w: 854,  h: 480,  fps: 30, bitrate: 1_500_000 },
  "720p30":  { w: 1280, h: 720,  fps: 30, bitrate: 3_000_000 },
  "720p60":  { w: 1280, h: 720,  fps: 60, bitrate: 5_000_000 },
  "1080p30": { w: 1920, h: 1080, fps: 30, bitrate: 6_000_000 },
  "1080p60": { w: 1920, h: 1080, fps: 60, bitrate: 10_000_000 },
};

const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

let ws, config, role, myId;
let stream = null;                 // (transmissor) captura da tela
const peers = new Map();           // id -> RTCPeerConnection
let currentPreset = localStorage.getItem("quality") || "1080p60";
let statsTimer = null;

// ---------- Tela inicial ----------
$("room").value = localStorage.getItem("room") || "";
$("password").value = localStorage.getItem("password") || "";
if (!canShare) {
  $("btnShare").disabled = true;
  $("btnShare").style.opacity = 0.4;
  $("shareNote").classList.remove("hidden");
}
$("quality").value = currentPreset;

fetch("/config").then((r) => r.json()).then((c) => {
  config = c;
  if (!c.needsPassword) $("pwLabel").classList.add("hidden");
}).catch(() => ($("homeMsg").textContent = "Não consegui falar com o servidor."));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

$("btnWatch").onclick = () => start("viewer");
$("btnShare").onclick = () => start("sender");
$("btnStop").onclick = () => location.reload();
$("btnFull").onclick = () => {
  const el = $("videoWrap");
  (el.requestFullscreen || el.webkitRequestFullscreen || (() => $("video").webkitEnterFullscreen?.())).call(el);
};
$("btnMute").onclick = () => {
  const v = $("video");
  v.muted = !v.muted;
  $("btnMute").textContent = v.muted ? "🔇 Ativar som" : "🔊 Som ligado";
};
$("quality").onchange = (e) => {
  currentPreset = e.target.value;
  localStorage.setItem("quality", currentPreset);
  if (role === "sender") applyQuality(currentPreset);
  else wsSend({ type: "quality", preset: currentPreset }); // pede ao transmissor
};

function setStatus(text, kind = "") {
  const s = $("status");
  s.textContent = text;
  s.className = "status " + kind;
}
function wsSend(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

// ---------- Início ----------
async function start(r) {
  const room = $("room").value.trim();
  const password = $("password").value;
  if (!room) return ($("homeMsg").textContent = "Digite um código da sala.");
  localStorage.setItem("room", room);
  localStorage.setItem("password", password);
  role = r;

  if (role === "sender") {
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 60, max: 60 } },
        audio: true, // áudio só vem se o usuário marcar "compartilhar áudio" na janela do navegador
      });
    } catch (e) {
      return ($("homeMsg").textContent = "Transmissão cancelada ou bloqueada.");
    }
    stream.getVideoTracks()[0].contentHint = "motion";
    stream.getVideoTracks()[0].onended = () => location.reload();
    $("video").srcObject = stream;      // pré-visualização local
    $("overlay").textContent = "";
    $("btnMute").classList.add("hidden");
    await applyQuality(currentPreset);
  }

  $("home").classList.add("hidden");
  $("stage").classList.remove("hidden");
  if (role === "viewer") {
    $("btnMute").classList.remove("hidden");
    $("overlay").textContent = "Aguardando o transmissor entrar na sala…";
  }
  connectWS(room, password);
}

// ---------- WebSocket / sinalização ----------
function connectWS(room, password) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => wsSend({ type: "join", room, password, role });
  ws.onclose = () => {
    setStatus("desconectado — reconectando…", "bad");
    setTimeout(() => connectWS(room, password), 2000);
  };
  ws.onmessage = async (ev) => {
    const m = JSON.parse(ev.data);
    switch (m.type) {
      case "error":
        ws.onclose = null;
        alert(m.message);
        return location.reload();
      case "joined":
        myId = m.id;
        setStatus(role === "sender" ? "transmitindo (sala vazia)" : m.senderOnline ? "conectando…" : "aguardando transmissor", "");
        break;
      case "kicked":
        ws.onclose = null; alert("Outro aparelho começou a transmitir nesta sala."); location.reload(); break;

      // ---- transmissor ----
      case "viewer-joined": if (role === "sender") await callViewer(m.id); break;
      case "viewer-left": closePeer(m.id); updateSenderStatus(); break;
      case "answer": await peers.get(m.from)?.setRemoteDescription(m.sdp); break;
      case "quality": if (role === "sender" && PRESETS[m.preset]) { $("quality").value = m.preset; currentPreset = m.preset; applyQuality(m.preset); } break;

      // ---- espectador ----
      case "sender-online": setStatus("conectando…"); break;
      case "sender-offline":
        closePeer("sender"); $("video").srcObject = null;
        $("overlay").textContent = "O transmissor saiu. Aguardando…";
        setStatus("aguardando transmissor"); break;
      case "offer": if (role === "viewer") await answerOffer(m); break;

      case "candidate": {
        const pc = peers.get(role === "sender" ? m.from : "sender");
        try { await pc?.addIceCandidate(m.candidate); } catch {}
        break;
      }
    }
  };
}

function newPeer(key) {
  closePeer(key);
  const pc = new RTCPeerConnection({ iceServers: config.iceServers });
  peers.set(key, pc);
  return pc;
}
function closePeer(key) {
  const pc = peers.get(key);
  if (pc) { pc.close(); peers.delete(key); }
  if (key === "sender") stopStats();
}
function updateSenderStatus() {
  const n = peers.size;
  setStatus(n ? `transmitindo para ${n} aparelho(s)` : "transmitindo (sala vazia)", n ? "ok" : "");
}

// ---------- Transmissor: chama cada espectador ----------
async function callViewer(id) {
  const pc = newPeer(id);
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => e.candidate && wsSend({ type: "candidate", to: id, candidate: e.candidate });
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") { updateSenderStatus(); tuneSender(pc, PRESETS[currentPreset]); }
    if (["failed", "closed"].includes(pc.connectionState)) { closePeer(id); updateSenderStatus(); }
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  wsSend({ type: "offer", to: id, sdp: pc.localDescription });
}

// Ajusta bitrate / fps de envio
async function tuneSender(pc, p) {
  for (const s of pc.getSenders()) {
    if (!s.track || s.track.kind !== "video") continue;
    const params = s.getParameters();
    if (!params.encodings || !params.encodings.length) params.encodings = [{}];
    params.encodings[0].maxBitrate = p.bitrate;
    params.encodings[0].maxFramerate = p.fps;
    params.degradationPreference = "maintain-framerate";
    try { await s.setParameters(params); } catch (e) { console.warn("setParameters", e); }
  }
}

async function applyQuality(name) {
  const p = PRESETS[name];
  const track = stream?.getVideoTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ width: { ideal: p.w, max: p.w }, height: { ideal: p.h, max: p.h }, frameRate: { ideal: p.fps, max: p.fps } });
  } catch (e) { console.warn("applyConstraints", e); }
  for (const pc of peers.values()) tuneSender(pc, p);
}

// ---------- Espectador: responde ao transmissor ----------
async function answerOffer(m) {
  const pc = newPeer("sender");
  pc.ontrack = (e) => {
    $("video").srcObject = e.streams[0];
    $("overlay").textContent = "";
    $("video").play().catch(() => {});
  };
  pc.onicecandidate = (e) => e.candidate && wsSend({ type: "candidate", candidate: e.candidate });
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") { setStatus("ao vivo", "ok"); startStats(pc); wsSend({ type: "quality", preset: currentPreset }); }
    if (pc.connectionState === "failed") { setStatus("falhou — tente reentrar", "bad"); $("overlay").textContent = "Não foi possível conectar (rede bloqueou). Veja a seção TURN no guia."; }
  };
  await pc.setRemoteDescription(m.sdp);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  wsSend({ type: "answer", sdp: pc.localDescription });
}

// ---------- Estatísticas (espectador) ----------
function startStats(pc) {
  stopStats();
  let last = { bytes: 0, t: 0 };
  statsTimer = setInterval(async () => {
    const stats = await pc.getStats();
    stats.forEach((r) => {
      if (r.type === "inbound-rtp" && r.kind === "video") {
        const dt = (r.timestamp - last.t) / 1000;
        const mbps = last.t ? ((r.bytesReceived - last.bytes) * 8) / dt / 1e6 : 0;
        last = { bytes: r.bytesReceived, t: r.timestamp };
        $("stats").textContent = `${r.frameWidth || "?"}×${r.frameHeight || "?"} · ${Math.round(r.framesPerSecond || 0)} fps · ${mbps.toFixed(1)} Mbps`;
      }
    });
  }, 1000);
}
function stopStats() { clearInterval(statsTimer); $("stats").textContent = ""; }
