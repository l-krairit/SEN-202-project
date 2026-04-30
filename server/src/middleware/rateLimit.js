// Simple in-memory rate limiter for file uploads
export class RateLimiter {
  constructor(maxRequests = 10, windowMs = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.requests = new Map(); // IP -> array of timestamps
  }

  isAllowed(ip) {
    const now = Date.now();
    const userRequests = this.requests.get(ip) || [];

    // Remove old requests outside the window
    const validRequests = userRequests.filter(
      (timestamp) => now - timestamp < this.windowMs
    );

    if (validRequests.length >= this.maxRequests) {
      return false;
    }

    // Add current request
    validRequests.push(now);
    this.requests.set(ip, validRequests);

    return true;
  }

  getRemainingRequests(ip) {
    const now = Date.now();
    const userRequests = this.requests.get(ip) || [];
    const validRequests = userRequests.filter(
      (timestamp) => now - timestamp < this.windowMs
    );

    return Math.max(0, this.maxRequests - validRequests.length);
  }

  getResetTime(ip) {
    const userRequests = this.requests.get(ip) || [];
    if (userRequests.length === 0) return 0;

    const oldestRequest = Math.min(...userRequests);
    return oldestRequest + this.windowMs;
  }
}

// Create rate limiter for file uploads (10 requests per minute per IP)
const uploadRateLimiter = new RateLimiter(10, 60000);

export function uploadRateLimit(req, res, next) {
  const ip =
    req.ip || req.connection.remoteAddress || req.headers["x-forwarded-for"];

  if (!uploadRateLimiter.isAllowed(ip)) {
    const resetTime = uploadRateLimiter.getResetTime(ip);
    const retryAfter = Math.ceil((resetTime - Date.now()) / 1000);

    res.set({
      "Retry-After": retryAfter,
      "X-RateLimit-Limit": 10,
      "X-RateLimit-Remaining": 0,
      "X-RateLimit-Reset": new Date(resetTime).toISOString(),
    });

    return res.status(429).json({
      error: "Rate limit exceeded",
      details: "Too many upload requests. Please try again later.",
      retryAfter,
    });
  }

  const remaining = uploadRateLimiter.getRemainingRequests(ip);
  const resetTime = uploadRateLimiter.getResetTime(ip);

  res.set({
    "X-RateLimit-Limit": 10,
    "X-RateLimit-Remaining": remaining,
    "X-RateLimit-Reset": new Date(resetTime).toISOString(),
  });

  next();
}
