# Can Chelsea Watch It

Full-stack watchlist, DoesTheDogDie safety screener, and streaming companion app (React + Vite + Express + Firebase Firestore).

## Hosting From GitHub

> **Note:** GitHub Pages only serves static HTML/CSS/JS and cannot run `server.ts`, which keeps your `TMDB_API_KEY` and `DTDD_API_KEY` hidden from the browser. To host from GitHub, connect this repository to a Node host such as **Render** or **Railway**.

### 1. Push This App to GitHub
Use the **GitHub** button in AI Studio to connect your account and push this project to a repository. (Secrets and `.env` files are already ignored by `.gitignore`.)

### 2. Deploy on Render (Blueprint Included)
1. Go to [render.com](https://render.com) → **New** → **Blueprint** (or **Web Service**).
2. Select your pushed GitHub repository. Render will automatically read `render.yaml`.
3. Paste your two environment variables when prompted:
   - `TMDB_API_KEY` — your TMDB v3 key or v4 Read Access Token
   - `DTDD_API_KEY` — your DoesTheDogDie API key
4. Click **Deploy**.

### Alternative: Deploy on Railway / Fly.io
This repo includes a `Dockerfile` that builds the frontend and starts `server.ts` on `PORT` (default `3000`). Set `TMDB_API_KEY`, `DTDD_API_KEY`, and `NODE_ENV=production` in your service variables.

### 3. Allow Sign-In on Your New Domain
1. Open the [Firebase Console](https://console.firebase.google.com) for this project.
2. Go to **Authentication** → **Settings** → **Authorized domains**.
3. Add your new live hostname (e.g., `can-chelsea-watch-it.onrender.com`).

### Local Development
```bash
cp .env.example .env
# Fill in TMDB_API_KEY and DTDD_API_KEY
npm install
npm run dev
```
