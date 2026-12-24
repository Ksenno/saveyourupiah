import { describe, expect, it } from 'vitest';
import { normalizeUsername, validateUsernameFormat } from '@/utils/username';

describe('username rules', () => {
  it('normalizes whitespace and casing', () => {
    expect(normalizeUsername('  Ardi_99 ')).toBe('ardi_99');
  });

  it('accepts valid 3-24 char lowercase alphanumeric and underscore usernames', () => {
    expect(validateUsernameFormat('abc')).toBeNull();
    expect(validateUsernameFormat('ardi_saputra_99')).toBeNull();
    expect(validateUsernameFormat('a'.repeat(24))).toBeNull();
  });

  it('rejects empty, too short, too long, or invalid characters', () => {
    expect(validateUsernameFormat('')).not.toBeNull();
    expect(validateUsernameFormat('ab')).not.toBeNull();
    expect(validateUsernameFormat('a'.repeat(25))).not.toBeNull();
    expect(validateUsernameFormat('bad-name')).not.toBeNull();
    expect(validateUsernameFormat('bad name')).not.toBeNull();
    expect(validateUsernameFormat('bad.name')).not.toBeNull();
  });
});
