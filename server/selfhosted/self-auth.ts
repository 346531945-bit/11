/**
 * 自建登录：单管理员账号 + HMAC 签名 Cookie 会话
 */
import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SESSION, issueSessionToken, verifySessionToken } from './platform.module';

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>登录 · 淮安齐美AI电商生产线工作台</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:linear-gradient(160deg,#f6f7fb 0%,#eef1f8 100%);
    font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; color:#1f2329; }
  .card { width:360px; background:#fff; border:1px solid #e8eaf0; border-radius:14px;
    box-shadow:0 12px 40px rgba(20,30,60,.08); padding:32px 28px; }
  h1 { font-size:18px; margin:0 0 4px; font-weight:600; }
  p.sub { margin:0 0 22px; font-size:12px; color:#8a929e; }
  label { display:block; font-size:12px; color:#5b6472; margin:14px 0 6px; }
  input { width:100%; height:38px; padding:0 12px; font-size:14px; border:1px solid #dfe3ea;
    border-radius:8px; outline:none; }
  input:focus { border-color:#3b6ef6; box-shadow:0 0 0 3px rgba(59,110,246,.12); }
  button { width:100%; height:40px; margin-top:22px; border:0; border-radius:8px; cursor:pointer;
    background:#1f2329; color:#fff; font-size:14px; font-weight:500; }
  button:disabled { opacity:.6; cursor:default; }
  .err { margin-top:12px; font-size:12px; color:#d93026; min-height:16px; }
</style>
</head>
<body>
  <form class="card" id="f">
    <h1>AI 电商生产线工作台</h1>
    <p class="sub">请登录后继续</p>
    <label for="email">账号</label>
    <input id="email" name="email" autocomplete="username" />
    <label for="password">密码</label>
    <input id="password" name="password" type="password" autocomplete="current-password" />
    <button type="submit" id="btn">登录</button>
    <div class="err" id="err"></div>
  </form>
<script>
  const f = document.getElementById('f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn');
    const err = document.getElementById('err');
    btn.disabled = true; err.textContent = '';
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('email').value.trim(),
          password: document.getElementById('password').value,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok) { location.replace('/'); return; }
      err.textContent = data.message || '账号或密码不正确';
    } catch (_) {
      err.textContent = '网络异常，请重试';
    }
    btn.disabled = false;
  });
</script>
</body>
</html>`;

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

const PUBLIC_API = ['/api/auth/login', '/api/auth/logout', '/api/health', '/health'];

export function sessionMiddleware(req: Request, res: Response, next: () => void) {
  const cookies = parseCookies(req.headers.cookie);
  const authed = verifySessionToken(cookies[SESSION.cookieName]);
  const path = req.path || '/';

  (req as any).userContext = authed
    ? { userId: SESSION.adminUserId, userName: SESSION.adminUserName, roles: ['admin'] }
    : undefined;

  (req as any).__platform_data__ = {
    appId: process.env.APP_ID || 'qemay-selfhosted',
    userId: authed ? SESSION.adminUserId : '',
    userName: authed ? SESSION.adminUserName : '',
    tenantId: 'qemay',
    basename: '',
    appName: process.env.APP_NAME || '淮安齐美AI电商生产线工作台',
    appDescription: 'AI 电商带货视频生产线',
    appAvatar: '/favicon.svg',
    environment: process.env.NODE_ENV || 'production',
    csrfToken: '',
  };

  if (authed) return next();

  if (path === '/login') {
    res.type('html').send(LOGIN_HTML);
    return;
  }

  if (path.startsWith('/api')) {
    if (PUBLIC_API.some((p) => path.startsWith(p))) return next();
    res.status(401).json({ code: 401, message: '未登录或登录已过期' });
    return;
  }

  if (req.method === 'GET') {
    res.redirect(302, '/login');
    return;
  }

  res.status(401).json({ code: 401, message: '未登录' });
}

@Controller('api/auth')
export class SelfAuthController {
  @Post('login')
  @HttpCode(200)
  login(
    @Body() body: { email?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const email = (body?.email || '').trim();
    const password = body?.password || '';
    const expectEmail = (process.env.ADMIN_EMAIL || 'admin@qemay.top').trim();
    const expectPassword = process.env.ADMIN_PASSWORD || '';

    if (!expectPassword) {
      return { code: 500, message: '服务器未配置 ADMIN_PASSWORD' };
    }
    if (email !== expectEmail || password !== expectPassword) {
      res.status(401);
      return { code: 401, message: '账号或密码不正确' };
    }

    const token = issueSessionToken();
    const secure = (req.headers['x-forwarded-proto'] || '').includes('https') || req.secure;
    res.setHeader(
      'Set-Cookie',
      `${SESSION.cookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${
        60 * 60 * 24 * 14
      }${secure ? '; Secure' : ''}`,
    );
    return { code: 0, message: 'ok', user: { id: SESSION.adminUserId, name: SESSION.adminUserName } };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Set-Cookie', `${SESSION.cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return { code: 0, message: 'ok' };
  }

  @Get('me')
  me() {
    return { code: 0, user: { id: SESSION.adminUserId, name: SESSION.adminUserName, roles: ['admin'] } };
  }
}