/**
 * INITIUM tracking setup with PDPA consent gate.
 * Loads GA4 + Meta Pixel only after the user grants consent.
 */
(function() {
  'use strict';

  const STORAGE_KEY = 'initium-consent';
  const consent = localStorage.getItem(STORAGE_KEY);

  function setConsent(value) {
    localStorage.setItem(STORAGE_KEY, value);
    hideBanner();
    if (value === 'granted') {
      loadConfigAndInit();
    }
  }

  function loadConfigAndInit() {
    fetch('tracking-config.json?v=' + Date.now())
      .then(function(r) { return r.json(); })
      .then(init)
      .catch(function(e) { console.warn('Tracking config not loaded:', e); });
  }

  function init(config) {
    const gaId = config.ga4_measurement_id;
    const pixelId = config.meta_pixel_id;
    const googleAdsId = config.google_ads_conversion_id;
    const googleAdsLabel = config.google_ads_conversion_label;
    const hasGoogleTag = (gaId && !gaId.includes('REPLACE_WITH')) || (googleAdsId && !googleAdsId.includes('REPLACE_WITH'));

    // Google tag (GA4 + Google Ads)
    if (hasGoogleTag) {
      const gtagId = (gaId && !gaId.includes('REPLACE_WITH')) ? gaId : googleAdsId;
      const gtagScript = document.createElement('script');
      gtagScript.async = true;
      gtagScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + gtagId;
      document.head.appendChild(gtagScript);

      window.dataLayer = window.dataLayer || [];
      window.gtag = function() { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());

      if (gaId && !gaId.includes('REPLACE_WITH')) {
        window.gtag('config', gaId, {
          send_page_view: true,
          cookie_flags: 'SameSite=None;Secure'
        });
      }

      if (googleAdsId && !googleAdsId.includes('REPLACE_WITH')) {
        window.gtag('config', googleAdsId);
      }
    }

    // Meta Pixel
    if (pixelId && !pixelId.includes('REPLACE_WITH')) {
      window.fbq = function() {
        if (window.fbq.callMethod) {
          window.fbq.callMethod.apply(window.fbq, arguments);
        } else {
          window.fbq.queue.push(arguments);
        }
      };
      if (!window._fbq) window._fbq = window.fbq;
      window.fbq.push = window.fbq;
      window.fbq.version = '2.0';
      window.fbq.queue = [];

      const fbScript = document.createElement('script');
      fbScript.async = true;
      fbScript.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(fbScript);

      window.fbq('init', pixelId);
      window.fbq('track', 'PageView');
    }

    // Event tracking helpers
    window.trackEvent = function(eventName, params) {
      if (window.gtag) {
        window.gtag('event', eventName, params || {});
      }
      if (window.fbq) {
        const fbEvent = eventName === 'conversion' ? 'Lead' : eventName;
        window.fbq('track', fbEvent, params || {});
      }
    };

    // Google Ads conversion helper
    function fireGoogleAdsConversion(value) {
      if (window.gtag && googleAdsId && !googleAdsId.includes('REPLACE_WITH') && googleAdsLabel && !googleAdsLabel.includes('REPLACE_WITH')) {
        window.gtag('event', 'conversion', {
          send_to: googleAdsId + '/' + googleAdsLabel,
          value: value || 1.0,
          currency: 'SGD'
        });
      }
    }

    // Track WhatsApp clicks
    document.querySelectorAll('a[href^="https://wa.me/"]').forEach(function(link) {
      link.addEventListener('click', function() {
        window.trackEvent('whatsapp_click', {
          location: link.closest('section, header, footer, .sticky-cta')?.tagName || 'body',
          url: link.href
        });
        fireGoogleAdsConversion(1.0);
      });
    });

    // Track phone clicks
    document.querySelectorAll('a[href^="tel:"]').forEach(function(link) {
      link.addEventListener('click', function() {
        window.trackEvent('phone_click', { url: link.href });
        fireGoogleAdsConversion(1.0);
      });
    });

    // Track mailto clicks
    document.querySelectorAll('a[href^="mailto:"]').forEach(function(link) {
      link.addEventListener('click', function() {
        window.trackEvent('email_click', { url: link.href });
      });
    });

    // Track contact form submissions
    document.querySelectorAll('form').forEach(function(form) {
      form.addEventListener('submit', function() {
        window.trackEvent('form_submit', { form_id: form.id || 'unknown' });
        fireGoogleAdsConversion(1.0);
      });
    });

    // Track scroll depth
    let depthsSent = {};
    window.addEventListener('scroll', function() {
      const scrollPercent = Math.round((window.scrollY + window.innerHeight) / document.documentElement.scrollHeight * 100);
      [25, 50, 75, 90].forEach(function(d) {
        if (scrollPercent >= d && !depthsSent[d]) {
          depthsSent[d] = true;
          window.trackEvent('scroll_depth', { percent: d });
        }
      });
    }, { passive: true });
  }

  // Consent banner UI
  function showBanner() {
    if (document.getElementById('initium-consent-banner')) return;

    const banner = document.createElement('div');
    banner.id = 'initium-consent-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie consent');
    banner.innerHTML = `
      <div class="initium-consent-inner">
        <p class="initium-consent-text">
          We use cookies to understand how visitors use our site and to improve our service.
          <a href="/privacy-policy.html#cookies" target="_blank" rel="noopener">Learn more</a>
        </p>
        <div class="initium-consent-actions">
          <button type="button" class="initium-consent-decline" aria-label="Decline cookies">Decline</button>
          <button type="button" class="initium-consent-accept" aria-label="Accept cookies">Accept</button>
        </div>
      </div>
    `;

    const style = document.createElement('style');
    style.textContent = `
      #initium-consent-banner {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 9999;
        background: #1A1A1A;
        color: #fff;
        border-top: 1px solid rgba(255,255,255,0.08);
        box-shadow: 0 -8px 32px rgba(0,0,0,0.18);
        font-family: 'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
        font-size: 0.9rem;
        transform: translateY(0);
        transition: transform 0.35s ease, opacity 0.35s ease;
      }
      #initium-consent-banner.hidden {
        transform: translateY(110%);
        opacity: 0;
        pointer-events: none;
      }
      .initium-consent-inner {
        max-width: 1200px;
        margin: 0 auto;
        padding: 1rem 6vw;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1.25rem;
      }
      .initium-consent-text {
        margin: 0;
        line-height: 1.5;
        color: rgba(255,255,255,0.85);
      }
      .initium-consent-text a {
        color: #50C878;
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      .initium-consent-actions {
        display: flex;
        gap: 0.6rem;
        flex-shrink: 0;
      }
      .initium-consent-actions button {
        border: none;
        border-radius: 999px;
        padding: 0.55rem 1.1rem;
        font-weight: 600;
        font-size: 0.85rem;
        cursor: pointer;
        transition: transform 0.15s ease, opacity 0.15s ease;
      }
      .initium-consent-actions button:hover { transform: translateY(-1px); }
      .initium-consent-accept { background: #50C878; color: #0F2E1B; }
      .initium-consent-decline { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,0.25) !important; }
      @media (max-width: 640px) {
        .initium-consent-inner { flex-direction: column; align-items: stretch; text-align: center; gap: 0.9rem; padding: 1rem 1.25rem; }
        .initium-consent-actions { justify-content: center; }
        #initium-consent-banner { bottom: 72px; }
      }
    `;

    document.head.appendChild(style);
    document.body.appendChild(banner);

    banner.querySelector('.initium-consent-accept').addEventListener('click', function() { setConsent('granted'); });
    banner.querySelector('.initium-consent-decline').addEventListener('click', function() { setConsent('declined'); });
  }

  function hideBanner() {
    const banner = document.getElementById('initium-consent-banner');
    if (banner) banner.classList.add('hidden');
  }

  // Start
  if (consent === 'granted') {
    loadConfigAndInit();
  } else if (consent === 'declined') {
    // Nothing loads; banner stays hidden.
  } else {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showBanner);
    } else {
      showBanner();
    }
  }
})();
