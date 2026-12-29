require('dotenv/config');
const { timingSafeEqual } = require('node:crypto');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const express = require('express');

const app = express();
app.use(express.json());

const PORT = Number(process.env.WHATSAPP_PORT) || 8000;
// Solo escucha en este equipo salvo que se pida lo contrario: quien llegue a este puerto puede enviar mensajes.
const HOST = process.env.WHATSAPP_HOST || '127.0.0.1';
const TOKEN = process.env.WHATSAPP_API_TOKEN || '';
if (!TOKEN && !['127.0.0.1', 'localhost'].includes(HOST)) {
    console.error('Define WHATSAPP_API_TOKEN para exponer el puente fuera de este equipo.');
    process.exit(1);
}
let listo = false;

function autorizado(req) {
    if (!TOKEN) return true;
    const recibido = Buffer.from(String(req.headers.authorization || ''));
    const esperado = Buffer.from(`Bearer ${TOKEN}`);
    return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

console.log("Iniciando cliente de WhatsApp (whatsapp-web.js)...");
console.log("Si es la primera vez, aparecerá un código QR grande en esta consola. Escanéalo con WhatsApp.");

const fs = require('fs');
let executablePath;
if (process.platform === 'win32') {
    const winChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    if (fs.existsSync(winChrome)) executablePath = winChrome;
}

const puppeteerConfig = {
    args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote'
    ]
};
if (executablePath) {
    puppeteerConfig.executablePath = executablePath;
}

const client = new Client({
    authStrategy: new LocalAuth({ clientId: "OFSERCONT_IA_BOT" }),
    puppeteer: puppeteerConfig
});

client.on('qr', (qr) => {
    console.log('\n=============================================================');
    console.log('Escanea el siguiente código QR con WhatsApp -> Dispositivos vinculados:');
    console.log('=============================================================\n');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    listo = true;
    console.log(`\n======================================================`);
    console.log(`✅ [WhatsApp Web] Cliente conectado exitosamente`);
    console.log(`✅ [WhatsApp Web] Servidor local iniciado en http://localhost:${PORT}`);
    console.log(`✅ [WhatsApp Web] Listo para recibir peticiones en POST http://localhost:${PORT}/sendText`);
    console.log(`======================================================\n`);
});

client.on('disconnected', (reason) => {
    listo = false;
    console.log('[WhatsApp Web] Cliente desconectado:', reason);
});

client.initialize();

app.post('/sendText', async (req, res) => {
    if (!autorizado(req)) return res.status(401).json({ error: 'No autorizado' });
    if (!listo) return res.status(503).json({ error: 'WhatsApp aún no está vinculado en este puente' });
    try {
        const { to, message } = req.body || {};
        
        if (!to || !message) {
            return res.status(400).json({ error: "Faltan parámetros 'to' o 'message'" });
        }

        const contacto = await client.getNumberId(String(to).replace(/\D/g, ''));
        if (!contacto) return res.status(422).json({ error: 'El número no tiene WhatsApp' });
        const chatId = contacto._serialized;

        console.log(`[WhatsApp Web] Solicitud de envío a ${chatId}...`);
        
        const result = await client.sendMessage(chatId, message);
        
        console.log(`[WhatsApp Web] Mensaje enviado a ${chatId}`);
        return res.json({ success: true, id: result && result.id ? result.id._serialized : null });
    } catch (error) {
        console.error("[WhatsApp Web] Error al enviar mensaje:", error);
        return res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, HOST, () => {
    console.log(`[API] Puente escuchando en http://${HOST}:${PORT}`);
});
