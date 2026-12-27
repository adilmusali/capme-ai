import { toast } from 'sonner';

/**
 * Serializes an inline QR SVG element to a PNG and triggers a browser file download.
 */
export function downloadQrSvgAsPng(elementId: string, fileName: string): void {
  const svg = document.getElementById(elementId);
  if (!svg) return;
  const svgData = new XMLSerializer().serializeToString(svg);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.onload = () => {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx?.drawImage(img, 0, 0);
    const png = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = png;
    a.download = fileName.endsWith('.png')
      ? fileName
      : `${fileName.replace(/\s+/g, '-')}.png`;
    a.click();
    toast.success('QR code downloaded');
  };
  img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
}
