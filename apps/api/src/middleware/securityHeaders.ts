import type { RequestHandler } from 'express';
import helmet from 'helmet';

// The API only sends JSON (DECISIONS §5), so the browser may run nothing from
// it, frame it nowhere and never guess another content type. Mounted first,
// so every reply has these headers, errors included. The web app's own
// headers are set where it is hosted.
const fromHelmet = helmet({
  // Set below as one fixed line: an API needs no per-route policy.
  contentSecurityPolicy: false,
  xFrameOptions: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
  // No `preload`: it is hard to undo, and the deploy's domain is not ours.
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true, preload: false },
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
});

const CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

export const securityHeaders: RequestHandler = (req, res, next) => {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  fromHelmet(req, res, next);
};
