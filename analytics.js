// Google Analytics: visits, downloads and coffee clicks, on the live site only.
// Also needed in GA: Enhanced measurement > Page views > turn OFF "browser history events",
// because the address bar is rewritten on every edit and each one would count as a page view.
const ID = 'G-052P8TWL85';
const live = location.hostname === 'kw86er.github.io'; // local previews and tests are not counted

function gtag() {
  window.dataLayer.push(arguments);
}
if (live) {
  window.dataLayer = window.dataLayer || [];
  gtag('js', new Date());
  gtag('config', ID, {
    page_location: location.origin + location.pathname, // without the design code
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.append(s);
}
export const track = (name, params = {}) => live && gtag('event', name, params);
