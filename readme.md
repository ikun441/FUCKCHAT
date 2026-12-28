# FUCKCHAT

FUCKCHAT 是一个可自行部署的实时聊天应用，面向朋友、小团队和局域网使用。它包含私聊、群聊、文件分享、好友申请、坤币互动、通知和管理页面。

> **本项目已由 Codex 重构。** 3.0 版本采用 React 与 TypeScript 重做前端，并整理 Flask 后端的服务层、数据库入口和实时消息授权流程。

<!-- project-film:start -->

## 90 秒项目短片

<a href=".github/media/promo.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/media/poster.png">
    <img src=".github/media/preview.gif" alt="FUCKCHAT · 90 秒项目短片" width="960">
  </picture>
</a>

[观看完整短片](.github/media/promo.mp4) · [静态封面](.github/media/poster.png) · [中文字幕](.github/media/captions.vtt) · [可编辑源码](.github/media/promo-source.zip)

90 秒 · 1080p · 原创配乐。功能动效采用已标注的示例数据，具体能力与限制以本文档为准。

<!-- project-film:end -->

## 功能

- 实时私聊和群聊，支持文本、表情、图片、语音及文件消息。
- 好友申请、通知收件箱、会话搜索和个人资料管理。
- 坤币余额、好友转账、单人红包和群红包。
- 管理员统计、用户和群组管理、系统通知与操作日志。
- 手机与桌面自适应布局，支持键盘快捷搜索、动效和系统减少动态效果设置。

## 技术

- 前端：React 19、TypeScript、Vite、Motion for React、Lucide。
- 后端：Python、Flask、Flask-SocketIO、JWT、bcrypt。
- 数据：SQLite，应用启动时通过同一 schema 入口安全地创建或升级表结构。
- 视觉：以墨绿、暖白和鼠尾草色构建界面，参考 Radix Colors 色阶与 Linear 的简洁产品布局。

## 快速开始

需要 Python 3.10+、Node.js `^20.19.0` 或 `>=22.12.0`，以及 npm。

    git clone https://github.com/ikun441/FUCKCHAT.git
    cd FUCKCHAT

    python3 -m venv .venv
    source .venv/bin/activate
    # Windows PowerShell: .venv\Scripts\Activate.ps1
    pip install -r requirements.txt

    npm --prefix frontend ci
    npm --prefix frontend run build
    python run.py

打开 http://127.0.0.1:5000 注册账号并开始使用。首次启动会在配置的 SQLite 路径创建数据库和所需表；运行 python scripts/init_db.py 也可安全地初始化或升级数据库，不会清除已有数据。

本地演示时，可以显式创建演示账号和群组：

    python scripts/init_db.py --demo

演示账号为 admin / admin123 和 user / user123。它们只适合本机演示，请勿将默认密码用于公开服务。

## 前端开发

先启动 Flask，再运行 Vite 开发服务器。Vite 会将 /api、上传资源和 Socket.IO 请求代理到本机的 Flask 默认端口 5000。

    python run.py
    npm --prefix frontend run dev

生产模式由 Flask 在同源下提供 frontend/dist 页面与资源。每次改动前端后，运行 npm --prefix frontend run build 更新构建产物。

## 配置

项目配置位于 config.yaml。可用环境变量覆盖部署时的敏感或环境相关配置：

- FUCKCHAT_SECRET_KEY：JWT 与 Flask 会话密钥。
- FUCKCHAT_DB_PATH：SQLite 数据库文件路径。
- FUCKCHAT_HOST、FUCKCHAT_PORT：监听地址和端口。
- FUCKCHAT_DEBUG：开发调试开关，默认关闭。

默认 CORS 白名单为空，前后端同源部署无需开启跨域。启动命令支持 python run.py --host 0.0.0.0 --port 5100。

## 项目结构

    app/
      routes/       HTTP API 路由
      services/     聊天、账号生命周期等业务规则的统一入口
      schema.py     幂等数据库结构定义与演示数据
      database.py   SQLite 连接、事务与查询抽象
      security.py   JWT、密码哈希与认证授权
    frontend/
      src/          React 页面、组件与样式
    scripts/        数据库初始化、迁移与 API 回归脚本

## 验证

    npm --prefix frontend run build
    python -m py_compile run.py app/*.py app/routes/*.py app/services/*.py

启动服务并准备演示数据库后，可用 python scripts/test_api.py --url http://127.0.0.1:5000 运行 API 回归检查。

## 许可

本项目的原创内容采用 [MITNC-1.0（MIT + NO CLAUDE）](LICENSE) 许可。第 2 条明确排除 Anthropic, PBC、其关联方及该条列明的其他主体。
