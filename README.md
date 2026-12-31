# ERP To-Do

A simple shared to-do list for a small ERP support team (3–4 people). It tracks:

- **Current** – work in progress right now
- **Pending** – work that is paused or waiting on something, each with a reason
- **Done** – completed work (history, searchable)

Works in any browser and installs as an app on phones and desktops (PWA). Everyone sees the same list; changes from teammates appear within a few seconds.

## Features

- No login or sign-up: open the link and start working straight away

- Title, details, category (Sage, Globe, Synergy, network, account, email, Uzmacloud, other), priority, assignee, requester, due date
- One-tap move between Pending → Current → Done; marking a task pending asks for the reason, shown on the card
- Marking a task done asks for the resolve method (how it was fixed, “NA” by default), shown when the done task is clicked and included in search
- Filter by team member or category, full-text search, date-range filter (due, added or completed within the range), overdue / due-today highlighting
- Web design on wide screens: white shell with sidebar navigation (Current, Pending, Done, Board with three columns) plus team and category filters; phones use tabs and cards
- “Working as” picker so each person's edits are attributed
- Theme colour picker (teal, pink or dark), remembered per device
- Team list managed inside the app (Team button)
- Offline-capable app shell; data lives on the server in `data/db.json`

## Run locally

```bash
npm install
npm start
```

Open <http://localhost:3000>. Teammates on the same network can open `http://<your-pc-ip>:3000`.

Set `PORT` or `DATA_DIR` environment variables to change the port or where `db.json` is stored.

## Free hosting: GitHub Pages + Firebase (recommended)

No server to pay for. The pages are served by GitHub Pages and the shared task list lives in Firebase Firestore (Google's free tier, no card needed, updates in real time).

**A. Turn on GitHub Pages (once)**

1. On GitHub open the repo → **Settings** → **Pages**.
2. Under *Build and deployment* set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/pages.yml` publishes the `public/` folder on every push. The link is `https://<your-username>.github.io/<repo-name>/`.

**B. Create the free Firebase database (once)**

1. Go to <https://console.firebase.google.com> → **Add project** (any name, Google Analytics can be off).
2. In the project: **Build → Firestore Database → Create database** → *Start in production mode* → pick a region near you.
3. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, click **Publish**.
4. Click the gear → **Project settings** → *Your apps* → **</>** (Web) → register an app (no hosting needed). Copy the `firebaseConfig` block it shows.
5. Paste it into `public/config.js` as the value of `firebase`, commit and push. The Pages workflow redeploys automatically.

That's it. Open the Pages link on any phone or PC. Everyone with the link shares the same list.

> The Firebase web config is public by design; the rules file is what controls access. The rules allow anyone with the link to read and write, which is fine for an internal team list. Don't store passwords in tasks.

## Deploy with the Node server (paid hosts / own server)

The task data is one JSON file, so the host must give the app a **persistent volume** and `DATA_DIR` must point at it. Without that, every redeploy wipes the list.

### Railway (recommended, ~5 minutes)

1. Go to <https://railway.app>, sign in with GitHub.
2. **New Project** → **Deploy from GitHub repo** → choose this repo. Railway reads `railway.json` and starts the app.
3. Open the service → **Variables** → add `DATA_DIR` = `/data`.
4. Service → **Settings** → **Volumes** → **Add Volume**, mount path `/data`.
5. Service → **Settings** → **Networking** → **Generate Domain**. That URL is the link for the team.

### Render

1. Go to <https://render.com>, sign in with GitHub.
2. **New +** → **Blueprint** → choose this repo. `render.yaml` sets up the service and a 1 GB disk at `/var/data` (disks need the Starter plan).
3. When it finishes, the service page shows the public URL.

### Docker (own server / VPS)

```bash
docker build -t it-todo .
docker run -d --name it-todo -p 3000:3000 -v it-todo-data:/data --restart unless-stopped it-todo
```

### Any other Node host

Build command `npm install`, start command `npm start`, set `DATA_DIR` to a persistent path.

## Install as an app

- **Android / Chrome:** open the site → menu → *Add to Home screen* / *Install app*.
- **iPhone / Safari:** open the site → Share → *Add to Home Screen*.
- **Windows / macOS (Chrome or Edge):** click the install icon in the address bar.

## Project layout

```
server.js              Express API + static hosting
public/index.html      App UI
public/app.js          Front-end logic (vanilla JS)
public/styles.css      Styling (teal palette)
public/sw.js           Service worker (offline shell)
public/manifest.webmanifest
scripts/make-icons.js  Regenerates the PNG icons
data/db.json           Created at runtime (ignored by git)
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/state?v=N` | Members + tasks (304 if nothing changed since version N) |
| GET/PUT | `/api/members` | Read / replace the team list |
| GET/POST | `/api/tasks` | List / create tasks |
| PUT/DELETE | `/api/tasks/:id` | Update / delete a task |
