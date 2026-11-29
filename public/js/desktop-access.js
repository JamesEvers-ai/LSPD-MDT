/* Early compatibility fallback for devices presenting a desktop user agent. */
(function () {
  const url = new URL(location.href);
  if (!['/academy-test', '/academy-test.html'].includes(url.pathname.replace(/\/$/, '')) &&
      (url.searchParams.get('recordShare') || url.searchParams.get('terminationShare'))) return;
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || '';
  const touch = navigator.maxTouchPoints || 0;
  const shortScreen = Math.min(screen.width || Infinity, screen.height || Infinity);
  const knownMobile = navigator.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Windows Phone|BlackBerry|BB10|Opera Mini|IEMobile|Mobile Safari|webOS|Silk|Kindle/i.test(ua) || /^(Android|iOS|iPadOS)$/i.test(platform);
  const desktopIpad = /Macintosh|MacIntel/i.test(ua + ' ' + navigator.platform) && touch > 1;
  // Small desktop windows and Windows touchscreen laptops are not mobile devices.
  const touchPhone = touch > 0 && shortScreen <= 700 && !/Windows/i.test(ua + ' ' + platform) &&
    matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches;
  if (knownMobile || desktopIpad || touchPhone) {
    // Stop loading the current document before starting the replacement navigation.
    window.stop();
    location.replace('/desktop-required.html');
  }
})();
