(function () {
  const stack = document.getElementById('stack');
  const assistEl = document.getElementById('assist');
  const wsStatus = document.getElementById('ws-status');

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${window.location.host}`;

  let ws;
  let reconnectTimer;

  function setStatus(text, cls) {
    wsStatus.textContent = text;
    wsStatus.className = 'status' + (cls ? ' ' + cls : '');
  }

  function pushCard(payload) {
    const kind = payload.type === 'success' ? 'success' : payload.type === 'warning' ? 'warning' : 'error';
    const el = document.createElement('div');
    el.className = 'card ' + kind;
    el.textContent = payload.message || '';
    stack.prepend(el);

    const hideMs = kind === 'success' ? 2600 : 2800;
    const t = setTimeout(() => {
      el.classList.add('out');
      el.addEventListener(
        'animationend',
        () => {
          el.remove();
        },
        { once: true }
      );
    }, hideMs);

    el.addEventListener('click', () => {
      clearTimeout(t);
      el.classList.add('out');
      setTimeout(() => el.remove(), 350);
    });
  }

  function sendMode() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'setMode',
        mode: assistEl.checked ? 'assist' : 'learn',
      })
    );
  }

  function connect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    setStatus('connecting…', '');
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      setStatus('live', 'ok');
      sendMode();
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'event' && msg.payload) pushCard(msg.payload);
      if (msg.type === 'mode' && typeof msg.assist === 'boolean') {
        assistEl.checked = msg.assist;
      }
    };

    ws.onclose = () => {
      setStatus('reconnecting…', 'bad');
      reconnectTimer = setTimeout(connect, 1200);
    };

    ws.onerror = () => {
      setStatus('error', 'bad');
    };
  }

  assistEl.addEventListener('change', sendMode);
  connect();
})();
