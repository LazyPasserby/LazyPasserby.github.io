# 影视名单 · 匿名添加转发（Cloudflare Worker）

用户访问 https://lazypasserby.github.io/movies/ 时，任何设备都能直接添加想看的片子，不用 GitHub 令牌。
页面只和这个 Worker 说话；Worker 把名字暂存到 Cloudflare KV，再（约 30 秒内）写回仓库 _data/movies.json，GitHub Pages 1 分钟后重新生成页面。

    浏览器（/movies/）── POST /add ──▶ Worker（免费版）
                                       │  GITHUB_TOKEN 存在 Worker 环境变量里
                                       └──▶ GitHub 仓库 _data/movies.json

## 一次性部署（约 10 分钟，全部免费）

1. 打开 https://dash.cloudflare.com/ 注册或登录（不需要自己的站点、不用绑卡）。
2. 左侧 Storage & Databases → KV → Create a namespace，名字随意（比如 movies），创建后复制它的 ID。
3. 左侧 Workers & Pages → Create → Create Worker，名字比如 movies-anon，创建后点 Edit code，把本目录 worker.js 的全部内容贴进去，Deploy。
4. 回到该 Worker 的 Settings：
   - KV namespace bindings → Add → Variable name 填 MOVIES，选刚才的 KV 命名空间。
   - Variables and Secrets → Add → 类型选 Secret，名字 GITHUB_TOKEN，值粘贴你的 GitHub 细粒度令牌（只给 LazyPasserby/LazyPasserby.github.io 仓库 Contents 读写；怎么建见仓库根 README 的「影视名单」一节）。
5. Settings → Triggers → Cron Triggers → Add，填 */30 * * * *（每 30 分钟兜底一次，把没写回的名字写回仓库）。
6. 打开 Worker 的网址（形如 https://movies-anon.你的名字.workers.dev），看到 {"ok":true,"service":"movies-anon"} 就是活了。
7. 回到博客仓库，把 _config.yml 里的 movies_api 改成这个 Worker 网址（去掉末尾斜杠）并推送。GitHub Pages 重新生成后，影视名单页会出现「匿名添加（任何设备都能用）」的输入框。

说明：网页上任何人都能看到 Worker 地址，但看不到令牌；令牌只在 Cloudflare 的 Secret 里。
想关掉匿名添加：把 _config.yml 的 movies_api 清空并推送即可，页面自动变回只读（管理密钥仍可用）。

## 本地预览 / 自动化部署（可选）

本目录有 wrangler.jsonc，装了 wrangler 的同学可以：

    npx wrangler kv namespace create MOVIES     # 创建 KV，把返回的 id 填进 wrangler.jsonc
    npx wrangler secret put GITHUB_TOKEN         # 粘贴令牌
    npx wrangler deploy

## 接口

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | / | 存活检查 |
| GET | /status | {ok, anon, pending} |
| GET | /guess?name=片名 | 猜名字（目前返回缓存里的候选 + 提交的名字本身） |
| POST | /add | 添加 {title, note?}，返回 {ok, movie} |

限制：同一 IP 10 秒 1 次；每天最多 30 条匿名添加（KV 计数器）。
