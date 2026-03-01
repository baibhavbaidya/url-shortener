require('dotenv').config()
const express = require('express')
const { nanoid } = require('nanoid')
const pool = require('./db')
const { client: redis, connectRedis } = require('./redis')
const { connectKafka, publishClickEvent } = require('./kafka')
const rateLimiter = require('./rateLimiter')

const app = express()
app.use(express.json())
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(200)
  next()
})
app.set('trust proxy', true)

const CACHE_TTL = 3600 // 1 hour in seconds

// ─── Health Check ─────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// ─── Create Short URL ──────────────────────────────────────
app.post('/shorten', rateLimiter, async (req, res) => {
  const { url, customCode, expiresInDays } = req.body

  if (!url) {
    return res.status(400).json({ error: 'url is required' })
  }

  // basic URL validation
  try {
    new URL(url)
  } catch {
    return res.status(400).json({ error: 'Invalid URL format' })
  }

  const shortCode = customCode || nanoid(7)
  const expiresAt = expiresInDays
    ? new Date(Date.now() + expiresInDays * 86400000)
    : null

  try {
    const result = await pool.query(
      `INSERT INTO urls (short_code, original_url, expires_at)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [shortCode, url, expiresAt]
    )

    const shortened = result.rows[0]

    // cache it immediately
    await redis.setEx(`url:${shortCode}`, CACHE_TTL, url)

    return res.status(201).json({
      shortCode,
      shortUrl: `${process.env.BASE_URL}/${shortCode}`,
      originalUrl: url,
      expiresAt: shortened.expires_at,
      createdAt: shortened.created_at,
    })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Short code already taken' })
    }
    console.error('Shorten error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// ─── Redirect ──────────────────────────────────────────────
app.get('/:shortCode', async (req, res) => {
  const { shortCode } = req.params

  try {
    // 1. check redis cache first
    const cached = await redis.get(`url:${shortCode}`)

    if (cached) {
      // publish click event to kafka async - don't await
      publishClickEvent({
        shortCode,
        clickedAt: new Date().toISOString(),
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        referer: req.headers['referer'] || null,
        cacheHit: true,
      }).catch(console.error)

      return res.redirect(301, cached)
    }

    // 2. cache miss - go to postgres
    const result = await pool.query(
      `SELECT original_url, expires_at FROM urls WHERE short_code = $1`,
      [shortCode]
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Short URL not found' })
    }

    const { original_url, expires_at } = result.rows[0]

    // check expiry
    if (expires_at && new Date() > new Date(expires_at)) {
      await redis.del(`url:${shortCode}`)
      return res.status(410).json({ error: 'This short URL has expired' })
    }

    // cache it for next time
    await redis.setEx(`url:${shortCode}`, CACHE_TTL, original_url)

    // publish click event to kafka async
    publishClickEvent({
      shortCode,
      clickedAt: new Date().toISOString(),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      referer: req.headers['referer'] || null,
      cacheHit: false,
    }).catch(console.error)

    return res.redirect(301, original_url)
  } catch (err) {
    console.error('Redirect error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// ─── Get URL Analytics ─────────────────────────────────────
app.get('/analytics/:shortCode', async (req, res) => {
  const { shortCode } = req.params

  try {
    const urlResult = await pool.query(
      `SELECT * FROM urls WHERE short_code = $1`,
      [shortCode]
    )

    if (urlResult.rows.length === 0) {
      return res.status(404).json({ error: 'Short URL not found' })
    }

    const clickResult = await pool.query(
      `SELECT 
        COUNT(*) as total_clicks,
        COUNT(DISTINCT ip_address) as unique_visitors,
        MIN(clicked_at) as first_click,
        MAX(clicked_at) as last_click
       FROM clicks WHERE short_code = $1`,
      [shortCode]
    )

    const recentClicks = await pool.query(
      `SELECT clicked_at, ip_address, user_agent, referer
       FROM clicks 
       WHERE short_code = $1 
       ORDER BY clicked_at DESC 
       LIMIT 10`,
      [shortCode]
    )

    return res.json({
      url: urlResult.rows[0],
      analytics: clickResult.rows[0],
      recentClicks: recentClicks.rows,
    })
  } catch (err) {
    console.error('Analytics error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// ─── Delete Short URL ──────────────────────────────────────
app.delete('/:shortCode', rateLimiter, async (req, res) => {
  const { shortCode } = req.params

  try {
    const result = await pool.query(
      `DELETE FROM urls WHERE short_code = $1 RETURNING *`,
      [shortCode]
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Short URL not found' })
    }

    await redis.del(`url:${shortCode}`)

    return res.json({ message: 'Short URL deleted successfully' })
  } catch (err) {
    console.error('Delete error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// ─── Boot ──────────────────────────────────────────────────
const start = async () => {
  try {
    await connectRedis()
    await connectKafka()
    app.listen(process.env.PORT, () => {
      console.log(`API running on port ${process.env.PORT}`)
    })
  } catch (err) {
    console.error('Failed to start:', err)
    process.exit(1)
  }
}

start()