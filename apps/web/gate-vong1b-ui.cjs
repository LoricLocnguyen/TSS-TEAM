/* Cổng nghiệm thu UI Vòng 1B: bấm thật trên UI với dữ liệu demo isDemo, rồi dọn sạch DB dev.
 * Không in mã thành viên, token hay secret. */
const fs = require('fs');
const path = require('path');
const { chromium, request } = require('@playwright/test');
const { PrismaClient } = require('@prisma/client');

const repoRoot = path.resolve(__dirname, '..', '..');
const envPath = path.join(repoRoot, 'apps', 'server', '.env');
for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#') || !t.includes('=')) continue;
  const k = t.slice(0, t.indexOf('=')).trim();
  const v = t.slice(t.indexOf('=') + 1).trim().replace(/^"|"$/g, '');
  if (!process.env[k]) process.env[k] = v;
}

const WEB = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3001/api';
const OUT = path.join(repoRoot, 'docs', 'screenshots');
const prisma = new PrismaClient();
const created = { csIds: [], runIds: [], entryIds: [] };
const results = {};

function assert(cond, message) {
  if (!cond) throw new Error(`GATE_FAIL: ${message}`);
}

async function apiLogin(memberCode) {
  const res = await fetch(`${API}/auth/web-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberCode }),
  });
  assert(res.ok, `login API HTTP ${res.status}`);
  return res.json();
}

async function uiLogin(page, memberCode) {
  await page.goto(`${WEB}/?visit=clb`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Đăng nhập/ }).click();
  await page.getByPlaceholder('Nhập mã thành viên').fill(memberCode);
  await page.getByRole('button', { name: 'Vào phòng' }).click();
  await page.getByTestId('member-dock').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1200);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  let legacyCleaned = 0;
  try {
    const director = await prisma.agent.findUnique({ where: { role: 'DIRECTOR' } });
    const content = await prisma.agent.findUnique({ where: { role: 'CONTENT' } });
    const marketing = await prisma.agent.findUnique({ where: { role: 'MARKETING' } });
    assert(director && content && marketing, 'missing seeded agents');
    const [dCode, cCode] = await Promise.all([
      prisma.memberCode.findUnique({ where: { agentId: director.id } }),
      prisma.memberCode.findUnique({ where: { agentId: content.id } }),
    ]);
    assert(dCode && cCode, 'missing member codes');

    // Dữ liệu demo gắn isDemo=true.
    const oldTitle = '[DEMO-GATE] Tiêu đề cũ';
    const oldCaption = 'Caption cũ [DEMO-GATE] trước khi áp dụng.';
    const oldChannel = 'facebook';
    const newTitle = '[DEMO-GATE] Tiêu đề mới một phần';
    const newCaption = 'Caption mới [DEMO-GATE] đã được duyệt một phần.';
    const newChannel = 'tiktok';
    const entry = await prisma.contentEntry.create({
      data: { title: oldTitle, caption: oldCaption, channel: oldChannel, brief: 'Brief cũ [DEMO-GATE]', status: 'DRAFT', isDemo: true },
    });
    created.entryIds.push(entry.id);
    const run = await prisma.run.create({
      data: {
        agentId: content.id, requesterId: content.id, requesterRole: 'CONTENT', skillKey: 'content.caption',
        goal: 'Brief demo [DEMO-GATE]', status: 'WAITING_APPROVAL', isDemo: true,
        tokensIn: 120, tokensOut: 60, costUsd: 0.00072, estimatedCost: true,
        input: { brief: 'Brief demo [DEMO-GATE]' }, output: { changeSetId: 'pending' },
      },
    });
    created.runIds.push(run.id);
    const before = { title: oldTitle, caption: oldCaption, channel: oldChannel };
    const cs = await prisma.changeSet.create({
      data: {
        kind: 'CAPTION', title: '[DEMO-GATE] Đề xuất caption', summary: 'Dữ liệu demo cổng nghiệm thu Vòng 1B',
        agentId: content.id, requesterId: content.id, requesterRole: 'CONTENT', skillKey: 'content.caption', runId: run.id,
        targetType: 'CONTENT_ENTRY', targetId: entry.id, riskLevel: 'LOW', status: 'PENDING_APPROVAL',
        verificationStatus: 'PASS', verification: { status: 'PASS', checks: { schema: true, pricing: true, sourcing: true, secret: true }, findings: [] },
        tokensIn: 120, tokensOut: 60, costUsd: 0.00072,
        proposedData: { title: newTitle, caption: newCaption, channel: newChannel }, beforeData: before, isDemo: true,
        items: {
          create: [
            { itemKey: 'title', label: 'Tiêu đề', before: oldTitle, after: newTitle },
            { itemKey: 'caption', label: 'Nội dung caption', before: oldCaption, after: newCaption },
            { itemKey: 'channel', label: 'Kênh đăng', before: oldChannel, after: newChannel },
          ],
        },
      },
    });
    created.csIds.push(cs.id);
    const csMkt = await prisma.changeSet.create({
      data: {
        kind: 'POST', title: '[DEMO-GATE] Marketing riêng tư', summary: 'Dữ liệu demo member khác',
        agentId: marketing.id, requesterId: marketing.id, requesterRole: 'MARKETING', skillKey: 'marketing.plan',
        targetType: 'CONTENT_ENTRY', riskLevel: 'LOW', status: 'PENDING_APPROVAL', verificationStatus: 'PASS',
        verification: { status: 'PASS', checks: {}, findings: [] }, proposedData: { title: 'Marketing riêng', caption: 'Không được lộ cho Content' },
        isDemo: true, items: { create: [{ itemKey: 'caption', label: 'Caption', before: null, after: 'Không được lộ cho Content' }] },
      },
    });
    created.csIds.push(csMkt.id);

    // 1) Guest: không thấy nội dung nội bộ, API Harness 403.
    const reqCtx = await request.newContext();
    assert((await reqCtx.get(`${API}/agents`)).status() === 200, 'guest /agents');
    for (const p of ['/harness/overview', '/harness/change-sets', '/harness/runs', '/harness/content-entries']) {
      assert((await reqCtx.get(`${API}${p}`)).status() === 403, `guest ${p} must be 403`);
    }
    await reqCtx.dispose();

    const guestPage = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await guestPage.goto(`${WEB}/?visit=clb`, { waitUntil: 'domcontentloaded' });
    await guestPage.getByTestId('selected-agent-card').waitFor({ state: 'visible', timeout: 25000 });
    await guestPage.waitForTimeout(1500);
    const guestText = await guestPage.locator('body').innerText();
    for (const secretText of ['[DEMO-GATE]', oldCaption, newCaption, 'Token vào', 'Chi phí:', 'Brief cũ']) {
      assert(!guestText.includes(secretText), `guest page leaks ${secretText}`);
    }
    const cardBox = await guestPage.getByTestId('selected-agent-card').boundingBox();
    const mapBox = await guestPage.getByTestId('minimap').boundingBox();
    if (cardBox && mapBox) {
      const overlap = !(cardBox.x + cardBox.width <= mapBox.x || mapBox.x + mapBox.width <= cardBox.x || cardBox.y + cardBox.height <= mapBox.y || mapBox.y + mapBox.height <= cardBox.y);
      assert(!overlap, 'minimap still overlaps selected-agent card');
    }
    await guestPage.screenshot({ path: path.join(OUT, 'gate-01-guest-card-fixed.png') });
    await guestPage.close();
    results.guestNoInternalLeak = true;
    results.minimapNoOverlap = true;

    // 2) API member: chỉ thấy của mình; Content approver tắt -> 403.
    const contentLogin = await apiLogin(cCode.code);
    const contentToken = contentLogin.token;
    const listRes = await fetch(`${API}/harness/change-sets?limit=100`, { headers: { Authorization: `Bearer ${contentToken}` } });
    assert(listRes.ok, 'content list change sets');
    const list = await listRes.json();
    assert(list.some((x) => x.id === cs.id), 'content sees own change set');
    assert(!list.some((x) => x.id === csMkt.id), 'content must not see marketing change set');
    assert(list.every((x) => x.requesterId === content.id), 'content list only own');
    const approveForbidden = await fetch(`${API}/harness/change-sets/${cs.id}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${contentToken}` }, body: '{}',
    });
    assert(approveForbidden.status === 403, `content approver off must be 403, got ${approveForbidden.status}`);
    results.memberOnlyOwn = true;
    results.contentApproverOff403 = true;

    // 3) Member UI: tab Harness chỉ có của mình.
    const memberPage = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await uiLogin(memberPage, cCode.code);
    await memberPage.getByRole('button', { name: '🧠 Harness', exact: true }).click();
    await memberPage.getByTestId('member-harness-panel').waitFor({ state: 'visible', timeout: 15000 });
    await memberPage.waitForTimeout(1000);
    const memberText = await memberPage.locator('[data-testid="member-harness-panel"]').innerText();
    assert(memberText.includes('[DEMO-GATE] Đề xuất caption'), 'member harness shows own change set');
    assert(!memberText.includes('[DEMO-GATE] Marketing riêng tư'), 'member harness must not show other member change set');
    await memberPage.screenshot({ path: path.join(OUT, 'gate-02-member-harness.png') });
    await memberPage.close();
    results.memberUiOnlyOwn = true;

    // 4) Director UI: mở Admin Harness -> hàng đợi -> xem trước/sau -> duyệt một phần -> apply -> undo.
    const dirPage = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    dirPage.on('dialog', (d) => d.accept());
    await uiLogin(dirPage, dCode.code);
    await dirPage.getByRole('button', { name: /Quản trị/ }).click();
    await dirPage.getByRole('button', { name: '🧠 Harness', exact: true }).click();
    await dirPage.getByRole('button', { name: /Hàng đợi duyệt/ }).click();
    await dirPage.getByTestId('approval-list').waitFor({ state: 'visible', timeout: 20000 });
    await dirPage.getByRole('button', { name: /\[DEMO-GATE\] Đề xuất caption/ }).click();
    await dirPage.getByTestId('approval-detail').waitFor({ state: 'visible', timeout: 10000 });
    const detailText = await dirPage.getByTestId('approval-detail').innerText();
    assert(detailText.includes(oldCaption) && detailText.includes(newCaption), 'before/after preview shown');
    await dirPage.screenshot({ path: path.join(OUT, 'gate-03-approval-before-after.png') });
    results.beforeAfterPreview = true;

    await dirPage.locator('[data-testid="cs-item-caption"] input[type="checkbox"]').check();
    await dirPage.getByTestId('btn-approve-partial').click();
    await dirPage.getByTestId('approval-notice').waitFor({ state: 'visible', timeout: 15000 });
    await dirPage.waitForTimeout(1000);
    const afterApprove = await prisma.changeSet.findUnique({ where: { id: cs.id }, include: { items: true, approvals: true } });
    assert(afterApprove.status === 'PARTIALLY_APPROVED', 'UI partial approve status');
    assert(afterApprove.approvals.length === 1, 'one approval record');
    assert(afterApprove.items.find((i) => i.itemKey === 'caption').approved === true, 'caption approved');
    assert(afterApprove.items.find((i) => i.itemKey === 'title').approved === false, 'title not approved');
    await dirPage.screenshot({ path: path.join(OUT, 'gate-04-approval-partial.png') });

    await dirPage.getByTestId('btn-apply').waitFor({ state: 'visible', timeout: 10000 });
    await dirPage.getByTestId('btn-apply').click();
    await dirPage.getByTestId('btn-undo').waitFor({ state: 'visible', timeout: 15000 });
    await dirPage.waitForTimeout(700);
    const afterApply = await prisma.contentEntry.findUnique({ where: { id: entry.id } });
    assert(afterApply.caption === newCaption, 'apply writes approved caption');
    assert(afterApply.title === oldTitle, 'apply keeps unapproved title');
    assert(afterApply.channel === oldChannel, 'apply keeps unapproved channel');
    await dirPage.screenshot({ path: path.join(OUT, 'gate-05-approval-applied.png') });

    await dirPage.getByTestId('btn-undo').click();
    await dirPage.waitForTimeout(1500);
    const afterUndoCs = await prisma.changeSet.findUnique({ where: { id: cs.id } });
    assert(afterUndoCs.status === 'UNDONE', 'UI undo status');
    const afterUndo = await prisma.contentEntry.findUnique({ where: { id: entry.id } });
    assert(afterUndo.caption === oldCaption && afterUndo.title === oldTitle && afterUndo.channel === oldChannel, 'undo restores old content');
    assert(afterUndo.status === 'DRAFT', 'undo restores old status');
    await dirPage.screenshot({ path: path.join(OUT, 'gate-06-approval-undone.png') });
    await dirPage.close();
    results.uiPartialApplyUndo = true;
    console.log('GATE_UI=PASS');
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
    // Dọn sạch dữ liệu demo khỏi DB dev.
    try {
      const allCs = [...created.csIds];
      const auditTargets = [...created.csIds, ...created.runIds, ...created.entryIds];
      await prisma.idempotencyRecord.deleteMany({ where: { OR: allCs.map((id) => ({ scope: { contains: id } })) } });
      await prisma.auditLog.deleteMany({ where: { OR: auditTargets.map((id) => ({ targetId: id })) } });
      await prisma.trashEntry.deleteMany({ where: { entityId: { in: created.entryIds } } });
      await prisma.approval.deleteMany({ where: { changeSetId: { in: allCs } } });
      await prisma.changeSet.deleteMany({ where: { id: { in: allCs } } });
      await prisma.run.deleteMany({ where: { id: { in: created.runIds } } });
      await prisma.contentEntry.deleteMany({ where: { id: { in: created.entryIds } } });
      await prisma.contentEntry.deleteMany({ where: { isDemo: true } });
      await prisma.changeSet.deleteMany({ where: { isDemo: true } });
      await prisma.run.deleteMany({ where: { isDemo: true } });
      // Dọn 2 change set demo còn sót từ lần chụp Vòng 1B trước (không có run/entry thật liên kết).
      const legacy = await prisma.changeSet.findMany({ where: { title: { in: ['Workshop AI tháng 12', 'Thông báo họp CLB tháng 12'] }, targetId: null } });
      for (const row of legacy) {
        const linkedRun = row.runId ? await prisma.run.findUnique({ where: { id: row.runId } }) : null;
        const linkedEntry = row.targetId ? await prisma.contentEntry.findUnique({ where: { id: row.targetId } }) : null;
        if (!linkedRun && !linkedEntry) {
          await prisma.auditLog.deleteMany({ where: { targetType: 'change_set', targetId: row.id } });
          await prisma.changeSet.delete({ where: { id: row.id } });
          legacyCleaned++;
        }
      }
      const remain = {
        demoEntries: await prisma.contentEntry.count({ where: { isDemo: true } }),
        demoChangeSets: await prisma.changeSet.count({ where: { isDemo: true } }),
        demoRuns: await prisma.run.count({ where: { isDemo: true } }),
      };
      console.log(JSON.stringify({ cleanup: { ...remain, legacyCleaned } }));
      assert(remain.demoEntries === 0 && remain.demoChangeSets === 0 && remain.demoRuns === 0, 'demo cleanup incomplete');
    } finally {
      await prisma.$disconnect();
    }
  }
})().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
