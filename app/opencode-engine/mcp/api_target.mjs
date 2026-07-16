export function resolveApiBaseUrl(env = process.env) {
  const configured = env.INFINITE_CANVAS_API_BASE_URL ||
    (env.FANZI_BASE_HOST ? `https://${env.FANZI_BASE_HOST}` : 'http://127.0.0.1:8000/v1');
  const url = new URL(configured);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported API protocol: ${url.protocol}`);
  }
  return url;
}

export function resolveApiRequestPath(baseUrl, endpointPath) {
  if (!endpointPath.startsWith('/')) throw new Error('API endpoint path must start with /');
  const basePath = baseUrl.pathname.replace(/\/$/, '');
  if (basePath.endsWith('/v1') && endpointPath.startsWith('/v1/')) {
    return basePath + endpointPath.slice(3);
  }
  return endpointPath;
}
