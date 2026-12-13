# 3. Cookie tokens backed by database sessions

## Status

Accepted

## Context

The web app needs sign-in that page scripts cannot read, and logging out or changing a password must take effect at once. A signed token alone stays valid until it expires.

## Decision

An access token (15 minutes) and a refresh token (30 days) are sent as httpOnly, `SameSite=Lax` cookies. The refresh token goes only to `/api/auth/refresh`, is replaced on every use and ends the session if an old one is used again, with 10 seconds of grace for two tabs. Every login creates a session row, and every signed-in request checks that the row exists. The browser only calls `/api` on its own origin, so there is no CORS.

## Consequences

- Logout, password reset and password change end sessions immediately.
- Scripts in the page cannot read the tokens.
- Every signed-in request costs one database lookup.
- The API and the web app must share an origin, through a proxy or rewrite.
