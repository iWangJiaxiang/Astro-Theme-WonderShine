import scriptUrl from 'qrcodejs/qrcode.min.js?url&no-inline';

type QRCode = new (host: HTMLElement, options: {
  text: string;
  width: number;
  height: number;
  correctLevel: number;
}) => unknown;

declare global {
  interface Window { QRCode?: QRCode }
}

// qrcodejs exposes a browser global. Load the same local asset as the blog on first use.
let loading: Promise<QRCode> | undefined;
function loadQRCode() {
  loading ??= new Promise<QRCode>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = scriptUrl;
    script.onload = () => {
      if (window.QRCode) resolve(window.QRCode);
      else reject(new Error('二维码组件加载失败'));
    };
    script.onerror = () => {
      loading = undefined;
      reject(new Error('二维码组件加载失败'));
    };
    document.head.append(script);
  });
  return loading;
}

export async function promotionQR(url: string) {
  const QRCode = await loadQRCode();
  const host = document.createElement('div');
  new QRCode(host, { text: url, width: 512, height: 512, correctLevel: 0 });
  const image = host.querySelector('canvas');
  if (!image) throw new Error('二维码生成失败');
  // Leave a white quiet zone in the downloaded PNG as well as the live preview.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 672;
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 80, 80);
  return canvas.toDataURL('image/png');
}
