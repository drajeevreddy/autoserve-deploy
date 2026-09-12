/**
 * Single source of truth for password strength rules.
 *
 * These rules MIRROR the Supabase Auth password policy that must be configured
 * server-side for this project (Supabase Dashboard -> Authentication -> Sign In
 * / Up -> Password Requirements):
 *
 *   - Minimum password length: 10
 *   - Password requirements: lower_upper_letters_digits
 *
 * That server-side policy is required: the checks here run in the browser and
 * can be bypassed, so they exist only to give precise, immediate feedback before
 * the request is sent. If the Supabase settings are not set to
 * `minimum_password_length = 10` and
 * `password_requirements = "lower_upper_letters_digits"`, a weak password would
 * still be accepted by the Auth API.
 *
 * Dependency-free so it can be imported from both client and server components.
 */

export const PASSWORD_MIN_LENGTH = 10;

const HAS_LOWERCASE = /[a-z]/;
const HAS_UPPERCASE = /[A-Z]/;
const HAS_DIGIT = /[0-9]/;

/**
 * Returns a human-readable description of every requirement `password` does not
 * yet satisfy. An empty array means the password is acceptable.
 */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    problems.push(`Must be at least ${PASSWORD_MIN_LENGTH} characters`);
  }
  if (!HAS_LOWERCASE.test(password)) {
    problems.push("Missing a lowercase letter");
  }
  if (!HAS_UPPERCASE.test(password)) {
    problems.push("Missing an uppercase letter");
  }
  if (!HAS_DIGIT.test(password)) {
    problems.push("Missing a digit");
  }

  return problems;
}

/** True when `password` satisfies every rule above. */
export function isStrongPassword(password: string): boolean {
  return passwordProblems(password).length === 0;
}
