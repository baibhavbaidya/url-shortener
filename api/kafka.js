const { Kafka } = require('kafkajs')

const kafka = new Kafka({
  clientId: 'url-shortener-api',
  brokers: [process.env.KAFKA_BROKER],
  retry: {
    initialRetryTime: 300,
    retries: 10,
  },
})

const producer = kafka.producer()

const connectKafka = async () => {
  await producer.connect()
  console.log('Kafka producer connected')
}

const publishClickEvent = async (data) => {
  await producer.send({
    topic: 'url-clicks',
    messages: [
      {
        key: data.shortCode,
        value: JSON.stringify(data),
      },
    ],
  })
}

module.exports = { connectKafka, publishClickEvent }