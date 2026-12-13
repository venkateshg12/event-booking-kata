import { PageTitle } from '@/components/common/PageTitle';

import { CONTACT_EMAIL, LegalSection } from '../components/LegalSection';

// Loaded lazily (routes.tsx). Google's consent screen links here.
export function Component() {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6">
      <title>Privacy policy · Seatwise</title>
      <PageTitle>Privacy policy</PageTitle>
      <p className="text-muted-foreground">
        Seatwise is a demo event booking site built for a coding assessment. This page says what it
        keeps about you and why.
      </p>

      <LegalSection title="What we store">
        <ul className="list-disc space-y-1 pl-5">
          <li>Your name and email address.</li>
          <li>Your password, only as a one-way hash. Nobody can read it back.</li>
          <li>Your bookings: which event, how many tickets, the price and when.</li>
          <li>
            Your logged-in devices: a session for each, with the browser name, so you can be logged
            out.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Why">
        <p>
          Only to run the site: to log you in, keep your bookings and email you about them
          (activation, password reset, booking confirmed or cancelled). Your data is never sold or
          shared for advertising.
        </p>
      </LegalSection>

      <LegalSection title="Cookies">
        <p>
          Two cookies keep you logged in. They can&apos;t be read by scripts on the page. Your
          Light, Dark or System choice is kept in this browser only. There are no tracking or
          advertising cookies.
        </p>
      </LegalSection>

      <LegalSection title="Google sign-in">
        <p>
          If you continue with Google, we receive your name, email address and Google account id,
          and nothing else. We don&apos;t see your Google password or your other Google data. Emails
          from Seatwise are sent through Gmail.
        </p>
      </LegalSection>

      <LegalSection title="Your choices">
        <p>
          You can change your name and password on your profile page. To have your account and
          everything above deleted, email{' '}
          <a
            className="text-primary underline hover:text-primary-hover"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </article>
  );
}
