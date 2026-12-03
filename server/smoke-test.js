/**
 * 接口冒烟测试：node server/smoke-test.js
 * 需先启动服务（node server/server.js）
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3000';

let cookie = '';
async function call(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  const res = await fetch(BASE + path, { ...opts, headers });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { status: res.status, data };
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  -> ' + JSON.stringify(extra) : '')); }
}

(async () => {
  const user = '测试小明';
  const pwd = '1234';

  console.log('\n[1] 静态首页');
  const home = await fetch(BASE + '/');
  const html = await home.text();
  check('返回 200', home.status === 200, home.status);
  check('页面含「悦读英语」', html.includes('悦读英语'));

  console.log('\n[2] 健康检查');
  const h = await call('/api/health');
  check('status=up', h.data && h.data.status === 'up', h.data);
  check('数据库名 EnglishUser', h.data && h.data.db === 'EnglishUser', h.data);

  console.log('\n[3] 注册');
  let r = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: user, password: pwd })
  });
  // 昵称是固定值（方便在库里认人），上次跑完会留在库里；残留时改走登录，保证可重复执行
  const reused = !r.data || r.data.ok !== true;
  if (reused) {
    r = await call('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: user, password: pwd })
    });
  }
  check(reused ? '账号已存在，复用并登录' : '注册成功', r.data && r.data.ok === true, r.data);
  check('中文昵称未乱码', r.data && r.data.user && r.data.user.nick === user, r.data);

  console.log('\n[4] 重复注册被拒');
  const dup = await call('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: user, password: pwd })
  });
  check('返回 409', dup.status === 409, dup.status);

  console.log('\n[5] 会话 /api/auth/me');
  const me = await call('/api/auth/me');
  check('已登录', me.data && me.data.ok === true && me.data.user.nick === user, me.data);

  console.log('\n[6] 登出后 me 失效');
  await call('/api/auth/logout', { method: 'POST' });
  cookie = '';
  const me2 = await call('/api/auth/me');
  check('返回 401', me2.status === 401, me2.status);

  console.log('\n[7] 错误密码');
  const bad = await call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: user, password: 'wrong' })
  });
  check('返回 401', bad.status === 401, bad.status);

  console.log('\n[8] 登录 + 进度读写');
  const li = await call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: user, password: pwd })
  });
  check('登录成功', li.data && li.data.ok === true, li.data);

  const sp = await call('/api/progress', {
    method: 'POST',
    body: JSON.stringify({
      unit_key: 'pep_3_0', textbook: '人教版 PEP', grade: '三年级', theme: '问候与朋友', score: 60
    })
  });
  check('保存进度', sp.data && sp.data.ok === true, sp.data);

  // 再存一次更高分，验证 MAX 逻辑
  await call('/api/progress', {
    method: 'POST',
    body: JSON.stringify({
      unit_key: 'pep_3_0', textbook: '人教版 PEP', grade: '三年级', theme: '问候与朋友', score: 80
    })
  });
  await call('/api/progress', {
    method: 'POST',
    body: JSON.stringify({
      unit_key: 'pep_3_0', textbook: '人教版 PEP', grade: '三年级', theme: '问候与朋友', score: 70
    })
  });

  const lp = await call('/api/progress');
  const item = lp.data && lp.data.items && lp.data.items[0];
  check('读取进度', !!item, lp.data);
  check('中文内容未乱码', item && item.grade === '三年级' && item.theme === '问候与朋友', item);
  check('分数取最高 80', item && item.score === 80, item);

  console.log('\n[9] 参数校验');
  const short = await call('/api/auth/register', {
    method: 'POST', body: JSON.stringify({ username: 'a', password: '1' })
  });
  check('昵称过短被拒 400', short.status === 400, short.status);

  console.log('\n[10] 未知接口');
  const nf = await call('/api/nope');
  check('返回 404', nf.status === 404, nf.status);

  console.log('\n----------------------------------------');
  console.log('  通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  console.log('----------------------------------------\n');
  process.exit(fail === 0 ? 0 : 1);
})();
