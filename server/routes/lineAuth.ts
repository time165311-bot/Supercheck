import crypto from 'crypto';
import express from 'express';
import { getRuntimeSigningSecret } from '../lib/secrets.ts';
import { parseCookies } from '../middleware/auth.ts';

export interface LineProfilePayload {
  userId: string;
  displayName: string;
  pictureUrl?: string;
}

interface PendingOAuthState {
  nonceHash: string;
  origin: string;
  createdAt: number;
}

const LINE_STATE_TTL_MS = 10 * 60 * 1000;
const LINE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LINE_OAUTH_NONCE_COOKIE = 'line_oauth_nonce';
const LINE_SESSION_COOKIE = 'line_session';

const globalOAuthStore = globalThis as typeof globalThis & {
  __anesthesiaLineOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingOAuthStates: Map<string, PendingOAuthState> =
  globalOAuthStore.__anesthesiaLineOAuthStates ?? new Map<string, PendingOAuthState>();
globalOAuthStore.__anesthesiaLineOAuthStates = pendingOAuthStates;

function pruneExpiredOAuthStates(): void {
  const now = Date.now();
  for (const [key, entry] of pendingOAuthStates.entries()) {
    if (now - entry.createdAt > LINE_STATE_TTL_MS) {
      pendingOAuthStates.delete(key);
    }
  }
  while (pendingOAuthStates.size > 200) {
    const oldestKey = pendingOAuthStates.keys().next().value;
    if (!oldestKey) break;
    pendingOAuthStates.delete(oldestKey);
  }
}

function sha256Base64Url(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('base64url');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isHttpsRequest(req: express.Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(
    req.secure ||
      forwardedProto === 'https' ||
      process.env.K_SERVICE ||
      process.env.K_REVISION
  );
}

function resolveAppOrigin(req: express.Request): string {
  const configured = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\/[^/\s]+/i.test(configured)) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request header resolution
    }
  }
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${rawHost}`;
}

function signLineSessionCookie(profile: LineProfilePayload): string {
  const secret = getRuntimeSigningSecret();
  const payload = {
    userId: profile.userId,
    displayName: profile.displayName,
    pictureUrl: profile.pictureUrl || '',
    iat: Date.now(),
    exp: Date.now() + LINE_SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyLineSessionCookie(token?: string | null): LineProfilePayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;
  try {
    const secret = getRuntimeSigningSecret();
    const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
    if (!safeEqualStrings(providedSig, expectedSig)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      typeof payload?.exp !== 'number' ||
      payload.exp <= Date.now() ||
      typeof payload?.userId !== 'string' ||
      !payload.userId.trim()
    ) {
      return null;
    }
    return {
      userId: payload.userId.trim(),
      displayName: String(payload.displayName || 'ผู้ใช้งาน LINE').trim().slice(0, 150),
      ...(typeof payload.pictureUrl === 'string' && payload.pictureUrl.trim()
        ? { pictureUrl: payload.pictureUrl.trim() }
        : {}),
    };
  } catch {
    return null;
  }
}

function escapeHtmlText(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOAuthErrorHtml(message: string): string {
  const safeMsg = escapeHtmlText(message);
  const jsonMsg = JSON.stringify(message).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>เข้าสู่ระบบด้วย LINE ไม่สำเร็จ</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; padding: 24px; }
    .card { max-width: 400px; width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; text-align: center; box-shadow: 0 4px 20px rgba(0,0,0,0.06); }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 14px; color: #475569; margin: 0 0 20px; line-height: 1.5; }
    a, button { display: inline-block; padding: 10px 18px; border-radius: 10px; background: #0f172a; color: #fff; text-decoration: none; font-size: 14px; font-weight: 600; border: 0; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>เข้าสู่ระบบด้วย LINE ไม่สำเร็จ</h1>
    <p>${safeMsg}</p>
    <button type="button" onclick="if (window.opener && !window.opener.closed) { window.close(); } else { window.location.replace('/'); }">กลับหน้าเข้าสู่ระบบ</button>
  </div>
  <script>
    (function () {
      var errMsg = ${jsonMsg};
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage({ type: 'LINE_AUTH_ERROR', error: errMsg }, window.location.origin);
        } catch (e) {}
      }
    })();
  </script>
</body>
</html>`;
}

function renderOAuthSuccessHtml(profile: LineProfilePayload): string {
  const safeName = escapeHtmlText(profile.displayName || 'ผู้ใช้งาน LINE');
  const jsonProfile = JSON.stringify(profile).replace(/</g, '\\u003c');
  const hashB64 = Buffer.from(JSON.stringify(profile), 'utf8').toString('base64url');
  const jsonHash = JSON.stringify(hashB64);

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>เข้าสู่ระบบด้วย LINE สำเร็จ</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; padding: 24px; }
    .card { max-width: 360px; width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; text-align: center; }
    .badge { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 9999px; background: #06C755; color: #fff; font-weight: 700; margin-bottom: 12px; font-size: 18px; }
    p { font-size: 14px; color: #475569; margin: 6px 0 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">✓</div>
    <div><strong>เข้าสู่ระบบด้วย LINE สำเร็จ</strong></div>
    <p>${safeName}</p>
    <p>กำลังพาคุณกลับเข้าสู่ระบบ...</p>
  </div>
  <script>
    (function () {
      var profile = ${jsonProfile};
      var hashToken = ${jsonHash};
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage({ type: 'LINE_AUTH_SUCCESS', profile: profile }, window.location.origin);
          setTimeout(function () { window.close(); }, 180);
          return;
        } catch (e) {}
      }
      window.location.replace('/#line_profile=' + encodeURIComponent(hashToken));
    })();
  </script>
</body>
</html>`;
}

export function createLineAuthRouter(): express.Router {
  const router = express.Router();

  router.get('/login', (req, res) => {
    const channelId = String(process.env.LINE_CHANNEL_ID || '').trim();
    const channelSecret = String(process.env.LINE_CHANNEL_SECRET || '').trim();

    if (!channelId || !channelSecret) {
      return res
        .status(500)
        .type('html')
        .send(
          renderOAuthErrorHtml(
            'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ID หรือ LINE_CHANNEL_SECRET บนเซิร์ฟเวอร์'
          )
        );
    }

    pruneExpiredOAuthStates();

    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');
    const origin = resolveAppOrigin(req);
    const redirectUri = `${origin}/api/auth/line/callback`;
    const isHttps = isHttpsRequest(req);

    pendingOAuthStates.set(state, {
      nonceHash: sha256Base64Url(nonce),
      origin,
      createdAt: Date.now(),
    });

    res.cookie(LINE_OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
      path: '/api/auth/line',
      maxAge: LINE_STATE_TTL_MS,
    });

    const authorizeUrl = new URL('https://access.line.me/oauth2/v2.1/authorize');
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('client_id', channelId);
    authorizeUrl.searchParams.set('redirect_uri', redirectUri);
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('scope', 'profile openid');

    return res.redirect(302, authorizeUrl.toString());
  });

  router.get(['/callback', '/callback/'], async (req, res) => {
    const isHttps = isHttpsRequest(req);
    const clearNonceCookie = () => {
      res.clearCookie(LINE_OAUTH_NONCE_COOKIE, {
        httpOnly: true,
        sameSite: isHttps ? 'none' : 'lax',
        secure: isHttps,
        path: '/api/auth/line',
      });
    };

    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const oauthErrorDesc =
      typeof req.query.error_description === 'string' ? req.query.error_description : '';
    if (oauthError) {
      clearNonceCookie();
      return res
        .status(400)
        .type('html')
        .send(renderOAuthErrorHtml(oauthErrorDesc || 'ผู้ใช้ยกเลิกการเชื่อมต่อ LINE Login'));
    }

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    if (!code || !state) {
      clearNonceCookie();
      return res
        .status(400)
        .type('html')
        .send(renderOAuthErrorHtml('ข้อมูลตอบกลับจาก LINE ไม่ครบถ้วน (missing code/state)'));
    }

    const pending = pendingOAuthStates.get(state);
    pendingOAuthStates.delete(state);

    const cookies = parseCookies(req.headers.cookie);
    const nonceCookie = cookies[LINE_OAUTH_NONCE_COOKIE] || '';
    clearNonceCookie();

    if (
      !pending ||
      Date.now() - pending.createdAt > LINE_STATE_TTL_MS ||
      !nonceCookie ||
      !safeEqualStrings(sha256Base64Url(nonceCookie), pending.nonceHash)
    ) {
      return res
        .status(400)
        .type('html')
        .send(renderOAuthErrorHtml('คำขอเข้าสู่ระบบหมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง'));
    }

    const channelId = String(process.env.LINE_CHANNEL_ID || '').trim();
    const channelSecret = String(process.env.LINE_CHANNEL_SECRET || '').trim();
    if (!channelId || !channelSecret) {
      return res
        .status(500)
        .type('html')
        .send(renderOAuthErrorHtml('การตั้งค่า LINE Login บนเซิร์ฟเวอร์ไม่สมบูรณ์'));
    }

    const redirectUri = `${pending.origin}/api/auth/line/callback`;

    try {
      const tokenController = new AbortController();
      const tokenTimeout = setTimeout(() => tokenController.abort(), 10_000);

      const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: channelId,
          client_secret: channelSecret,
        }).toString(),
        signal: tokenController.signal,
      });
      clearTimeout(tokenTimeout);

      if (!tokenRes.ok) {
        const errBody = await tokenRes.text().catch(() => '');
        console.warn('[LINE Auth] Token exchange failed:', tokenRes.status, errBody.slice(0, 200));
        return res
          .status(400)
          .type('html')
          .send(renderOAuthErrorHtml('ไม่สามารถยืนยันตัวตนกับ LINE ได้ กรุณาลองใหม่อีกครั้ง'));
      }

      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      const accessToken = String(tokenJson?.access_token || '').trim();
      if (!accessToken) {
        return res
          .status(400)
          .type('html')
          .send(renderOAuthErrorHtml('ไม่ได้รับ Access Token จาก LINE'));
      }

      const profileController = new AbortController();
      const profileTimeout = setTimeout(() => profileController.abort(), 10_000);

      const profileRes = await fetch('https://api.line.me/v2/profile', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: profileController.signal,
      });
      clearTimeout(profileTimeout);

      if (!profileRes.ok) {
        console.warn('[LINE Auth] Profile fetch failed:', profileRes.status);
        return res
          .status(400)
          .type('html')
          .send(renderOAuthErrorHtml('ไม่สามารถดึงข้อมูลโปรไฟล์ LINE ได้'));
      }

      const profileJson = (await profileRes.json()) as {
        userId?: string;
        displayName?: string;
        pictureUrl?: string;
      };
      const userId = String(profileJson?.userId || '').trim();
      if (!userId) {
        return res
          .status(400)
          .type('html')
          .send(renderOAuthErrorHtml('ไม่พบรหัสผู้ใช้ LINE (userId)'));
      }

      const profile: LineProfilePayload = {
        userId,
        displayName: String(profileJson?.displayName || 'เจ้าหน้าที่วิสัญญี')
          .trim()
          .slice(0, 150),
        ...(typeof profileJson?.pictureUrl === 'string' && profileJson.pictureUrl.trim()
          ? { pictureUrl: profileJson.pictureUrl.trim() }
          : {}),
      };

      const signedCookie = signLineSessionCookie(profile);
      res.cookie(LINE_SESSION_COOKIE, signedCookie, {
        httpOnly: true,
        sameSite: isHttps ? 'none' : 'lax',
        secure: isHttps,
        ...(isHttps ? { partitioned: true } : {}),
        path: '/',
        maxAge: LINE_SESSION_TTL_MS,
      });

      return res.status(200).type('html').send(renderOAuthSuccessHtml(profile));
    } catch (err: any) {
      console.error('[LINE Auth] Callback error:', err?.message || err);
      return res
        .status(500)
        .type('html')
        .send(renderOAuthErrorHtml('เกิดข้อผิดพลาดระหว่างเชื่อมต่อ LINE กรุณาลองใหม่อีกครั้ง'));
    }
  });

  router.get('/me', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const profile = verifyLineSessionCookie(cookies[LINE_SESSION_COOKIE]);
    if (!profile) {
      return res.status(200).json({ authenticated: false, profile: null });
    }
    return res.status(200).json({ authenticated: true, profile });
  });

  router.post('/logout', (req, res) => {
    const origin = req.headers.origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (origin && host) {
      try {
        if (new URL(origin).host.toLowerCase() !== host) {
          return res.status(403).json({ success: false, error: 'FORBIDDEN_ORIGIN' });
        }
      } catch {
        return res.status(403).json({ success: false, error: 'INVALID_ORIGIN' });
      }
    }

    const isHttps = isHttpsRequest(req);
    res.clearCookie(LINE_SESSION_COOKIE, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
      ...(isHttps ? { partitioned: true } : {}),
      path: '/',
    });
    return res.status(200).json({ success: true });
  });

  return router;
}
