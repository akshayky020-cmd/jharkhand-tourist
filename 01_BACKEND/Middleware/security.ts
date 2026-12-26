import type express from 'express';
import { getClientIp, logSecurityEvent } from '../Authentication/auth.ts';
import { buildAllowedOrigins, isOriginAllowed } from '../Config/cors.ts';
import { sanitizeMongoError } from '../Database/mongo.ts';

export {
  optionalAuth,
  requireAuth,
  requireAdmin,
  requireAdminPermission,
  type AuthedRequest,
} from '../Authentication/auth.ts';

export function asyncRoute<TReq extends express.Request>(
  handler: (req: TReq, res: express.Response, next: express.NextFunction) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    void handler(req as TReq, res, next).catch(next);
  };
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      logSecurityEvent(req, {
        eventType: 'RATE_LIMIT_TRIGGERED',
        severity: 'warning',
        status: 'blocked',
        description: `Rate limit exceeded on ${keyPrefix} (${maxRequests} requests window)`,
      });
      res.status(429).json({ error: `Too many requests. Please try again in ${retryAfter} seconds.` });
      return;
    }
    bucket.count++;
    next();
  };
}

export function createSecurityHeadersMiddleware(isProd: boolean): express.RequestHandler {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    // Razorpay Checkout is hosted at checkout.razorpay.com; only that exact origin is allowed in production.
    const scriptSrc = isProd
      ? `'self' https://checkout.razorpay.com`
      : `'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com`;
    const connectSrc = isProd
      ? `'self' https://oauth2.googleapis.com https://api.razorpay.com https://lumberjack.razorpay.com`
      : `'self' https://oauth2.googleapis.com https://api.razorpay.com https://lumberjack.razorpay.com ws: wss:`;
    const cspDirectives = [
      `default-src 'self'`,
      `base-uri 'self'`,
      `object-src 'none'`,
      `form-action 'self'`,
      `script-src ${scriptSrc}`,
      `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
      `font-src 'self' https://fonts.gstatic.com data:`,
      `img-src 'self' data: blob: https:`,
      `connect-src ${connectSrc}`,
      `frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com`,
      `frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com`,
    ].join('; ');
    res.setHeader('Content-Security-Policy', cspDirectives);
    next();
  };
}

export function createCorsMiddleware(isProd: boolean, getActivePort: () => number): express.RequestHandler {
  const allowedOrigins = buildAllowedOrigins(isProd);

  return (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    let isSameHostOrigin = false;
    if (origin && reqHost) {
      try {
        isSameHostOrigin = new URL(origin).host === reqHost;
      } catch {
        isSameHostOrigin = false;
      }
    }
    const isAllowedOrigin = Boolean(origin && (isOriginAllowed(origin, allowedOrigins, isProd, getActivePort()) || isSameHostOrigin));

    if (isAllowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (
      isMutation &&
      origin &&
      !isAllowedOrigin &&
      req.path.startsWith('/api/') &&
      req.path !== '/api/payments/razorpay/webhook'
    ) {
      res.status(403).json({ error: 'Cross-origin state-changing request blocked.' });
      return;
    }
    next();
  };
}

export function errorHandler(
  err: unknown,
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  console.error(`Unhandled request error on ${req.method} ${req.path}:`, sanitizeMongoError(err));
  res.status(500).json({ error: 'An unexpected server error occurred.' });
}
