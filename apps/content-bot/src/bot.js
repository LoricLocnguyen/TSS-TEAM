require('dotenv').config();
const { Bot, session } = require('grammy');
const { createBotCore } = require('./core');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_CONTENT_BOT_TOKEN;
if (!TELEGRAM_BOT_TOKEN) {
  console.error('ERROR: Thiếu TELEGRAM_CONTENT_BOT_TOKEN trong .env');
  process.exit(1);
}

const core = createBotCore({ env: process.env });
const bot = new Bot(TELEGRAM_BOT_TOKEN);
bot.use(session({ initial: core.initialSession }));

bot.on('message:text', async (ctx) => {
  const chatId = ctx.chat && ctx.chat.id;
  const userId = ctx.from && ctx.from.id;
  const text = ctx.message && ctx.message.text;
  if (!text) return;
  const result = await core.handleMessage(ctx.session, {
    chatId,
    userId,
    text,
    messageId: ctx.message.message_id,
  });
  if (result.session) ctx.session = result.session;
  if (result.reply) await ctx.reply(result.reply);
});

bot.catch((err) => {
  console.error('Bot error:', err && err.message ? err.message : err);
});

console.log('Content Bot (Harness-only) đang chạy long-polling...');
bot.start();
