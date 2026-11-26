# Uddomi Backend Server

Standalone Express + TypeScript + Better Auth + MongoDB backend for the Uddomi Community Service Platform.

## Local Development

```bash
npm install
npm run dev
```

## Typecheck, Build & Tests

```bash
npm run typecheck
npm run build
npm test
```

## Vercel Deployment (`uddomi--server-`)

Set the Vercel Root Directory to `server` (or deploy this directory as its own repository) and configure:

- `MONGODB_URI`
- `BETTER_AUTH_SECRET` (32+ random characters)
- `BETTER_AUTH_URL` (`https://your-server.vercel.app`)
- `CLIENT_URL` (`https://your-client.vercel.app`)
- `GITHUB_CLIENT_ID` & `GITHUB_CLIENT_SECRET` (optional for GitHub OAuth; callback: `<BETTER_AUTH_URL>/api/auth/callback/github`)
