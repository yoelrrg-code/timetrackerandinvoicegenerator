import { ApiError, configureApiAuth, getMe } from '../api';

const user = { id: 'u1', name: 'Ada', email: 'ada@example.com', image: null };

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('getMe', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    configureApiAuth({
      getAccessToken: async () => 'access-token',
      getRefreshToken: async () => 'refresh-token',
      setTokens: async () => {},
      clearTokens: async () => {},
    });
  });

  it('requests /me with the bearer token and returns the user', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { user }));

    await expect(getMe()).resolves.toEqual(user);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/me$/);
    expect(init.headers.Authorization).toBe('Bearer access-token');
  });

  it('returns null when the backend has no /me endpoint (404)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: 'Not found' }));

    await expect(getMe()).resolves.toBeNull();
  });

  it('throws an ApiError on server errors', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { error: 'Boom' }));

    await expect(getMe()).rejects.toEqual(new ApiError(500, 'Boom'));
  });
});
