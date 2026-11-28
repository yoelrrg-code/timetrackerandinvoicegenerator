import { resolveSystemPath } from '../deep-link';

const oauthUrl =
  'worktimetracker://oauthredirect?state=abc&code=4/xyz&scope=email%20profile';

describe('resolveSystemPath', () => {
  it('swallows the OAuth redirect while the app is running', () => {
    expect(resolveSystemPath(oauthUrl, false)).toBeNull();
  });

  it('sends a cold start from the OAuth redirect to the root route', () => {
    expect(resolveSystemPath(oauthUrl, true)).toBe('/');
  });

  it('handles the package-name scheme form', () => {
    expect(
      resolveSystemPath('com.worktimetracker.app:/oauthredirect?code=1', false),
    ).toBeNull();
  });

  it('passes every other link through unchanged', () => {
    expect(resolveSystemPath('worktimetracker://invoices', false)).toBe(
      'worktimetracker://invoices',
    );
    expect(resolveSystemPath('/settings', true)).toBe('/settings');
  });
});
