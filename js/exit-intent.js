/**
 * INITIUM exit-intent WhatsApp prompt
 * Shows a polite modal when the user signals they are about to leave the page.
 * Mobile fallback: triggers on scroll-up past a threshold after 10s.
 */
(function() {
  'use strict';

  var STORAGE_KEY = 'initium_exit_intent_seen';
  var COOLDOWN_HOURS = 24;
  var shown = false;

  function shouldShow() {
    try {
      var last = localStorage.getItem(STORAGE_KEY);
      if (!last) return true;
      var hours = (Date.now() - parseInt(last, 10)) / (1000 * 60 * 60);
      return hours >= COOLDOWN_HOURS;
    } catch (e) {
      return true;
    }
  }

  function markShown() {
    try { localStorage.setItem(STORAGE_KEY, String(Date.now())); } catch (e) {}
  }

  function buildModal() {
    var existing = document.getElementById('initium-exit-modal');
    if (existing) return existing;

    var div = document.createElement('div');
    div.id = 'initium-exit-modal';
    div.setAttribute('role', 'dialog');
    div.setAttribute('aria-modal', 'true');
    div.setAttribute('aria-label', 'Get help on WhatsApp');
    div.innerHTML = [
      '<div class="exit-modal-backdrop"></div>',
      '<div class="exit-modal-card">',
        '<button class="exit-modal-close" aria-label="Close">&times;</button>',
        '<h2>Not sure what to do next?</h2>',
        '<p>Ask an INITIUM advisor on WhatsApp. No obligation — just honest answers about your property move.</p>',
        '<form id="exitModalForm" class="exit-modal-form">',
          '<input type="text" name="name" placeholder="Your name" required>',
          '<input type="tel" name="phone" placeholder="Phone number" required>',
          '<button type="submit" class="exit-modal-cta">Chat on WhatsApp</button>',
        '</form>',
        '<p class="exit-modal-foot">Or call us directly at <a href="tel:+6596452234">+65 9645 2234</a></p>',
      '</div>'
    ].join('');

    div.querySelector('.exit-modal-close').addEventListener('click', closeModal);
    div.querySelector('.exit-modal-backdrop').addEventListener('click', closeModal);
    div.querySelector('#exitModalForm').addEventListener('submit', handleSubmit);

    document.body.appendChild(div);
    return div;
  }

  function openModal() {
    if (shown || !shouldShow()) return;
    shown = true;
    var modal = buildModal();
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    markShown();
    if (window.trackEvent) window.trackEvent('exit_intent_shown');
  }

  function closeModal() {
    var modal = document.getElementById('initium-exit-modal');
    if (modal) {
      modal.classList.remove('active');
      document.body.style.overflow = '';
    }
    if (window.trackEvent) window.trackEvent('exit_intent_dismissed');
  }

  function handleSubmit(e) {
    e.preventDefault();
    var form = e.target;
    var name = form.name.value.trim();
    var phone = form.phone.value.trim();
    var msg = encodeURIComponent(
      'Hi INITIUM, I was browsing your website and have a question.\n\nName: ' + name + '\nPhone: ' + phone + '\n\nCan you help?'
    );
    if (window.trackEvent) window.trackEvent('exit_intent_lead', { name: name, phone: phone });
    window.open('https://wa.me/6596452234?text=' + msg, '_blank');
    closeModal();
  }

  // Desktop: mouse leaving viewport toward top
  document.addEventListener('mouseout', function(e) {
    if (!e.relatedTarget && e.clientY < 10) {
      openModal();
    }
  });

  // Mobile: scroll up sharply after spending time
  var lastScroll = 0;
  var scrollThreshold = 80;
  var minTimeOnPage = 10000;
  var pageLoadTime = Date.now();
  window.addEventListener('scroll', function() {
    var now = Date.now();
    if (now - pageLoadTime < minTimeOnPage) return;
    var currentScroll = window.scrollY;
    var delta = lastScroll - currentScroll;
    if (delta > scrollThreshold && currentScroll > 200) {
      openModal();
    }
    lastScroll = currentScroll;
  }, { passive: true });

  // Keyboard shortcut: ESC closes
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') closeModal();
  });
})();
