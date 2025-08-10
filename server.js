import express from 'express';
import dotenv from 'dotenv';
import QRCode from 'qrcode';
import { Client, LocalAuth } from 'whatsapp-web.js';
import OpenAI from 'openai';

dotenv.config();

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const BOT_NAME = process.env.BOT_NAME || 'المحزم المليان';
const GREETING = process.env.GREETING || 'ارحبووو..';

const app = express();

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

let lastQr = null;
let isReady = false;
const greetedUsers = new Set(); // one-time greeting

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  }
});

client.on('qr', async (qr) => {
  lastQr = await QRCode.toDataURL(qr);
  isReady = false;
  console.log('New QR generated. Scan from /qr');
});

client.on('ready', () => {
  isReady = true;
  lastQr = null;
  console.log('WhatsApp client is ready.');
});

client.on('authenticated', () => {
  console.log('Authenticated.');
});

client.on('auth_failure', (m) => {
  console.error('Auth failure:', m);
});

client.on('disconnected', (r) => {
  console.log('Client disconnected:', r);
  isReady = false;
});

client.on('message', async (msg) => {
  try {
    const from = msg.from;
    let prefix = '';
    if (!greetedUsers.has(from)) {
      prefix = GREETING + "\n";
      greetedUsers.add(from);
    }
    const userText = msg.body || '';
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [
        { role: 'system', content: `أنت ${BOT_NAME}، مساعد ودود يجيب بإيجاز باللغة العربية.` },
        { role: 'user', content: userText }
      ]
    });
    const reply = prefix + (completion.choices?.[0]?.message?.content?.trim() || 'تعذر توليد رد.');
    await msg.reply(reply);
  } catch (e) {
    console.error(e);
    try { await msg.reply('حصل خطأ مؤقت. حاول لاحقًا.'); } catch {}
  }
});

// Web routes
app.get('/', (req, res) => {
  res.send(isReady ? `${BOT_NAME} جاهز ✅` : `${BOT_NAME} غير متصل بعد. افتح /qr لمسح الكود.`);
});

app.get('/qr', (req, res) => {
  if (isReady) return res.send('✅ تم الاتصال. لا حاجة لمسح كود.');
  if (!lastQr) return res.send('⏳ جاري توليد كود QR... أعد تحميل الصفحة بعد ثوانٍ.');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`
    <html>
      <head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
      <body style="display:flex;flex-direction:column;align-items:center;gap:16px;font-family:system-ui">
        <h2>امسح الكود من واتساب</h2>
        <img src="${lastQr}" alt="QR" style="width:300px;max-width:90vw"/>
        <div>افتح واتساب > الأجهزة المرتبطة > اربط جهاز</div>
      </body>
    </html>
  `);
});

app.listen(PORT, () => {
  console.log('HTTP listening on ' + PORT);
});

// Start the WhatsApp client
client.initialize();
