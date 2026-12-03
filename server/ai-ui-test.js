/**
 * 学习陪伴 AI（悦悦）端到端实测：CDP 驱动无头 Edge
 * 覆盖：面板打开 → 学情条 → 学情检测报告 → 流式对话 → 英文可点读 → 手机宽度
 * 用法：node server/ai-ui-test.js
 * 产物：_ai-desktop.png / _ai-mobile.png / _ai-report.png
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9334;
const BASE = 'http://127.0.0.1:3000';
const profile = path.join(os.tmpdir(), 'edge-ai-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const proc = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--disable-extensions', '--mute-audio', 'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const j = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json();
      if (j.webSocketDebuggerUrl) { wsUrl = j.webSocketDebuggerUrl; break; }
    } catch (e) { }
  }
  if (!wsUrl) throw new Error('无法连接无头浏览器调试端口');

  const nt = await (await fetch('http://127.0.0.1:' + PORT + '/json/new?' + BASE, { method: 'PUT' })).json();
  const ws = new WebSocket(nt.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push('EXCEPTION: ' + ((msg.params.exceptionDetails.exception || {}).description || msg.params.exceptionDetails.text));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('CONSOLE: ' + msg.params.args.map(a => a.value || a.description || '').join(' '));
    }
  });

  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

  const send = (method, params) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, (m) => resolve(m.result || m));
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return { error: r.exceptionDetails.text };
    return r.result && r.result.value;
  };

  const shot = async (file) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE });
  await sleep(2200);

  const out = [];
  const log = (k, v) => { out.push(k + ': ' + JSON.stringify(v)); console.log(k + ':', v); };

  /* 1. 注册 + 造 4 条学习记录（五年级） */
  log('准备账号', await ev(`
    (async()=>{
      const u = 'aiui' + (Date.now() % 100000);
      const r = await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:u,password:'1234'})});
      const d = await r.json();
      if(!d.ok) return '注册失败: '+d.message;
      state.user = {id:d.user.id, nick:d.user.nick};
      for (const [k,s] of [['pep_5_0_1',95],['pep_5_0_2',72],['pep_5_0_3',68],['pep_5_0_4',88]]) {
        await fetch('/api/progress',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
          body:JSON.stringify({unit_key:k,textbook:'人教版 PEP',grade:'五年级',theme:'record',score:s})});
      }
      state.sel = {textbook:'pep', grade:5, unit:2};
      await goHome();
      await new Promise(r=>setTimeout(r,800));
      return { nick:d.user.nick, 首页: !!document.querySelector('.pathcard') };
    })()
  `));

  /* 2. 打开悦悦面板 */
  await sleep(300);
  await shot('_ai-home.png');
  log('首页悬浮球', await ev(`
    (()=>({
      悬浮球: !!document.querySelector('.ai-fab'),
      提示气泡: getComputedStyle(document.getElementById('aiTip')).display !== 'none',
      红点: getComputedStyle(document.getElementById('aiDot')).display !== 'none'
    }))()
  `));
  log('打开面板', await ev(`
    (async()=>{
      aiToggle(true);
      await new Promise(r=>setTimeout(r,1500));
      return {
        面板: document.getElementById('aiPanel').classList.contains('show'),
        学情条: [...document.querySelectorAll('#aiStrip .it')].map(e=>e.textContent.trim()),
        快捷词: document.querySelectorAll('.ai-chip').length,
        欢迎语: (document.querySelector('.ai-empty p')||{}).innerText
      };
    })()
  `));
  await sleep(500);
  await shot('_ai-desktop.png');

  /* 3. 学情检测报告 */
  log('学情报告', await ev(`
    (async()=>{
      await aiReport();
      await new Promise(r=>setTimeout(r,1500));
      const card = document.querySelector('.ai-report');
      if(!card) return '无报告卡片';
      return {
        掌握度: (card.querySelector('.rp-ring span')||{}).textContent,
        结论: (card.querySelector('.rp-headline')||{}).textContent,
        等级: (card.querySelector('.rp-level')||{}).textContent,
        分节: [...card.querySelectorAll('.rp-sec h4')].map(h=>h.textContent),
        条目: card.querySelectorAll('.rp-item').length,
        计划: [...card.querySelectorAll('.rp-plan .row')].map(r=>r.textContent.replace(/\\s+/g,' ').trim()),
        下一站: (card.querySelector('.rp-focus .box')||{}).innerText,
        按钮: [...card.querySelectorAll('.rp-actions button')].map(b=>b.textContent)
      };
    })()
  `));
  await sleep(400);
  await ev(`(()=>{const c=document.querySelector('.ai-report'); if(c) c.scrollIntoView({block:'start'}); return 1;})()`);
  await sleep(300);
  await shot('_ai-report.png');

  /* 4. 流式对话 */
  log('流式对话', await ev(`
    (async()=>{
      const t0 = Date.now();
      aiSend('我哪个单元最差？给我一个今天就能做的练习');
      // 等流式结束：发送按钮恢复可用
      for(let i=0;i<120;i++){
        await new Promise(r=>setTimeout(r,250));
        if(!document.getElementById('aiSend').disabled) break;
      }
      const bubbles = [...document.querySelectorAll('.ai-msg.ai .ai-bubble')];
      const last = bubbles[bubbles.length-1];
      return {
        耗时毫秒: Date.now()-t0,
        消息数: document.querySelectorAll('.ai-msg').length,
        回复: (last.innerText||'').replace(/\\s+/g,' ').slice(0,220),
        可点英文: last.querySelectorAll('.enw').length,
        朗读按钮: !!(last.querySelector('.ai-meta button'))
      };
    })()
  `));
  await sleep(400);
  await shot('_ai-chat.png');

  /* 5. 点英文单词是否触发朗读（不验证声音，只验证不报错） */
  log('点读英文', await ev(`
    (()=>{
      const w = document.querySelector('.ai-msg.ai:last-child .enw');
      if(!w) return '无可点单词';
      w.click();
      return { 单词: w.textContent, 语音引擎: TTS.voiceName };
    })()
  `));

  /* 6. 手机宽度 */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  log('手机端', await ev(`
    (async()=>{
      await new Promise(r=>setTimeout(r,400));
      const p = document.getElementById('aiPanel').getBoundingClientRect();
      return {
        面板宽: Math.round(p.width), 面板高: Math.round(p.height),
        横向溢出: document.documentElement.scrollWidth,
        输入框可见: document.querySelector('.ai-input').getBoundingClientRect().bottom <= 844
      };
    })()
  `));
  await shot('_ai-mobile.png');

  log('JS报错', errors.length ? errors.slice(0, 8) : '无');

  fs.writeFileSync('_ai-ui.txt', out.join('\n'), 'utf8');

  try { ws.close(); } catch (e) { }
  proc.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { }
  process.exit(0);
}

main().catch(e => { console.error('测试失败：' + e.message); process.exit(1); });
