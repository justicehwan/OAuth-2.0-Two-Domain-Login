# OAuth 2.0 두 도메인 로그인 구현

메인 서비스와 어카운트(인증) 서버를 분리한 OAuth 2.0 Authorization Code Flow 구현 프로젝트입니다.  
메인 서비스에서 로그인 버튼을 누르면 어카운트 서버로 이동해 로그인 후 다시 메인으로 돌아오는 구조입니다.

---

## 기술 스택

| 구분 | 기술 |
|------|------|
| **어카운트 서버** | Node.js, Express, TypeScript |
| **메인 서비스** | Next.js 16, React 19, TypeScript, Tailwind CSS |
| **인증 방식** | OAuth 2.0 Authorization Code Flow |

---

## 프로젝트 구조

```
Oauth/
├── account/          # 어카운트 서버 (인증 서버) - 포트 3001
│   └── src/
│       └── index.ts
├── main-service/     # 메인 서비스 (클라이언트) - 포트 3000
│   ├── app/
│   │   ├── api/auth/    # 세션, 리프레시, 로그아웃 API
│   │   ├── callback/    # OAuth 콜백
│   │   ├── page.tsx     # 메인 페이지
│   │   └── LogoutButton.tsx
│   └── lib/
│       └── session.ts   # 세션 저장소
└── README.md
```

---

## OAuth 2.0 흐름

### Authorization Code Flow

```
1. [메인] 로그인 버튼 클릭
   → http://localhost:3001/authorize?client_id=...&redirect_uri=...&response_type=code 로 리다이렉트

2. [어카운트] 로그인 화면 표시
   → 사용자가 이메일/비밀번호 입력 후 제출

3. [어카운트] Authorization Code 발급
   → http://localhost:3000/callback?code=xxx 로 리다이렉트

4. [메인] /callback 에서 code 수신
   → 어카운트 POST /token 으로 code + client_secret 전송

5. [어카운트] Access Token + Refresh Token 발급
   → 메인 서비스가 토큰을 세션에 저장, sessionId를 쿠키에 설정

6. [메인] 로그인 완료
   → 이후 요청 시 쿠키의 sessionId로 세션 조회하여 로그인 상태 유지
```

---

## 구현된 기능

### 어카운트 서버 (account)

| 엔드포인트 | 메서드 | 역할 |
|------------|--------|------|
| `/` | GET | 서버 상태 확인 |
| `/authorize` | GET | OAuth 인증 요청 시 로그인 화면(폼) 표시 |
| `/authorize` | POST | 로그인 검증 후 Authorization Code 발급, redirect_uri로 리다이렉트 |
| `/token` | POST | code → access_token + refresh_token 교환 (authorization_code grant) |
| `/token` | POST | refresh_token → 새 access_token 발급 (refresh_token grant) |
| `/logout` | POST | refresh_token 무효화 |

**로그인 화면:** Tailwind CDN 사용, 메인 서비스와 동일한 디자인 (bg-zinc-50, rounded-full 버튼 등)

**테스트 계정:** `test@test.com` / `1234`

### 메인 서비스 (main-service)

| 경로 | 역할 |
|------|------|
| `/` | 메인 페이지 - 로그인 버튼 또는 로그아웃 버튼 표시 |
| `/callback` | OAuth 콜백 - code를 토큰으로 교환, 세션 저장, 쿠키 설정 |
| `GET /api/auth/session` | 세션 조회 - 로그인 여부 확인 |
| `POST /api/auth/refresh` | 토큰 갱신 - refresh_token으로 새 access_token 발급 |
| `POST /api/auth/logout` | 로그아웃 - account 서버에 토큰 무효화 요청, 세션·쿠키 삭제 |

### 세션 관리

- **저장소:** in-memory Map (`lib/session.ts`)
- **저장 데이터:** `{ accessToken, refreshToken }`
- **식별:** sessionId (UUID) → httpOnly 쿠키로 전달
- **Next.js dev 호환:** `globalThis`에 Map 저장하여 모듈 재로드 시에도 동일 인스턴스 사용

---

## 실행 방법

### 1. 어카운트 서버 실행

```bash
cd account
npm install
npm run dev
```

→ `http://localhost:3001` 에서 실행

### 2. 메인 서비스 실행

```bash
cd main-service
npm install
npm run dev
```

→ `http://localhost:3000` 에서 실행

### 3. 테스트 흐름

1. `http://localhost:3000` 접속
2. **로그인** 버튼 클릭 → 어카운트 서버 로그인 화면으로 이동
3. `test@test.com` / `1234` 입력 후 제출
4. 메인 페이지로 돌아와 **로그인됨** 상태 확인
5. 새로고침해도 로그인 유지 확인
6. **로그아웃** 버튼 클릭 → 비로그인 상태로 전환

---

## 클라이언트 정보 (account 서버에 등록)

| 항목 | 값 |
|------|-----|
| client_id | `main-client` |
| client_secret | `main-secret-123` |
| redirect_uri | `http://localhost:3000/callback` |

---

## 참고 사항

- **세션 저장소:** 현재 in-memory Map 사용. 실제 서비스에서는 Redis, DB 등으로 교체 권장.
- **account 서버:** Access Token은 저장하지 않음. Refresh Token만 `refreshTokens`에 저장.
- **토큰 만료:** Access Token 3600초(1시간). 만료 시 `/api/auth/refresh`로 갱신 가능.
