# 悦读英语

中小学英语发音训练 + 语法速查 + 单元测验 + 学习进度记录 + 学习陪伴 AI「悦悦 Yoyo」。

页面为左侧导航栏 + 右侧内容区：侧栏常驻单元列表并显示每个单元的学习状态（未开始 / 学习中 / 已测验得分），
一个单元按「发音学习 → 语法学习 → 单元测验」三步走完。
后端为零依赖的 Node 原生 http（只依赖 `mysql2`），前端是单文件 HTML，由后端同源托管。

## 技术栈

| 层 | 实现 |
| --- | --- |
| 前端 | `悦读英语.html`（原生 JS，无构建） |
| 后端 | `server/server.js`（`node:http` + `mysql2` 连接池） |
| 数据库 | MySQL 8（教材 90 单元 / 1304 词条，启动时幂等灌入） |
| AI | DeepSeek（`server/ai.js`，密钥只走环境变量） |

## 本地运行

1. 备份 `用 .env.example` 为 `.env`，填入本机 MySQL 账号和 `DEEPSEEK_API_KEY`。
2. 安装依赖并启动：

```bash
npm install
npm start          # 或双击 启动服务器.bat
```

3. 打开 <http://localhost:3000>（必须走这个地址，直接双击 HTML 打不开接口）。

首次启动会自动建库、建表、灌入教材数据；之后靠内容指纹判断是否需要重灌。

## 部署到 Render

Render 本身**不提供 MySQL**，数据库必须用外部托管服务（TiDB Cloud Serverless / Aiven MySQL / 云厂商 RDS 均可）。应用这一侧不需要改代码，只配环境变量。

### 1. 建一个托管 MySQL

**TiDB Cloud Starter 是目前唯一永久免费的 MySQL 兼容托管**（5 GiB 行存储 + 5000 万 RU/月，每个组织前 5 个集群，无需信用卡，无空闲暂停）。Aiven 的 MySQL 免费层已下线，PlanetScale 也没有免费额度了，别浪费时间。

1. 注册 <https://tidbcloud.com>，Create Cluster → 选 **Starter**，Region 选 Singapore（离 Render 新加坡节点近）。
2. 集群创建后点 Connect，记下 `host`（形如 `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`）、`port`（4000）、`user`（形如 `3xxxxxx.root`，**必须带数字前缀**）、密码。
3. 在 SQL Editor 里建库：`CREATE DATABASE yuedu;`（也可以用自带的 `test` 库，但不建议）。

### 2. 填连接信息并验证

```bash
cp .env.remote.example .env.remote   # 填 host / user / pass / DB_NAME，DB_SSL 保持 true
npm run db:check                     # 测连通 + 自动建表，会打印各表行数
```

`db-check` 会自动把 5 张业务表建好（幂等，不会动已有数据）。连不上时它会直接告诉你原因：TLS 没开、库不存在、用户名少了数字前缀、密码错误。

### 3. 迁移已有用户数据

不用 mysqldump（Windows 下中文和时区容易出问题）。用仓库自带的工具，源读 `.env`、目标读 `.env.remote`：

```bash
npm run db:migrate            # 全量迁移
npm run db:migrate -- --dry-run   # 只统计不写入
```

- 只搬 `users / sessions / progress / login_logs / ai_messages` 五张表，教材表由 seed 启动时重建。
- **保留原始 id**，外键不会断；中文昵称、密码哈希原样搬。
- 可重复执行，按主键覆盖，不会产生重复用户。

**注意时区**：本地 MySQL 的 `DATETIME` 存的是本地时间，托管库（TiDB）的 `NOW()` 是 UTC。直接迁移会让新老数据的时区混在一起（新数据看起来慢 8 小时）。迁移后请执行一次统一：

```sql
UPDATE users      SET created_at = DATE_SUB(created_at, INTERVAL 8 HOUR) WHERE created_at < '<迁移完成时刻>';
UPDATE login_logs SET created_at = DATE_SUB(created_at, INTERVAL 8 HOUR) WHERE created_at < '<迁移完成时刻>';
```

### 4. 查看线上用户

```bash
npm run db:users             # 线上（读 .env.remote）
npm run db:users -- --local  # 本地开发库（读 .env）
```

打印用户列表、最近 30 条注册/登录记录（带 IP）、每个人的学习进度，时间统一转成北京时间。**线上注册的人只会出现在这个命令的结果里，Navicat 连本地 `EnglishUser` 是看不到的。**

### 5. 看使用量

```bash
npm run db:stats             # 线上
npm run db:stats -- --local  # 本地
```

输出总览（注册人数 / 今日新增 / 外部独立 IP / 进度条数）、最近 14 天按天明细（新注册 / 登录成功 / 登录失败 / 外部 IP / 外来人）、学习活跃度排行。

两个口径要知道：

- **内网与回环 IP 已剔除**（`127.*`、`10.*`、`192.168.*`、`172.16-31.*`、`::1`），只算真正的公网访客。
- **注册人数取 `users` 表现存账号**，已删除的测试号不再计入，但它们的登录日志仍会影响登录次数。

**统计不到的部分**：教材阅读、发音、语法速查都是匿名可用、不写库，所以「打开过页面但没注册也没登录」的访问这里看不到。要统计这部分得另加一张 `visits` 表记录请求。
- 目标库已有用户时会拒绝执行，确认要覆盖加 `--force`。
- 跑完自动做逐表行数比对。

### 4. Render 上建 Web Service

- New → Web Service → 连接本仓库
- Runtime `Node`，Build Command `npm install`，Start Command `npm start`
- Health Check Path `/api/health`
- 环境变量：

| Key | 说明 |
| --- | --- |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASS` / `DB_NAME` | 托管库连接信息（照抄 `.env.remote`） |
| `DB_SSL` | TiDB 必须填 `true` |
| `DEEPSEEK_API_KEY` | DeepSeek 密钥，**不要提交到仓库** |
| `DB_AUTO_CREATE` | 托管库不给建库权限时填 `false`（默认会自动降级，一般不用填） |

也可以直接用仓库里的 `render.yaml`（Blueprint 部署），DB 相关的值在控制台补填。

### 5. 已知限制

- Render 免费实例 15 分钟无访问会休眠，冷启动约 30–60 秒，首次打开慢属正常。
- 服务只用到内存缓存，不写本地磁盘，所以免费实例无持久盘也能正常跑。
- 进程重启会清空内存中的登录失败计数（仅影响防爆破阈值，不影响登录）。
- TiDB 的单查询内存上限 256 MiB，本项目数据量远低于此，无需关心。

## 测试

```bash
npm test           # 接口冒烟 17 项
npm run test:ui    # 无头浏览器实测页面（含侧栏、测验全流程，会创建临时账号）
npm run test:ai    # 悦悦面板实测（会创建临时账号）
```

## 目录

```
悦读英语.html          前端单文件
server/server.js        HTTP 服务 / 路由 / 会话 / 静态托管
server/ai.js            DeepSeek 调用与学情解读
server/quiz.js          单元测验出题器（词义/中译英/例句填空/听音/拼写/语法）
server/config.js        配置（环境变量优先，本地可读 .env）
server/schema.js        业务表 DDL（服务启动与迁移工具共用）
server/seed.js          教材数据幂等灌入
server/seed/            教材构建脚本与数据源
server/tools/db-check.js    托管库连通性检查 + 建表
server/tools/db-migrate.js  本地数据迁移到托管库
assets/                 图标、吉祥物等静态资源
```
