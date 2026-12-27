const tooMany = "Too many tries. Wait a few minutes, then try again.";

const messages: Record<string, string> = {
  invalid_credentials: "Wrong email or password. Check both, then try again.",
  email_not_confirmed: "Confirm your email first. Open the link we sent you.",
  email_address_invalid: "That email address doesn't work. Check the spelling.",
  validation_failed: "That email address doesn't work. Check the spelling.",
  otp_expired: "This link has expired or was already used.",
  same_password: "That is your current password. Choose a new one.",
  weak_password: "That password is too easy to guess. Choose another one.",
  over_request_rate_limit: tooMany,
  over_email_send_rate_limit: tooMany,
};

/** What to tell the person for a sign-in error. */
export const authMessage = (code: string | undefined) =>
  (code && messages[code]) || "Something went wrong on our side. Try again in a minute.";

/** What is wrong with a new password, or null. Supabase stores at most 72 bytes. */
export function passwordProblem(password: string) {
  if (password.length < 8) return "Use at least 8 characters for the password.";
  if (new TextEncoder().encode(password).length > 72) return "That password is too long. Use at most 72 characters.";
  return null;
}
