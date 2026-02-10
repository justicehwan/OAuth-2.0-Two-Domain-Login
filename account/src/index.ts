import express from 'express';

const app = express();
const PORT = 3001;


// refresh token 저장소 (실제 서비스는 Redis 등)
const refreshTokens: Record<string, { clientId: string }> = {};


// 등록된 OAuth 클라이언트 정보 (메인 서비스 등). client_id로 조회, redirect_uri 화이트리스트 검증에 사용
const CLIENTS: Record<string, { clientSecret: string; redirectUris: string[] }> = {
    'main-client': {
      clientSecret: 'main-secret-123',
      redirectUris: ['http://localhost:3000/callback'],
    },
  };

// 발급한 Authorization Code 임시 저장. code → token 교환 시 검증용 (실제 서비스에서는 Redis 등 사용)
const authCodes: Record<string, { clientId: string; redirectUri: string }> = {};

// POST 폼 데이터를 req.body로 파싱 (application/x-www-form-urlencoded)
app.use(express.urlencoded({ extended: true }));
// JSON 본문을 req.body로 파싱 (application/json)
app.use(express.json());

// 서버 상태 확인용 루트 경로
app.get('/', (req, res) => {
    res.send('Account Server 작동 중!');
  });

// OAuth 인증 요청: client_id, redirect_uri 검증 후 로그인 화면(폼) 표시
app.get('/authorize', (req, res) => {
    const { client_id, redirect_uri, response_type } = req.query;
    if (!client_id || !redirect_uri || response_type !== 'code') {
      return res.status(400).send('client_id, redirect_uri, response_type=code 필수');
    }
    const client = CLIENTS[client_id as string];
    if (!client || !client.redirectUris.includes(redirect_uri as string)) {
      return res.status(400).send('잘못된 client_id 또는 redirect_uri');
    }
    res.send(`
      <!DOCTYPE html>
      <html lang="ko">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <script src="https://cdn.tailwindcss.com"></script>
      </head>
      <body class="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
        <main class="flex flex-col items-center gap-6">
          <h1 class="text-2xl font-semibold text-black dark:text-zinc-50">로그인</h1>
          <form method="POST" action="/authorize" class="flex flex-col items-center gap-4">
            <input type="hidden" name="client_id" value="${client_id}" />
            <input type="hidden" name="redirect_uri" value="${redirect_uri}" />
            <input name="email" type="email" placeholder="이메일" required
              class="w-64 rounded-lg border border-zinc-300 px-4 py-3 text-black placeholder-zinc-500 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50" />
            <input name="password" type="password" placeholder="비밀번호" required
              class="w-64 rounded-lg border border-zinc-300 px-4 py-3 text-black placeholder-zinc-500 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50" />
            <button type="submit"
              class="flex h-12 w-full items-center justify-center rounded-full bg-zinc-900 px-6 text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300">
              로그인
            </button>
          </form>
        </main>
      </body>
      </html>
    `);
  });

// 로그인 폼 제출 처리: 이메일/비밀번호 검증 후 Authorization Code 발급, redirect_uri?code=xxx 로 리다이렉트
app.post('/authorize', (req, res) => {
    const { client_id, redirect_uri, email, password } = req.body;
    if (!client_id || !redirect_uri) {
      return res.status(400).send('client_id, redirect_uri 필수');
    }
    // 테스트용: test@test.com / 1234 로그인 허용
    if (email !== 'test@test.com' || password !== '1234') {
      return res.status(401).send('이메일 또는 비밀번호 오류');
    }
    const code = Math.random().toString(36).slice(2, 12);
    authCodes[code] = { clientId: client_id, redirectUri: redirect_uri };
    res.redirect(`${redirect_uri}?code=${code}`);
  });


// OAuth 토큰 교환: authorization_code 또는 refresh_token grant 지원
app.post('/token', (req, res) => {
    const { grant_type, code, client_id, client_secret, redirect_uri, refresh_token } = req.body;
  
    // grant_type에 따라 분기
    if (grant_type === 'authorization_code') {
      // ---- authorization_code: code로 access_token + refresh_token 발급 ----
      if (!code || !client_id || !client_secret || !redirect_uri) {
        return res.status(400).json({ error: 'invalid_request', error_description: '필수 파라미터 누락' });
      }
      const stored = authCodes[code];
      if (!stored || stored.clientId !== client_id || stored.redirectUri !== redirect_uri) {
        return res.status(400).json({ error: 'invalid_grant', error_description: '잘못된 code' });
      }
      const client = CLIENTS[client_id];
      if (!client || client.clientSecret !== client_secret) {
        return res.status(401).json({ error: 'invalid_client', error_description: 'client_secret 오류' });
      }
      delete authCodes[code];
  
      const accessToken = 'tok_' + Math.random().toString(36).slice(2, 18);
      const refreshTokenValue = 'ref_' + Math.random().toString(36).slice(2, 20);
      refreshTokens[refreshTokenValue] = { clientId: client_id };
  
      return res.json({
        access_token: accessToken,
        refresh_token: refreshTokenValue,
        token_type: 'Bearer',
        expires_in: 3600,
      });
    }
  
    if (grant_type === 'refresh_token') {
      // ---- refresh_token: refresh_token으로 새 access_token 발급 ----
      if (!refresh_token || !client_id || !client_secret) {
        return res.status(400).json({ error: 'invalid_request', error_description: '필수 파라미터 누락' });
      }
      const stored = refreshTokens[refresh_token];
      if (!stored || stored.clientId !== client_id) {
        return res.status(400).json({ error: 'invalid_grant', error_description: '잘못된 refresh_token' });
      }
      const client = CLIENTS[client_id];
      if (!client || client.clientSecret !== client_secret) {
        return res.status(401).json({ error: 'invalid_client', error_description: 'client_secret 오류' });
      }
  
      const accessToken = 'tok_' + Math.random().toString(36).slice(2, 18);
  
      return res.json({
        access_token: accessToken,
        refresh_token: refresh_token,
        token_type: 'Bearer',
        expires_in: 3600,
      });
    }
  
    return res.status(400).json({ error: 'unsupported_grant_type', error_description: 'authorization_code 또는 refresh_token 필요' });
  });



// 로그아웃: refresh_token을 서버 저장소에서 삭제하여 무효화
app.post('/logout', (req, res) => {
    const { token, token_type_hint } = req.body;
  
    // token = refresh_token 또는 access_token. 여기서는 refresh_token만 저장하므로 refresh_token 기준으로 삭제
    if (!token) {
      return res.status(400).json({ error: 'invalid_request', error_description: 'token 필수' });
    }
  
    delete refreshTokens[token];
    res.json({ ok: true });
  });

// 서버 시작
app.listen(PORT, () => {
    console.log(`Account Server: http://localhost:${PORT}`);
  });
  