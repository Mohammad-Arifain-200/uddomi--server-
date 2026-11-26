# 🚀 Uddomi Backend – API Server

The backend API for **Uddomi**, a community-driven social development platform. Built with Express.js, TypeScript, Better Auth, and MongoDB to provide secure authentication, event management, and volunteer participation.

## 🛠️ Tech Stack

- **Runtime:** Node.js
- **Backend:** Express.js
- **Language:** TypeScript
- **Authentication:** Better Auth, JWT
- **Database:** MongoDB
- **Security:** JOSE, JWKS, Express Rate Limit

## ⚙️ Local Development

**1. Install dependencies**

```bash
npm install
```

**2. Start the development server**

```bash
npm run dev
```

## 📜 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Build production application |
| `npm test` | Run automated tests |

## 🌐 Deployment (Vercel)

Deploy the backend to Vercel by setting the Root Directory to `server` or deploying this repository independently.

Configure the following environment variables:

```env
MONGODB_URI=""
BETTER_AUTH_SECRET=""
BETTER_AUTH_URL="https://your-server.vercel.app"
CLIENT_URL="https://your-client.vercel.app"

GITHUB_CLIENT_ID=""
GITHUB_CLIENT_SECRET=""
```

**GitHub OAuth Callback URL:**

```text
https://your-server.vercel.app/api/auth/callback/github
```

*GitHub OAuth credentials are optional and only required if GitHub login is enabled.*

---

**Uddomi – Empowering People, Inspiring Change! 🌱**

*Built with ❤️ for a better community.*
