# View 'til Touch Backend API

A production-ready Node.js backend for the Angular kiosk app that will run on a local LAN during an 11-day book expo.

## Features

- **Node.js 18** with **Express 4** and **pure JavaScript (ESM)**
- **SQLite** database via **better-sqlite3** (no ORM, versioned migrations)
- File uploads with **multer** to disk, served via `/static` with versioning
- **Server-Sent Events (SSE)** for live leaderboard updates
- **Header-based authentication** with shared secrets
- **Bangkok timezone** support for daily leaderboards
- **Rate limiting** for upload endpoints
- **Docker** support with docker-compose

## Project Structure

```
server/
├── package.json
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── src/
│   ├── index.js                    # Express app bootstrap
│   ├── config.js                   # Environment configuration
│   ├── db.js                       # SQLite connection + migrations
│   ├── migrations/
│   │   └── 001_init.sql           # Database schema
│   ├── middleware/
│   │   ├── secrets.js             # Authentication middleware
│   │   ├── errors.js              # Error handling
│   │   └── rateLimit.js           # Upload rate limiting
│   ├── utils/
│   │   ├── time.js                # Bangkok timezone utilities
│   │   └── fileVersioning.js     # Asset versioning
│   ├── sse/
│   │   └── leaderboard.js         # SSE leaderboard system
│   └── routes/
│       ├── health.js              # Health checks
│       ├── voices.js              # Voice management (admin)
│       ├── ttt.js                 # Text-to-Track items
│       ├── game.js                # Game sessions
│       ├── leaderboard.js         # Leaderboard endpoints
│       └── qr.js                  # QR code generation
└── uploads/                       # File storage (mounted volume)
```

## Quick Start

### Development

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Set up environment:**

   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```

3. **Start development server:**
   ```bash
   npm run dev
   ```

The server will start on `http://localhost:8080` with:

- Health check: `GET /healthz`
- API documentation: `GET /v1`
- Static files: `http://localhost:8080/static/`

### Production with Docker

1. **Build and start:**

   ```bash
   docker-compose up -d
   ```

2. **View logs:**
   ```bash
   docker-compose logs -f api
   ```

## Authentication

The API uses header-based shared secrets:

- **Runtime/kiosk calls**: `X-Client-Secret: <CLIENT_SECRET>`
- **Admin CRUD calls**: `X-Admin-Secret: <ADMIN_SECRET>`

Configure secrets in your `.env` file.

## API Endpoints

### Health

- `GET /healthz` - System health check (no auth)

### Voices (Admin only)

- `GET /v1/voices?search=&page=&pageSize=` - List voices
- `POST /v1/voices` - Create voice with audio upload
- `GET /v1/voices/:id` - Get single voice
- `PUT /v1/voices/:id` - Update voice metadata
- `POST /v1/voices/:id/audio` - Replace audio file
- `GET /v1/voices/:id/stream` - Stream audio file
- `DELETE /v1/voices/:id` - Delete voice

### Text-to-Track Items

**Admin endpoints:**

- `POST /v1/ttt/items` - Create item with image
- `PUT /v1/ttt/items/:id` - Update item metadata
- `POST /v1/ttt/items/:id/image` - Replace image
- `DELETE /v1/ttt/items/:id` - Delete item

**Public endpoints:**

- `GET /v1/ttt/items?page=&pageSize=&lang=en|th` - List items
- `GET /v1/ttt/items/:id?lang=en|th` - Get single item
- `GET /v1/ttt/items/:id/image` - Get item image

### Game Sessions (Public)

- `POST /v1/game/session` - Create new game session
- `POST /v1/game/:sessionId/start` - Generate questions and start game
- `POST /v1/game/:sessionId/answer` - Submit answer
- `POST /v1/game/:sessionId/finish` - Complete session

### Leaderboard (Public)

- `GET /v1/leaderboard?range=today|alltime&limit=50` - Get leaderboard
- `GET /v1/leaderboard/stream?range=today|alltime` - SSE leaderboard stream

### Utilities (Public)

- `GET /v1/qr.png?url=...` - Generate QR code

## Game Rules

- **5 rounds** per session (configurable)
- **5 choices** per question (1 correct + 4 decoys)
- **100 points** per correct answer (no speed bonus)
- **Maximum score: 1000**
- Questions are shuffled with the same permutation for EN/TH choices

## File Management

- **Audio files**: Max 30MB, formats: MP3, WAV
- **Image files**: Max 10MB, formats: PNG, JPEG
- **Versioning**: Files are saved with version numbers (`voice_4_v2.mp3`)
- **Cache busting**: Relative paths include version for browser cache invalidation
- **Static serving**: Files served from `/static/` with 1-year cache headers

## Timezone Support

- All dates use **Asia/Bangkok** timezone
- "Today" leaderboards are computed using Bangkok local day
- Daily leaderboard resets at Bangkok midnight

## Development

### Database Migrations

Run migrations manually:

```bash
npm run migrate
```

Migrations are automatically run on server startup.

### Testing Upload Limits

Configure limits in `.env`:

```env
MAX_AUDIO_MB=30
MAX_IMAGE_MB=10
```

### SSE Testing

Connect to leaderboard stream:

```javascript
const eventSource = new EventSource("/v1/leaderboard/stream?range=today", {
  headers: { "X-Client-Secret": "your-client-secret" },
});

eventSource.onmessage = function (event) {
  const data = JSON.parse(event.data);
  console.log("Leaderboard update:", data);
};
```

## Environment Variables

See `.env.example` for all available configuration options.

Key settings:

- `DATABASE_PATH`: SQLite database file location
- `UPLOAD_DIR`: File storage directory
- `CLIENT_SECRET`: Secret for runtime API calls
- `ADMIN_SECRET`: Secret for admin API calls
- `ROUND_COUNT`: Questions per game session
- `ROUND_TIME_MS`: Time limit per question
- `KEEP_OLD_ASSETS`: Whether to keep old file versions

## Production Deployment

1. **Configure environment** (database path, upload directory, secrets)
2. **Set up volume mounts** for persistent data
3. **Configure reverse proxy** (nginx) for static file serving
4. **Set appropriate file permissions** for upload directory
5. **Configure backup strategy** for SQLite database

## License

ISC
