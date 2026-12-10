const logger = require('../utils/logger');
const { getRedisUrl } = require('./redisClient');

let Queue = null;
let Worker = null;
let Redis = null;

try {
  // eslint-disable-next-line global-require
  ({ Queue, Worker } = require('bullmq'));
  // eslint-disable-next-line global-require
  Redis = require('ioredis');
} catch (_err) {
  Queue = null;
  Worker = null;
  Redis = null;
}

const queues = new Map();
const workers = [];
let sharedConnection = null;

function isInlineQueueMode() {
  return String(process.env.QUEUE_MODE || '').trim().toLowerCase() === 'inline';
}

function getQueueMode() {
  if (isInlineQueueMode()) return 'inline';
  return getQueueConnection() ? 'bullmq' : 'inline';
}

function getQueueConnection() {
  if (process.env.NODE_ENV === 'test' || isInlineQueueMode() || !Queue || !Redis) return null;
  const redisUrl = getRedisUrl();
  if (!redisUrl) return null;
  if (!sharedConnection) {
    sharedConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    sharedConnection.on('error', err => {
      logger.warn({ err: err.message }, 'BullMQ Redis connection warning');
    });
  }
  return sharedConnection;
}

function getOrCreateQueue(name) {
  const connection = getQueueConnection();
  if (!connection) return null;
  if (!queues.has(name)) {
    queues.set(name, new Queue(name, { connection }));
  }
  return queues.get(name);
}

async function enqueueOrRun(queueName, jobName, payload, inlineRunner) {
  const queue = getOrCreateQueue(queueName);
  if (queue) {
    try {
      await queue.add(jobName, payload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
      return { queued: true, queueName, jobName };
    } catch (err) {
      logger.warn({ err: err.message, queueName, jobName }, 'Queue enqueue failed; running inline fallback');
    }
  }

  if (typeof inlineRunner === 'function') {
    await Promise.resolve(inlineRunner(payload)).catch(err => {
      logger.error({ err: err.message, queueName, jobName }, 'Inline job runner failed');
    });
  }
  return { queued: false, queueName, jobName };
}

function startQueueWorkers(processors = {}) {
  if (isInlineQueueMode()) {
    logger.info('QUEUE_MODE=inline active; skipping BullMQ Redis worker polling');
    return [];
  }
  const connection = getQueueConnection();
  if (!connection || !Worker || workers.length > 0) return [];

  for (const [queueName, handler] of Object.entries(processors)) {
    if (typeof handler !== 'function') continue;
    const worker = new Worker(
      queueName,
      async job => {
        await handler(job.name, job.data);
      },
      { connection }
    );
    worker.on('failed', (job, err) => {
      logger.error({ err: err.message, queueName, jobId: job?.id }, 'Background queue job failed');
    });
    workers.push(worker);
  }

  return workers;
}

module.exports = {
  enqueueOrRun,
  startQueueWorkers,
  getQueueMode,
  isInlineQueueMode,
};
