declare module 'virtual:wondershine/source' {
  export const read: import('../runtime/reader').ReadObject;
}

declare module 'virtual:wondershine/policy' {
  const policy: { platform: 'edgeone' | 'astro'; maxAge: number; swr: number };
  export default policy;
}
