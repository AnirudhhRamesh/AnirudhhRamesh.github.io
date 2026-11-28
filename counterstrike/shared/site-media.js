const previewMedia = 'https://d139mm4b1v05x9.cloudfront.net/releases/cs-1k-v0/v1/site-media/';

export function siteVideo(path, base = document.baseURI) {
  const url = new URL(path, base);
  return url.origin === location.origin && url.pathname.startsWith('/counterstrike/') && url.pathname.endsWith('.mp4')
    ? new URL(url.pathname.slice(1), previewMedia).href
    : url.href;
}
