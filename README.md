# Snip.ly — Production-Grade URL Shortener

> Make your URL a Shawtieee.

A fully production-grade URL shortener built with a real event-driven architecture. Not just a CRUD app — every design decision mirrors how companies like Bitly, TinyURL, and similar high-traffic services are actually built.

<!-- Replace with your Loom demo link -->
<!-- 🎬 [Watch Demo](#) -->

---

## Screenshots

### Home Page
![Home Page](screenshots/home.jpeg)

### Shortening a URL
![Shortening Result](screenshots/result.jpeg)

### Share Options
![Share Options](screenshots/share.jpeg)

### Short Link Redirecting in Browser
![Redirect Working](screenshots/redirect.jpeg)

### Analytics Dashboard
![Analytics](screenshots/analytics.jpeg)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        React Frontend                        │
│                     (Vite + React :5173)                    │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTP
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                        Node.js API                          │
│                      (Express :3000)                        │
└────────┬──────────────────┬───────────────────┬────────────┘
         │                  │                   │
         ▼                  ▼                   ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────────┐
│   Postgres   │   │    Redis     │   │      Kafka       │
│  (Primary    │   │  (Cache +    │   │  (Click Events   │
│   Storage)   │   │Rate Limiter) │   │    Producer)     │
└──────────────┘   └──────────────┘   └────────┬─────────┘
                                               │
                                               ▼
                                    ┌──────────────────┐
                                    │  Analytics Worker │
                                    │ (Kafka Consumer)  │
                                    └────────┬─────────┘
                                             │ Bulk Insert
                                             ▼
                                    ┌──────────────────┐
                                    │    Postgres      │
                                    │  (clicks table)  │
                                    └──────────────────┘
```

---

## What Makes This Production-Grade

### Redis Caching with Cache-Miss Fallback
Every redirect first checks Redis. Cache hit means the user is redirected in microseconds without touching Postgres. On a cache miss, the URL is fetched from Postgres and immediately written back to Redis with a 1-hour TTL — so the next request is always fast.

```
User hits short link
       ↓
Check Redis cache
       ↓ HIT → Redirect instantly (microseconds)
       ↓ MISS → Query Postgres → Write to Redis → Redirect
```

### Kafka Event Streaming for Analytics
Click analytics are never written synchronously. When a redirect happens, a click event is published to a Kafka topic (`url-clicks`) and the user is redirected immediately. A separate worker service consumes these events asynchronously. This means:
- Redirects are never blocked by database writes
- The system handles traffic spikes gracefully
- If the worker crashes, Kafka retains messages and the worker replays them on restart

### Batch Buffer Pattern in the Worker
The analytics worker doesn't write to Postgres on every single click. Instead it buffers events in memory and bulk inserts every 5 seconds. This reduces database load dramatically under high traffic and is a standard pattern in production data pipelines.

```javascript
// Flush buffer every 5 seconds — bulk insert instead of N individual writes
flushInterval = setInterval(flushBuffer, 5000)
```

### Redis Rate Limiting
Every IP is limited to 10 requests per 60 seconds using a sliding window counter in Redis. If Redis goes down, the rate limiter fails open (requests pass through) so a Redis outage never takes down the core service.

### Graceful Shutdown
The worker listens for `SIGTERM` and `SIGINT` signals. On shutdown it flushes the remaining click buffer before exiting — ensuring zero data loss when Docker restarts a container.

---

## Tech Stack

| Technology | Role |
|---|---|
| **Node.js + Express** | REST API server |
| **React + Vite** | Frontend SPA |
| **Postgres 15** | Primary database — URLs, click history |
| **Redis 7** | Caching hot URLs, rate limiting |
| **Kafka + Zookeeper** | Click event streaming between API and worker |
| **Docker + Compose** | Container orchestration for all 7 services |

---

## Features

- Shorten any URL to a 7-character code
- Custom short codes (e.g. `snip.ly/my-link`)
- URL expiry with configurable TTL
- Click analytics — total clicks, unique visitors, last click time
- Recent clicks table with IP anonymization
- Redis-backed rate limiting (10 req/min per IP)
- Share to WhatsApp, X (Twitter), Facebook
- Fully responsive UI
- Health check endpoint

---

## Project Structure

```
url-shortener/
├── docker-compose.yml          # Orchestrates all 7 services
├── init.sql                    # Postgres schema + indexes
├── api/
│   ├── Dockerfile
│   ├── index.js                # Express routes
│   ├── db.js                   # Postgres connection pool
│   ├── redis.js                # Redis client
│   ├── kafka.js                # Kafka producer
│   └── rateLimiter.js          # Redis sliding window rate limiter
├── worker/
│   ├── Dockerfile
│   ├── index.js                # Kafka consumer + batch buffer
│   └── db.js                   # Postgres connection pool
└── frontend/
    ├── Dockerfile
    ├── vite.config.js
    └── src/
        ├── App.jsx
        └── pages/
            ├── Home.jsx        # URL shortener UI
            └── Analytics.jsx   # Analytics dashboard
```

---

## Database Schema

```sql
-- Stores all shortened URLs
CREATE TABLE urls (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  short_code   VARCHAR(10) UNIQUE NOT NULL,
  original_url TEXT NOT NULL,
  created_at   TIMESTAMP DEFAULT NOW(),
  expires_at   TIMESTAMP,
  click_count  INTEGER DEFAULT 0
);

-- Stores every click event (written by worker)
CREATE TABLE clicks (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  short_code   VARCHAR(10) NOT NULL,
  clicked_at   TIMESTAMP DEFAULT NOW(),
  ip_address   VARCHAR(45),
  user_agent   TEXT,
  referer      TEXT
);

-- Indexes for fast lookups
CREATE INDEX idx_urls_short_code ON urls(short_code);
CREATE INDEX idx_clicks_short_code ON clicks(short_code);
CREATE INDEX idx_clicks_clicked_at ON clicks(clicked_at);
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/shorten` | Create a short URL |
| `GET` | `/:shortCode` | Redirect to original URL |
| `GET` | `/analytics/:shortCode` | Get click analytics |
| `DELETE` | `/:shortCode` | Delete a short URL |
| `GET` | `/health` | Health check |

### POST /shorten
```json
// Request
{
  "url": "https://example.com/very/long/url",
  "customCode": "my-link",       // optional
  "expiresInDays": 7             // optional
}

// Response 201
{
  "shortCode": "my-link",
  "shortUrl": "http://localhost:3000/my-link",
  "originalUrl": "https://example.com/very/long/url",
  "expiresAt": null,
  "createdAt": "2026-03-01T00:00:00.000Z"
}
```

### GET /analytics/:shortCode
```json
// Response 200
{
  "url": { "short_code": "my-link", "original_url": "...", "click_count": 42 },
  "analytics": {
    "total_clicks": "42",
    "unique_visitors": "18",
    "first_click": "2026-03-01T10:00:00.000Z",
    "last_click": "2026-03-01T18:00:00.000Z"
  },
  "recentClicks": [...]
}
```

---

## Running Locally

### Prerequisites
- Docker Desktop
- Node.js 20+

### Setup

```bash
# Clone the repo
git clone https://github.com/baibhavbaidya/url-shortener.git
cd url-shortener

# Install frontend dependencies
cd frontend && npm install && cd ..

# Install API dependencies  
cd api && npm install && cd ..

# Install worker dependencies
cd worker && npm install && cd ..

# Start all services
docker compose up --build
```

### Access
- **Frontend:** http://localhost:5173
- **API:** http://localhost:3000
- **Health Check:** http://localhost:3000/health

---

## How the Click Flow Works

1. User visits `localhost:3000/abc123`
2. API checks Redis for `url:abc123`
3. **Cache HIT** → Publish click event to Kafka → Redirect (< 5ms)
4. **Cache MISS** → Query Postgres → Cache result in Redis → Publish to Kafka → Redirect
5. Analytics worker consumes click events from Kafka topic `url-clicks`
6. Worker buffers clicks in memory, bulk inserts to Postgres every 5 seconds
7. Analytics page queries Postgres for aggregated stats

---

## Key Design Decisions

**Why Kafka instead of writing directly to Postgres?**
Direct writes on every redirect would add 20-50ms database latency to every click. Under high traffic this becomes a bottleneck. Kafka decouples the fast redirect path from the slower analytics write path — the redirect is always instant regardless of database load.

**Why Redis for caching instead of in-memory?**
In-memory caching breaks when you scale to multiple API instances. Redis is shared across all instances, so any server can serve any cached URL. This is how production systems handle horizontal scaling.

**Why batch inserts in the worker?**
Writing one row per click would generate thousands of individual INSERT statements under load. Batching reduces database pressure by ~99% and is the standard pattern for high-volume event data.

**Why a separate worker service instead of processing in the API?**
Separation of concerns. The API's job is to be fast. The worker's job is to be reliable. If analytics processing slows down, it doesn't affect redirect speed. If the worker crashes, Kafka retains the events — nothing is lost.

---

## Environment Variables

### API
| Variable | Description |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `REDIS_URL` | Redis connection string |
| `KAFKA_BROKER` | Kafka broker address |
| `BASE_URL` | Base URL for short links |
| `PORT` | API port (default 3000) |

### Worker
| Variable | Description |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `KAFKA_BROKER` | Kafka broker address |

---

## Author

Built by [Baibhav Baidya](https://github.com/baibhavbaidya)