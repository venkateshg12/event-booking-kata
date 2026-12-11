import type { Mail } from './mailer.js';

// Nothing the user typed goes into the HTML, so nothing needs escaping.
const linkEmail = (
  to: string,
  subject: string,
  intro: string,
  button: string,
  link: string,
): Mail => ({
  to,
  subject,
  text: `${intro}\n\n${link}\n\nThe link works once, for 10 minutes.`,
  html: `<p>${intro}</p><p><a href="${link}">${button}</a></p><p>The link works once, for 10 minutes.</p>`,
});

export const activationEmail = (to: string, link: string) =>
  linkEmail(
    to,
    'Activate your account',
    'Welcome! Activate your account to log in.',
    'Activate my account',
    link,
  );

export const passwordResetEmail = (to: string, link: string) =>
  linkEmail(
    to,
    'Reset your password',
    'You asked to reset your password. If it was not you, ignore this email.',
    'Choose a new password',
    link,
  );
