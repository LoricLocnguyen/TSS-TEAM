const fs = require('fs');
const path = require('path');

// Duong dan tinh tu thu muc apps/content-bot (khong hardcode duong dan tuyet doi)
const knowledgePath = path.join(__dirname, '..', 'knowledge.md');

let cachedContent = null;
let cachedMtimeMs = -1;
let cachedSize = -1;

/**
 * Doc knowledge.md va tu nap lai khi file thay doi (mtime/size).
 * Goi ham nay moi lan xu ly brief de noi dung sua tren web duoc dung ngay,
 * khong can restart bot.
 */
function getKnowledge() {
  let stat;
  try {
    stat = fs.statSync(knowledgePath);
  } catch (e) {
    if (cachedContent !== null) {
      console.error('[knowledge] Khong stat duoc knowledge.md, dung ban da nap truoc do:', e.message);
      return cachedContent;
    }
    throw e;
  }

  if (cachedContent !== null && stat.mtimeMs === cachedMtimeMs && stat.size === cachedSize) {
    return cachedContent;
  }

  let content;
  try {
    content = fs.readFileSync(knowledgePath, 'utf-8');
  } catch (e) {
    if (cachedContent !== null) {
      console.error('[knowledge] Khong doc duoc knowledge.md, dung ban da nap truoc do:', e.message);
      return cachedContent;
    }
    throw e;
  }

  if (cachedContent !== null) {
    console.log('[knowledge] knowledge.md thay doi -> da nap lai (' + content.length + ' ky tu)');
  }
  cachedContent = content;
  cachedMtimeMs = stat.mtimeMs;
  cachedSize = stat.size;
  return cachedContent;
}

module.exports = { knowledgePath, getKnowledge };
