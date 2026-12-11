import { OAuth2Client } from 'google-auth-library';

export type GoogleProfile = { googleId: string; email: string; name: string };

// An interface, so tests never call Google.
export interface GoogleVerifier {
  /** Returns the user's details, or null if the token can't be trusted. */
  verify(credential: string): Promise<GoogleProfile | null>;
}

export const googleVerifier = (clientId: string): GoogleVerifier => {
  const client = new OAuth2Client();

  return {
    async verify(credential) {
      if (!clientId) return null;

      try {
        // Checks Google's signature, the expiry, and that the token was made for OUR app.
        const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
        const payload = ticket.getPayload();
        if (!payload?.email || !payload.email_verified) return null;

        const email = payload.email.toLowerCase();
        const name = (payload.name || email).slice(0, 100);
        return { googleId: payload.sub, email, name };
      } catch {
        return null;
      }
    },
  };
};
