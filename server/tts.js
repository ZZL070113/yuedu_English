/**
 * 服务端语音合成代理
 *
 * 为什么需要：Web Speech API（speechSynthesis）在国内手机浏览器上不可靠 ——
 * Android 微信/UC/夸克等常返回空的 getVoices()，拿不到英文音色就只能哑着。
 * 这里把单词/句子转成 MP3 由服务端返回，前端用 <audio> 播放，任何浏览器都能出声。
 *
 * 上游：有道词典发音接口（免费、无需 Key、支持中英），失败时退回 Google TTS。
 * 缓存：内存 Map，同一句话只回源一次。
 */

const https = require('node:https');

const CACHE = new Map();
const CACHE_MAX = 400;          // 约 400 条音频，占用几 MB 内存
const MAX_LEN = 300;            // 超长文本截断，避免被当代理刷
const TIMEOUT = 6000;

/** 允许的字符：英文、数字、常用标点、中文。防止被当成任意 URL 代理 */
const ALLOWED = /^[A-Za-z0-9\u4e00-\u9fa5 .,!?'"()\-:;/&%$#@*+\[\]]+$/;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
}

/** 下载音频，最多跟两层跳转 */
function fetchAudio(url, redirects) {
  const left = redirects == null ? 2 : redirects;
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      timeout: TIMEOUT,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Accept': 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8'
      }
    }, (res) => {
      const code = res.statusCode;
      if (code >= 300 && code < 400 && res.headers.location && left > 0) {
        res.resume();
        return resolve(fetchAudio(new URL(res.headers.location, url).toString(), left - 1));
      }
      if (code !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + code));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > 3 * 1024 * 1024) { req.destroy(new Error('音频过大')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        if (!chunks.length) return reject(new Error('空响应'));
        resolve({ buf: Buffer.concat(chunks), type: res.headers['content-type'] || 'audio/mpeg' });
      });
    });
    req.on('timeout', () => req.destroy(new Error('上游超时')));
    req.on('error', reject);
  });
}

/** 有道：type=2 美音，type=1 英音 */
function youdaoUrl(text, type) {
  return 'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(text) + '&type=' + type;
}

/** 兜底：Google 翻译 TTS */
function googleUrl(text) {
  return 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=' +
    encodeURIComponent(text);
}

async function synthesize(text, type) {
  const key = type + '|' + text;
  const hit = CACHE.get(key);
  if (hit) return hit;

  let audio;
  try {
    audio = await fetchAudio(youdaoUrl(text, type));
  } catch (e1) {
    try {
      audio = await fetchAudio(googleUrl(text));
    } catch (e2) {
      const err = new Error('语音生成失败：' + e1.message + ' / ' + e2.message);
      err.statusCode = 502;
      throw err;
    }
  }

  if (CACHE.size >= CACHE_MAX) CACHE.clear();   // 简单淘汰，够用
  CACHE.set(key, audio);
  return audio;
}

/**
 * 处理 GET /api/tts?w=hello&t=2
 * 命中缓存直接返回，否则回源并缓存 7 天。
 */
async function handleTts(req, res, params) {
  const text = clean(params.get('w'));
  const type = params.get('t') === '1' ? 1 : 2;

  const fail = (code, msg) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, message: msg }));
  };

  if (!text) return fail(400, '缺少 w 参数');
  if (!ALLOWED.test(text)) return fail(400, '文本包含不支持的字符');

  try {
    const audio = await synthesize(text, type);
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': audio.buf.length,
      'Cache-Control': 'public, max-age=604800',
      'X-TTS-Source': 'youdao'
    });
    res.end(audio.buf);
  } catch (e) {
    console.warn('[TTS] ' + e.message + ' | text=' + text.slice(0, 40));
    fail(e.statusCode || 502, e.message);
  }
}

module.exports = { handleTts };
