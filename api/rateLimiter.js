const { client } = require('./redis')

const rateLimiter = async (req, res, next) => {
  const ip = req.ip || req.connection.remoteAddress
  const key = `rate_limit:${ip}`
  const limit = 10      // max requests
  const window = 60     // per 60 seconds

  try {
    const current = await client.incr(key)

    if (current === 1) {
      await client.expire(key, window)
    }

    res.setHeader('X-RateLimit-Limit', limit)
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - current))

    if (current > limit) {
      return res.status(429).json({
        error: 'Too many requests. Slow down.',
        retryAfter: await client.ttl(key),
      })
    }

    next()
  } catch (err) {
    // if redis fails, don't block the request
    console.error('Rate limiter error:', err)
    next()
  }
}

module.exports = rateLimiter