require('dotenv').config()
const { Kafka } = require('kafkajs')
const pool = require('./db')

const kafka = new Kafka({
  clientId: 'url-shortener-worker',
  brokers: [process.env.KAFKA_BROKER],
  retry: {
    initialRetryTime: 300,
    retries: 10,
  },
})

const consumer = kafka.consumer({ groupId: 'click-analytics-group' })

// batch buffer - collect clicks and write in bulk every 5 seconds
// this is production pattern, avoids hitting postgres on every single click
let clickBuffer = []
let flushInterval

const flushBuffer = async () => {
  if (clickBuffer.length === 0) return

  const toFlush = [...clickBuffer]
  clickBuffer = []

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    // bulk insert all buffered clicks in one query
    const values = toFlush.map((_, i) => {
      const base = i * 5
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`
    }).join(', ')

    const params = toFlush.flatMap(click => [
      click.shortCode,
      click.clickedAt,
      click.ipAddress,
      click.userAgent,
      click.referer,
    ])

    await client.query(
      `INSERT INTO clicks (short_code, clicked_at, ip_address, user_agent, referer)
       VALUES ${values}`,
      params
    )

    // update click count on urls table
    const codeCounts = toFlush.reduce((acc, click) => {
      acc[click.shortCode] = (acc[click.shortCode] || 0) + 1
      return acc
    }, {})

    for (const [code, count] of Object.entries(codeCounts)) {
      await client.query(
        `UPDATE urls SET click_count = click_count + $1 WHERE short_code = $2`,
        [count, code]
      )
    }

    await client.query('COMMIT')
    console.log(`Flushed ${toFlush.length} clicks to Postgres`)
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Flush error, rolling back:', err)
    // put clicks back in buffer so they aren't lost
    clickBuffer = [...toFlush, ...clickBuffer]
  } finally {
    client.release()
  }
}

const start = async () => {
  await consumer.connect()
  console.log('Kafka consumer connected')

  await consumer.subscribe({
    topic: 'url-clicks',
    fromBeginning: false,
  })

  // flush buffer every 5 seconds
  flushInterval = setInterval(flushBuffer, 5000)

  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        const click = JSON.parse(message.value.toString())
        clickBuffer.push(click)
        console.log(`Buffered click for ${click.shortCode} — buffer size: ${clickBuffer.length}`)
      } catch (err) {
        console.error('Failed to parse message:', err)
      }
    },
  })
}

// graceful shutdown
const shutdown = async () => {
  console.log('Shutting down worker...')
  clearInterval(flushInterval)
  await flushBuffer() // flush remaining clicks before exit
  await consumer.disconnect()
  await pool.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

start().catch(async (err) => {
  console.error('Worker failed to start:', err)
  process.exit(1)
})