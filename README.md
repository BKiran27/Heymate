# Heymate

Heymate is an anonymous, mood-based stranger chat product. This repository contains a responsive landing experience, safety information, and a real-time matching/chat backend.

## Development

```sh
npm install
npm start
```

Open `http://localhost:3000`.

## Production

```sh
npm run build
npm start
```

Set `PORT` to the platform-provided port and `CLIENT_ORIGIN` to a comma-separated list of trusted browser origins.

The GitHub Pages frontend connects to `https://heymate-chat.onrender.com` for Socket.IO and report APIs. The backend service must be deployed under that hostname or the frontend endpoint must be updated.

## Deployment

- The `dist/` directory is suitable for static GitHub Pages hosting.
- Real-time chat requires the Express/Socket.IO server. Deploy `server.js` on Render, Railway, Fly.io, or another Node.js host and set `CLIENT_ORIGIN=https://bkiran27.github.io`.
- GitHub Actions builds and publishes the static frontend to Pages.

## Features

- Responsive premium landing page
- Anonymous stranger matching
- Mood selection
- Real-time text chat
- In-chat voice notes (up to 60 seconds; microphone permission required)
- Typing indicators
- Disconnect handling
- Report endpoint
- Safety, terms, privacy, and community rules pages
- Accessible modal and controls

## Configuration

Copy `.env.example` to `.env` and configure supported environment variables. No credentials are committed.
