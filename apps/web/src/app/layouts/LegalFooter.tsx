import { Link } from 'react-router';

import { paths } from '../router/paths';

// On every page, so Google's reviewers and users can always reach both pages.
export function LegalFooter() {
  return (
    <footer className="mx-auto flex max-w-6xl justify-center gap-6 px-4 py-6 text-sm text-muted-foreground">
      <Link className="hover:text-foreground hover:underline" to={paths.privacy}>
        Privacy
      </Link>
      <Link className="hover:text-foreground hover:underline" to={paths.terms}>
        Terms
      </Link>
    </footer>
  );
}
