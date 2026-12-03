const http = require('http');
const { WebSocketServer } = require('ws');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
  res.writeHead(200, {'Content-Type': 'text/html'});
  res.end(`<h1>🐱 Catmagic Server</h1><p>Online</p>`);
});

const wss = new WebSocketServer({ server });
const rooms = {};
const ACCOUNTS_FILE = path.join(__dirname, 'accounts.json');
let accounts = {};
try { accounts = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8')); } catch(e) {}
function saveAccounts() { try { fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2)); } catch(e) {} }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }

wss.on('connection', ws => {
  ws.isAlive = true; ws.room = null; ws.name = null; ws.authenticated = false; ws.accountName = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'auth') {
      const name = String(m.name || '').trim().slice(0, 16), pw = String(m.pw || '');
      if (name.length < 3 || pw.length < 3) { ws.send(JSON.stringify({ t: 'auth_result', ok: false, msg: 'Минимум 3 символа' })); return; }
      if (m.register) {
        if (accounts[name]) { ws.send(JSON.stringify({ t: 'auth_result', ok: false, msg: 'Логин занят' })); return; }
        accounts[name] = { pw: hash(pw), xp: 0, level: 1, fighters: {} };
        saveAccounts(); ws.send(JSON.stringify({ t: 'auth_result', ok: true, account: accounts[name] }));
      } else {
        if (!accounts[name] || accounts[name].pw !== hash(pw)) { ws.send(JSON.stringify({ t: 'auth_result', ok: false, msg: 'Неверный логин/пароль' })); return; }
        ws.send(JSON.stringify({ t: 'auth_result', ok: true, account: accounts[name] }));
      }
      ws.authenticated = true; ws.accountName = name; console.log(`${m.register ? 'Reg' : 'Login'}: ${name}`); return;
    }
    if (m.t === 'save') {
      if (!ws.authenticated || !ws.accountName) return;
      const acc = accounts[ws.accountName]; if (!acc) return;
      if (typeof m.xp === 'number') acc.xp = Math.max(0, m.xp);
      if (typeof m.level === 'number') acc.level = m.level;
      if (m.fighters) acc.fighters = m.fighters;
      saveAccounts(); return;
    }
    if (m.t === 'join') {
      ws.name = String(m.name || 'anon').slice(0, 16); ws.room = String(m.room || 'arena');
      (rooms[ws.room] = rooms[ws.room] || []).push(ws);
      broadcast(ws.room, ws, JSON.stringify({ t: 'join', name: ws.name }));
    } else if (m.t === 'leave') { leave(ws); }
    else { broadcast(ws.room, ws, raw); }
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => leave(ws));
});

function broadcast(room, sender, data) { (rooms[room] || []).forEach(c => { if (c !== sender && c.readyState === 1) c.send(data); }); }
function leave(ws) {
  if (!ws.room) return; const room = ws.room;
  rooms[room] = (rooms[room] || []).filter(c => c !== ws);
  if (rooms[room].length === 0) delete rooms[room];
  broadcast(room, ws, JSON.stringify({ t: 'leave', name: ws.name })); ws.room = null;
}
setInterval(() => { wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); }); }, 30000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🐱 Listening on ${PORT}`));
