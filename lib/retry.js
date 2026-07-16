// Lightweight retry helper for transient API failures (503/429/500, network blips).

function isRetryable(err) {
  if (!err) return false;
  const status = err.status || err.statusCode || err.code;
  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) return true;
  const msg = String(err.message || err).toLowerCase();
  if (msg.includes('503')) return true;
  if (msg.includes('429')) return true;
  if (msg.includes('500') && msg.includes('internal')) return true;
  if (msg.includes('unavailable')) return true;
  if (msg.includes('overloaded')) return true;
  if (msg.includes('rate limit') || msg.includes('rate_limit')) return true;
  if (msg.includes('econnreset') || msg.includes('etimedout') || msg.includes('eai_again')) return true;
  if (msg.includes('socket hang up')) return true;
  return false;
}

async function withRetry(fn, { tries = 4, baseDelayMs = 2000, onRetry } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i === tries - 1 || !isRetryable(e)) throw e;
      const delay = baseDelayMs * Math.pow(2, i) + Math.floor(Math.random() * 600);
      if (typeof onRetry === 'function') {
        try { onRetry({ attempt: i + 1, nextDelayMs: delay, error: e }); } catch {}
      }
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

module.exports = { withRetry, isRetryable };
