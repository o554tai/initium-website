/* valuation.js — INITIUM Valuation Checker
   Combines RealAgent RealValue estimates with Research+ transactions.
   Flow: address search → indicative preview → contact unlock → full report. */

(function () {
  'use strict';

  const API_BASE = '';
  const DEBOUNCE_MS = 250;
  const SEARCH_MIN_LEN = 3;

  const state = {
    contactDone: false,
    searchTimer: null,
    selectedQuery: '',
    lastData: null,
  };

  const els = {
    addressInput: document.getElementById('addressInput'),
    suggestionsBox: document.getElementById('addressSuggestions'),
    estimatePreview: document.getElementById('estimatePreview'),
    estimateResults: document.getElementById('estimateResults'),
    loading: document.getElementById('valuationLoading'),
  };

  if (!els.addressInput) return;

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

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
      li.setAttribute('role', 'option');
      const sub = [r.objectSubcategory, r.postalCode].filter(Boolean).join(' · ');
      li.innerHTML = `<div class="suggestion-main">${escapeHtml(r.text)}</div>${sub ? `<div class="suggestion-sub">${escapeHtml(sub)}</div>` : ''}`;
      li.addEventListener('click', () => selectSuggestion(r));
      ul.appendChild(li);
    });
    els.suggestionsBox.appendChild(ul);
    els.suggestionsBox.classList.remove('hidden');
  }

  function selectSuggestion(item) {
    state.selectedQuery = item.text;
    els.addressInput.value = item.text;
    els.suggestionsBox.classList.add('hidden');
    loadEstimate(item.text);
  }

  async function loadEstimate(query) {
    els.estimatePreview.classList.add('hidden');
    els.estimateResults.classList.add('hidden');
    els.loading.classList.remove('hidden');
    try {
      const res = await fetch(`${API_BASE}/api/realvalue/estimate?q=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error('No estimate found for this address.');
      const data = await res.json();
      state.lastData = data;
      state.selectedQuery = query;
      if (state.contactDone) {
        renderFullReport(data);
      } else {
        renderPreview(data);
      }
    } catch (err) {
      els.estimatePreview.innerHTML = `<p class="valuation-error">${err.message || 'Unable to load estimate.'}</p>`;
      els.estimatePreview.classList.remove('hidden');
    } finally {
      els.loading.classList.add('hidden');
    }
  }

  function projectMeta(project) {
    const parts = [
      project.addressDisplayText || '',
      project.tenure ? `${project.tenure}-year leasehold` : '',
      project.unitCount ? `${project.unitCount.toLocaleString()} units` : '',
    ].filter(Boolean);
    return parts.join(' · ');
  }

  function valueCards(project) {
    const saleTrend = project.saleMonthlyValuePercentChange;
    const saleTrendYear = project.saleYearlyValuePercentChange;
    const rentYield = project.monthlyRentYield ? `${project.monthlyRentYield}%` : '—';

    return `
      <div class="valuation-grid">
        <div class="valuation-card highlight">
          <div class="card-label">Indicative sale value</div>
          <div class="card-value">${formatCurrency(project.saleValuePrice)}</div>
          <div class="card-meta">${formatPsf(project.saleValuePsf)}</div>
          <div class="range-labels"><span>Low ${formatPsf(project.saleMinValuePsf)}</span><span>High ${formatPsf(project.saleMaxValuePsf)}</span></div>
          <div class="trend-row">
            ${saleTrend !== null && saleTrend !== undefined ? `<span class="trend ${saleTrend >= 0 ? 'up' : 'down'}">MoM ${formatPct(saleTrend)}</span>` : ''}
            ${saleTrendYear !== null && saleTrendYear !== undefined ? `<span class="trend ${saleTrendYear >= 0 ? 'up' : 'down'}">YoY ${formatPct(saleTrendYear)}</span>` : ''}
          </div>
        </div>
        <div class="valuation-card">
          <div class="card-label">Indicative rent value</div>
          <div class="card-value">${formatCurrency(project.rentValuePrice)}</div>
          <div class="card-meta">${formatPsf(project.rentValuePsf)}</div>
          <div class="range-labels"><span>Low ${formatPsf(project.rentMinValuePsf)}</span><span>High ${formatPsf(project.rentMaxValuePsf)}</span></div>
          <div class="card-note">Estimated gross yield ${rentYield}. Actual rents depend on condition, furnishing, and lease terms.</div>
        </div>
      </div>
    `;
  }

  function renderPreview(data) {
    const project = data.project || {};
    const displayName = project.projectDisplayName || state.selectedQuery || 'Estimate';

    els.estimatePreview.innerHTML = `
      <div class="valuation-project-header">
        <h2>${escapeHtml(displayName)}</h2>
        <p>${escapeHtml(projectMeta(project))}</p>
      </div>

      <p class="result-introduction">Below is an <strong>indicative estimate</strong> from RealAgent RealValue. Unlock the full report for the unit breakdown, recent caveats, and a personal review from one of our advisors.</p>

      ${valueCards(project)}

      <div class="trust-row">
        <div class="trust-item">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <div>
            <h4>CEA Licensed</h4>
            <p>All advice is provided by registered property agents under SRI CEA Licence L3010858B.</p>
          </div>
        </div>
        <div class="trust-item">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
          <div>
            <h4>RealValue AVM</h4>
            <p>Sale and rental estimates are generated by RealAgent RealValue's automated valuation model.</p>
          </div>
        </div>
        <div class="trust-item">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          <div>
            <h4>Research+ Caveats</h4>
            <p>Recent transaction records are sourced from Research+ (URA caveat data).</p>
          </div>
        </div>
      </div>

      <div class="unlock-gate" id="unlockGate">
        <h3>Unlock the full valuation report</h3>
        <p>Get the unit-type breakdown, latest caveats, and a one-to-one review from an INITIUM advisor.</p>
        <form id="valuationContactForm">
          <div class="form-row">
            <div class="form-group">
              <label for="vcName">Name</label>
              <input type="text" id="vcName" name="name" required placeholder="Your name">
            </div>
            <div class="form-group">
              <label for="vcEmail">Email</label>
              <input type="email" id="vcEmail" name="email" required placeholder="you@email.com">
            </div>
          </div>
          <div class="form-group">
            <label for="vcPhone">Mobile</label>
            <input type="tel" id="vcPhone" name="phone" required placeholder="+65 9123 4567">
          </div>
          <div class="form-group">
            <label for="vcUnit">Unit / floor / facing (optional)</label>
            <input type="text" id="vcUnit" name="unit" placeholder="e.g. #12-05, high floor, pool facing">
          </div>
          <button type="submit" class="btn-primary">Unlock full report</button>
          <div class="form-status" id="contactStatus"></div>
        </form>
      </div>
    `;

    els.estimatePreview.classList.remove('hidden');

    const form = document.getElementById('valuationContactForm');
    if (form) form.addEventListener('submit', submitContact);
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
    const form = e.target;
    const btn = form.querySelector('button[type="submit"]');
    const statusEl = document.getElementById('contactStatus');
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending...';
    hideStatus(statusEl);

    const data = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      phone: form.phone.value.trim(),
      message: [
        'Valuation enquiry',
        form.unit?.value.trim() ? `Unit details: ${form.unit.value.trim()}` : '',
        state.selectedQuery ? `Property: ${state.selectedQuery}` : '',
      ].filter(Boolean).join(' | '),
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
        showStatus(statusEl, 'Report unlocked. Scroll down for the full breakdown.', 'success');
        setTimeout(() => {
          if (state.lastData) renderFullReport(state.lastData);
        }, 400);
      } else {
        throw new Error(json.error || 'Server error');
      }
    } catch (err) {
      showStatus(statusEl, err.message || 'Something went wrong. Please WhatsApp us.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }

  function renderFullReport(data) {
    const project = data.project || {};
    const units = data.unit_estimates || [];
    const research = data.research || {};
    const txns = research.transactions?.transactions || [];
    const displayName = project.projectDisplayName || state.selectedQuery || 'Estimate';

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
      .slice(0, 12)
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
          <p class="source-note">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            Source: Research+ (URA caveat data). Dates and fields reflect public caveat records.
          </p>
        </div>
      `
      : '';

    els.estimateResults.innerHTML = `
      <div class="valuation-project-header">
        <h2>${escapeHtml(displayName)}</h2>
        <p>${escapeHtml(projectMeta(project))}</p>
      </div>

      <p class="result-introduction">Full valuation report for <strong>${escapeHtml(displayName)}</strong>. These figures are indicative; a formal appraisal requires an in-person or virtual viewing.</p>

      ${valueCards(project)}

      <div class="valuation-section">
        <h3>Indicative value by unit type</h3>
        <div class="table-wrap">
          <table class="valuation-table">
            <thead><tr><th>Unit type</th><th>Est. area</th><th>Sale value</th><th>Sale PSF</th><th>Rent value</th><th>Rental yield</th></tr></thead>
            <tbody>${unitRows || '<tr><td colspan="6">No unit breakdown available.</td></tr>'}</tbody>
          </table>
        </div>
        <p class="source-note">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
          Source: RealAgent RealValue automated valuation model.
        </p>
      </div>

      ${researchSection}

      <div class="result-cta">
        <h3>Speak to an advisor</h3>
        <p>The estimate is a useful benchmark. A real transaction price depends on condition, timing, and negotiation. Let's review your numbers together.</p>
        <a href="https://wa.me/6596452234?text=${encodeURIComponent('Hi INITIUM, I just reviewed the indicative valuation for ' + displayName + '. Can we arrange a consultation?')}" class="btn-primary" target="_blank" rel="noopener">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
          Discuss on WhatsApp
        </a>
        <div class="agent-note">Typical reply within one business day. CEA Licence No: L3010858B.</div>
      </div>
    `;

    els.estimateResults.classList.remove('hidden');
    els.estimateResults.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  function onAddressKeydown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      els.suggestionsBox.classList.add('hidden');
      const q = els.addressInput.value.trim();
      if (q.length >= SEARCH_MIN_LEN) loadEstimate(q);
    }
  }

  function onDocumentClick(e) {
    if (!els.addressInput.contains(e.target) && !els.suggestionsBox.contains(e.target)) {
      els.suggestionsBox.classList.add('hidden');
    }
  }

  els.addressInput.addEventListener('input', onAddressInput);
  els.addressInput.addEventListener('keydown', onAddressKeydown);
  document.addEventListener('click', onDocumentClick);
})();
