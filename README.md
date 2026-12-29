# 我的博客（GitHub Pages + Jekyll）

网址：<https://lazypasserby.github.io>

## 目录说明

| 文件 / 文件夹 | 作用 | 能不能改 |
|---|---|---|
| `_config.yml` | 站点设置（标题、作者、导航） | 能，改标题最方便 |
| `_posts/` | **所有文章都在这里** | 只往这里加文件 |
| `about.md` | "关于我"页面 | 能 |
| `index.md` | 首页，不用动 | 一般不用动 |
| `assets/main.css` | 真正生效的样式（配色、宽度、字体） | 想换外观改这个 |
| `assets/main.scss` | 上面那份的备份，两处内容一致 | 改上面那个时顺手同步 |
| `_layouts/` | 页面骨架：base 是外壳，home 是首页，post 是文章页，page 是普通页 | 别乱动，改坏了整站变形 |
| `archive.md` | “全部文章”列表页 | 能 |
| `movies.md` + `assets/movies.js` | 影视名单页面 | 改样式改 CSS，逻辑在 movies.js |
| `_data/movies.json` | 影视名单数据 | 页面保存时自动写，也可手动改 |
| `Gemfile` | 本地预览用的依赖 | 一般不用动 |

## 怎么发一篇新文章

1. 进入 `_posts` 文件夹，点 **Add file → Create new file**
2. 文件名必须长这样：`2026-11-01-wode-biaoti.md`
   - 前面是日期（年-月-日），中间一个短横线，后面是英文小标题（用短横线代替空格）
   - **例子**：`2026-11-01-first-snow.md`
3. 文件内容照这个格式写（最上面那三行不能少）：

   ```
   ---
   layout: post
   title: "我的文章标题"
   date: 2026-11-01 20:00:00 +0800
   categories: 随笔
   ---

   正文写在这里，空一行就是新的一段。
   ```

4. 点 **Commit changes** 保存，等 1～2 分钟刷新网站就能看到。

## 想换配色 / 字体

改 `assets/main.css` 开头那一段（`:root { ... }`）：

- `--paper` 是页面底色（现在是米白 `#EFE7E4`）
- `--ink` 是文字颜色（近黑 `#252525`）
- `--sand` 是强调色（沙褐 `#C3B7A7`）
- `--shell` 是最宽多少像素（现在 1240px）

**注意**：改完 CSS 后，把同一行也改到 `assets/main.scss` 里，两边保持一致，以后想接着用 scss 才不乱。

## 本地预览（可选）

    bundle install
    bundle exec jekyll serve

然后打开 <http://127.0.0.1:4000>。

## 影视名单（/movies/）

页面：<https://lazypasserby.github.io/movies/>

- **数据在哪**：仓库里的 `_data/movies.json`，每条记录包含：片名、状态（`watch` 待看 / `watched` 已看）、评分 1–10、排名（数字越小越靠前，可留空）、备注。
- **谁能改**：只读对所有人开放。**任何设备都能匿名添加**想看的片名（不需要令牌，见下文「匿名添加是怎么工作的」）。**编辑、删除、评分、排名、标记已看**需要管理密钥（GitHub 细粒度令牌），令牌只保存在这台设备的浏览器里。

### 怎么建管理密钥（只做一次，免费）

1. 打开 GitHub → 右上角头像 → **Settings** → 左下角 **Developer settings** → **Personal access tokens → Fine-grained tokens** → **Generate new token**
2. Token name 随便填（比如 `blog-movies`）；Expiration 选 **No expiration**（想更安全就选 90 天，到期换一个）
3. Repository access 选 **Only select repositories**，只勾 **LazyPasserby/LazyPasserby.github.io**
4. Permissions → Repository permissions → 找到 **Contents**，设为 **Read and write**（其他都不用动）
5. 点 **Generate token**，把 `github_pat_` 开头的那串复制下来

回到影视名单页，点「设置管理密钥」，粘贴进去，点「验证并保存」——变成「🔓 管理已解锁」就可以添加/编辑/删除了。

⚠️ 令牌等于钥匙：不要发给别人、不要写进文章里。万一泄露，回 GitHub 把这个令牌撤销（Delete/Revoke）再建一个新的即可。换电脑/换浏览器需要重新填一次。

### 怎么新增一条

- **任何设备（不用令牌）**：打开影视名单页 → 在「匿名添加（任何设备都能用）」里输入片名 → 可以点「猜名字」看候选 → 点「添加」。约 10 分钟内所有人就能看到（云端定时任务处理，电脑关机也照常）。也可以先填「备注」。
- **有管理密钥时**：点页面里的「＋ 添加 / 编辑」→ 填片名 → 选「未观看 / 已观看」→ 评分、排名、备注想填就填 → 点「保存」。

匿名添加的限制：片名最多 80 字、只能中英文数字和常用标点；同一设备 10 秒最多一次；每天最多 30 条。

### 匿名添加是怎么工作的（云端，电脑关机也照常）

页面把新片名发到一个公共消息中继（ntfy 公共服务器）里的私密话题（话题名在 `_config.yml` 的 `movies_topic`，相当于收件箱口令）。因为 ntfy.sh 官方服务器会拦截网页发来的请求，所以改用两个允许网页直接提交的免费公共中继：`ntfy.adminforge.de` 和 `ntfy.mzte.de`，页面提交时先试前者、不通自动换后者。仓库里的 GitHub Action（`.github/workflows/movies-intake.yml`）每 10 分钟在云端把两个中继上的同一话题都拉一遍、检查片名后写进 `_data/movies.json` 并推送，GitHub Pages 随后重新生成页面。全程只靠 GitHub 自带的密钥，不需要你注册或操作任何东西，这台电脑关机也不影响。
- 这两个中继是志愿者免费提供的公共服务，不是我们自己的服务器；万一哪天它们都停服，添加就会失败（换别的中继即可恢复，联系方式在你的对话里留过）。

- 每天最多收 30 条匿名添加；同一设备 10 秒内只能提交一次（页面端限制）。
- 想关掉匿名添加：把 `_config.yml` 的 `movies_topic` 清空并推送即可，页面自动变回只读。
- 只有在这台电脑上填了管理密钥，才会出现「编辑 / 删除」按钮；其他设备只能加，不能改。

### 不想用网页，直接改文件也行

在 GitHub 网页上打开 `_data/movies.json` 点铅笔编辑，保存即可（格式照抄已有条目）。
