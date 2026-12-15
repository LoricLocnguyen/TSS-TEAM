require('dotenv').config();
const { Bot, session } = require('grammy');
const { OpenAI } = require('openai');
const fs = require('fs');
const path = require('path');

// ========== CONFIG ==========
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_CONTENT_BOT_TOKEN;
const OWNER_CHAT_ID = process.env.OWNER_CHAT_ID;
const FREELLM_API_BASE = process.env.FREELLM_API_BASE || 'http://127.0.0.1:31415/v1';
const FREELLM_API_KEY = process.env.FREELLM_API_KEY;
const FREELLM_MODEL = process.env.FREELLM_MODEL;

// Bridge to office server
const OFFICE_BRIDGE_URL = process.env.OFFICE_BRIDGE_URL || 'http://127.0.0.1:3001/api/bridge/say';
const BRIDGE_SECRET = process.env.BRIDGE_SECRET;

if (!TELEGRAM_BOT_TOKEN) {
  console.error('ERROR: Thieu TELEGRAM_CONTENT_BOT_TOKEN trong .env');
  process.exit(1);
}
if (!OWNER_CHAT_ID) {
  console.error('ERROR: Thieu OWNER_CHAT_ID trong .env');
  process.exit(1);
}


// ========== OPENAI CLIENT (FreeLLMAPI) ==========
const openai = new OpenAI({
  baseURL: FREELLM_API_BASE,
  apiKey: FREELLM_API_KEY,
});

// ========== LOAD KNOWLEDGE (nap lai khi file thay doi, xem src/knowledge.js) ==========
const { getKnowledge } = require('./knowledge');
try {
  getKnowledge();
  console.log('Da tai knowledge.md');
} catch (e) {
  console.error('Khong doc duoc knowledge.md:', e.message);
  process.exit(1);
}

// ========== CONTENT LOG FILE ==========
const logPath = path.join(__dirname, '..', 'content-log.md');
function ensureLogFile() {
  if (!fs.existsSync(logPath)) {
    fs.writeFileSync(logPath, '# Content Log\n\n---\n\n', 'utf-8');
  }
}
function appendContentLog(type, brief, finalContent) {
  ensureLogFile();
  const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const entry = '## ' + now + ' - ' + type + '\n**Brief:** ' + brief + '\n\n**Noi dung:**\n' + finalContent + '\n\n---\n\n';
  fs.appendFileSync(logPath, entry, 'utf-8');
}

// ========== SESSION STATE ==========
const initialSession = () => ({
  currentBrief: null,
  currentType: null,
  drafts: [],
  selectedIndex: null,
});

const bot = new Bot(TELEGRAM_BOT_TOKEN);
bot.use(session({ initial: initialSession }));

// ========== HELPER: Check owner ==========
const ownerChatIdStr = String(OWNER_CHAT_ID).trim();
function isOwner(ctx) {
  if (!ctx.from) return false;
  const fromIdStr = String(ctx.from.id).trim();
  const result = fromIdStr === ownerChatIdStr;
  console.log('[DEBUG] Incoming message from chat_id:', fromIdStr, '| isOwner:', result);
  return result;
}

// ========== HELPER: Vietnamese diacritic normalization ==========
function normalizeVietnamese(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // Remove diacritics
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

// ========== HELPER: Extract content for bridge command ==========
function extractBridgeContent(text) {
  // Patterns: "nhan/nói/gửi ... vào công ty / vào văn phòng"
  // Content is in quotes if present, otherwise everything after the verb until "vào"
  const lower = text.toLowerCase();
  const patterns = [
    /nhắn\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
    /nói\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
    /gửi\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      let content = match[1].trim();
      // Remove quotes if present
      if ((content.startsWith('"') && content.endsWith('"')) ||
          (content.startsWith("'") && content.endsWith("'"))) {
        content = content.slice(1, -1);
      }
      return content;
    }
  }
  return null;
}

// ========== HELPER: Send to office bridge ==========
async function sendToOfficeBridge(agentCode, text) {
  if (!OFFICE_BRIDGE_URL || !BRIDGE_SECRET) {
    return { ok: false, error: 'Bridge not configured (OFFICE_BRIDGE_URL or BRIDGE_SECRET missing)' };
  }
  try {
    const response = await fetch(OFFICE_BRIDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-secret': BRIDGE_SECRET,
      },
      body: JSON.stringify({ agentCode, text }),
    });
    const data = await response.json();
    if (!response.ok) {
      return { ok: false, error: data.error || `HTTP ${response.status}` };
    }
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ========== SYSTEM PROMPT ==========
function buildSystemPrompt(contentType) {
  const typeInstructions = {
    caption: 'Ban la nhan vien Content shop ca kieng. Nhiem vu: viet 3 caption TikTok/Facebook NGAN, TU NHIEN nhu nguoi that viet.\n- Moi caption 3-6 dong, khong dai dong.\n- Tranh van phong AI, tranh liet ke sao rong ("Chao ban, day la...", "5 ly do...").\n- Hashtag vua du (3-5 tag cuoi bai).\n- Gioi: than thien, am hieu, nhu nguoi ban cu chia se kinh nghiem nuoi ca.',
    post: 'Ban la nhan vien Content shop ca kieng. Nhiem vu: viet bai dang gioi thieu/ban ca.\n- Du thong tin chinh tu knowledge.md: ten shop, dia chi, gio mo, lien he.\n- Gioi ban hang mem, khong ep buoc, co keu goi hanh dong (CTA): inbox/ghe shop/zalo.\n- Khong bia gia ca cu the. Khong cam ket "song 100%".\n- Format: tieu de hap dan -> noi dung -> CTA + hashtag.',
    script: 'Ban la nhan vien Content shop ca kieng. Nhiem vu: viet kich ban clip ngan (TikTok/Reels 30-60s).\n- Cau truc bat buoc:\n  1. HOOK 3 GIAY DAU: hinh anh/ngon tu gay to mo ngay lap tuc\n  2. DIEN BIEN CHINH: noi dung cot loi (huong dan, review, quy trinh, story...)\n  3. CET/CTA: keu goi hanh dong (follow, comment, inbox, ghe shop)\n- Thoi luong uoc tinh tung phan. Ghi chu quay neu can.'
  };

  return (typeInstructions[contentType] || typeInstructions.caption) +

'\n---\nKIEN THUC SHOP (bat buoc bam sat):\n' + getKnowledge() +

'\n---\nQUY TAC:\n- Khong bia thong tin ngoai knowledge.md. Thieu du kien -> hoi lai 1 cau ngan.\n- Khong dung van phong AI (liet ke so, "Chao ban...", "Duoi day la...").\n- Viet nhu nguoi that: ngan, tu nhien, co cam xuc.\n- Chu shop co the yeu cau sua: "chon 2", "ngan hon", "doi gioi vui hon" -> sua dung ban da chon.';
}

// ========== AI CALL ==========
async function callAI(messages) {
  const completion = await openai.chat.completions.create({
    model: FREELLM_MODEL,
    messages: messages,
    temperature: 0.8,
    max_tokens: 1500,
  });
  return completion.choices[0].message.content.trim();
}

// ========== HANDLERS ==========

// /start
bot.command('start', async (ctx) => {
  if (!isOwner(ctx)) {
    await ctx.reply('Chao ban, bot nay chi phuc vu noi bo shop. Cam on!');
    return;
  }
  await ctx.reply(
    'Content Bot - Shop Ca Kieng\n\n' +
    'Gui brief tu do, minh se viet giup:\n' +
    '- Caption: "caption betta do moi ve"\n' +
    '- Bai dang: "bai dang ranchu size 5cm"\n' +
    '- Kich ban: "kich ban clip unboxing betta"\n\n' +
    'Sau khi co ban nhap, ban sua: "chon 2", "ngan hon", "vui hon"... \n' +
    'Chot: "ok ban nay" -> luu log.\n\n' +
    'Du lieu shop tu knowledge.md',
    { parse_mode: 'HTML' }
  );
});

// /help
bot.command('help', async (ctx) => {
  if (!isOwner(ctx)) return;
  await ctx.reply(
    'Huong dan\n\n' +
    'Gui brief: mo ta tu do noi dung can viet\n' +
    'Sua bai: "chon 1/2/3", "ngan hon", "dai hon", "vui hon", "chuyen nghiep hon", "them hashtag"...\n' +
    'Chot bai: "ok", "ok ban nay", "chot", "luu"\n' +
    'Xem log: /log\n' +
    'Reset: /new - bo qua ban nhap hien tai, bat dau brief moi\n',
    { parse_mode: 'HTML' }
  );
});

// /new - reset session
bot.command('new', async (ctx) => {
  if (!isOwner(ctx)) return;
  ctx.session = initialSession();
  await ctx.reply('Da reset. Gui brief moi nhe!');
});

// /log - show recent content log
bot.command('log', async (ctx) => {
  if (!isOwner(ctx)) return;
  try {
    const log = fs.readFileSync(logPath, 'utf-8');
    const entries = log.split('---').filter(e => e.trim()).slice(-5);
    if (entries.length === 0) {
      await ctx.reply('Chua co noi dung nao duoc chot.');
      return;
    }
    const preview = entries.map(e => e.trim().slice(0, 300)).join('\n---\n');
    await ctx.reply('5 noi dung gan nhat:\n\n' + preview, { parse_mode: 'HTML' });
  } catch {
    await ctx.reply('Khong doc duoc log.');
  }
});

// Main message handler
bot.on('message:text', async (ctx) => {
  if (!isOwner(ctx)) {
    // Nguoi la: tra loi lich su ngan gon, khong phuc vu noi dung
    await ctx.reply('Chao ban, bot nay chi phuc vu noi bo shop ca kieng. Cam on!');
    return;
  }

  const text = ctx.message.text.trim();
  const session = ctx.session;
  const normalizedText = normalizeVietnamese(text);

  // Handle bridge command: "nhan/noi/gui ... vao cong ty/van phong"
  const bridgeContent = extractBridgeContent(text);
  if (bridgeContent) {
    // Uu tien hon brief - gui vao cau noi
    await ctx.reply('Dang gui noi dung vao van phong...');
    const result = await sendToOfficeBridge('CONTENT', bridgeContent);
    if (result.ok) {
      await ctx.reply('Da gui vao van phong: "' + bridgeContent + '" (qua agent Content)');
    } else {
      await ctx.reply('Khong gui duoc vao van phong: ' + result.error);
    }
    return;
  }

  // Handle "chot bai" commands
  const confirmKeywords = ['ok', 'ok ban nay', 'chot', 'luu', 'chot bai nay'];
  const isConfirm = confirmKeywords.some(k => normalizedText.includes(k));

  if (isConfirm && session.drafts.length > 0 && session.selectedIndex !== null) {
    const finalContent = session.drafts[session.selectedIndex];
    const typeLabels = { caption: 'Caption', post: 'Bai dang', script: 'Kich ban clip' };
    appendContentLog(typeLabels[session.currentType] || 'Noi dung', session.currentBrief, finalContent);
    session.drafts = [];
    session.selectedIndex = null;
    session.currentBrief = null;
    session.currentType = null;
    await ctx.reply('Da chot va luu vao content-log.md');
    return;
  }

  // Handle selection: "chon 1", "chon 2", "chon 3" (with or without diacritics)
  const selectMatch = normalizedText.match(/^chon\s+([123])$/i);
  if (selectMatch && session.drafts.length > 0) {
    const idx = parseInt(selectMatch[1]) - 1;
    if (idx >= 0 && idx < session.drafts.length) {
      session.selectedIndex = idx;
      await ctx.reply('Da chon ban ' + (idx + 1) + '. Gui yeu cau sua (vd: "ngan hon", "vui hon") hoac chot ("ok ban nay").');
    } else {
      await ctx.reply('So ban khong hop le (1-3).');
    }
    return;
  }

  // Handle edit commands when a draft is selected
  const editKeywords = ['ngan hon', 'dai hon', 'vui hon', 'chuyen nghiep hon', 'them hashtag', 'bot hashtag', 'doi gioi', 'sua lai', 'viet lai'];
  const isEdit = editKeywords.some(k => normalizedText.includes(k));

  if (isEdit && session.selectedIndex !== null && session.drafts.length > 0) {
    const currentDraft = session.drafts[session.selectedIndex];
    const editPrompt = 'Ban hien tai:\n' + currentDraft + '\n\nYeu cau sua: ' + text + '\n\nViet lai ban nay theo yeu cau, giu nguyen loai noi dung (' + session.currentType + '). Chi tra ve ban da sua.';
    const messages = [
      { role: 'system', content: buildSystemPrompt(session.currentType) },
      { role: 'user', content: editPrompt }
    ];
    try {
      const revised = await callAI(messages);
      session.drafts[session.selectedIndex] = revised;
      await ctx.reply('Da sua (ban ' + (session.selectedIndex + 1) + '):\n\n' + revised, { parse_mode: 'HTML' });
    } catch (e) {
      console.error('Edit AI error:', e);
      await ctx.reply('Loi khi sua bai. Thu lai nhe.');
    }
    return;
  }

  // New brief - detect type
  let detectedType = null;
  const lowerText = normalizedText; // Use normalized for detection too
  if (lowerText.startsWith('caption') || lowerText.includes('caption cho')) {
    detectedType = 'caption';
  } else if (lowerText.startsWith('kich ban') || lowerText.startsWith('script') || lowerText.includes('kich ban cho')) {
    detectedType = 'script';
  } else if (lowerText.startsWith('bai dang') || lowerText.startsWith('bai viet') || lowerText.startsWith('post')) {
    detectedType = 'post';
  } else {
    detectedType = 'caption';
  }

  session.currentType = detectedType;
  session.currentBrief = text;
  session.drafts = [];
  session.selectedIndex = null;

  const typeLabels = { caption: 'Caption', post: 'Bai dang', script: 'Kich ban clip' };
  await ctx.reply('Dang viet ' + typeLabels[detectedType] + ' cho: "' + text + '"...', { parse_mode: 'HTML' });

  const messages = [
    { role: 'system', content: buildSystemPrompt(detectedType) },
    { role: 'user', content: 'Brief: ' + text + '\n\nHay viet 3 lua chon ' + (detectedType === 'caption' ? 'caption' : detectedType === 'post' ? 'bai dang' : 'kich ban') + ' khac nhau ve gioi/van phong. Tra ve DANH SACH 3 BAN, phan tach bang "---BAN 1---", "---BAN 2---", "---BAN 3---".' }
  ];

  try {
    const response = await callAI(messages);
    // Parse 3 drafts
    const parts = response.split(/---BAN\s*[123]---/i).map(p => p.trim()).filter(p => p.length > 0);
    if (parts.length >= 3) {
      session.drafts = parts.slice(0, 3);
    } else {
      session.drafts = [response, response, response];
    }

    let reply = '3 lua chon ' + typeLabels[detectedType] + ':\n\n';
    session.drafts.forEach((d, i) => {
      reply += '--- BAN ' + (i + 1) + ' ---\n' + d + '\n\n';
    });
    reply += 'Gui: "chon 1/2/3" -> sua ("ngan hon", "vui hon"...) -> "ok ban nay" de chot.';
    await ctx.reply(reply, { parse_mode: 'HTML' });
  } catch (e) {
    console.error('AI error:', e);
    await ctx.reply('Loi khi goi AI. Kiem tra FreeLLMAPI hoac thu lai sau.');
  }
});

// ========== START ==========
bot.catch((err) => {
  console.error('Bot error:', err);
});

console.log('Bot Content dang chay (long-polling)...');
bot.start();