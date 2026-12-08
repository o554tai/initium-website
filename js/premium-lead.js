(function () {
  async function submit(form, source) {
    const data = new FormData(form);
    const payload = { source: source };
    data.forEach((value, key) => { payload[key] = value; });
    payload.pageUrl = window.location.href;
    const params = new URLSearchParams(window.location.search);
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'].forEach(k => {
      payload[k] = params.get(k) || '';
    });

    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let json = {};
      try { json = await res.json(); } catch (e) {}
      if (!res.ok || !json.success) throw new Error(json.error || 'Server error');
      form.innerHTML = '<div style="text-align:center;padding:1rem 0.5rem;"><div style="font-size:2.2rem;margin-bottom:0.5rem;color:#50C878;">✓</div><h4 style="margin:0 0 0.5rem;font-family:Playfair Display,Georgia,serif;font-size:1.3rem;">We received your interest</h4><p style="margin:0;color:rgba(255,255,255,0.75);">An INITIUM advisor will WhatsApp you within 24 hours.</p></div>';
    } catch (err) {
      const name = payload.name || '';
      const phone = payload.phone || '';
      const email = payload.email || '';
      const extra = payload.message || '';
      const body = 'Hi INITIUM, I found your ' + source.replace(/_/g, ' ') + ' page and would like to talk to an advisor.\n\nName: ' + name + '\nPhone: ' + phone + (email ? '\nEmail: ' + email : '') + (extra ? '\n\n' + extra : '');
      window.open('https://wa.me/6596452234?text=' + encodeURIComponent(body), '_blank');
      form.innerHTML = '<div style="text-align:center;padding:1rem 0.5rem;"><p style="margin:0 0 1rem;color:rgba(255,255,255,0.85);">We couldn\'t submit the form right now, so we opened WhatsApp for you.</p><a href="https://wa.me/6596452234" class="premium-btn premium-btn-light" target="_blank" rel="noopener">Open WhatsApp</a></div>';
    }
  }

  function init() {
    document.querySelectorAll('form[data-source]').forEach(form => {
      const source = form.getAttribute('data-source');
      form.addEventListener('submit', e => { e.preventDefault(); submit(form, source); });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
