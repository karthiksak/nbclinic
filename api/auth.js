import crypto from 'crypto';
import { AuthorizationCode } from 'simple-oauth2';

const ALLOWED_ORIGINS = new Set([
  'https://noblehomeo.vercel.app',
  'https://www.noblehomoeopathy.com',
  'https://noblehomoeopathy.com'
]);

function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const map = {};
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      map[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
    }
  });
  return map;
}

function getOAuthClient() {
  const id = (process.env.OAUTH_CLIENT_ID || '').trim();
  const secret = (process.env.OAUTH_CLIENT_SECRET || '').trim();
  if (!id || !secret) return null;

  return new AuthorizationCode({
    client: { id, secret },
    auth: {
      tokenHost: 'https://github.com',
      tokenPath: '/login/oauth/access_token',
      authorizePath: '/login/oauth/authorize'
    }
  });
}

export default async function handler(req, res) {
  const client = getOAuthClient();
  if (!client) {
    return res.status(500).json({ error: 'OAuth client credentials not configured.' });
  }

  const host = req.headers?.host;
  const proto = host && host.startsWith('localhost') ? 'http' : 'https';
  const redirectUri = `${proto}://${host}/api/callback`;

  // Callback flow (routed from /api/callback via vercel.json rewrite)
  if (req.query?.action === 'callback' || req.query?.code) {
    const { code, state } = req.query || {};
    const cookies = parseCookies(req);
    const expectedState = cookies.nhc_oauth_state;

    if (!code || !state || !expectedState || state !== expectedState) {
      return res.status(403).send('Invalid or expired OAuth state parameter.');
    }

    // Clear one-time state cookie
    res.setHeader(
      'Set-Cookie',
      'nhc_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=0'
    );

    try {
      const accessToken = await client.getToken({
        code,
        redirect_uri: redirectUri
      });

      const payloadJson = JSON.stringify({
        token: accessToken.token.access_token,
        provider: 'github'
      });
      const allowedOriginsJson = JSON.stringify([...ALLOWED_ORIGINS, `${proto}://${host}`]);

      const html = `<!doctype html><html><body><script>
        (function () {
          var allowed = ${allowedOriginsJson};
          var msg = 'authorization:github:success:' + ${JSON.stringify(payloadJson)};
          function receiveMessage(e) {
            if (allowed.indexOf(e.origin) === -1) return;
            window.opener.postMessage(msg, e.origin);
          }
          window.addEventListener('message', receiveMessage, false);
          if (window.opener) {
            window.opener.postMessage('authorizing:github', ${JSON.stringify(`${proto}://${host}`)});
          }
        })();
      </script></body></html>`;

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(html);
    } catch (error) {
      console.error('Access Token Error:', error.message);
      return res.status(500).json({ error: 'Authentication failed' });
    }
  }

  // Initial OAuth authorization redirect
  const state = crypto.randomBytes(24).toString('hex');
  res.setHeader(
    'Set-Cookie',
    `nhc_oauth_state=${encodeURIComponent(state)}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=600`
  );

  const authorizationUri = client.authorizeURL({
    redirect_uri: redirectUri,
    scope: 'repo,user',
    state
  });

  return res.redirect(authorizationUri);
}
