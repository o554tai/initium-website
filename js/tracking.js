/**
 * INITIUM tracking setup
 * Reads tracking-config.json and initialises GA4 + Meta Pixel if IDs are configured.
 * Tracks key conversion events: WhatsApp clicks, contact form submissions, page engagement.
 */
(function() {
  'use strict';

  function init(config) {
    const gaId = config.ga4_measurement_id;
    const pixelId = config.meta_pixel_id;
    const googleAdsId = config.google_ads_conversion_id;
    const googleAdsLabel = config.google_ads_conversion_label;
    const domain = config.domain || window.location.hostname;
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

  // Load config and initialise
  fetch('tracking-config.json?v=' + Date.now())
    .then(function(r) { return r.json(); })
    .then(init)
    .catch(function(e) { console.warn('Tracking config not loaded:', e); });
})();
