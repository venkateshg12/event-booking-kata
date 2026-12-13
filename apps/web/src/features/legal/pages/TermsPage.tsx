import { Link } from 'react-router';

import { PageTitle } from '@/components/common/PageTitle';
import { paths } from '@/app/router/paths';

import { CONTACT_EMAIL, LegalSection } from '../components/LegalSection';

// Loaded lazily (routes.tsx). Google's consent screen links here.
export function Component() {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6">
      <title>Terms of service · Seatwise</title>
      <PageTitle>Terms of service</PageTitle>

      <LegalSection title="A demo">
        <p>
          Seatwise was built for a coding assessment. The events are samples, no payment is taken
          and no real tickets are issued. A booking here gets you into nothing.
        </p>
      </LegalSection>

      <LegalSection title="Using it">
        <p>
          Use your own email address, and don&apos;t try to break, overload or misuse the site.
          Accounts that do may be removed. The data can be reset at any time.
        </p>
      </LegalSection>

      <LegalSection title="No warranty">
        <p>The site is provided as it is, with no promise that it is always up or free of bugs.</p>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          What is kept about you and why is in the{' '}
          <Link className="text-primary underline hover:text-primary-hover" to={paths.privacy}>
            privacy policy
          </Link>
          . Questions:{' '}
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
