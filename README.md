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

Set `PORT` to the platform-provided port and optionally set `CLIENT_ORIGIN` to a comma-separated allowlist.

## Deployment

- The `dist/` directory is suitable for static GitHub Pages hosting.
- Real-time chat requires the Express/Socket.IO server. Deploy `server.js` on Render, Railway, Fly.io, or another Node.js host.
- GitHub Actions builds and publishes the static frontend to Pages.

## Features

- Responsive premium landing page
- Anonymous stranger matching
- Mood selection
- Real-time text chat
- Typing indicators
- Disconnect handling
- Report endpoint
- Safety, terms, privacy, and community rules pages
- Accessible modal and controls

## Configuration

Copy `.env.example` to `.env` and configure supported environment variables. No credentials are committed.
