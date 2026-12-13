import { CLIENT_URL } from '../../constants/env.js';
import { VerificationLinkType } from '../../constants/verificationLinkType.js';
import type { UserRepository } from '../../repositories/user.repository.js';
import type { VerificationLinkRepository } from '../../repositories/verificationLink.repository.js';
import { createToken } from '../../utils/auth/token.js';
import { TEN_MINUTES_MS } from '../../utils/date/date.js';
import { activationEmail, passwordResetEmail } from '../../utils/email/templates.js';
import { parsePayload } from '../payloads.js';
import { deliver, type DeliveryDeps } from './deliver.js';
import type { Processor } from './index.js';

export type AuthEmailDeps = DeliveryDeps & {
  users: Pick<UserRepository, 'findById'>;
  links: Pick<VerificationLinkRepository, 'replace'>;
};

// The worker makes the link (backend/background-jobs §3): links are saved only as a
// hash, so a link made by the request would have to travel in the job, raw,
// into Redis and onto the dashboard. Making it here replaces the user's
// older link of the same type, as "resend" always did, and its 10 minutes
// start when the email goes out.
const linkEmail = async (
  { users, links, ...delivery }: AuthEmailDeps,
  userId: string,
  jobId: string,
  type: VerificationLinkType,
) => {
  if (await delivery.sentEmails.has(jobId)) return;
  const user = await users.findById(userId);
  if (!user) return; // deleted meanwhile: nobody to email
  // Activated meanwhile (another email's link, or Google): nothing to do.
  if (type === VerificationLinkType.EmailVerification && user.verified) return;

  const { token, tokenHash } = createToken();
  await links.replace(
    user.id,
    type,
    tokenHash,
    new Date(delivery.now().getTime() + TEN_MINUTES_MS),
  );
  const mail =
    type === VerificationLinkType.EmailVerification
      ? activationEmail(user.email, `${CLIENT_URL}/auth/verify/${token}`)
      : passwordResetEmail(user.email, `${CLIENT_URL}/password/reset/${token}`);
  await deliver(delivery, jobId, mail);
};

export const processAuthActivation =
  (deps: AuthEmailDeps): Processor =>
  async (payload, job) => {
    const { userId } = parsePayload('auth.activation', payload);
    await linkEmail(deps, userId, job.id, VerificationLinkType.EmailVerification);
  };

export const processAuthReset =
  (deps: AuthEmailDeps): Processor =>
  async (payload, job) => {
    const { userId } = parsePayload('auth.reset', payload);
    await linkEmail(deps, userId, job.id, VerificationLinkType.PasswordReset);
  };
