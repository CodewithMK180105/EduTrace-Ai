const { WebSocketServer, WebSocket } = require('ws');
const { protect } = require('../middleware/auth');
const { tutor } = require('../controllers/voice');
const { chatError } = require('./aiClient');

// Each turn authenticates independently. Closing the socket interrupts generation.
module.exports = function attachVoice(server, allowedOrigins) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/api/personal/voice/live' || !allowedOrigins.includes(request.headers.origin)) {
      return socket.destroy();
    }
    sockets.handleUpgrade(request, socket, head, ws => sockets.emit('connection', ws));
  });
  sockets.on('connection', ws => {
    const controller = new AbortController();
    let timer = setTimeout(() => ws.terminate(), 10000);
    const close = () => { clearTimeout(timer); controller.abort(); };
    ws.on('error', close);
    ws.on('close', close);
    const send = data => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
    };
    ws.once('message', async (bytes, binary) => {
      clearTimeout(timer);
      timer = setTimeout(() => ws.terminate(), 150000);
      try {
        if (binary) return ws.close(1003);
        const { token, ...body } = JSON.parse(bytes.toString());
        const req = { headers: { authorization: 'Bearer ' + token } };
        const res = { status() { return this; }, json({ message }) { send({ error: message }); } };
        let authenticated = false;
        await protect(req, res, () => { authenticated = true; });
        if (!authenticated || controller.signal.aborted) return;
        const result = await tutor(req.user.id, body, preview => send({ preview }), controller.signal);
        send({ result });
      } catch (error) {
        send({ error: chatError(error) });
      } finally {
        ws.close();
      }
    });
  });
};
