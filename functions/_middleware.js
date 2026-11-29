// Device compatibility gate, not an authentication or authorization mechanism.
export function isMobileRequest(headers) {
  const ua = headers.get('User-Agent') || '';
  const platform = (headers.get('Sec-CH-UA-Platform') || '').replace(/"/g, '');
  return headers.get('Sec-CH-UA-Mobile') === '?1' ||
    /Android|iPhone|iPad|iPod|Windows Phone|BlackBerry|BB10|Opera Mini|IEMobile|Mobile Safari|webOS|Silk|Kindle/i.test(ua) ||
    /^(Android|iOS|iPadOS)$/i.test(platform);
}
export function isInternalDocument(url) {
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (['/', '/index', '/index.html'].includes(path)) {
    // Existing external document links must remain usable independently of the MDT.
    return !url.searchParams.get('recordShare') && !url.searchParams.get('terminationShare');
  }
  return ['/academy-test', '/academy-test.html'].includes(path);
}
export async function onRequest(context) {
  const request = context.request;
  if (['GET', 'HEAD'].includes(request.method) && isInternalDocument(new URL(request.url))) {
    if (isMobileRequest(request.headers)) {
      return new Response(null, {status:302, headers:{
        Location:'/desktop-required.html', 'Cache-Control':'private, no-store',
        Vary:'User-Agent, Sec-CH-UA-Mobile, Sec-CH-UA-Platform'
      }});
    }
    // Device-specific navigation responses must not be shared by an intermediary cache.
    const response = await context.next();
    const result = new Response(response.body, response);
    const vary = result.headers.get('Vary');
    if (vary !== '*') result.headers.set('Vary', [vary, 'User-Agent, Sec-CH-UA-Mobile, Sec-CH-UA-Platform'].filter(Boolean).join(', '));
    result.headers.set('Cache-Control', 'private, no-store');
    return result;
  }
  return context.next();
}
