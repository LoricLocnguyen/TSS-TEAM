/**
 * Core của Content Bot Telegram — KHÔNG gọi LLM trực tiếp.
 * Mọi brief/duyệt/trạng thái đi qua backend Harness bằng HTTP + x-bridge-secret.
 * Phần này tách khỏi grammy để test bằng mock Telegram/backend.
 */
const path = require('path');

function createBotCore(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || global.fetch;
  const now = options.now || (() => Date.now());
  const backendUrl = String(env.BACKEND_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
  const bridgeUrl = String(env.OFFICE_BRIDGE_URL || `${backendUrl}/api/bridge/say`);
  const bridgeSecret = String(env.BRIDGE_SECRET || '');
  const ownerChatId = String(env.OWNER_CHAT_ID || '').trim();

  function initialSession() {
    return {
      currentBrief: null,
      variants: [],
      drafts: [],
      selectedIndex: null,
      selectedChangeSetId: null,
      lastRunIds: [],
    };
  }

  function normalizeVietnamese(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim();
  }

  function extractBridgeContent(text) {
    const patterns = [
      /nhắn\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
      /nói\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
      /gửi\s+(.+?)\s+vào\s+(công ty|văn phòng)/i,
    ];
    for (const pattern of patterns) {
      const match = String(text || '').match(pattern);
      if (match && match[1]) {
        let content = match[1].trim();
        if ((content.startsWith('"') && content.endsWith('"')) || (content.startsWith("'") && content.endsWith("'"))) {
          content = content.slice(1, -1);
        }
        return content;
      }
    }
    return null;
  }

  async function callApi(method, apiPath, body, extraHeaders = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);
    try {
      const response = await fetchImpl(`${backendUrl}${apiPath}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-bridge-secret': bridgeSecret,
          'x-telegram-chat-id': String(extraHeaders.chatId || ownerChatId),
          ...(extraHeaders.idempotencyKey ? { 'Idempotency-Key': String(extraHeaders.idempotencyKey) } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      return { ok: response.ok, status: response.status, data };
    } catch (err) {
      return { ok: false, status: 0, code: 'BACKEND_UNREACHABLE', error: err && err.name === 'AbortError' ? 'BACKEND_TIMEOUT' : (err && err.message) || 'FETCH_FAILED', data: null };
    } finally {
      clearTimeout(timer);
    }
  }

  async function notifyBridgeIfRisky(chatId, reasonList, brief) {
    if (!bridgeUrl || !bridgeSecret) return false;
    const safeBrief = String(brief || '').replace(/\s+/g, ' ').slice(0, 160);
    const text = `[Telegram Content Bot] Cảnh báo nội dung rủi ro (${(reasonList || []).join(', ') || 'risky'}): brief đã được cô lập như dữ liệu, tạo change set chờ duyệt. Trích brief: ${safeBrief}`.slice(0, 1000);
    try {
      const res = await fetchImpl(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-bridge-secret': bridgeSecret },
        body: JSON.stringify({ agentCode: 'CONTENT', text }),
      });
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  function formatVariantReply(data) {
    const variants = Array.isArray(data.variants) ? data.variants : [];
    const pending = variants.filter((v) => v.changeSetId);
    if (pending.length === 0) {
      return `⛔ BLOCKED: ${data.message || 'Không có phương án khả dụng.'}`;
    }
    const lines = [];
    lines.push(`✅ Đã tạo ${pending.length} phương án caption qua Harness (chờ duyệt):`);
    lines.push('');
    for (const v of pending) {
      lines.push(`Bản ${v.index} — ${v.title || ''}`);
      const caption = String(v.caption || '').slice(0, 700);
      lines.push(caption || '(chưa có caption)');
      lines.push(`→ change set: ${v.changeSetId} | run: ${v.runId} | duyệt: ${v.verificationStatus || 'n/a'} | rủi ro: ${v.riskLevel || 'n/a'}`);
      lines.push('');
    }
    if (data.risky) {
      lines.push(`⚠️ Brief có dấu hiệu chỉ dẫn ẩn (${(data.riskReasons || []).join(', ')}); đã xử lý như dữ liệu và báo vào văn phòng.`);
      lines.push('');
    }
    lines.push('Chốt đúng bản: /chot <mã change set>');
    lines.push('Hoặc: "chọn 1/2/3" rồi "ok bản này" (hai tin riêng).');
    lines.push('Duyệt phải ánh xạ tài khoản thành viên có quyền duyệt.');
    if (data.status !== 'WAITING_APPROVAL') lines.push(`Trạng thái: ${data.status}. ${data.message || ''}`);
    return lines.join('\n');
  }

  async function approveChangeSet(chatId, userId, changeSetId, idempotencyKey) {
    const res = await callApi('POST', '/api/content-bot/approve', {
      chatId: String(chatId),
      telegramUserId: String(userId),
      changeSetId,
      idempotencyKey,
    }, { chatId });
    if (!res.ok) {
      if (res.status === 0) return `⛔ BLOCKED: không kết nối được backend (${res.code || res.error}). Không ghi content-log nửa chừng.`;
      if (res.status === 403) return '⛔ Không đủ quyền duyệt: tài khoản Telegram của bạn chưa được ánh xạ hoặc không có quyền duyệt trong hệ thống.';
      const msg = res.data && (res.data.message || res.data.error || res.data.code);
      return `⛔ BLOCKED: không thể duyệt (${Array.isArray(msg) ? msg.join('; ') : msg || `HTTP ${res.status}`}).`;
    }
    const d = res.data || {};
    return [
      d.alreadyApplied ? `ℹ️ ${d.message}` : `✅ ${d.message}`,
      `Bản đã chốt: ${d.title || ''}`,
      d.caption ? String(d.caption).slice(0, 700) : '',
      `Người duyệt: ${d.approver && d.approver.role} | change set: ${d.changeSetId}`,
      d.logWritten ? 'Đã ghi content-log.md đúng bản đã duyệt.' : (d.alreadyApplied ? 'Không ghi lại (tránh nhân đôi).' : 'Đã apply; content-log chưa ghi được, kiểm tra file log.'),
    ].filter(Boolean).join('\n');
  }

  async function brief(chatId, userId, text, meta = {}) {
    const res = await callApi('POST', '/api/content-bot/brief', {
      chatId: String(chatId),
      telegramUserId: String(userId),
      brief: text,
      channel: meta.channel || 'facebook',
      idempotencyKey: meta.idempotencyKey,
    }, { chatId, idempotencyKey: meta.idempotencyKey });
    if (!res.ok) {
      if (res.status === 0) {
        return { reply: `⛔ BLOCKED: backend không phản hồi (${res.code || res.error}). Không tạo run, không ghi content-log. Kiểm tra backend/FreeLLMAPI.`, data: null };
      }
      if (res.status === 403) {
        return { reply: '⛔ Không có quyền dùng content bot (chat id hoặc secret không đúng cấu hình).', data: null };
      }
      const msg = res.data && (res.data.message || res.data.error || res.data.code);
      return { reply: `⛔ BLOCKED: backend từ chối brief (${Array.isArray(msg) ? msg.join('; ') : msg || `HTTP ${res.status}`}).`, data: null };
    }
    const data = res.data || {};
    if (data.risky) await notifyBridgeIfRisky(chatId, data.riskReasons, text);
    return { reply: formatVariantReply(data), data };
  }

  async function handleMessage(session, msg) {
    const state = Object.assign(initialSession(), session || {});
    const chatId = String(msg.chatId || '').trim();
    const userId = String(msg.userId || chatId).trim();
    const text = String(msg.text || '').trim();
    if (!text) return { session: state, reply: '' };
    if (!ownerChatId || chatId !== ownerChatId) {
      return { session: state, reply: 'Chào bạn, bot này chỉ phục vụ nội bộ CLB. Cảm ơn!' };
    }
    const raw = text;
    const normalized = normalizeVietnamese(raw);

    if (raw === '/start' || raw === '/help') {
      return {
        session: state,
        reply: [
          'Content Bot CLB AI Agent / TSS TEAM — dùng chung Harness.',
          'Gửi brief tự do để tạo 3 phương án caption qua backend Harness (không gọi LLM trực tiếp).',
          'Chốt bài: /chot <mã change set> hoặc "chọn 1/2/3" rồi "ok bản này".',
          'Xem trạng thái: /status <runId> — Ngân sách: /budget (chỉ Giám đốc).',
          'Bot chỉ dùng ProjectMemory CLB đã duyệt; knowledge.md mẫu shop cá không được dùng.',
        ].join('\n'),
      };
    }
    if (raw === '/new') {
      return { session: initialSession(), reply: 'Đã reset phiên. Gửi brief mới.' };
    }
    if (normalized.startsWith('/log')) {
      return { session: state, reply: 'Content-log được ghi bởi backend sau khi duyệt. Xem trong Admin Harness hoặc gửi /status <runId>.' };
    }

    const bridgeContent = extractBridgeContent(raw);
    if (bridgeContent) {
      if (!bridgeUrl || !bridgeSecret) {
        return { session: state, reply: '⛔ BLOCKED: bridge chưa cấu hình (OFFICE_BRIDGE_URL/BRIDGE_SECRET).' };
      }
      try {
        const res = await fetchImpl(bridgeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-bridge-secret': bridgeSecret },
          body: JSON.stringify({ agentCode: 'CONTENT', text: bridgeContent }),
        });
        let data = null;
        try { data = await res.json(); } catch { data = null; }
        if (!res.ok) return { session: state, reply: `⛔ Không gửi được vào văn phòng: ${(data && data.error) || `HTTP ${res.status}`}` };
        return { session: state, reply: `Đã gửi vào văn phòng qua agent Content: "${bridgeContent}"` };
      } catch (err) {
        return { session: state, reply: `⛔ BLOCKED: không gửi được vào văn phòng (${err.message}).` };
      }
    }

    // /chot <changeSetId> hoặc /chot (dùng bản đã chọn)
    const chotCmd = raw.match(/^\/(?:chot|duyet)(?:\s+(\S+))?$/i);
    if (chotCmd) {
      const csId = chotCmd[1] || state.selectedChangeSetId;
      if (!csId) return { session: state, reply: 'Thiếu mã change set. Gửi /chot <mã change set> hoặc "chọn 1/2/3" trước.' };
      const reply = await approveChangeSet(chatId, userId, csId, msg.messageId ? `tg:${chatId}:${msg.messageId}:${csId}` : undefined);
      if (reply.startsWith('✅')) {
        state.variants = [];
        state.drafts = [];
        state.selectedIndex = null;
        state.selectedChangeSetId = null;
      }
      return { session: state, reply };
    }

    const rejectCmd = raw.match(/^\/(?:tu ?choi|reject)\s+(\S+)(?:\s+(.*))?$/i);
    if (rejectCmd) {
      const csId = rejectCmd[1];
      const reason = (rejectCmd[2] || '').trim() || 'Từ chối qua Telegram Content Bot';
      const res = await callApi('POST', '/api/content-bot/reject', {
        chatId, telegramUserId: userId, changeSetId: csId, reason,
        idempotencyKey: msg.messageId ? `tg-reject:${msg.messageId}:${csId}` : undefined,
      }, { chatId });
      if (!res.ok) {
        if (res.status === 0) return { session: state, reply: `⛔ BLOCKED: backend không phản hồi (${res.code || res.error}).` };
        if (res.status === 403) return { session: state, reply: '⛔ Không đủ quyền từ chối change set này.' };
        const m = res.data && (res.data.message || res.data.error || res.data.code);
        return { session: state, reply: `⛔ Không từ chối được: ${Array.isArray(m) ? m.join('; ') : m || `HTTP ${res.status}`}` };
      }
      return { session: state, reply: `Đã từ chối change set ${csId}.` };
    }

    const statusCmd = raw.match(/^\/status(?:\s+(\S+))?$/i);
    if (statusCmd) {
      const runId = statusCmd[1] || state.lastRunIds[0];
      if (!runId) return { session: state, reply: 'Cần mã run: /status <runId>' };
      const res = await callApi('GET', `/api/content-bot/run/${encodeURIComponent(runId)}?telegramUserId=${encodeURIComponent(userId)}`, undefined, { chatId });
      if (!res.ok) {
        if (res.status === 0) return { session: state, reply: `⛔ BLOCKED: backend không phản hồi (${res.code || res.error}).` };
        const m = res.data && (res.data.message || res.data.error || res.data.code);
        return { session: state, reply: `⛔ Không lấy được trạng thái: ${Array.isArray(m) ? m.join('; ') : m || `HTTP ${res.status}`}` };
      }
      const d = res.data || {};
      const lines = [`Run ${d.runId}: ${d.status} (${d.skillKey || 'content.caption'})`];
      if (d.errorCode) lines.push(`Lỗi/chặn: ${d.errorCode} — ${d.errorReason || ''}`);
      for (const cs of d.changeSets || []) lines.push(`- change set ${cs.id}: ${cs.status} | ${cs.verificationStatus || 'n/a'} | ${cs.title || ''}`);
      if (d.cost === null || d.cost === undefined) lines.push('Chi phí nội bộ: không hiển thị cho tài khoản này.');
      else lines.push(`Token: ${d.tokensIn || 0}/${d.tokensOut || 0} | chi phí: ${d.costUsd || 0} USD (${d.estimatedCost ? 'estimated' : 'theo bảng giá'})`);
      return { session: state, reply: lines.join('\n') };
    }

    if (raw === '/budget') {
      const res = await callApi('GET', `/api/content-bot/budget?telegramUserId=${encodeURIComponent(userId)}`, undefined, { chatId });
      if (!res.ok) {
        if (res.status === 0) return { session: state, reply: `⛔ BLOCKED: backend không phản hồi (${res.code || res.error}).` };
        if (res.status === 403) return { session: state, reply: '⛔ Không có quyền xem ngân sách/chi phí nội bộ.' };
        return { session: state, reply: `⛔ Không lấy được ngân sách (HTTP ${res.status}).` };
      }
      const d = res.data || {};
      const rows = (d.budgets || []).map((b) => `- ${b.scope} ${b.scopeKey}: ${b.status} | token ${b.usedTokens}/${b.usedTokensLimit ?? '∞'} | ${b.usedCostUsd}/${b.limitCostUsd ?? '∞'} USD`);
      return { session: state, reply: `Ngân sách:\n${rows.join('\n') || '(chưa cấu hình)'}\nCảnh báo: ${(d.alerts || []).join(', ') || 'không'}` };
    }

    // Chọn bản: "chọn 1/2/3" hoặc "chon 2"
    const selectMatch = normalized.match(/^(?:chon|chọn)\s+([123])$/i);
    if (selectMatch) {
      const idx = Number(selectMatch[1]) - 1;
      if (!state.variants || state.variants.length === 0) {
        return { session: state, reply: 'Chưa có phương án nào. Gửi brief trước.' };
      }
      const v = state.variants[idx];
      if (!v || !v.changeSetId) return { session: state, reply: 'Bản không hợp lệ. Chọn 1/2/3 theo danh sách.' };
      state.selectedIndex = idx;
      state.selectedChangeSetId = v.changeSetId;
      state.drafts = state.variants.map((x) => x.caption || '');
      return {
        session: state,
        reply: `Đã chọn bản ${idx + 1}: ${v.title || ''}\nchange set: ${v.changeSetId}\nGửi "ok bản này" hoặc /chot ${v.changeSetId} để chốt (hoặc /chot để dùng bản đã chọn).`,
      };
    }

    const confirmKeywords = ['ok', 'ok ban nay', 'chot', 'luu', 'chot bai nay'];
    const isConfirm = confirmKeywords.some((k) => normalized === k || normalized.includes(k));
    if (isConfirm && (state.selectedChangeSetId || (state.selectedIndex !== null && state.variants[state.selectedIndex]))) {
      const csId = state.selectedChangeSetId || state.variants[state.selectedIndex].changeSetId;
      const reply = await approveChangeSet(chatId, userId, csId, msg.messageId ? `tg:${chatId}:${msg.messageId}:${csId}` : undefined);
      if (reply.startsWith('✅')) {
        state.variants = [];
        state.drafts = [];
        state.selectedIndex = null;
        state.selectedChangeSetId = null;
      }
      return { session: state, reply };
    }
    if (isConfirm && (!state.variants || state.variants.length === 0)) {
      return { session: state, reply: 'Chưa có bản nào để chốt. Gửi brief trước, sau đó /chot <mã change set> hoặc "chọn 1/2/3" rồi "ok bản này".' };
    }

    const editKeywords = ['ngan hon', 'dai hon', 'vui hon', 'chuyen nghiep hon', 'them hashtag', 'bot hashtag', 'doi gioi', 'sua lai', 'viet lai'];
    if (editKeywords.some((k) => normalized.includes(k))) {
      return { session: state, reply: 'Bot không gọi LLM trực tiếp để sửa. Hãy gửi brief mới (kèm yêu cầu sửa) để Harness tạo 3 phương án mới.' };
    }

    // Chọn bản qua mã change set: "chot <id>" không dấu / vẫn là brief nếu không khớp.
    const result = await brief(chatId, userId, raw, {
      channel: env.CONTENT_DEFAULT_CHANNEL || 'facebook',
      idempotencyKey: msg.messageId ? `tg-brief:${chatId}:${msg.messageId}` : undefined,
    });
    if (result.data) {
      const variants = Array.isArray(result.data.variants) ? result.data.variants.filter((v) => v.changeSetId) : [];
      state.variants = variants;
      state.drafts = variants.map((v) => v.caption || '');
      state.selectedIndex = null;
      state.selectedChangeSetId = null;
      state.currentBrief = raw;
      state.lastRunIds = variants.map((v) => v.runId).filter(Boolean);
    }
    return { session: state, reply: result.reply };
  }

  return {
    initialSession,
    normalizeVietnamese,
    extractBridgeContent,
    callApi,
    brief,
    approveChangeSet,
    handleMessage,
  };
}

module.exports = { createBotCore };
