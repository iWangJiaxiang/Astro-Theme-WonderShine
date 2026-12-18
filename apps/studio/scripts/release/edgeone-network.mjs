// The CLI can turn a failed API probe into "invalid token". Capture transport
// failures separately without logging request headers, URLs or response bodies.
import { subscribe } from 'node:diagnostics_channel';

const endpoints = new Map([
  ['https://pages-api.cloud.tencent.com', 'China'],
  ['https://pages-api.edgeone.ai', 'Global'],
]);

subscribe('undici:request:error', ({ request, error }) => {
  const region = endpoints.get(request.origin);
  if (!region) return;
  const codes = ['UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET',
    'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED'];
  const code = codes.includes(error?.code) ? error.code : 'fetch failed';
  console.error(`Makers ${region} API: ${code}`);
});

subscribe('undici:request:headers', ({ request, response }) => {
  const region = endpoints.get(request.origin);
  if (region && response.statusCode >= 400) {
    console.error(`Makers ${region} API: HTTP ${response.statusCode}`);
  }
});
