/**
 * 用 Chrome DevTools Protocol 驱动无头 Edge 实测前端
 * 覆盖：登录 → 首页（三套教材切换）→ 发音 → 语法 → 答题 → 语法速查 → 进度 → 手机宽度
 * 用法：node server/ui-test.js
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const profile = path.join(os.tmpdir(), 'edge-cdp-' + Date.now());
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
    } catch (e) {}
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

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: BASE });
  await sleep(2500);

  const out = [];
  const log = (k, v) => out.push(k + ': ' + JSON.stringify(v));

  log('登录页', await ev(`!!document.querySelector('#authBody .btn')`));

  log('注册+进首页', await ev(`
    (async()=>{
      const r = await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:'uitest${Date.now() % 100000}',password:'1234'})});
      const d = await r.json();
      if(!d.ok) return '注册失败: '+d.message;
      state.user={id:d.user.id, nick:d.user.nick};
      PROG_READY=false;
      await goHome();
      await new Promise(r=>setTimeout(r,700));
      return {
        侧栏单元数: document.querySelectorAll('#unitList .uitem').length,
        侧栏单元首项: (document.querySelector('#unitList .uitem')||{}).textContent.replace(/\\s+/g,' ').trim(),
        进度条: document.querySelectorAll('#unitList .bar i').length,
        教材数: document.querySelectorAll('#selTb option').length,
        年级选项: [...document.querySelectorAll('#selGrade option')].map(o=>o.textContent),
        单元首项: (document.querySelector('#selUnit option')||{}).textContent,
        单元数: document.querySelectorAll('#selUnit option').length,
        路径卡: document.querySelectorAll('.pathcard').length,
        统计卡: document.querySelectorAll('.kpi').length
      };
    })()
  `));

  /* 切到外研版 */
  log('外研版', await ev(`
    (async()=>{
      onTbChange('fltrp');
      await new Promise(r=>setTimeout(r,700));
      const units=[...document.querySelectorAll('#selUnit option')].map(o=>o.textContent);
      return {
        年级选项: [...document.querySelectorAll('#selGrade option')].map(o=>o.textContent),
        单元总数: units.length,
        上册前3: units.slice(0,3),
        下册前2: units.slice(6,8)
      };
    })()
  `));

  /* 打开外研三上 U2 */
  log('外研三上U2', await ev(`
    (async()=>{
      state.sel.textbook='fltrp'; state.sel.grade=3; state.sel.unit=1;
      await startLesson('pron');
      await new Promise(r=>setTimeout(r,700));
      return {
        面包屑: (document.querySelector('.bread')||{}).textContent.trim().replace(/\\s+/g,' '),
        词数: document.querySelectorAll('.wordcard').length,
        首词: (document.querySelector('.wordcard .w')||{}).textContent
      };
    })()
  `));

  /* 冀教四上 U4 Jobs */
  log('冀教四上U4', await ev(`
    (async()=>{
      state.sel.textbook='jeb'; state.sel.grade=4; state.sel.unit=3;
      await startLesson('gram');
      await new Promise(r=>setTimeout(r,700));
      return {
        面包屑: (document.querySelector('.bread')||{}).textContent.trim().replace(/\\s+/g,' '),
        语法点: (document.querySelector('.grammar h3')||{}).textContent,
        选项: document.querySelectorAll('.choice').length
      };
    })()
  `));

  log('答题', await ev(`
    (async()=>{
      const c=document.querySelectorAll('.choice')[0];
      if(c) c.click();
      const s=document.getElementById('quizSubmit');
      if(s) s.click();
      await new Promise(r=>setTimeout(r,700));
      return (document.getElementById('quizFb')||{}).textContent.slice(0,60);
    })()
  `));

  /* 单元测验：抽题 → 逐题作答 → 交卷 → 出分 */
  log('单元测验', await ev(`
    (async()=>{
      switchStudy('quiz');
      await new Promise(r=>setTimeout(r,1500));
      const total = document.querySelectorAll('.qnav .dots i').length;
      const kinds = [...new Set(QZ.qs.map(q=>q.kind))];
      let guard = 0;
      while(guard++ < 60){
        const fin = [...document.querySelectorAll('.qnav .btn')].find(b=>b.textContent.includes('查看成绩'));
        if(fin && !fin.disabled){ fin.click(); break; }
        const inp = document.getElementById('spellIn');
        if(inp){ inp.value = QZ.qs[QZ.i].answer; qzSpellSubmit(); }
        else {
          const opts = document.querySelectorAll('.qopt:not([disabled])');
          if(opts.length) opts[guard % opts.length].click();
        }
        const next = [...document.querySelectorAll('.qnav .btn')].find(b=>b.textContent.includes('下一题'));
        if(next) next.click();
        await new Promise(r=>setTimeout(r,40));
      }
      await new Promise(r=>setTimeout(r,900));
      return {
        题数: total,
        题型: kinds,
        得分: (document.querySelector('.scorehero .big')||{}).textContent,
        错题回顾: document.querySelectorAll('.qreview .rvitem').length,
        步骤条: document.querySelectorAll('.steps .step').length,
        步骤标记: (document.querySelectorAll('.steps .step')[2]||{}).textContent.replace(/\s+/g,' ').trim()
      };
    })()
  `));

  log('测验后侧栏分数', await ev(`
    (async()=>{
      const it = [...document.querySelectorAll('#unitList .uitem')].find(x=>x.classList.contains('cur'));
      return { 当前项: (it||{}).textContent.replace(/\\s+/g,' ').trim(), 有分数: !!(it&&it.querySelector('.sc')) };
    })()
  `));

  log('语法速查', await ev(`
    (async()=>{
      openGramList();
      await new Promise(r=>setTimeout(r,1500));
      return {
        显示: document.getElementById('gramModal').classList.contains('show'),
        行数: document.querySelectorAll('#gramList .gramrow').length,
        首行: (document.querySelector('#gramList .gramrow')||{}).textContent.replace(/\\s+/g,' ').trim()
      };
    })()
  `));

  log('进度页', await ev(`
    (async()=>{
      closeGramList();
      await goProgress();
      await new Promise(r=>setTimeout(r,600));
      return {
        记录: document.querySelectorAll('.progress-item').length,
        统计块: document.querySelectorAll('.stat .box').length,
        完成度: (document.querySelector('.barlabel b')||{}).textContent
      };
    })()
  `));

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  log('手机首页', await ev(`
    (async()=>{ await goHome(); await new Promise(r=>setTimeout(r,600));
      return { 路径卡: document.querySelectorAll('.pathcard').length,
        横向溢出: document.documentElement.scrollWidth,
        汉堡按钮: getComputedStyle(document.querySelector('.burger')).display }; })()
  `));

  log('手机抽屉', await ev(`
    (async()=>{ toggleSide(true); await new Promise(r=>setTimeout(r,400));
      return { 侧栏打开: document.getElementById('side').classList.contains('open'),
        遮罩: document.getElementById('scrim').classList.contains('show'),
        单元数: document.querySelectorAll('#unitList .uitem').length }; })()
  `));

  log('JS报错', errors.length ? errors.slice(0, 6) : '无');

  fs.writeFileSync('_ui.txt', out.join('\n'), 'utf8');
  out.forEach((s) => console.log(s));

  try { ws.close(); } catch (e) {}
  proc.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
}

main().catch(e => { console.error('测试失败：' + e.message); process.exit(1); });
