import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList } from 'node:net';
import { Readable } from 'node:stream';
import { StudioError } from '../core/errors.js';
import type { ImageDownload } from '../core/media-import.js';

const restricted = new BlockList();
for (const subnet of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
]) {
  const [address, prefix] = subnet.split('/');
  restricted.addSubnet(address, Number(prefix));
}

// Resolve each redirect separately and connect only to the address we checked.
// Keep the original host for TLS verification and never forward Studio credentials.
export const downloadImage: ImageDownload = async (url, signal) => {
  const { address } = await lookup(url.hostname, { family: 4 });
  if (restricted.check(address)) throw new StudioError(400, '请填写公开的 HTTPS 图片链接');
  return new Promise<Response>((resolve, reject) => {
    const request = get(url, {
      agent: false,
      family: 4,
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: { Accept: 'image/*' },
      signal,
    }, response => {
      const headers = new Headers();
      if (response.headers.location) headers.set('location', response.headers.location);
      headers.set('content-type', response.headers['content-type'] || '');
      if (response.statusCode !== 200) {
        response.destroy();
        const status = response.statusCode ?? 502;
        resolve(new Response(null, { status: status >= 300 && status < 400 ? status : 502, headers }));
        return;
      }
      resolve(new Response(Readable.toWeb(response) as ReadableStream<Uint8Array>, { headers }));
    });
    request.on('error', reject);
  });
};
