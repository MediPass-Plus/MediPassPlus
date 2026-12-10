/**
 * The account password policy, mirrored from `RegisterDtoValidator` and `IdentityServiceExtensions` so a typo is
 * explained before the API is called (FR-ACC-02, MP-57). The API validates again; this is only the inline hint.
 */
export const PASSWORD_HINT =
  'At least 8 characters with an uppercase letter, a lowercase letter, a digit and a special character.';

interface Rule {
  test: (password: string) => boolean;
  message: string;
}

const RULES: readonly Rule[] = [
  { test: (value) => value.length >= 8, message: 'Use at least 8 characters.' },
  { test: (value) => /[A-Z]/.test(value), message: 'Add an uppercase letter.' },
  { test: (value) => /[a-z]/.test(value), message: 'Add a lowercase letter.' },
  { test: (value) => /[0-9]/.test(value), message: 'Add a digit.' },
  { test: (value) => /[^a-zA-Z0-9]/.test(value), message: 'Add a special character.' },
];

/** The first unmet password rule, or null when the value satisfies the policy. */
export function passwordProblem(password: string): string | null {
  return RULES.find((rule) => !rule.test(password))?.message ?? null;
}
