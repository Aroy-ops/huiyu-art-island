# 绘屿 · Huiyu

![绘屿首页](docs/preview-home.png)

一座需要「十日之约」才能登岛的绘画社区。注册账号后连续 10 天上传绘画记录，由屿主/审核员逐幅审核，全部通过并转正后才算正式岛民；正式岛民可以发布同人、OC、艺术作品，所有作品先审后发。

当前版本是可直接运行的完整原型：零第三方依赖，Node.js 原生 HTTP 服务 + JSON 数据文件 + 原生 ES Modules 前端。

## 快速开始

双击 `start.cmd`，或在项目目录运行：

```powershell
node server.js
```

本机没有全局 Node 时，`start.cmd` 会使用 DeepSeek Harness 自带的 Node（`C:\Users\33925\.dsh\...\node.exe`）。也可以手动：

```powershell
& "C:\Users\33925\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" server.js
```

打开 <http://127.0.0.1:3000>。

### 初始账号

| 身份 | 登录账号 | 昵称 | 初始密码 |
| --- | --- | --- |
| 屿主（管理员 / 审核权限） | `yuzhu` | `屿主` | `Huiyu@2026` |

屿主账号拥有审核台与后台的全部权限，就是你要的「审核员账号」。首次登录后请到「账号设置」修改密码。忘记密码可运行：

```powershell
node scripts/reset-admin.js "新的密码"
```

## 上传到 GitHub

这是一个完整的 Node.js 全栈项目，**不是纯静态网页**。`public/` 里是 HTML/CSS/JS 前端，`lib/` 和 `server.js` 是登录、数据库、审核、上传图片等后端。

```powershell
cd C:\Users\33925\Downloads\huiyu
git init
git add .
git commit -m "绘屿：十日之约绘画社区"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

- `.gitignore` 已排除 `data/db.json`、`data/uploads/*`，不会把本机账号和上传图片传上去。
- 仓库根目录直接是 `server.js`、`public/`、`lib/`、`package.json`，克隆后运行 `npm start`。
- GitHub Pages 只能托管静态文件，**不能**运行这个项目的登录、数据库和审核接口。请部署到支持 Node.js 的平台（Render、Railway、Fly.io、VPS 等），或在本地运行。

## 免费部署选择

这个项目把数据存在本地 `data/`（JSON + 上传图片），所以平台必须提供**持久磁盘**，否则重启后账号和作品会丢。

| 平台 | 免费额度 | 是否持久 | 适合 |
|---|---|---|---|
| Railway Free | 每月 $5 额度，1 个 0.5GB 卷 | 是 | 最省事，小流量 |
| Fly.io Free | 每月 $5 额度，可创建卷 | 是 | 想常驻不休眠 |
| Oracle Cloud Always Free | 4 OCPU / 24GB ARM 或 2 台微型 x86 | 是 | 长期免费，需自己装环境 |
| Render Free | 750 小时/月 | 否 | 只适合演示，数据会丢 |
| Koyeb Free | 512MB / 2GB 本地盘 | 否 | 只适合演示，不能挂卷 |
| Cloudflare Pages / GitHub Pages | 静态托管 | 否 | 只能放静态展示版 |

### Railway（推荐先试）

1. 把完整源码推到 GitHub。
2. Railway → New Project → Deploy from GitHub repo。
3. Start Command 填 `node server.js`。
4. 添加 Volume，Mount Path 填 `/data`。
5. Variables 设置：

```text
HUIYU_DATA_DIR=/data
HUIYU_ADMIN_USERNAME=yuzhu
HUIYU_ADMIN_PASSWORD=换成你自己的强密码
HUIYU_TRUST_PROXY=1
HUIYU_COOKIE_SECURE=1
```

平台会自动提供 `PORT`，程序已兼容。Railway 挂载卷后还会注入 `RAILWAY_VOLUME_MOUNT_PATH`，程序会优先使用它作为数据目录；`HUIYU_DATA_DIR=/data` 仍建议显式设置。免费卷只有 0.5GB，图片多了需要升级。

> 如果每次重新部署后账号、昵称、作品都回到初始状态，说明数据写在了临时容器的 `/app/data`，没有写到挂载卷。必须让 Volume 连接本服务、Mount Path 为 `/data`，并让 `HUIYU_DATA_DIR` 指向 `/data`，否则重新部署一定会丢。

### Fly.io

```powershell
fly launch
fly volumes create huiyu_data --size 1
```

在 `fly.toml` 里挂载：

```toml
[mounts]
  source = "huiyu_data"
  destination = "/data"
```

设置同样的环境变量并 `fly deploy`。每月 $5 免费额度，1GB 卷 + 256MB 机器通常够用。

### Oracle Cloud

申请 Always Free 的 ARM 实例，安装 Node 20+，把项目放上去，用 systemd 守护 `node server.js` 即可。免费且磁盘持久，但申请和配置最折腾。

> Render Free 和 Koyeb Free 没有持久卷，**不要**用来存真实账号、作品和上传图片。

## 已实现的规则

- **标志**：深色圆底上的单一白色「月亮 + F」块，不再使用多色羽毛。
- **账号 + 昵称**：账号唯一、不可更改，只用于登录；昵称唯一、可修改，只用于展示。登录只用账号 + 密码，不再需要手机号或验证码。
- **密码小眼睛**：登录、注册与修改密码时都可以切换显示/隐藏密码。
- **防截屏威慑**：非屿主用户会看到带昵称/账号的动态水印，页面禁用右键、拖拽、复制、打印快捷键，切出窗口会自动遮挡内容。注意：网页无法真正阻止手机系统截图、拍照或录屏，只能起到威慑和追溯作用；屿主账号完全豁免。
- **严格渐进解锁**：未登录访客也不能查看作品；登录后通过 2 天审核打卡才能看画，通过 4 天解锁点赞，通过 10 天解锁评论、收藏、私信、标签与活动；发布作品仍需转正审核通过。
- **隐藏作品**：在「账号设置 → 作品可见性」可以一键隐藏自己的全部作品；其他人无法在画廊、搜索、标签和主页看到，作者本人、屿主和审核员仍可见。
- **点赞**：作品、评论都可以点赞；评论区按点赞数与时间排序，也可切换「最新」。
- **关注与粉丝**：可以关注喜欢的创作者，主页显示粉丝数和关注数，点数字查看名单；关注/取消关注都会实时更新。
- **封臣**：屿主可以册封封臣。封臣可以封禁审核员、岛民、预备岛民，任命或撤销审核员，但不能处置屿主，也不能封禁/处置其他封臣。只有屿主能册封或撤销封臣。
- **十日打卡不因升职消失**：除了屿主，封臣、审核员、岛民都必须完成 10 天审核通过的打卡；被提前册封为封臣的人会继续看到打卡表单，完成十日之后才进入完整创作中心。
- **许愿与恩赐**：许愿池可以匿名或实名许愿，可附图片；别人可以在恩赐板块写文字或放图片回应，选择公开或只给许愿者看，也可以匿名；许愿者能看到自己愿望收到的所有恩赐。
- **评论区**：一级评论 + 折叠回复，回复按时间排列；评论可点赞、举报、删除。
- **十日之约**：预备岛民每天只能提交 1 幅绘画记录；中断一天连续记录归零；被驳回当天可以重新提交；连续 10 天且 10 幅全部通过后自动生成转正申请。
- **过程提示**：手绘请直接拍纸，不要只发截图；板绘必须同时上传绘画过程或所用软件截图，否则审核会驳回。
- **亲审与团队审核**：屿主可审核打卡、作品、举报、活动与转正申请；封臣可审核内容、封禁违规账号、任命/撤销审核员；审核员可审核作品、打卡（开关可关闭）、举报、活动与转正申请。只有屿主能册封/撤销封臣，封臣之间不能互相处置。
- **作品画廊**：同人 / OC / 艺术三类；所有作品审核通过后才公开；作者可删除自己的作品；分类在桌面端改为左侧竖排导航，移动端为横排。
- **搜索与标签**：按作品名、说明、标签、作者昵称搜索；岛民可以建立标签，发布作品时输入新标签也会自动建立。
- **收藏 / 评论 / 举报**：作品可收藏、评论；作品、评论、用户都可以举报，审核团队在审核台处理并留痕。
- **私信与防骚扰**：站内私信、关闭私信、拉黑用户；拉黑后对方不能发私信或评论你的作品。
- **头像**：所有登录用户可以在账号设置上传/移除头像，头像会出现在评论、私信、创作者页。
- **活动**：正式岛民可以申请活动，屿主/审核员通过后显示在活动页。
- **审核记录**：每次作品审核都会记录审核员、决定、时间与意见，并展示在作品页。
- **审核员监督**：审核员可对其他审核员发起监督审核，所有在职审核员投票，超过 80% 同意后撤销身份；屿主也可以直接任命或直接撤销。
- **审核员晋升**：正式岛民在 **30 个不同日期**发布过审核通过的作品后，可以在创作中心申请；屿主在审核台确认后加入审核团队。
- **审核员闲置降级**：审核员超过 **30 天**未登录，资格自动失效并降为正式岛民；屿主账号不受影响。
- **IP 自动封禁默认关闭**：默认只记录最近 IP，不再因为出门、换 Wi-Fi、移动网络、NAT 或多设备登录自动封号。屿主可在「管理后台 → 安全设置」手动开启；开启后也只有 IP **跨省/跨国**、距离超过 300 公里、推算速度超过 900 km/h 时才封。同城/同省换 IP 不封；地理查询失败时不会误封；屿主账号永远不参与自动封禁。
- **管理后台**：岛民搜索/筛选、作品管理、册封/撤销封臣、任命/撤销审核员、封禁/解封、重置密码、安全策略、操作日志。封臣只能看到岛民、作品和日志，看不到安全设置。
- **删除他人作品**：屿主可以在作品页直接删除任何人的作品，也可以在「管理后台 → 作品管理」搜索并删除；操作会记入日志。
- **公告**：首次进入会弹出 AI、搬运、截图外传、描图抄袭、不良言论五条社区红线；每 7 天再次提醒，也可从页脚进入公告页。AI 条目注明「不代表否定 AI，融图和生图功能在本网站不支持」。

## 数据与备份

- 数据文件：`data/db.json`
- 上传图片：`data/uploads/`
- 示例插画：`public/demo/`

备份时把 `data/` 整个目录复制走即可。删除 `data/db.json` 会重新初始化示例数据（会清空账号与审核记录，请先备份）。

## 配置

通过环境变量启动：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HUIYU_PORT` | `3000` | 监听端口 |
| `HUIYU_HOST` | `0.0.0.0` | 监听地址 |
| `HUIYU_DATA_DIR` | `./data` | 数据目录 |
| `HUIYU_ADMIN_USERNAME` | `yuzhu` | 首次初始化时的屿主登录账号 |
| `HUIYU_ADMIN_PASSWORD` | `Huiyu@2026` | 首次初始化时的屿主密码（仅首次生效） |
| `HUIYU_ADMIN_NICKNAME` | `屿主` | 屿主昵称 |
| `HUIYU_SESSION_DAYS` | `30` | 登录会话有效天数 |
| `HUIYU_UPLOAD_MB` | `8` | 单张图片上限（MB） |
| `HUIYU_TRUST_PROXY` | `0` | 部署在反向代理后设为 `1`，才会读取 `X-Forwarded-For` |
| `HUIYU_COOKIE_SECURE` | `0` | HTTPS 部署时设为 `1` |

示例：

```powershell
$env:HUIYU_PORT=8080
$env:HUIYU_ADMIN_USERNAME="yuzhu"
$env:HUIYU_ADMIN_PASSWORD="换成你自己的强密码"
node server.js
```

## 账号与昵称规则

- 账号（登录名）3–20 位，只能包含文字、字母、数字、下划线；大小写不敏感，保存时转为小写。
- 账号唯一、注册后不可更改，只用于登录。
- 昵称（展示名）2–16 字，全局唯一，可以随时在账号设置里修改。
- **昵称不能与任何人的账号相同，账号也不能与任何人的昵称相同**，避免用展示名冒充账号。
- 修改昵称后，旧昵称会保留 30 天，期间其他人不能抢注，防止冒用身份。
- 修改昵称不会影响登录：例如账号 `yuzhu` 可以把昵称改成 `Aroy`，之后仍用 `yuzhu` 登录；`Aroy` 也不能再被其他人使用。

不再需要短信服务商或手机号。早期带手机号的账号会自动获得一个登录账号（屿主为 `HUIYU_ADMIN_USERNAME`，其他账号为 `user_手机号后四位`），也可以继续用原手机号作为登录标识。

## 上线部署建议

1. 使用 `HUIYU_COOKIE_SECURE=1` + HTTPS；
2. 反向代理（Nginx/Caddy）后设置 `HUIYU_TRUST_PROXY=1`，否则 IP 记录会全部是代理地址；
3. 修改默认管理员密码；
4. 定期备份 `data/`；
5. 当前是单进程、JSON 文件存储，适合小规模社区。用户量上来后建议迁移到 SQLite/PostgreSQL，并把图片放到对象存储。

IP 地理围栏相关环境变量（一般不用改）：

```text
HUIYU_GEO_LOOKUP=1              # 0 表示关闭 IP 地理查询和自动封禁
HUIYU_IP_MIN_DISTANCE_KM=300    # 跨省判定的最小距离
HUIYU_IP_MAX_SPEED_KMH=900      # 不可能的移动速度
```

> IP 自动封禁默认关闭。手动开启后才会使用第三方 IP 地理查询（ipwho.is）判断省份，并以 300 公里 / 900 km/h 为阈值；设置 `HUIYU_GEO_LOOKUP=0` 可彻底关闭地理查询。曾被旧规则误封的账号，可运行 `node scripts/unban-ip.js` 一次性解封并关闭自动封禁。

## 测试

```powershell
# 业务规则测试（连续打卡、转正、晋升、闲置降级）
node tests/domain-test.js

# 接口与社交功能测试：需要另起一个测试服务
$env:HUIYU_PORT=3100
$env:HUIYU_DATA_DIR=".\.tmp\test-data"
$env:HUIYU_TRUST_PROXY=1
node server.js
# 另开终端
$env:TEST_BASE="http://127.0.0.1:3100"
node tests/api-test.js
node tests/social-test.js
node tests/oversight-test.js
```

## 目录结构

```text
huiyu/
├─ server.js                 HTTP 服务与静态资源
├─ lib/
│  ├─ routes/                auth / content / checkins / review / admin
│  ├─ domain.js              十日之约、晋升、闲置降级、序列化
│  ├─ auth.js                会话、密码、IP 封禁
│  ├─ store.js               JSON 持久化
│  ├─ seed.js                初始数据
│  └─ images.js              图片校验与落盘
├─ public/
│  ├─ index.html
│  ├─ css/app.css
│  ├─ js/                    原生 SPA（api/state/ui/views）
│  └─ demo/                  示例画作
├─ data/                     db.json + uploads（运行时生成）
├─ scripts/                  重置密码 / 手动解封
├─ tests/                    业务与接口测试
└─ start.cmd
```

## 后续可以继续加

- 关注创作者、作品点赞与动态流
- 举报申诉与审核员操作统计（完整审计已记录在后台日志）
- 活动参与作品归档与活动专属页面
- 标签合并、别名与更细的标签权限
- 数据库迁移、对象存储与多实例部署
- 对象存储、CDN、数据库迁移
