export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validateUsernameFormat(value: string): string | null {
  const clean = normalizeUsername(value);
  if (!clean) {
    return 'Enter a username (3 to 24 characters).';
  }
  if (!USERNAME_REGEX.test(clean)) {
    return 'Use 3 to 24 lowercase letters, numbers, or underscores.';
  }
  return null;
}
