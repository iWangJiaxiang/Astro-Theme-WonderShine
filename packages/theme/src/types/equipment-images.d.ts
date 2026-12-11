declare module 'virtual:wondershine/equipment-images' {
  const images: Record<string, () => Promise<import('astro').ImageMetadata>>;
  export default images;
}
