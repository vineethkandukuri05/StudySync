# StudySync

Study partner matching for students. Pick your subjects and free study blocks; StudySync ranks students who share them (10 points per shared subject, 15 per shared block), books a session with a Jitsi video link, and gives each session its own chat.

## What's here

- `server.ts`: Express API, Socket.IO chat, Vite dev middleware
- `qubrix.ts`: client for QubrixDB, the database (newline-delimited JSON over TCP)
- `src/`: the React app (React 19, Tailwind v4, react-router)
- `site/`: the static marketing site, with Terms and Privacy pages

## Run locally

Prerequisites: Node.js 22+ and a `qubrix.exe` QubrixDB binary.

1. `npm install`
2. Copy `.env.example` to `.env` and fill in:
   - `QUBRIX_EXE`: path to `qubrix.exe` (the server starts it if nothing is listening on `QUBRIX_PORT`)
   - `JWT_SECRET`: a long random string
   - `GOOGLE_CLIENT_ID` (optional): an OAuth 2.0 Web client ID from Google Cloud, with `http://localhost:3000` as an authorised JavaScript origin. Leave it empty to hide the Google button.
3. `npm run dev`, then open http://localhost:3000

The marketing site is plain HTML: serve the `site/` folder with any static server, for example `npx serve site`.

## Sign-in

- Email and password: passwords are stored as bcrypt hashes; logins last 7 days (JWT).
- Google: Google Identity Services gives the browser an ID token; the server checks it with Google before signing the user in.
