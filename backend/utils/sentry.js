const logger = require('./logger');

let Sentry = null;
let initialized = false;

function initSentry() {
  if (initialized || !process.env.SENTRY_DSN || process.env.NODE_ENV === 'test') {
    return false;
  }
  try {
    // eslint-disable-next-line global-require
    Sentry = require('@sentry/node');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
    });
    initialized = true;
    logger.info('Sentry monitoring initialized');
    return true;
  } catch (err) {
    logger.warn({ err: err.message }, 'Sentry SDK unavailable');
    return false;
  }
}

function captureException(err, context = {}) {
  if (initialized && Sentry) {
    Sentry.withScope(scope => {
      if (context && typeof context === 'object') {
        scope.setContext('request', context);
      }
      Sentry.captureException(err);
    });
  }
}

module.exports = {
  initSentry,
  captureException,
};
