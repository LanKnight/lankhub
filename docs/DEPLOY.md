# 部署指南 · lankHub

> 从 README 抽出来的完整部署步骤：服务器要求、环境变量、PM2、Nginx 反向代理与限流、HTTPS。
> 只想本地跑起来，看 [README](../README.md) 的「快速开始」即可。

---

## 日常部署：本机构建 + 上传产物（2026-12 起）

```bash
npm run deploy        # 本机 build → 打包 → 上传 → 原子换名 → 重启 → 健康检查
npm run deploy:dry    # 只做本地打包与校验，不上传
```

脚本是 `scripts/deploy-upload.mjs`。它会：

1. 检查工作区干净（避免部署未提交的代码），在本机 `npm run build`，还原被 Next 改写的 `tsconfig.json`
2. 打包 `.next`（排除 `cache`/`dev`，约 70MB），算 sha256
3. `scp` 上传 → 服务器校验哈希 → 解到 `.next-incoming`
4. 原子换名：`.next` → `.next-old`，新目录 → `.next`，`pm2 restart next-app`
5. 连续探测 `127.0.0.1:3000` 直到 200；**失败自动回滚**到 `.next-old`
6. 成功保留 `.next-old`（下次部署前自动清理），删除上传包

服务器上**不做构建**。配置用环境变量覆盖：`LANKHUB_SSH`、`LANKHUB_SSH_KEY`、`LANKHUB_APP_DIR`。

### 为什么不再在服务器上构建（2026-12-08 事故）

那台机器是 2 核 3.5G。把 three.js + 四个中文字体包一起 `next build` 时，
内存与 CPU 被打满、进入交换抖动，结果是：

- 站点 HTTP 超时约 30 分钟
- SSH 连 banner 都发不出来（TCP 能建连，但 sshd 抢不到 CPU）
- 端口 80/443 能连接、TLS 甚至能完成（nginx 活着），但上游 Node 不回话
- 最后只能重启恢复

`npm run update`（服务器构建）保留为**应急手段**，且要求先确认内存与负载；
日常一律走 `npm run deploy`。

### 重启后要检查的三件事（这次学到的）

1. **PM2 是否被拉起**：`pm2 list`。若为空，`pm2 resurrect`；
   并确认开机自启已配置（`systemctl is-enabled pm2-root` 应为 enabled，
   没有就 `pm2 save && pm2 startup systemd -u root --hp /root`）。
2. **是否有半截构建**：`.next-new` 没有 `BUILD_ID` 就是没建完，删掉即可；
   同时 `git checkout -- tsconfig.json` 还原被构建改脏的文件。
3. **swap 是否存在**：`swapon --show`。这台机器已加 2G `/swapfile`（写进 `/etc/fstab`）。

---

## 生产部署（自托管 Linux）

以下是在 Linux 服务器上从零部署的完整流程。

### 环境要求

- **Node.js** 18+ 
- **npm** 9+
- **Git**
- **Nginx**（用于反向代理）
- **PM2**（用于进程守护）

### 1. 克隆项目

```bash
git clone https://github.com/LanKnight/lankhub.git
cd lankhub
```

### 2. 配置环境变量

```bash
cp .env.example .env
nano .env  # 编辑以下内容：
```

| 变量 | 说明 | 填写示例 |
|------|------|---------|
| `DATABASE_URL` | SQLite 数据库路径 | `file:./dev.db` |
| `AUTH_SECRET` | JWT 加密密钥 | `openssl rand -base64 32` 生成 |
| `NEXTAUTH_URL` | 网站域名（Auth.js 用） | `https://你的域名.com` |
| `NEXT_PUBLIC_SITE_URL` | 公开网站 URL | `https://你的域名.com` |

### 3. 一键初始化

```bash
bash scripts/setup.sh
```

脚本按顺序做这几件事：检查 Node.js → 检查 `.env`（不存在就从 `.env.example`
复制一份并**停下来**，让你填完密钥后重新运行）→ `npm install` 装依赖 →
`npm run setup` 初始化数据库 → `npm run build` 生产构建。

> ⚠️ 别把两个命令弄混：**`npm install` 装依赖**，而 **`npm run setup` 是初始化数据库**
> （生成 Prisma 客户端 + 建表 + 写入种子数据），它**不装依赖**。

### 4. 启动服务（PM2 常驻后台）

```bash
# 安装 PM2
npm install -g pm2

# 启动（生产模式下 Next.js 默认监听 localhost:3000）
pm2 start npm --name next-app -- start

# 设置开机自启
pm2 save
pm2 startup
```

### 5. Nginx 反向代理

```bash
sudo nano /etc/nginx/sites-available/lankhub
```

```nginx
# ---- 限流区定义：必须放在 server {} 之外（http 块里）----
# 按客户端 IP 限速。这是**第一道防线**：超出的请求在到达 Node 之前就被丢掉，
# 不会消耗 CPU。应用内部还有一层按 IP 的限流，两者管的事不同（见下面说明）。
limit_req_zone  $binary_remote_addr zone=general:10m rate=10r/s;
limit_req_zone  $binary_remote_addr zone=music:10m   rate=2r/s;
limit_conn_zone $binary_remote_addr zone=perip:10m;
# 超限时返回 429（默认是 503）—— 语义更准，前端也更好识别
limit_req_status  429;
limit_conn_status 429;

server {
    listen 80;
    server_name 你的域名.com;

    # 上传文件大小限制（与应用的 10MB 限制一致，留 2MB 余量）
    client_max_body_size 12m;

    location / {
        limit_req  zone=general burst=20 nodelay;
        limit_conn perip 20;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        # ⚠️ 用 $remote_addr **覆盖**，不要用 $proxy_add_x_forwarded_for（追加）
        # 见下方「X-Forwarded-For 必须是覆盖」的说明
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 播放接口单独更严：它是唯一会消耗第三方配额的入口
    location /api/music/play {
        limit_req  zone=music burst=5 nodelay;
        limit_conn perip 5;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> ### ⚠️⚠️ `X-Forwarded-For` 必须是**覆盖**，不能是追加
>
> 这一条是**安全修复**，不要"顺手"改回 `$proxy_add_x_forwarded_for`。
>
> `$proxy_add_x_forwarded_for` 的语义是「**保留**客户端自带的 X-Forwarded-For，
> 再把真实 IP 追加在后面」。而应用早期取的是**第一个**值 ——
> 于是攻击者发一个 `X-Forwarded-For: 1.2.3.4` 就能伪造来源 IP：
>
> ```bash
> curl -H "X-Forwarded-For: 1.2.3.4" https://你的站/api/auth/send-code ...
> # 每次换个假 IP → 限流全部失效
> ```
>
> **后果**：发码的 IP 日限被绕过 → 能无限刷邮件、烧光 Resend 的免费额度
> （100 封/天），之后**站长自己也发不出验证码**；登录的 IP 限流被绕过 →
> 可以无上限暴力破解密码。
>
> 现在两处都做了：
> 1. **Nginx 侧**（本条）：用 `$remote_addr` 覆盖，客户端伪造的值直接被丢弃
> 2. **应用侧**：`src/lib/rate-limit.ts` 的 `getClientIp()` 改为按
>    「可信代理层数」从**右往左**取，并退回 `X-Real-IP`、校验 IP 形状
>
> 两层都要有。只做 Nginx，将来配置被回退就立刻失效；只做应用，
> 依赖"最后一跳是可信的"这个假设。回归测试：`npm run security:xff-test`。
>
> **将来若在前面加 CDN / 负载均衡**：链会变长，必须把
> `src/lib/rate-limit.ts` 里的 `TRUSTED_PROXY_HOPS` 改成实际层数，
> 否则会把 CDN 的地址当成客户端 IP（所有人共用一个限流桶）。

> ⚠️ **`X-Forwarded-For` 这一行不能少。**
> 应用里的 `getClientIp()` 靠它识别客户端；**一旦缺失就回退成 `127.0.0.1`**，
> 于是所有访客共用同一个限流桶 —— 要么互相误伤，要么限流整体失效，
> 而界面上完全看不出来。用 Nginx 之外的方案（CDN、Cloudflare）时同样要传这个头。

> **两层限流各管什么**（都要有）：
> - **Nginx 层**：在到达 Node 之前挡掉洪水式请求，保护 CPU 与内存
> - **应用层**（`src/lib/rate-limit.ts`）：按 IP 限制登录、注册、播放等具体动作
>
> Nginx 的 `limit_conn` 是**并发连接数**，不是请求数：一个页面会同时开多条请求
> （HTML + 若干 JS chunk），所以别设得太小，否则页面会**部分资源加载失败**。

```bash
# 启用站点
sudo ln -s /etc/nginx/sites-available/lankhub /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 6. 配置 SSL（Let's Encrypt）

```bash
# 安装 certbot
sudo apt install certbot python3-certbot-nginx

# 申请证书（自动修改 Nginx 配置）
sudo certbot --nginx -d 你的域名.com

# 设置自动续期
sudo certbot renew --dry-run
```

### 限流生效的验收方法

改完 Nginx 配置后（`sudo nginx -t && sudo systemctl reload nginx`），按下面三条确认：
**既挡住了滥用，又没误伤正常浏览**。

```bash
# 1) 配置语法与限流区是否正确加载
sudo nginx -t
sudo nginx -T | grep -E "limit_req_zone|limit_conn_zone"

# 2) 正常浏览不应被误伤：连续快速请求首页 30 次，应该都是 200
for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code} " https://你的域名.com/; done; echo

# 3) 洪水式请求应被挡下：并发打播放接口，应该出现 429
#    （未登录时应用层会返回 401，所以这里只关心「有没有 429 出现」）
for i in $(seq 1 60); do
  curl -s -o /dev/null -w "%{http_code}\n" "https://你的域名.com/api/music/play?id=1" &
done | sort | uniq -c
```

**判读**：

- 第 2 条**必须全是 200**。出现 429 说明 `limit_req`/`limit_conn` 设得太紧，
  调大 `burst` 或 `limit_conn` 的数字 —— 这比限流本身更重要，
  因为误伤访客是**看得见**的故障
- 第 3 条出现 429 就算生效。全是 401 说明请求量还没到阈值，
  把循环次数或并发数调大再试
- Nginx 的错误日志能看到限流记录：`sudo tail -f /var/log/nginx/error.log`
  会打印 `limiting requests, excess: ... by zone "music"`

### 更新部署

```bash
npm run update              # 一键更新：拉取 → 安装 → 推送DB → 构建 → 重启
```

它第一步就是 `scripts/backup.sh`：备份 `dev.db`、`data/uploads/`（上传的图片），
并打一个 git tag 作为代码快照，三者时间戳一致；保留最近 2 份，
命令用 `&&` 串联，**中途失败会中断**，因此最坏情况可回滚。

> ⚠️ 两点必须知道：
>
> 1. **备份不含 `.env`** —— 而 `AUTH_SECRET` 一旦丢失，所有已登录会话都会失效。
>    请自己另行保存 `.env`。
> 2. 备份只是便利机制，**不构成数据安全保证**，详见 [免责声明](#免责声明)。

恢复用 `npm run restore`（会覆盖当前的数据库与上传目录，因此有二次确认）；
它按 `backup.sh` 备份的三样东西逐一还原，然后重装依赖、构建、重启服务。

**升级前请先看 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)。**

这份变更记录按版本倒序列出了每次升级需要注意的事，并明确标注了「适用对象」——
其中几条带 ⚠️ 的手工步骤（例如加唯一约束那次要先把存量昵称整理干净）
**只对特定历史版本的库有意义**；如果你的库是较新建立的，
或者用 `npm run setup` 全新初始化，多数情况下直接跑 `npm run update` 即可。

它同时是排查入口：音乐、合集、简历等功能的行为边界与已知限制也记在里面。


### 启用 HTTPS（分两步，别跳步）

站点默认跑在 **HTTP（80）**。要上 HTTPS，用 `scripts/https/` 下的脚本。

```bash
# 第一步：只加 443，80 保持原样可用
sudo npm run https:on -- \
  --cert /etc/nginx/cert/www.lankhub.xyz.pem \
  --key  /etc/nginx/cert/www.lankhub.xyz.key

# 验证 https 真的可用之后，第二步：80 → 443 跳转
sudo npm run https:redirect

# 回退
sudo npm run https:off                  # 回到只有 http
```

> **为什么必须分两步**：这个项目上一次把整站打挂，根因就是「跳到了一个没人监听的端口」。
> 第一步只加 443、**不做任何跳转**，所以万一 https 不通，80 仍然可用，你不会被锁在外面。
>
> `https:redirect` 还会**主动检查 443 配置是否存在**，不存在就拒绝执行 ——
> 从机制上防止「跳到空端口」。

#### 第一步会校验什么（任何一项不过都不 reload）

| 检查 | 为什么 |
| --- | --- |
| **证书与私钥是否配对** | 用 `openssl modulus` 比对。不配对的话 nginx 直接起不来 |
| **证书是否覆盖所有要用的域名** | 不覆盖的话那些域名的访客会看到证书错误。缺了会明确报出是哪个域名 |
| **443 端口是否被别的程序占用** | 被占用时 nginx 起不来 |
| **证书链是否完整** | 只有 1 段时警告可能缺中间证书（阿里云 nginx 版正常是 2 段） |
| `nginx -t` | **不过检查绝不 reload**；失败自动回滚，80 不受影响 |

要覆盖的域名默认是 `www.<域名>` 与 `<域名>`；证书只签了一个时用 `--domains` 指定：

```bash
sudo npm run https:on -- --cert ... --key ... --domains www.lankhub.xyz
```

#### 生成的配置做了什么

- 放在**独立文件** `/etc/nginx/sites-available/zz-lankhub-https.conf`
  （软链名 `zz-` 开头，保证排在站点自己的配置之后加载，避免重复 `server_name` 抢占）
- **不动你现有的 80 配置**
- 证书拷到 `/etc/nginx/ssl/`，私钥权限 `600`（原文件不动）
- 转发 `X-Forwarded-Proto $scheme` —— **没有它，登录后可能被跳回 http**
- 只启用 `TLSv1.2` / `TLSv1.3`（覆盖 nginx.conf 里还开着 TLSv1/1.1 的全局设置）
- HTTP/2 用 `listen 443 ssl http2`（老写法）—— 独立的 `http2 on;` 需要 nginx 1.25.1+，
  而线上是 1.24
- **故意不含 HSTS**。HSTS 会让浏览器在有效期内强制只用 https，
  一旦证书出问题或被撤销，访客会被硬锁在外面、而你无法远程解除。
  等 https 稳定运行一段时间再考虑。

#### 两个容易踩的点

1. **阿里云安全组要放行 443**。配置写得再对，安全组不放行就是「无法访问」——
   这与上次维护模式打挂站点的现象一模一样。**先放行再启用。**
2. **证书要覆盖你实际在用的域名**。若证书只签了 `www.lankhub.xyz`，
   那 `https://lankhub.xyz/`（不带 www）会报证书错误 ——
   此时**不要**把不带 www 的域名加进跳转。

#### 备份放在哪

改配置前都会备份，**备份不在 `sites-enabled/` 里**，而在 `/etc/nginx/lankhub-backups/`：

> ⚠️ 这一点很重要：nginx 是 `include /etc/nginx/sites-enabled/*`，
> 那个目录里**任何**文件都会被当配置加载。备份文件里同样有 `server` 块，
> 放进去会造成**重复的 `server_name`**，行为变得不可预测。
> **永远不要把备份写进 `sites-enabled/`。**

### 维护模式（临时挂出维护页）
需要临时停止对外服务时，可以让全站只显示一张维护页。

```bash
npm run maintenance:build              # 生成维护页（图片内联，347KB）与 Nginx 配置

sudo npm run maintenance:on            # 开启维护
sudo npm run maintenance:off           # 关闭维护
npm run maintenance:status             # 查看当前状态（只读，不需要 sudo）

# 传递参数要给 npm 加 --
sudo npm run maintenance:on -- --dry-run    # 只看会做什么，不改任何东西
sudo npm run maintenance:off -- --purge     # 关闭时顺便删掉维护页文件
```

> 脚本要写 `/etc/nginx` 与 `/var/www`，所以**必须在服务器上跑**（不能在你本地 Windows 上跑）。

#### 为什么走 Nginx 而不是应用层

维护模式是往 `/etc/nginx/sites-enabled` 放一份**独立的** server 配置，再 reload Nginx：

- **那个维护页是静态文件，几乎不吃 CPU** —— 攻击流量在 Nginx 这一层就被挡住，根本落不到 Node 上
- **Node 挂了也能显示维护页**。这一条是关键：真在挨打时 Node 很可能已经上不来气，
  走应用层的方案会跟着一起挂，等于你想挂维护页却挂不上
- **开/关 = 建/删一个软链**，完全不动你自己的站点配置

#### 行为

| 项 | 值 |
| --- | --- |
| 协议 | **HTTP（80）**。这个站点不使用 HTTPS，维护配置里**故意没有任何 443 / 证书 / 跳转** |
| 覆盖域名 | `www.lankhub.xyz` **与** `lankhub.xyz`（两个都挡，否则只挡一半） |
| 响应码 | **503**（搜索引擎视为「暂时不可用」，**不会把站点从索引里摘掉**） |
| 响应头 | `Retry-After: 3600`、`Cache-Control: no-store` |
| 谁能访问 | **所有人**（包括你自己）。要用服务器验证真实站点，绕过 Nginx 直接打 Node：`curl -I http://127.0.0.1:3000` |
| 访问日志 | 单独一份 `/var/log/nginx/lankhub-maintenance.log` |
| 用 IP 访问 | **不受影响**（IP 匹配不到维护块的 `server_name`，落到 Nginx 的 `default_server`） |

> ⚠️ **维护配置必须与站点实际使用的协议一致。**
> 这个配置曾经写成「80 上 301 跳 HTTPS + 443 上放维护页」，结果**把站点整个打挂**：
> 站点只用 80、根本没有监听 443，于是域名请求全被 301 跳到一个死端口
> （浏览器表现为「无法访问」），而用 IP 访问因为匹配不到 `server_name`
> 反而落到了默认 server（看起来正常）—— 症状极具误导性。
>
> 换环境前先确认这个站到底是 HTTP 还是 HTTPS：
> ```bash
> sudo nginx -T | grep -E 'listen|ssl_certificate'
> ```
> 将来真上了 HTTPS，再往配置里加 443 块，**不要提前写跳转**。

#### 两个安全设计

1. **`nginx -t` 是硬门槛**：不过检查**绝不 reload**。如果检查失败，脚本会自动
   **回滚**（删掉软链与维护页），站点不受影响 —— 绝不会出现「想挂维护页结果把站点弄挂」。
2. **维护页是 `internal`**：外部直接请求 `/__maintenance.html` 会得到 404，
   只可能通过 `error_page 503` 这条内部路径返回。

#### 只改域名的话

```bash
node maintenance/build.mjs --domain 你的域名
```

配置里**没有**证书路径之类的环境相关参数 —— 因为它是 HTTP-only 的。
`enable.sh` 在 reload 前会核对域名是否从配置里读得到。

想换维护页图片：替换 `docs/photo/update.jpg` 后重新 `npm run maintenance:build`。

#### ⚠️ 维护配置的两个文件名

维护软链在 `sites-enabled` 里**可能是两个名字之一**（软链名 = 源文件名，
历史上源文件叫过 `lankhub-maintenance.conf`）：

```
/etc/nginx/sites-enabled/lankhub-maintenance
/etc/nginx/sites-enabled/lankhub-maintenance.conf
```

**两个都必须处理** —— 只删一个会导致「关了维护但仍显示维护页」。
现在的脚本都会检查两个名字（`disable.sh` 全删并提示，`status.sh` 会告警重复）。

### PM2 常用命令

| 命令 | 说明 |
|------|------|
| `pm2 status` | 查看所有服务状态 |
| `pm2 logs next-app` | 查看实时日志 |
| `pm2 restart next-app` | 重启服务 |
| `pm2 stop next-app` | 停止服务 |
| `pm2 delete next-app` | 删除服务 |


---

## 恢复演练（2026-12-05 做过一次）

演练 = 用线上备份在本地把整站跑起来，逐表核对后清理。**不用碰线上**。

### 发现的关键约束

上传目录是**硬编码**的：

```ts
path.join(process.cwd(), "data", "uploads")   // src/app/api/images/[filename]/route.ts 等
```

没有环境变量可切。所以"起一个独立目录的实例去验证备份"这条路走不通，
只能**就地覆盖**本地 `dev.db` 与 `data/uploads`（演练前先快照，结束后还原或按需保留）。

### 演练步骤

1. **线上打备份**：`npm run backup`（或运维 MCP 的 `ops_backup_now`）。
   产物在服务器 `/root/lankhub/backups/lankhub-backup-<时间戳>.tar.gz`（约 118MB，
   含 `db.sqlite` 一致快照 + `data.tar.gz` 上传文件 + `env.local` + `manifest.json`）。
2. **拉到本机并校验 sha256**（约 0.4MB/s，117MB 需 3~5 分钟）。
3. **快照本地现状**：`dev.db` 与 `data/uploads` 各复制一份到 `.drill/original/`。
4. **铺入备份**：解包 → 覆盖 `dev.db` 与 `data/uploads`。
5. **起实例**：`npx next start -p 3100`（避开 3000），用本地 `AUTH_SECRET` 签会话进后台。
6. **核对**：`manifest.json` 里的行数 / 本地库 / 线上库三方对比（见下表口径），
   页面状态码、抽查图片、后台列表。
7. **清理**：停实例、释放端口、删除 `.drill`。

### 核对口径（2026-12-05 实测结果全绿）

| 表 | 结果 |
| --- | --- |
| Article / Collection / Song | 24 / 3 / 127，三方一致 |
| Moment / MomentImage | 112 / 181，三方一致 |
| Photo / Poem / User / Comment | 62 / 31 / 3 / 1，三方一致 |

附加检查：备份库 `integrity_check: ok`（17 张表）、528 个上传文件就位、
`/` `/blog` `/blog/moments` `/music` `/resume` `/admin/*` 全 200、
`/api/images/<任一线上图片>` 能正常返回字节。

### 真故障时怎么做

```bash
# 服务器上，回到某个备份（会先自动备份现状，再停服恢复）
ops_rollback confirm=true id=<备份id>            # 整站（代码 + 数据）
ops_rollback confirm=true id=<备份id> mode=data  # 只回数据，不动代码
```
