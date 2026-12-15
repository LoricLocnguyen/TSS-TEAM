import * as fs from 'fs';
import * as path from 'path';
import { Bot } from 'grammy';

function loadEnv(): void {
  const envPath = path.resolve(__dirname, '../.env');
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

async function main() {
  loadEnv();

  const publicUrl = (process.argv[2] || process.env.TELEGRAM_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const secretToken = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

  if (!botToken) {
    console.error('Lỗi: Chưa cấu hình TELEGRAM_BOT_TOKEN trong apps/server/.env');
    process.exit(1);
  }
  if (!publicUrl || !publicUrl.startsWith('https://')) {
    console.error('Cách dùng: npm --workspace=apps/server run telegram:set-webhook -- https://<dia-chi-tunnel>');
    process.exit(1);
  }
  if (!secretToken) {
    console.error('Lỗi: Chưa cấu hình TELEGRAM_WEBHOOK_SECRET trong apps/server/.env');
    process.exit(1);
  }

  const webhookUrl = `${publicUrl}/api/telegram/webhook`;
  const bot = new Bot(botToken);

  const me = await bot.api.getMe();
  await bot.api.setWebhook(webhookUrl, {
    secret_token: secretToken,
    allowed_updates: ['message'],
  });
  const info = await bot.api.getWebhookInfo();

  console.log('Bot username:', '@' + me.username);
  console.log('Webhook registered:', info.url);
  console.log('Pending update count:', info.pending_update_count);
}

main().catch((err) => {
  console.error('Đăng ký webhook thất bại:', err);
  process.exit(1);
});
