const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3847);

function createServer() {
  const app = express();
  const overlayDir = path.join(__dirname, 'overlay');
  app.use(express.static(overlayDir));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });

  let assistMode = false;
  let onAssistChange = null;

  function broadcast(obj) {
    const data = JSON.stringify(obj);
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(data);
    }
  }

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'mode', assist: assistMode }));

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg.type === 'setMode' && (msg.mode === 'learn' || msg.mode === 'assist')) {
        const next = msg.mode === 'assist';
        if (next !== assistMode) {
          assistMode = next;
          if (typeof onAssistChange === 'function') onAssistChange(assistMode);
        }
        broadcast({ type: 'mode', assist: assistMode });
      }
    });
  });

  return {
    listen(callback) {
      server.listen(PORT, () => {
        console.log(`[HTTP] Overlay http://localhost:${PORT}/`);
        if (callback) callback();
      });
    },
    broadcast,
    getAssistMode: () => assistMode,
    setOnAssistChange(fn) {
      onAssistChange = fn;
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

module.exports = { createServer, PORT };
