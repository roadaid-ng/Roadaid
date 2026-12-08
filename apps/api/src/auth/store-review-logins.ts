const E164 = /^\+[1-9]\d{7,14}$/;
const SIX_DIGITS = /^\d{6}$/;

/**
 * App Store / Google Play review sign-in. `STORE_REVIEW_LOGINS` lists the demo numbers given to the
 * reviewers in the review notes, each with its own fixed code: "+2348000000001:482913,+2348000000002:735204".
 * For these numbers no SMS is sent and the listed code is the OTP; every other number is unchanged.
 */
export function parseStoreReviewLogins(value: string | undefined): Map<string, string> {
  const logins = new Map<string, string>();
  for (const entry of (value ?? '').split(',').map((item) => item.trim()).filter(Boolean)) {
    const [phone, code, ...rest] = entry.split(':').map((part) => part.trim());
    if (rest.length || !E164.test(phone ?? '') || !SIX_DIGITS.test(code ?? '') || /^(\d)\1{5}$/.test(code) || '0123456789'.includes(code) || '9876543210'.includes(code))
      throw new Error(`STORE_REVIEW_LOGINS entry "${entry}" must be "+234...:<6-digit code>" with a code that is not all one digit or a straight run`);
    logins.set(phone, code);
  }
  return logins;
}
