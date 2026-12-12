// Navigation + site-wide enhancements
(function() {
  const nav = document.getElementById('nav');
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');

  if (toggle && links) {
    toggle.addEventListener('click', () => links.classList.toggle('open'));
    links.querySelectorAll('a').forEach(a => a.addEventListener('click', () => links.classList.remove('open')));
  }

  const currentPage = window.location.pathname.split('/').pop().replace('.html', '') || 'index';
  document.querySelectorAll('.nav-link[data-page]').forEach(link => {
    if (link.dataset.page === currentPage) link.classList.add('active');
  });

  // Inject Sunlight nav link on older pages that were generated before the tool existed.
  const navLinks = document.getElementById('navLinks');
  if (navLinks && !navLinks.querySelector('[data-page="sunlight-model"]')) {
    const calculatorsLink = navLinks.querySelector('[data-page="calculators"]');
    const sunlightLink = document.createElement('a');
    sunlightLink.href = '/sunlight-model.html';
    sunlightLink.className = 'nav-link';
    sunlightLink.dataset.page = 'sunlight-model';
    sunlightLink.textContent = 'Sunlight';
    if (calculatorsLink && calculatorsLink.nextSibling) {
      navLinks.insertBefore(sunlightLink, calculatorsLink.nextSibling);
    } else if (calculatorsLink) {
      navLinks.appendChild(sunlightLink);
    }
    if (currentPage === 'sunlight-model') sunlightLink.classList.add('active');
  }

  let lastScroll = 0;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    nav.style.boxShadow = y > 100 ? '0 1px 8px rgba(0,0,0,0.06)' : 'none';
    lastScroll = y;
  });

  // Shared enhancement styles
  const style = document.createElement('style');
  style.textContent = `
    .nav-search { position: relative; display: flex; align-items: center; margin-left: .5rem; }
    .nav-search input { width: 160px; padding: .45rem .75rem; border: 1px solid var(--border, #E5E7EB); border-radius: 999px; font-size: .85rem; background: #fff; color: var(--charcoal, #1A1A1A); transition: width .2s ease, border-color .2s ease; }
    .nav-search input:focus { width: 220px; outline: none; border-color: var(--emerald, #50C878); }
    .nav-search-results { position: absolute; top: calc(100% + 6px); right: 0; width: 280px; max-height: 260px; overflow-y: auto; background: #fff; border: 1px solid var(--border, #E5E7EB); border-radius: var(--radius-md, 12px); box-shadow: 0 12px 32px rgba(0,0,0,.12); display: none; z-index: 1000; }
    .nav-search-results.active { display: block; }
    .nav-search-results a { display: block; padding: .65rem .9rem; color: var(--charcoal, #1A1A1A); text-decoration: none; font-size: .85rem; border-bottom: 1px solid var(--border, #E5E7EB); }
    .nav-search-results a:last-child { border-bottom: none; }
    .nav-search-results a:hover { background: var(--surface-warm, #F7F8F5); color: var(--emerald, #50C878); }
    .nav-search-results .empty { padding: .75rem .9rem; color: var(--text-secondary, #6B7280); font-size: .8rem; }
    @media (max-width: 1024px) { .nav-search { margin: .5rem 0 0; width: 100%; } .nav-search input, .nav-search input:focus { width: 100%; } .nav-search-results { right: 0; width: 100%; } }
    .mobile-sticky-cta { position: fixed; bottom: 0; left: 0; right: 0; z-index: 999; display: none; align-items: center; justify-content: center; gap: .75rem; padding: .75rem var(--page-pad-x, 1rem); background: #fff; border-top: 1px solid var(--border, #E5E7EB); box-shadow: 0 -4px 16px rgba(0,0,0,.06); }
    .mobile-sticky-cta a { flex: 1; text-align: center; padding: .75rem; border-radius: var(--radius-md, 12px); font-weight: 600; text-decoration: none; font-size: .9rem; }
    .mobile-sticky-cta .wa { background: var(--emerald, #50C878); color: #fff; }
    .mobile-sticky-cta .secondary { background: var(--surface-warm, #F7F8F5); color: var(--charcoal, #1A1A1A); border: 1px solid var(--border, #E5E7EB); }
    @media (max-width: 768px) { .mobile-sticky-cta { display: flex; } body { padding-bottom: 72px; } }
    .form-privacy { font-size: .75rem; color: var(--text-secondary, #6B7280); margin-top: .5rem; display: flex; align-items: center; gap: .35rem; }
    .form-privacy svg { width: 12px; height: 12px; flex-shrink: 0; }
  `;
  document.head.appendChild(style);

  // Site search
  const navInner = nav ? nav.querySelector('.nav-inner') : null;
  if (navInner) {
    const searchWrap = document.createElement('div');
    searchWrap.className = 'nav-search';
    searchWrap.innerHTML = '<input type="search" placeholder="Find a new launch..." aria-label="Search new launches" autocomplete="off"><div class="nav-search-results" role="listbox"></div>';
    navInner.appendChild(searchWrap);
    const input = searchWrap.querySelector('input');
    const results = searchWrap.querySelector('.nav-search-results');
    let projects = [], fetched = false;
    async function load() { if (fetched) return; try { const r = await fetch('/api/focus/projects?limit=500'); if (!r.ok) return; const d = await r.json(); projects = Array.isArray(d) ? d : (d.projects || []); } catch(e){} fetched = true; }
    function render(q) {
      const term = q.trim().toLowerCase();
      if (term.length < 2) { results.classList.remove('active'); results.innerHTML = ''; return; }
      const matches = projects.filter(p => (p.project_name || p.name || '').toLowerCase().includes(term)).slice(0, 8);
      results.innerHTML = matches.length ? matches.map(p => { const n = p.project_name || p.name || 'Project'; const s = p.slug || n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return `<a href="/new-launch/${s}/" role="option">${n}</a>`; }).join('') : '<div class="empty">No projects found. Try a district name.</div>';
      results.classList.add('active');
    }
    let debounce;
    input.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => render(input.value), 200); });
    input.addEventListener('focus', () => { load(); if (input.value.trim().length >= 2) render(input.value); });
    input.addEventListener('keydown', e => { if (e.key === 'Escape') { results.classList.remove('active'); input.blur(); } });
    document.addEventListener('click', e => { if (!searchWrap.contains(e.target)) results.classList.remove('active'); });
  }

  // Mobile sticky CTA
  const mobileCta = document.createElement('div');
  mobileCta.className = 'mobile-sticky-cta';
  mobileCta.innerHTML = '<a href="https://wa.me/6596452234?text=Hi%20INITIUM%2C%20I%27d%20like%20to%20speak%20to%20an%20advisor." class="wa" target="_blank" rel="noopener">WhatsApp us</a><a href="/new-launches.html" class="secondary">New launches</a>';
  document.body.appendChild(mobileCta);

  // Privacy microcopy on lead/contact forms
  const lockIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  document.querySelectorAll('form').forEach(form => {
    const action = (form.getAttribute('action') || '').toLowerCase();
    if ((!action.includes('/api/lead') && !action.includes('/api/contact')) || form.querySelector('.form-privacy')) return;
    const note = document.createElement('p');
    note.className = 'form-privacy';
    note.innerHTML = `${lockIcon} No spam. Your details go to a licensed SRI advisor.`;
    const submit = form.querySelector('button[type="submit"], input[type="submit"]');
    if (submit && submit.parentNode) submit.parentNode.insertBefore(note, submit.nextSibling);
    else form.appendChild(note);
  });
})();
