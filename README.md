# IT Support To-Do

A simple shared to-do list for a small IT support team (3–4 people). It tracks:

- **Current** – work in progress right now
- **Upcoming** – future / queued work
- **Done** – completed work (history, searchable)

Works in any browser and installs as an app on phones and desktops (PWA). Everyone sees the same list; changes from teammates appear within a few seconds.

## Features

- No login or sign-up: open the link and start working straight away

- Title, details, category (hardware, software, network, account, email, printer, ERP, other), priority, assignee, requester, due date
- One-tap move between Upcoming → Current → Done
- Filter by team member, full-text search, overdue / due-today highlighting
- “Working as” picker so each person's edits are attributed
- Team list managed inside the app (Team button)
- Offline-capable app shell; data lives on the server in `data/db.json`

## Run locally

```bash
npm install
npm start
```

Open <http://localhost:3000>. Teammates on the same network can open `http://<your-pc-ip>:3000`.

Set `PORT` or `DATA_DIR` environment variables to change the port or where `db.json` is stored.

## Deploy (so the team can use it anywhere)

Any Node host works (Render, Railway, Fly.io, a small VPS, or an office server):

1. Push this repo to GitHub.
2. Create a new web service from the repo. Build command: `npm install`. Start command: `npm start`.
3. Make sure the host gives you a persistent disk/volume and point `DATA_DIR` at it, otherwise `db.json` resets on each deploy.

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
