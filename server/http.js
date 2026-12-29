// The single way out to the network: timeouts, size caps, and errors that never
// contain the URL (many news APIs take the key in the query string).

const USER_AGENT = 'Mozilla/5.0 (compatible; Newsworld/2.0; personal news reader)';
let fetchImpl = (...args) => fetch(...args);

/** Swap the network for fixtures (tests and `npm run demo`). */
export function setFetch(fn) {
  fetchImpl = fn;
}

export class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function request(url, { headers, timeout = 8000, ...init } = {}) {
  try {
    return await fetchImpl(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...headers },
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    throw new UpstreamError(err.name === 'TimeoutError' ? 'Timed out' : 'Could not connect');
  }
}

export async function readText(res, maxBytes = 4_000_000) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > maxBytes) throw new UpstreamError('Response too large');
      chunks.push(chunk);
    }
  } catch (err) {
    if (err instanceof UpstreamError) throw err;
    throw new UpstreamError(err.name === 'TimeoutError' ? 'Timed out' : 'Connection dropped');
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function getText(url, options) {
  const res = await request(url, options);
  if (!res.ok) {
    await res.body?.cancel();
    const reason =
      res.status === 429 ? 'Rate limit reached'
      : res.status === 401 || res.status === 403 ? `Access refused (${res.status})`
      : `Returned ${res.status}`;
    throw new UpstreamError(reason, res.status);
  }
  return readText(res);
}

export async function getJson(url, options) {
  const text = await getText(url, options);
  try {
    return JSON.parse(text);
  } catch {
    throw new UpstreamError('Sent something other than JSON');
  }
}

/** Build a URL, leaving out empty parameters. */
export function withParams(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  }
  return url.href;
}
