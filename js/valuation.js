/* valuation.js — INITIUM Valuation Checker
   Combines RealAgent RealValue estimates with Research+ transactions.
   The valuation tool is revealed only after the contact form is submitted. */

(function () {
  'use strict';

  const API_BASE = '';
  const DEBOUNCE_MS = 250;
  const SEARCH_MIN_LEN = 3;

  const state = {
    contactDone: false,
    searchTimer: null,
    selectedQuery: '',
  };

  const els = {
    contactSection: document.getElementById('contactSection'),
    toolSection: document.getElementById('toolSection'),
    contactForm: document.getElementById('valuationContactForm'),
    contactStatus: document.getElementById('contactStatus'),
    addressInput: document.getElementById('addressInput'),
    suggestionsBox: document.getElementById('addressSuggestions'),
    estimateResults: document.getElementById('estimateResults'),
    loading: document.getElementById('valuationLoading'),
    selectedProject: document.getElementById('selectedProject'),
  };

  if (!els.contactForm) return;

  function formatCurrency(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    return '$' + Number(n).toLocaleString('en-SG');
  }

  function formatPsf(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    return '$' + Number(n).toLocaleString('en-SG') + ' psf';
  }

  function formatPct(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const prefix = n >= 0 ? '+' : '';
    return `${prefix}${Number(n).toFixed(2)}%`;
  }

  function showStatus(el, msg, type) {
    el.textContent = msg;
    el.className = `form-status ${type}`;
    el.style.display = 'block';
  }

  function hideStatus(el) {
    el.style.display = 'none';
  }

  async function submitContact(e) {
    e.preventDefault();
    const btn = els.contactForm.querySelector('button[type="submit"]');
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending...';
    hideStatus(els.contactStatus);

    const data = {
      name: els.contactForm.name.value.trim(),
      email: els.contactForm.email.value.trim(),
      phone: els.contactForm.phone.value.trim(),
      message: els.contactForm.message?.value.trim() || '',
      project: 'Valuation Checker',
      pageUrl: window.location.href,
    };

    try {
      const res = await fetch(`${API_BASE}/api/lead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        state.contactDone = true;
        showStatus(els.contactStatus, 'Details received. Your valuation tool is now unlocked.', 'success');
        setTimeout(() => {
          els.contactSection.classList.add('hidden');
          els.toolSection.classList.remove('hidden');
          els.addressInput.focus();
        }, 600);
      } else {
        throw new Error(json.error || 'Server error');
      }
    } catch (err) {
      showStatus(els.contactStatus, err.message || 'Something went wrong. Please WhatsApp us.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }

  async function fetchSuggestions(query) {
    const res = await fetch(`${API_BASE}/api/realvalue/search?q=${encodeURIComponent(query)}&limit=6`);
    if (!res.ok) return [];
    const json = await res.json();
    return json.results || [];
  }

  function renderSuggestions(results) {
    els.suggestionsBox.innerHTML = '';
    if (!results.length) {
      els.suggestionsBox.classList.add('hidden');
      return;
    }
    const ul = document.createElement('ul');
    ul.className = 'address-suggestions__list';
    results.forEach((r) => {
      const li = document.createElement('li');
      li.className = 'address-suggestions__item';
      const sub = [r.objectSubcategory, r.postalCode].filter(Boolean).join(' · ');
      li.innerHTML = `<div class="suggestion-main">${escapeHtml(r.text)}</div>${sub ? `<div class="suggestion-sub">${escapeHtml(sub)}</div>` : ''}`;
      li.addEventListener('click', () => selectSuggestion(r));
      ul.appendChild(li);
    });
    els.suggestionsBox.appendChild(ul);
    els.suggestionsBox.classList.remove('hidden');
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function selectSuggestion(item) {
    state.selectedQuery = item.text;
    els.addressInput.value = item.text;
    els.suggestionsBox.classList.add('hidden');
    loadEstimate(item.text);
  }

  async function loadEstimate(query) {
    els.estimateResults.classList.add('hidden');
    els.loading.classList.remove('hidden');
    try {
      const res = await fetch(`${API_BASE}/api/realvalue/estimate?q=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error('No estimate found');
      const data = await res.json();
      renderEstimate(data);
    } catch (err) {
      els.estimateResults.innerHTML = `<p class="valuation-error">${err.message || 'Unable to load estimate.'}</p>`;
      els.estimateResults.classList.remove('hidden');
    } finally {
      els.loading.classList.add('hidden');
    }
  }

  function renderEstimate(data) {
    const project = data.project || {};
    const units = data.unit_estimates || [];
    const research = data.research || {};
    const txns = research.transactions?.transactions || [];

    const saleTrend = project.saleMonthlyValuePercentChange;
    const saleTrendYear = project.saleYearlyValuePercentChange;

    const unitRows = units
      .map((u) => {
        return `
          <tr>
            <td>${escapeHtml(u.unitTypeLabel || u.unitMix || '—')}</td>
            <td>${u.grossFloorAreaSqft ? `${Math.round(u.grossFloorAreaSqft)} sqft` : '—'}</td>
            <td>${formatCurrency(u.saleValuePrice)}</td>
            <td>${formatPsf(u.saleValuePsf)}</td>
            <td>${formatCurrency(u.rentValuePrice)}</td>
            <td>${u.monthlyRentYield ? u.monthlyRentYield + '%' : '—'}</td>
          </tr>
        `;
      })
      .join('');

    const txnRows = txns
      .slice(0, 10)
      .map((t) => {
        const d = t.display || t;
        return `
          <tr>
            <td>${escapeHtml(d.address || t.address || '—')}</td>
            <td>${escapeHtml(d.bedroomType || t.bedroom_type_99co || '—')}</td>
            <td>${d.areaSquareFeet || t.area_sqft || '—'}</td>
            <td>${d.transactedPrice || formatCurrency(t.transacted_price)}</td>
            <td>${d.unitPricePsf || formatPsf(t.unit_price_psf)}</td>
            <td>${d.saleDate || t.sale_date || '—'}</td>
          </tr>
        `;
      })
      .join('');

    const minMaxRange = project.saleMinValuePsf
      ? `<div class="range-bar"><span style="left:0;width:100%"></span></div>
         <div class="range-labels"><span>Low ${formatPsf(project.saleMinValuePsf)}</span><span>High ${formatPsf(project.saleMaxValuePsf)}</span></div>`
      : '';

    const researchSection = research.uuid
      ? `
        <div class="valuation-section">
          <h3>Recent caveats</h3>
          <div class="table-wrap">
            <table class="valuation-table">
              <thead><tr><th>Address</th><th>Bed</th><th>Area</th><th>Price</th><th>PSF</th><th>Date</th></tr></thead>
              <tbody>${txnRows || '<tr><td colspan="6">No recent transactions available.</td></tr>'}</tbody>
            </table>
          </div>
          <p class="source-note">Source: Research+ (SRI Polaris) past transactions.</p>
        </div>
      `
      : '';

    els.estimateResults.innerHTML = `
      <div class="valuation-project-header">
        <h2>${escapeHtml(project.projectDisplayName || 'Estimate')}</h2>
        <p>${escapeHtml(project.addressDisplayText || '')} · ${project.tenure ? project.tenure + '-year leasehold' : ''} · ${project.unitCount ? project.unitCount.toLocaleString() + ' units' : ''}</p>
      </div>

      <div class="valuation-grid">
        <div class="valuation-card highlight">
          <div class="card-label">Estimated sale value</div>
          <div class="card-value">${formatCurrency(project.saleValuePrice)}</div>
          <div class="card-meta">${formatPsf(project.saleValuePsf)}</div>
          ${minMaxRange}
          <div class="trend-row">
            ${saleTrend !== null && saleTrend !== undefined ? `<span class="trend ${saleTrend >= 0 ? 'up' : 'down'}">MoM ${formatPct(saleTrend)}</span>` : ''}
            ${saleTrendYear !== null && saleTrendYear !== undefined ? `<span class="trend ${saleTrendYear >= 0 ? 'up' : 'down'}">YoY ${formatPct(saleTrendYear)}</span>` : ''}
          </div>
        </div>
        <div class="valuation-card">
          <div class="card-label">Estimated rent value</div>
          <div class="card-value">${formatCurrency(project.rentValuePrice)}</div>
          <div class="card-meta">${formatPsf(project.rentValuePsf)}</div>
          <div class="range-labels"><span>Low ${formatPsf(project.rentMinValuePsf)}</span><span>High ${formatPsf(project.rentMaxValuePsf)}</span></div>
        </div>
      </div>

      <div class="valuation-section">
        <h3>By unit type</h3>
        <div class="table-wrap">
          <table class="valuation-table">
            <thead><tr><th>Unit type</th><th>Est. area</th><th>Sale value</th><th>Sale PSF</th><th>Rent value</th><th>Rental yield</th></tr></thead>
            <tbody>${unitRows || '<tr><td colspan="6">No unit breakdown available.</td></tr>'}</tbody>
          </table>
        </div>
        <p class="source-note">Source: RealAgent RealValue AVM.</p>
      </div>

      ${researchSection}

      <div class="valuation-cta">
        <a href="https://wa.me/6596452234?text=${encodeURIComponent('Hi INITIUM, I just checked the valuation for ' + (project.projectDisplayName || query) + '.')}" class="btn-primary" target="_blank" rel="noopener">Discuss this valuation on WhatsApp</a>
      </div>
    `;
    els.estimateResults.classList.remove('hidden');
  }

  function onAddressInput() {
    const q = els.addressInput.value.trim();
    if (q.length < SEARCH_MIN_LEN) {
      els.suggestionsBox.classList.add('hidden');
      return;
    }
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(async () => {
      try {
        const results = await fetchSuggestions(q);
        renderSuggestions(results);
      } catch (err) {
        els.suggestionsBox.classList.add('hidden');
      }
    }, DEBOUNCE_MS);
  }

  function onDocumentClick(e) {
    if (!els.addressInput.contains(e.target) && !els.suggestionsBox.contains(e.target)) {
      els.suggestionsBox.classList.add('hidden');
    }
  }

  els.contactForm.addEventListener('submit', submitContact);
  els.addressInput.addEventListener('input', onAddressInput);
  document.addEventListener('click', onDocumentClick);
})();
