# Cloudflare 生产部署

本项目使用个人账号 `1832064870@qq.com`，Account ID 为 `629f5983e568d0d6b2439f06a93f8ca4`。生产部署命令固定使用 `ai-agent-personal` 登录配置，API 配置和前端部署命令也固定了此 Account ID。

## 服务与资源

| 用途 | 地址或资源 |
| --- | --- |
| Web 用户端 | https://ai-agent-web-66e.pages.dev |
| Admin 管理端 | https://ai-agent-admin.pages.dev |
| API | https://api-production.1832064870.workers.dev |
| D1 数据库 | `ai-agent-production-auth` |
| R2 存储桶 | `ai-agent-production-avatars` |

Web 和 Admin 使用 Next.js 静态导出，发布到已有的 Cloudflare Pages 项目 `ai-agent-web` 和 `ai-agent-admin`，生产分支均为 `main`。API 使用 Hono，部署到已有的 Worker `api-production`，绑定 D1 和 R2，并保留每五分钟执行一次的定时任务。

生产数据库沿用原来的 `ba264b43-5d69-4b40-8ba8-375be3dcaebf`，已应用 `0001` 至 `0030` 的迁移。原有用户和 R2 文件保留，本地业务数据与演示账号没有另外导入。此次迁移前的 D1 Time Travel 恢复书签保存在本机 `.deployment/personal-before-migration.json`。

## 首次登录与密钥

原生产数据库中只有 Web 用户，没有管理员。本次新增管理员 `1832064870@qq.com`，随机生成的密码保存在当前部署机器的 `.deployment/production-admin.txt`。该目录已加入 `.gitignore`，凭据文件仅允许当前用户读取。原有用户的密码没有修改。

API Worker 沿用原有的 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET`、`DEEPSEEK_API_KEY` 和 `GITHUB_OAUTH_CLIENT_SECRET`。这些密钥由 Wrangler Secrets 管理，不会写入前端环境变量或 Git。模型服务的余额与实际对话效果需使用账号登录后确认。

GitHub OAuth 的 Client ID 和密钥沿用原配置，API 回调地址明确设为 `https://api-production.1832064870.workers.dev/auth/web/github/callback`。GitHub OAuth App 中注册的回调地址也应与之保持一致。日后更换密钥可执行：

```bash
pnpm --filter @repo/api exec wrangler secret put GITHUB_OAUTH_CLIENT_SECRET --env production --profile ai-agent-personal
pnpm deploy:api
```

密码登录不依赖 GitHub OAuth 配置。

## 后续部署

使用 Node.js 22 或更高版本，以及项目指定的 pnpm 10.33.4。首次在一台机器上部署时，先创建个人登录配置，并在授权页面使用 `1832064870@qq.com` 登录：

```bash
pnpm --filter @repo/api exec wrangler auth create ai-agent-personal
pnpm --filter @repo/api exec wrangler auth activate ai-agent-personal ../..
```

此配置已在当前部署机器上绑定到本项目目录。其他项目的全局默认登录不受影响。新检出的仓库还需要准备前端生产环境变量：

```bash
cp apps/web/.env.production.example apps/web/.env.production
cp apps/admin/.env.production.example apps/admin/.env.production
```

在仓库根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm deploy:production
```

此命令依次应用生产数据库迁移、部署 API、构建并部署 Web 和 Admin。也可以分别执行：

```bash
pnpm deploy:api
pnpm deploy:web
pnpm deploy:admin
```

部署命令显式使用 `ai-agent-personal` 配置，不会自动改用全局默认登录。API 的账号、D1 和 R2 绑定在 `apps/api/wrangler.jsonc`；Pages 配置不支持 `account_id`，因此两个前端部署命令通过 `CLOUDFLARE_ACCOUNT_ID` 固定账号，站点配置分别保存在各自目录的 `wrangler.jsonc`。前端生产 API 地址保存在各自的 `.env.production`，修改后需要重新构建、部署。

## 依赖版本

本次更新采用查询时的最新稳定版本，包括 Next.js 16.4.2、React 19.3.1、Hono 4.13.13 和 Wrangler 4.152.0，并更新了 pnpm 锁文件。

为满足现有插件的兼容范围，TypeScript 使用 6.0.3，ESLint 与 `@eslint/js` 使用 9.39.5：当前 typescript-eslint 尚不支持 TypeScript 7，eslint-plugin-react 尚不支持 ESLint 10。后续升级这两项时需同时确认插件支持情况。
