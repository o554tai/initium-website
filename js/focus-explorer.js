/* INITIUM Focus+ New Launches Explorer */
(function() {
  'use strict';

  function slugify(name) {
    return (name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').replace(/-+/g, '-');
  }

  function formatPrice(min, max, currency) {
    const c = currency || '$';
    min = parseFloat(min) || 0;
    max = parseFloat(max) || 0;
    if (!min && !max) return 'Price on enquiry';
    const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 === 0 ? 1 : 2) + 'M' : (n / 1e3).toFixed(0) + 'k';
    if (min > 0 && max > 0 && min !== max) return `${c}${fmt(min)} – ${c}${fmt(max)}`;
    if (min > 0 && max > 0 && min === max) return `${c}${fmt(min)}`;
    if (min > 0) return `From ${c}${fmt(min)}`;
    if (max > 0) return `Up to ${c}${fmt(max)}`;
    return 'Price on enquiry';
  }

  function formatPSF(psf) {
    const n = parseFloat(psf);
    if (!n || n <= 0 || !isFinite(n)) return null;
    return 'S$ ' + Math.round(n).toLocaleString() + ' psf';
  }

  function topYear(p) {
    const d = p.completion_date_alt_text || p.completion_date || p.expected_top || p.top_date;
    if (!d) return 'TBC';
    const m = String(d).match(/(\d{4})/);
    return m ? m[1] : String(d).slice(0, 4) || 'TBC';
  }

  function bedroomRange(p) {
    const min = parseInt(p.min_bedroom, 10);
    const max = parseInt(p.max_bedroom, 10);
    if (!isFinite(min) && !isFinite(max)) return null;
    if (min === max || !isFinite(max)) return `${min}-BR`;
    if (!isFinite(min)) return `${max}-BR`;
    return `${min}–${max}-BR`;
  }

  function projectType(p) {
    const pt = (p.project_type || '').trim();
    if (/executive condominium/i.test(pt)) return 'EC';
    if (/landed|cluster|terrace|semi.?detached|detached|bungalow/i.test(pt)) return 'Landed';
    if (/commercial|industrial|shophouse|retail|office/i.test(pt)) return 'Commercial';
    return 'Condo';
  }

  function projectImage(p) {
    return p.main_image || p.hero_image_url || p.cover_image || '';
  }

  function currencySymbol(p) {
    return p.currency || '$';
  }

  function subtitle(p) {
    const loc = p.location || p.district || '';
    const street = p.street_address || '';
    if (street && street !== p.project_title) return street;
    return loc && loc !== p.project_title ? loc : (p.district || '');
  }

  function debounce(fn, wait) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  let allProjects = [];
  let filteredProjects = [];
  let displayCount = 6;

  const grid = document.getElementById('projectsGrid');
  const countEl = document.getElementById('resultCount');
  const loadMoreWrap = document.getElementById('loadMoreWrap');
  const activeFilters = document.getElementById('activeFilters');
  const modal = document.getElementById('projectModal');
  const modalBody = document.getElementById('projectModalBody');
  const moreFiltersBtn = document.getElementById('moreFiltersBtn');
  const moreFiltersRow = document.getElementById('moreFiltersRow');

  function renderLoading() {
    grid.innerHTML = `
      <div class="state-box">
        <div class="spinner"></div>
        <h3>Curating launches...</h3>
        <p>We're matching projects to your preferences. This takes just a moment.</p>
      </div>
    `;
    countEl.textContent = 'Loading...';
    loadMoreWrap.style.display = 'none';
  }

  async function loadProjects() {
    renderLoading();
    try {
      const res = await fetch('/api/focus/projects?limit=1000');
      if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
      const data = await res.json();
      allProjects = data.projects || [];
      populateDistricts();
      applyFilters();
    } catch (e) {
      console.error('Failed to load Focus+ projects:', e);
      grid.innerHTML = `
        <div class="state-box">
          <svg viewBox="0 0 24 24" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>
          <h3>We couldn't load the listings</h3>
          <p>Something went wrong while fetching project data. Refresh the page, or reach out and we'll pull the latest launches for you directly.</p>
          <button type="button" class="state-action" onclick="window.location.reload()">Try Again</button>
        </div>
      `;
      countEl.textContent = '0 projects';
      loadMoreWrap.style.display = 'none';
    }
  }

  function populateDistricts() {
    const select = document.getElementById('districtFilter');
    const current = select.value;
    while (select.options.length > 1) select.remove(1);
    const districts = [...new Set(allProjects.map(p => p.district).filter(Boolean))].sort();
    districts.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      select.appendChild(opt);
    });
    select.value = current;
  }

  function applyFilters() {
    displayCount = 6;

    const query = (document.getElementById('searchInput').value || '').toLowerCase().trim();
    const district = document.getElementById('districtFilter').value;
    const tenure = document.getElementById('tenureFilter').value;
    const minPrice = parseFloat(document.getElementById('minPriceFilter').value) || 0;
    const maxPrice = parseFloat(document.getElementById('maxPriceFilter').value) || Infinity;
    const top = document.getElementById('topFilter').value;
    const sortValue = document.getElementById('sortFilter').value;
    const showSold = document.getElementById('soldOutFilter').checked;
    const typeBtn = document.querySelector('.filter-pill.active');
    const type = typeBtn ? typeBtn.dataset.type : '';

    filteredProjects = allProjects.filter(p => {
      const text = [
        p.project_title,
        p.district,
        p.location,
        p.street_address,
        p.project_type,
        p.developer,
      ].join(' ').toLowerCase();
      const matchQuery = !query || text.includes(query);
      const matchDistrict = !district || p.district === district;

      const pTenure = (p.tenure || '').toLowerCase();
      const matchTenure = !tenure ||
        pTenure === tenure.toLowerCase() ||
        (tenure === '99-Year' && /99/.test(pTenure) && !/999/.test(pTenure)) ||
        (tenure === '999-Year' && /999/.test(pTenure)) ||
        (tenure === 'Freehold' && /freehold/.test(pTenure));

      const pType = projectType(p);
      const matchType = !type || pType === type;

      const min = parseFloat(p.min_price) || 0;
      const max = parseFloat(p.max_price) || 0;
      const effectiveMin = min > 0 ? min : (max > 0 ? max : 0);
      const effectiveMax = max > 0 ? max : (min > 0 ? min : Infinity);
      const matchPrice = effectiveMax >= minPrice && effectiveMin <= maxPrice;

      const py = topYear(p);
      const matchTop = !top || py === top || (top === '2030' && parseInt(py, 10) >= 2030);

      const matchSold = showSold || !p.sold_out;

      return matchQuery && matchDistrict && matchTenure && matchType && matchPrice && matchTop && matchSold;
    });

    filteredProjects.sort((a, b) => {
      const aSold = a.sold_out ? 1 : 0;
      const bSold = b.sold_out ? 1 : 0;
      if (aSold !== bSold) return aSold - bSold;

      if (sortValue === 'price-asc') {
        const pa = (parseFloat(a.min_price) || parseFloat(a.max_price) || Infinity);
        const pb = (parseFloat(b.min_price) || parseFloat(b.max_price) || Infinity);
        return pa - pb;
      }
      if (sortValue === 'price-desc') {
        const pa = (parseFloat(a.max_price) || parseFloat(a.min_price) || 0);
        const pb = (parseFloat(b.max_price) || parseFloat(b.min_price) || 0);
        return pb - pa;
      }
      if (sortValue === 'top-asc') {
        const ta = topYear(a) || '9999';
        const tb = topYear(b) || '9999';
        return ta.localeCompare(tb);
      }
      if (sortValue === 'name-asc') {
        return (a.project_title || '').localeCompare(b.project_title || '');
      }
      return 0;
    });

    renderProjects(filteredProjects);
    renderActiveFilters();
    updateDistrictBanner();
  }

  function renderProjects(projects) {
    countEl.textContent = `Showing ${Math.min(displayCount, projects.length)} of ${projects.length} projects`;

    if (!projects.length) {
      grid.innerHTML = `
        <div class="state-box">
          <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/></svg>
          <h3>No launches match your filters</h3>
          <p>Try widening your search — or tell us what you're looking for and we'll shortlist the best options for you.</p>
          <button type="button" class="state-action" id="emptyClearFilters">Clear Filters</button>
        </div>
      `;
      document.getElementById('emptyClearFilters').addEventListener('click', clearFilters);
      loadMoreWrap.style.display = 'none';
      return;
    }

    const toShow = projects.slice(0, displayCount);
    grid.innerHTML = toShow.map((p, i) => {
      const priceText = formatPrice(p.min_price, p.max_price, currencySymbol(p));
      const isPOE = priceText === 'Price on enquiry';
      const type = projectType(p);
      const soldOutClass = p.sold_out ? 'sold-out' : '';
      const staggerClass = `stagger-${(i % 6) + 1}`;
      const br = bedroomRange(p);
      const psfText = formatPSF(averagePSF(p));
      const img = projectImage(p);

      return `
        <article class="project-card reveal ${soldOutClass} ${staggerClass}" data-id="${escapeHtml(p.project_id)}" data-name="${escapeHtml((p.project_title || '').toLowerCase())}" data-district="${escapeHtml(p.district || '')}" data-type="${escapeHtml(type)}">
          <div class="project-img">
            ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(p.project_title || '')}" loading="lazy" onerror="this.style.display='none'" decoding="async">` : ''}
            <div class="project-badges">
              <span class="project-badge ${p.sold_out ? 'sold' : 'accent'}">${p.sold_out ? 'Sold Out' : escapeHtml(type)}</span>
              ${p.district ? `<span class="project-badge">${escapeHtml(p.district)}</span>` : ''}
            </div>
          </div>
          <div class="project-info">
            <div class="project-name">${escapeHtml(p.project_title || '')}</div>
            <div class="project-loc">${escapeHtml(subtitle(p))}</div>
            <div class="project-specs">
              <span class="project-spec">
                <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
                ${escapeHtml(p.tenure || 'TBC')}
              </span>
              <span class="project-spec">
                <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                ${p.total_units || '—'} units
              </span>
              <span class="project-spec">
                <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                TOP ${topYear(p)}
              </span>
              ${br ? `<span class="project-spec">${br}</span>` : ''}
            </div>
            ${psfText ? `<div class="project-meta"><span>${psfText}</span></div>` : ''}
            <div class="project-price ${isPOE ? 'po-eq' : ''}">${isPOE ? priceText : priceText}${isPOE ? '' : '<span class="project-price-note">est.</span>'}</div>
            <button type="button" class="project-btn" data-id="${escapeHtml(p.project_id)}">View Details <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg></button>
          </div>
        </article>
      `;
    }).join('');

    loadMoreWrap.style.display = displayCount < projects.length ? 'block' : 'none';
    observeReveals();
  }

  function averagePSF(p) {
    const stats = p.bedrooms_psf_stats || [];
    const values = [];
    stats.forEach(obj => {
      Object.values(obj).forEach(v => {
        const n = parseFloat(v && v.psf);
        if (n && isFinite(n) && n > 100) values.push(n);
      });
    });
    if (!values.length) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  async function openModal(projectId) {
    if (!modal || !modalBody) return;
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    modalBody.innerHTML = `
      <div class="modal-loading">
        <div class="spinner"></div>
        <p>Loading project details...</p>
      </div>
    `;

    try {
      const [pRes, uRes] = await Promise.all([
        fetch(`/api/focus/projects/${encodeURIComponent(projectId)}`),
        fetch(`/api/focus/projects/${encodeURIComponent(projectId)}/units?status=AVAILABLE&limit=50`),
      ]);
      const project = pRes.ok ? await pRes.json() : null;
      const unitsData = uRes.ok ? await uRes.json() : { units: [] };

      if (!project || project.error) {
        modalBody.innerHTML = `
          <div class="modal-loading">
            <svg viewBox="0 0 24 24" style="width:40px;height:40px;stroke:var(--accent);fill:none;stroke-width:1.5;margin-bottom:0.75rem;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>
            <h3 style="font-family:'Playfair Display',serif;font-weight:500;margin-bottom:0.25rem;">Project not found</h3>
            <p>We couldn't find details for this project. It may have been removed or the listing updated.</p>
          </div>
        `;
        return;
      }
      modalBody.innerHTML = renderModal(project, unitsData.units || []);
    } catch (e) {
      console.error(e);
      modalBody.innerHTML = `
        <div class="modal-loading">
          <svg viewBox="0 0 24 24" style="width:40px;height:40px;stroke:var(--accent);fill:none;stroke-width:1.5;margin-bottom:0.75rem;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>
          <h3 style="font-family:'Playfair Display',serif;font-weight:500;margin-bottom:0.25rem;">Unable to load details</h3>
          <p>Something went wrong. Please try again, or contact us for the latest information.</p>
        </div>
      `;
    }
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function renderModal(p, units) {
    const priceText = formatPrice(p.min_price, p.max_price, currencySymbol(p));
    const br = bedroomRange(p);
    const type = projectType(p);
    const top = p.completion_date_alt_text || topYear(p);
    const psf = formatPSF(averagePSF(p));
    const salesRatio = (typeof p.sales_ratio === 'number' && p.sales_ratio > 0) ? Math.round(p.sales_ratio * 100) : null;
    const rawLoc = p.street_address || p.location || p.district || '';
    const locationLine = rawLoc && rawLoc !== p.project_title ? rawLoc : (p.district || '');
    const img = projectImage(p);

    const availableUnits = units.filter(u => /available/i.test(u.purchase_status || ''));

    const unitRows = units.slice(0, 50).map(u => `
      <tr>
        <td>${escapeHtml(u.unit_type_name || u.unit_type || '—')}</td>
        <td>${u.bedroom || '—'}</td>
        <td>${u.bathroom || '—'}</td>
        <td>${u.area ? Number(u.area).toLocaleString() + ' sqft' : '—'}</td>
        <td>${u.price ? '$' + Number(u.price).toLocaleString() : '—'}</td>
        <td>${u.psf ? 'S$' + Math.round(u.psf) + ' psf' : '—'}</td>
        <td><span class="unit-status ${(u.purchase_status || '').toLowerCase()}">${u.purchase_status || '—'}</span></td>
      </tr>
    `).join('');

    const waText = encodeURIComponent(`Hi INITIUM, I'm interested in ${p.project_title || 'this new launch'} and would like to know more about availability, pricing, and floor plans.`);

    return `
      <div class="modal-hero" style="${img ? `background-image:url('${escapeHtml(img)}')` : 'background:linear-gradient(135deg,#1d1d1f,#3a3a3c)'}" role="img" aria-label="${escapeHtml(p.project_title || '')}">
        <div class="modal-hero__overlay"></div>
        <div class="modal-hero__content">
          <div class="modal-badges">
            <span class="project-badge ${p.sold_out ? 'sold' : 'accent'}">${p.sold_out ? 'Sold Out' : escapeHtml(type)}</span>
            ${p.district ? `<span class="project-badge">${escapeHtml(p.district)}</span>` : ''}
            ${p.is_sri_exclusive ? '<span class="project-badge accent">SRI Exclusive</span>' : ''}
          </div>
          <h2 class="modal-title">${escapeHtml(p.project_title || '')}</h2>
          <p class="modal-loc">${escapeHtml(locationLine)}</p>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-stats">
          <div><strong>${priceText}</strong><span>Price range</span></div>
          <div><strong>${p.total_units || '—'}</strong><span>Total units</span></div>
          <div><strong>${escapeHtml(top)}</strong><span>Expected TOP</span></div>
          <div><strong>${escapeHtml(p.tenure || 'TBC')}</strong><span>Tenure</span></div>
          ${psf ? `<div><strong>${psf}</strong><span>Avg PSF</span></div>` : ''}
          ${salesRatio !== null ? `<div><strong>${salesRatio}%</strong><span>Sold</span></div>` : ''}
          ${br ? `<div><strong>${br}</strong><span>Bedrooms</span></div>` : ''}
        </div>

        <div class="modal-section">
          <h3>About</h3>
          <dl class="modal-defs">
            ${p.developer ? `<dt>Developer</dt><dd>${escapeHtml(p.developer)}</dd>` : ''}
            ${p.project_type ? `<dt>Type</dt><dd>${escapeHtml(p.project_type)}</dd>` : ''}
            ${p.tenure ? `<dt>Tenure</dt><dd>${escapeHtml(p.tenure)}</dd>` : ''}
            ${p.project_area ? `<dt>Market segment</dt><dd>${escapeHtml(p.project_area)}</dd>` : ''}
            ${p.total_units ? `<dt>Total units</dt><dd>${p.total_units}</dd>` : ''}
            ${p.launch_date ? `<dt>Launch</dt><dd>${new Date(p.launch_date).toLocaleDateString('en-SG')}</dd>` : ''}
            ${p.preview_date ? `<dt>Preview</dt><dd>${new Date(p.preview_date).toLocaleDateString('en-SG')}</dd>` : ''}
            ${p.district ? `<dt>District</dt><dd>${escapeHtml(p.district)}</dd>` : ''}
          </dl>
        </div>

        ${units.length ? `
        <div class="modal-section">
          <h3>Available Units (${availableUnits.length} of ${units.length})</h3>
          <div class="units-table-wrap">
            <table class="units-table">
              <thead><tr><th>Type</th><th>Bed</th><th>Bath</th><th>Area</th><th>Price</th><th>PSF</th><th>Status</th></tr></thead>
              <tbody>${unitRows}</tbody>
            </table>
          </div>
        </div>
        ` : `
        <div class="modal-section">
          <h3>Available Units</h3>
          <div class="modal-empty-units">
            No live unit data for this project. Message us for the latest availability, floor plans, and pricing.
          </div>
        </div>
        `}

        <div class="modal-cta">
          <a class="project-btn project-btn--whatsapp" href="https://wa.me/6596452234?text=${waText}" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="currentColor" style="width:16px;height:16px;"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
            Enquire on WhatsApp
          </a>
          <a class="project-btn project-btn--outline" href="/contact.html">Request Details</a>
        </div>
      </div>
    `;
  }

  function renderActiveFilters() {
    const chips = [];
    const query = document.getElementById('searchInput').value.trim();
    const district = document.getElementById('districtFilter').value;
    const tenure = document.getElementById('tenureFilter').value;
    const minPrice = document.getElementById('minPriceFilter').value;
    const maxPrice = document.getElementById('maxPriceFilter').value;
    const topYear = document.getElementById('topFilter').value;
    const typeBtn = document.querySelector('.filter-pill.active');
    const type = typeBtn ? typeBtn.dataset.type : '';

    if (query) chips.push({ label: `Search: ${query}`, clear: () => document.getElementById('searchInput').value = '' });
    if (district) chips.push({ label: district, clear: () => document.getElementById('districtFilter').value = '' });
    if (tenure) chips.push({ label: tenure, clear: () => document.getElementById('tenureFilter').value = '' });
    if (type) chips.push({ label: type, clear: () => { document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active')); document.querySelector('.filter-pill[data-type=""]').classList.add('active'); } });
    if (minPrice) chips.push({ label: `Min $${(minPrice/1e6).toFixed(minPrice >= 1e6 ? 0 : 1)}M`, clear: () => document.getElementById('minPriceFilter').value = '' });
    if (maxPrice) chips.push({ label: `Max $${(maxPrice/1e6).toFixed(maxPrice >= 1e6 ? 0 : 1)}M`, clear: () => document.getElementById('maxPriceFilter').value = '' });
    if (topYear) chips.push({ label: `TOP ${topYear}`, clear: () => document.getElementById('topFilter').value = '' });

    activeFilters.innerHTML = chips.map((c, i) => `
      <span class="active-filter-chip">
        ${escapeHtml(c.label)}
        <button type="button" data-idx="${i}" aria-label="Remove filter">&times;</button>
      </span>
    `).join('');

    activeFilters.querySelectorAll('button').forEach((btn, i) => {
      btn.addEventListener('click', () => { chips[i].clear(); applyFilters(); });
    });
  }

  function clearFilters() {
    document.getElementById('searchInput').value = '';
    document.getElementById('districtFilter').value = '';
    document.getElementById('tenureFilter').value = '';
    document.getElementById('minPriceFilter').value = '';
    document.getElementById('maxPriceFilter').value = '';
    document.getElementById('topFilter').value = '';
    document.getElementById('sortFilter').value = '';
    document.getElementById('soldOutFilter').checked = true;
    document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
    document.querySelector('.filter-pill[data-type=""]').classList.add('active');
    applyFilters();
  }

  function updateDistrictBanner() {
    const banner = document.getElementById('districtGuideBanner');
    const guideDistrict = document.getElementById('guideBannerDistrict');
    const guideLink = document.getElementById('guideBannerLink');
    const district = document.getElementById('districtFilter').value;
    const districtGuides = {
      'D09': { name: 'District 9', url: 'district-09-property-guide.html' },
      'D10': { name: 'District 10', url: 'district-10-property-guide.html' },
      'D11': { name: 'District 11', url: 'district-11-property-guide.html' },
      'D15': { name: 'District 15', url: 'district-15-property-guide.html' },
      'D19': { name: 'District 19', url: 'district-19-property-guide.html' },
      'D21': { name: 'District 21', url: 'district-21-property-guide.html' },
      'D28': { name: 'District 28', url: 'district-28-property-guide.html' }
    };
    if (districtGuides[district]) {
      guideDistrict.textContent = districtGuides[district].name;
      guideLink.textContent = districtGuides[district].name + ' Guide';
      guideLink.href = districtGuides[district].url;
      banner.style.display = 'block';
    } else {
      banner.style.display = 'none';
    }
  }

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -60px 0px' });

  function observeReveals() {
    document.querySelectorAll('.reveal:not(.visible)').forEach(el => revealObserver.observe(el));
  }

  document.getElementById('searchInput').addEventListener('input', debounce(applyFilters, 200));
  document.getElementById('districtFilter').addEventListener('change', applyFilters);
  document.getElementById('tenureFilter').addEventListener('change', applyFilters);
  document.getElementById('minPriceFilter').addEventListener('change', applyFilters);
  document.getElementById('maxPriceFilter').addEventListener('change', applyFilters);
  document.getElementById('topFilter').addEventListener('change', applyFilters);
  document.getElementById('sortFilter').addEventListener('change', applyFilters);
  document.getElementById('soldOutFilter').addEventListener('change', applyFilters);
  document.getElementById('clearFiltersBtn').addEventListener('click', clearFilters);

  if (moreFiltersBtn && moreFiltersRow) {
    moreFiltersBtn.addEventListener('click', () => {
      const open = moreFiltersRow.classList.toggle('open');
      moreFiltersBtn.classList.toggle('open', open);
      moreFiltersBtn.innerHTML = open ? `Less filters <svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>` : `More filters <svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>`;
    });
  }

  document.getElementById('typePills').addEventListener('click', e => {
    if (e.target.classList.contains('filter-pill')) {
      document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      applyFilters();
    }
  });

  document.getElementById('loadMoreBtn').addEventListener('click', () => {
    displayCount += 6;
    renderProjects(filteredProjects);
  });

  if (modal) {
    modal.querySelector('.project-modal__overlay').addEventListener('click', closeModal);
    modal.querySelector('.project-modal__close').addEventListener('click', closeModal);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  }

  if (grid) {
    grid.addEventListener('click', e => {
      const card = e.target.closest('.project-card');
      if (!card) return;
      const id = card.dataset.id;
      if (id) openModal(id);
    });
  }

  loadProjects();
  observeReveals();
})();
