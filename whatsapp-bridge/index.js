import express from 'express';
import makeWASocket, {
    DisconnectReason,
    fetchLatestBaileysVersion,
    useMultiFileAuthState
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'fs';
import { usePostgresAuthState } from './auth-postgres.js';

const PORT = Number(process.env.PORT || 3001);
const BRIDGE_SECRET = (process.env.BRIDGE_SECRET || '').trim();
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const SESSION_ID = (process.env.BRIDGE_SESSION_ID || 'signease-primary').trim();

const app = express();
app.use(express.json({ limit: '1mb' }));

let sock = null;
let connectionStatus = 'initializing'; // initializing | qr_ready | connected | disconnected
let latestQrDataUrl = null;
let latestQrUpdatedAt = null;
let connectedUser = null;
let lastDisconnectReason = null;
let authControls = null;
let reconnectTimer = null;

function isAuthorized(req) {
    if (!BRIDGE_SECRET) return true;
    const headerSecret = (req.headers['x-bridge-secret'] || '').toString().trim();
    const querySecret = (req.query.secret || '').toString().trim();
    return headerSecret === BRIDGE_SECRET || querySecret === BRIDGE_SECRET;
}

function requireAuth(req, res, next) {
    if (!isAuthorized(req)) {
        return res.status(401).json({ success: false, error: 'Unauthorized: invalid bridge secret' });
    }
    next();
}

function normalizePhoneDigits(rawPhone) {
    const digits = String(rawPhone || '').replace(/[^0-9]/g, '');
    if (digits.length === 10) {
        return '91' + digits;
    }
    return digits;
}

async function initAuth() {
    if (DATABASE_URL) {
        console.log('[Bridge] Using Neon PostgreSQL auth persistence for session:', SESSION_ID);
        return await usePostgresAuthState(DATABASE_URL, SESSION_ID);
    }
    console.log('[Bridge] DATABASE_URL not set; using local ./auth_info folder for dev session.');
    const multi = await useMultiFileAuthState('./auth_info');
    return {
        state: multi.state,
        saveCreds: multi.saveCreds,
        clearSession: async () => {
            fs.rmSync('./auth_info', { recursive: true, force: true });
        }
    };
}

async function startWhatsAppSocket() {
    try {
        connectionStatus = 'connecting';
        authControls = await initAuth();
        const { version } = await fetchLatestBaileysVersion();

        sock = makeWASocket({
            version,
            logger: pino({ level: 'warn' }),
            auth: authControls.state,
            printQRInTerminal: false,
            browser: ['SignEase Platform', 'Chrome', '1.0.0'],
            syncFullHistory: false,
            markOnlineOnConnect: false,
            connectTimeoutMs: 30000
        });

        sock.ev.on('creds.update', authControls.saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                latestQrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
                latestQrUpdatedAt = new Date().toISOString();
                connectionStatus = 'qr_ready';
                connectedUser = null;
                console.log('[Bridge] QR generated. Open /qr to scan with WhatsApp.');
            }

            if (connection === 'open') {
                connectionStatus = 'connected';
                latestQrDataUrl = null;
                lastDisconnectReason = null;
                connectedUser = sock?.user || null;
                console.log('[Bridge] Connected to WhatsApp as:', connectedUser?.id || 'linked device');
            }

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const loggedOut = statusCode === DisconnectReason.loggedOut;
                lastDisconnectReason = lastDisconnect?.error?.message || `code ${statusCode || 'unknown'}`;
                connectionStatus = 'disconnected';
                connectedUser = null;
                console.warn('[Bridge] Connection closed:', lastDisconnectReason, '| loggedOut:', loggedOut);

                if (loggedOut && authControls?.clearSession) {
                    console.log('[Bridge] Session logged out. Clearing stored auth so a fresh QR can be scanned.');
                    await authControls.clearSession();
                }

                if (reconnectTimer) clearTimeout(reconnectTimer);
                reconnectTimer = setTimeout(() => {
                    startWhatsAppSocket();
                }, loggedOut ? 2000 : 4000);
            }
        });
    } catch (err) {
        connectionStatus = 'disconnected';
        lastDisconnectReason = err?.message || String(err);
        console.error('[Bridge] Failed to start WhatsApp socket:', lastDisconnectReason);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => startWhatsAppSocket(), 6000);
    }
}

// Public health check for Render & keep-alive pingers
app.get('/health', (_req, res) => {
    res.json({
        ok: true,
        status: connectionStatus,
        connected: connectionStatus === 'connected',
        storage: DATABASE_URL ? 'postgres' : 'local_file',
        timestamp: new Date().toISOString()
    });
});

// Status JSON (requires secret if configured)
app.get('/status', requireAuth, (_req, res) => {
    res.json({
        status: connectionStatus,
        connected: connectionStatus === 'connected',
        user: connectedUser,
        hasQr: Boolean(latestQrDataUrl),
        qrUpdatedAt: latestQrUpdatedAt,
        lastDisconnectReason
    });
});

// Admin QR pairing & live test page
app.get('/qr', requireAuth, (req, res) => {
    const secretParam = BRIDGE_SECRET ? `?secret=${encodeURIComponent(BRIDGE_SECRET)}` : '';
    const secretJson = JSON.stringify(BRIDGE_SECRET);
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>SignEase WhatsApp Bridge</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0b1536; color: #f8fafc; margin: 0; padding: 24px; display: flex; justify-content: center; }
  .card { width: 100%; max-width: 480px; background: #111f4d; border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
  .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; text-transform: uppercase; }
  .connected { background: #16a34a; color: #fff; }
  .qr_ready { background: #0d6efd; color: #fff; }
  .other { background: #d97706; color: #fff; }
  .qr-box { background: #fff; border-radius: 14px; padding: 14px; display: inline-block; margin: 16px 0; }
  input, textarea, button { width: 100%; box-sizing: border-box; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2); padding: 10px 12px; font-size: 14px; }
  input, textarea { background: #09112c; color: #fff; margin-bottom: 10px; }
  button { background: #0d6efd; color: #fff; font-weight: 700; border: none; cursor: pointer; }
  button.danger { background: #dc2626; margin-top: 10px; }
  .muted { color: #94a3b8; font-size: 13px; line-height: 1.5; }
</style>
</head>
<body>
<div class="card">
  <h2 style="margin-top:0;">SignEase WhatsApp Bridge</h2>
  <div>Status: <span id="badge" class="badge other">${connectionStatus}</span></div>
  <p id="info" class="muted" style="margin-top:10px;">Loading WhatsApp status...</p>
  <div id="qrWrap" style="text-align:center;"></div>
  <div id="testBox" style="display:none; margin-top:16px; border-top:1px solid rgba(255,255,255,0.12); padding-top:16px;">
    <h4 style="margin:0 0 10px;">Send Quick Test Message</h4>
    <input id="testPhone" placeholder="Receiver mobile e.g. 9876543210 or 919876543210">
    <textarea id="testMsg" rows="2">Hello from SignEase WhatsApp Bridge! Test successful.</textarea>
    <button onclick="sendTest()">Send Test Message</button>
    <button class="danger" onclick="unlinkDevice()">Unlink / Reset QR Session</button>
    <p id="testOut" class="muted"></p>
  </div>
</div>
<script>
const secret = ${secretJson};
const headers = secret ? { 'x-bridge-secret': secret, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
async function refresh() {
  try {
    const r = await fetch('/qr-data${secretParam}');
    const d = await r.json();
    const badge = document.getElementById('badge');
    badge.textContent = d.status;
    badge.className = 'badge ' + (d.connected ? 'connected' : (d.status === 'qr_ready' ? 'qr_ready' : 'other'));
    const info = document.getElementById('info');
    const qrWrap = document.getElementById('qrWrap');
    const testBox = document.getElementById('testBox');
    if (d.connected) {
      info.textContent = 'Linked to WhatsApp: ' + (d.user?.id || 'Active Device') + '. Any receiver number on SignEase can now receive messages automatically.';
      qrWrap.innerHTML = '';
      testBox.style.display = 'block';
    } else if (d.qrDataUrl) {
      info.textContent = 'On your phone: Open WhatsApp -> Linked Devices -> Link a Device -> Scan this QR code:';
      qrWrap.innerHTML = '<div class="qr-box"><img src="' + d.qrDataUrl + '" alt="WhatsApp QR" width="260" height="260"></div>';
      testBox.style.display = 'none';
    } else {
      info.textContent = 'Connecting to WhatsApp servers... please wait a few seconds.';
      qrWrap.innerHTML = '';
      testBox.style.display = 'none';
    }
  } catch (e) {}
}
async function sendTest() {
  const out = document.getElementById('testOut');
  out.textContent = 'Sending...';
  const r = await fetch('/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ phone: document.getElementById('testPhone').value, message: document.getElementById('testMsg').value })
  });
  const d = await r.json();
  out.textContent = r.ok ? 'Sent successfully to ' + d.jid : ('Failed: ' + (d.error || 'Error'));
}
async function unlinkDevice() {
  if (!confirm('Unlink this WhatsApp device and generate a new QR code?')) return;
  await fetch('/logout', { method: 'POST', headers });
  setTimeout(refresh, 1500);
}
refresh();
setInterval(refresh, 4000);
</script>
</body>
</html>`);
});

app.get('/qr-data', requireAuth, (_req, res) => {
    res.json({
        status: connectionStatus,
        connected: connectionStatus === 'connected',
        user: connectedUser,
        qrDataUrl: latestQrDataUrl
    });
});

app.post('/logout', requireAuth, async (_req, res) => {
    try {
        if (sock) {
            await sock.logout().catch(() => {});
        }
        if (authControls?.clearSession) {
            await authControls.clearSession();
        }
        res.json({ success: true, message: 'Logged out. Generating fresh QR...' });
    } catch (err) {
        res.status(500).json({ success: false, error: err?.message || String(err) });
    }
});

// Dispatch WhatsApp message to any receiver number
app.post('/send', requireAuth, async (req, res) => {
    const rawPhone = req.body?.phone;
    const message = String(req.body?.message || '').trim();
    const digits = normalizePhoneDigits(rawPhone);

    if (!digits || digits.length < 10) {
        return res.status(400).json({ success: false, error: 'Invalid phone number' });
    }
    if (!message) {
        return res.status(400).json({ success: false, error: 'Message text is required' });
    }
    if (!sock || connectionStatus !== 'connected') {
        return res.status(503).json({
            success: false,
            error: `WhatsApp bridge is not connected (status: ${connectionStatus}). Open /qr to scan QR code.`
        });
    }

    try {
        const lookup = await sock.onWhatsApp(digits);
        const target = Array.isArray(lookup) && lookup.find((entry) => entry?.exists);
        if (!target?.jid) {
            return res.status(400).json({
                success: false,
                error: `Number ${digits} is not registered on WhatsApp.`
            });
        }

        const sent = await sock.sendMessage(target.jid, { text: message });
        return res.json({
            success: true,
            jid: target.jid,
            messageId: sent?.key?.id || null
        });
    } catch (err) {
        console.error('[Bridge] Send error:', err?.message || err);
        return res.status(500).json({ success: false, error: err?.message || 'Failed to send WhatsApp message' });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Bridge] SignEase WhatsApp Bridge listening on port ${PORT}`);
    startWhatsAppSocket();
});
