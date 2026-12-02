export function appPlatform(device: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator) {
  if (/Android/.test(device.userAgent)) return 'android';
  if (/iPhone|iPad|iPod/.test(device.userAgent) || (device.platform === 'MacIntel' && device.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}
