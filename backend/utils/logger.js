let pino = null;
try {
  // Optional fast JSON logger
  // eslint-disable-next-line global-require
  pino = require('pino');
} catch (_err) {
  pino = null;
}

const level = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info');

const logger = pino
  ? pino({
      level,
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token', '*.resetCode'],
        censor: '[REDACTED]',
      },
      base: { service: 'nexus-electronics-backend' },
    })
  : {
      info: (...args) => level !== 'silent' && console.log(...args),
      warn: (...args) => level !== 'silent' && console.warn(...args),
      error: (...args) => level !== 'silent' && console.error(...args),
      debug: (...args) => level === 'debug' && console.debug(...args),
    };

module.exports = logger;
