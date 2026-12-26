// Shared by Studio and the standalone blog's production build.
export function isPublicRoot(address) {
  if (typeof address !== 'string' || !/^https?:\/\/[^/?#\\\s]+\/?$/i.test(address)) return false;
  try {
    const url = new URL(address);
    const host = url.hostname.replace(/\.$/, '');
    if (url.username || url.password || !host.includes('.')) return false;
    if (/(^|\.)(localhost|local|test|invalid|example|example\.(org|net|com))$/.test(host)) return false;
    return !/^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168)\./.test(host);
  } catch {
    return false;
  }
}
