/* INITIUM extra property calculators matching OnePoint / SRI toolkit */

/* ---------- Shared helpers (defined in calculators.html; hoisted by the time these run) ---------- */

/* ---------- Resale Timeline ---------- */
function calculateResaleTimeline() {
  const price = +document.getElementById('resale-price').value || 0;
  const otpDateStr = document.getElementById('resale-otp-date').value;
  const completionMonths = +document.getElementById('resale-completion-months').value || 3;
  const residency = document.getElementById('resale-residency').value;
  const propertyCount = +document.getElementById('resale-property-count').value || 1;
  const useCpf = document.getElementById('resale-use-cpf').checked;

  // BSD
  const bsd = computeBSD(price);
  // ABSD (simple resale rates)
  let absdRate = 0;
  if (residency === 'sc') absdRate = propertyCount === 1 ? 0 : propertyCount === 2 ? 0.20 : 0.30;
  else if (residency === 'pr') absdRate = propertyCount === 1 ? 0.05 : 0.30;
  else if (residency === 'foreigner') absdRate = 0.60;
  const absd = price * absdRate;

  const optionFee = price * 0.01;
  const exerciseFee = price * 0.04;
  const downpayment = price * 0.25; // typical resale downpayment
  const completionPayment = price - optionFee - exerciseFee - downpayment;

  const otpDate = new Date(otpDateStr || Date.now());
  const addDays = (d, days) => { const x = new Date(d); x.setDate(x.getDate() + days); return x; };
  const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };
  const fd = d => d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });

  const events = [
    { date: otpDate, title: 'Option to Purchase (OTP)', note: 'Pay 1% option fee', cash: optionFee },
    { date: addDays(otpDate, 14), title: 'Exercise OTP / Sign S&P', note: 'Within 14 days', cash: exerciseFee },
    { date: addDays(otpDate, 21), title: 'Pay Stamp Duties', note: 'Within 14 days of exercising', cash: bsd + absd },
    { date: addDays(otpDate, 56), title: 'Downpayment Balance', note: 'Typically 8 weeks from OTP', cash: downpayment - exerciseFee },
    { date: addMonths(otpDate, completionMonths), title: 'Completion', note: 'Balance + legal fees', cash: completionPayment }
  ];

  let html = '';
  for (const e of events) {
    const cpfText = useCpf && e.title.includes('Downpayment') ? '<span style="color:var(--accent)">CPF may be used</span>' : '';
    html += `
      <div class="timeline-event">
        <div class="timeline-card">
          <div class="timeline-card-header">${fd(e.date)}</div>
          <div class="timeline-card-body">
            <h6 class="timeline-title">${e.title}</h6>
            <div class="timeline-breakdown">
              <div class="timeline-breakdown-row"><span>${e.note}</span><strong>${fmt(e.cash)} cash</strong></div>
              ${cpfText ? `<div class="timeline-breakdown-row">${cpfText}</div>` : ''}
            </div>
          </div>
        </div>
      </div>`;
  }

  document.getElementById('resale-timeline-list').innerHTML = html;
  document.getElementById('resale-sum-bsd').textContent = fmt(bsd);
  document.getElementById('resale-sum-absd').textContent = fmt(absd);
  document.getElementById('resale-sum-stamp').textContent = fmt(bsd + absd);
  document.getElementById('resale-result').style.display = 'block';
}

/* ---------- Rental Stamp Duty ---------- */
function calculateRSD() {
  const monthlyRent = +document.getElementById('rsd-monthly-rent').value || 0;
  const leaseMonths = +document.getElementById('rsd-lease-months').value || 24;
  const totalRent = leaseMonths <= 48 ? monthlyRent * leaseMonths : monthlyRent * 12 * 4;
  const duty = totalRent * 0.004;
  const finalDuty = Math.max(0, Math.ceil(duty)); // rounded up to nearest dollar

  document.getElementById('rsd-total-rent').textContent = fmt(totalRent);
  document.getElementById('rsd-duty').textContent = fmt(finalDuty);
  document.getElementById('rsd-result').style.display = 'block';
}

/* ---------- Term Loan ---------- */
function calculateTermLoan() {
  const loan = +document.getElementById('term-loan-amount').value || 0;
  const rate = +document.getElementById('term-loan-rate').value || 0;
  const tenure = +document.getElementById('term-loan-tenure').value || 0;
  const ioYears = +document.getElementById('term-loan-io').value || 0;

  const r = rate / 100 / 12;
  const n = tenure * 12;
  const ioMonths = ioYears * 12;

  let monthly = 0, total = 0;
  if (ioMonths > 0 && ioMonths < n) {
    const ioPayment = loan * r;
    const remaining = n - ioMonths;
    let amortPayment = 0;
    if (r === 0) amortPayment = loan / remaining;
    else amortPayment = loan * (r * Math.pow(1 + r, remaining)) / (Math.pow(1 + r, remaining) - 1);
    monthly = amortPayment; // show amortising payment after IO
    total = ioPayment * ioMonths + amortPayment * remaining;
  } else {
    if (r === 0) monthly = loan / n;
    else monthly = loan * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    total = monthly * n;
  }

  const interest = total - loan;
  document.getElementById('term-loan-monthly').textContent = fmt(monthly);
  document.getElementById('term-loan-interest').textContent = fmt(interest);
  document.getElementById('term-loan-total').textContent = fmt(total);
  document.getElementById('term-loan-result').style.display = 'block';
}

/* ---------- Decouple ---------- */
function calculateDecouple() {
  const value = +document.getElementById('decouple-value').value || 0;
  const sharePct = +document.getElementById('decouple-share').value || 50;
  const existingLoan = +document.getElementById('decouple-loan').value || 0;
  const holdingYears = +document.getElementById('decouple-holding').value || 0;
  const buyerProfile = document.getElementById('decouple-buyer').value;

  const transferValue = value * (sharePct / 100);
  const bsd = computeBSD(transferValue);

  let absdRate = 0;
  if (buyerProfile === 'sc1') absdRate = 0;
  else if (buyerProfile === 'sc2') absdRate = 0.20;
  else if (buyerProfile === 'sc3') absdRate = 0.30;
  else if (buyerProfile === 'pr1') absdRate = 0.05;
  else if (buyerProfile === 'pr2') absdRate = 0.30;
  else if (buyerProfile === 'foreigner') absdRate = 0.60;
  const absd = transferValue * absdRate;

  // Seller SSD if sold within 3 years on the share
  let ssdRate = 0;
  if (holdingYears <= 1) ssdRate = 0.12;
  else if (holdingYears <= 2) ssdRate = 0.08;
  else if (holdingYears <= 3) ssdRate = 0.04;
  const ssd = transferValue * ssdRate;

  const legalFees = 3500; // indicative
  const totalCost = bsd + absd + ssd + legalFees;
  const loanRefinanceCost = existingLoan * (sharePct / 100) * 0.015; // indicative 1.5% fees

  document.getElementById('decouple-transfer-value').textContent = fmt(transferValue);
  document.getElementById('decouple-bsd').textContent = fmt(bsd);
  document.getElementById('decouple-absd').textContent = fmt(absd);
  document.getElementById('decouple-ssd').textContent = fmt(ssd);
  document.getElementById('decouple-legal').textContent = fmt(legalFees);
  document.getElementById('decouple-total-cost').textContent = fmt(totalCost);
  document.getElementById('decouple-loan-cost').textContent = fmt(loanRefinanceCost);
  document.getElementById('decouple-result').style.display = 'block';
}

/* ---------- Affordability ---------- */
function calculateAffordability() {
  const fixedIncome = +document.getElementById('afford-income').value || 0;
  const variableIncome = +document.getElementById('afford-variable').value || 0;
  const otherLoans = +document.getElementById('afford-debts').value || 0;
  const age = +document.getElementById('afford-age').value || 35;
  const propType = document.getElementById('afford-property-type').value;
  const rate = +document.getElementById('afford-rate').value || 4.0;
  const dpPct = +document.getElementById('afford-dp').value || 25;

  const maxTenure = propType === 'hdb' ? Math.min(25, Math.max(0, 65 - age)) : Math.min(30, Math.max(0, 65 - age));
  const n = maxTenure * 12;
  const r = rate / 100 / 12;

  const totalIncome = fixedIncome + variableIncome * 0.70;
  const limit = propType === 'hdb' ? 0.30 : 0.55;
  const availableForLoan = Math.max(0, totalIncome * limit - otherLoans);

  let maxLoan = 0;
  if (r === 0) maxLoan = availableForLoan * n;
  else maxLoan = availableForLoan * (Math.pow(1 + r, n) - 1) / (r * Math.pow(1 + r, n));

  const maxPrice = maxLoan / (1 - dpPct / 100);
  const monthly = availableForLoan;

  document.getElementById('afford-max-tenure').textContent = maxTenure + ' years';
  document.getElementById('afford-max-loan').textContent = fmt(maxLoan);
  document.getElementById('afford-max-price').textContent = fmt(maxPrice);
  document.getElementById('afford-monthly').textContent = fmt(monthly);
  document.getElementById('afford-result').style.display = 'block';
}

/* ---------- Interest Savings / Refinance ---------- */
function calculateInterestSavings() {
  const loan = +document.getElementById('savings-loan').value || 0;
  const tenure = +document.getElementById('savings-tenure').value || 0;
  const currentRate = +document.getElementById('savings-current-rate').value || 0;
  const newRate = +document.getElementById('savings-new-rate').value || 0;
  const costs = +document.getElementById('savings-costs').value || 0;

  const n = tenure * 12;
  const r1 = currentRate / 100 / 12;
  const r2 = newRate / 100 / 12;

  const pmt = (r, n, loan) => {
    if (r === 0) return loan / n;
    return loan * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  };

  const currentMonthly = pmt(r1, n, loan);
  const newMonthly = pmt(r2, n, loan);
  const monthlySaving = currentMonthly - newMonthly;
  const totalSaving = monthlySaving * n - costs;
  const breakEvenMonths = monthlySaving > 0 ? costs / monthlySaving : 0;

  document.getElementById('savings-current-monthly').textContent = fmt(currentMonthly);
  document.getElementById('savings-new-monthly').textContent = fmt(newMonthly);
  document.getElementById('savings-monthly').textContent = fmt(monthlySaving);
  document.getElementById('savings-total').textContent = fmt(totalSaving);
  document.getElementById('savings-breakeven').textContent = breakEvenMonths > 0 ? breakEvenMonths.toFixed(1) + ' months' : 'N/A';
  document.getElementById('savings-result').style.display = 'block';
}

/* ---------- Property Tax ---------- */
function calculatePropertyTax() {
  const av = +document.getElementById('tax-av').value || 0;
  const type = document.getElementById('tax-type').value;
  let tax = 0;
  let rows = [];

  if (type === 'owner') {
    // Owner-occupied residential rates (2024)
    const tiers = [
      { limit: 8000, rate: 0 },
      { limit: 22000, rate: 0.04 },
      { limit: 10000, rate: 0.06 },
      { limit: 10000, rate: 0.09 },
      { limit: 15000, rate: 0.15 },
      { limit: 15000, rate: 0.20 },
      { limit: 15000, rate: 0.25 },
      { limit: Infinity, rate: 0.30 }
    ];
    ({ tax, rows } = tieredTax(av, tiers));
  } else if (type === 'nonowner') {
    // Non-owner-occupied residential rates
    const tiers = [
      { limit: 30000, rate: 0.12 },
      { limit: 15000, rate: 0.20 },
      { limit: 15000, rate: 0.28 },
      { limit: Infinity, rate: 0.36 }
    ];
    ({ tax, rows } = tieredTax(av, tiers));
  } else {
    tax = av * 0.10;
    rows = [{ amount: av, rate: 0.10, tax: tax }];
  }

  let html = '<thead><tr><th>Tier</th><th>Rate</th><th>Tax</th></tr></thead><tbody>';
  for (const row of rows) {
    html += `<tr><td>${fmt(row.amount)}</td><td>${(row.rate * 100).toFixed(0)}%</td><td>${fmt(row.tax)}</td></tr>`;
  }
  html += '</tbody>';
  document.getElementById('tax-table').innerHTML = html;
  document.getElementById('tax-annual').textContent = fmt(tax);
  document.getElementById('tax-result').style.display = 'block';
}

function tieredTax(value, tiers) {
  let remaining = value;
  let tax = 0;
  const rows = [];
  for (const tier of tiers) {
    if (remaining <= 0) break;
    const taxable = Math.min(remaining, tier.limit);
    const t = taxable * tier.rate;
    tax += t;
    remaining -= taxable;
    if (taxable > 0) rows.push({ amount: taxable, rate: tier.rate, tax: t });
  }
  return { tax, rows };
}

/* ---------- TDSR Stress Test ---------- */
function calculateTDSRStress() {
  const fixedIncome = +document.getElementById('tdsr-income').value || 0;
  const variableIncome = +document.getElementById('tdsr-variable').value || 0;
  const otherLoans = +document.getElementById('tdsr-debts').value || 0;
  const loan = +document.getElementById('tdsr-loan').value || 0;
  const tenure = +document.getElementById('tdsr-tenure').value || 0;
  const rate = +document.getElementById('tdsr-rate').value || 4.0;
  const propType = document.getElementById('tdsr-property-type').value;

  const totalIncome = fixedIncome + variableIncome * 0.70;
  const limit = propType === 'hdb' ? 0.30 : 0.55;
  const n = tenure * 12;
  const r = rate / 100 / 12;

  let monthly = 0;
  if (r === 0) monthly = loan / n;
  else monthly = loan * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);

  const ratio = totalIncome > 0 ? ((monthly + otherLoans) / totalIncome) * 100 : 0;
  const maxObligation = totalIncome * limit;
  const maxLoan = (maxObligation - otherLoans) * (Math.pow(1 + r, n) - 1) / (r * Math.pow(1 + r, n));
  const pass = (monthly + otherLoans) <= maxObligation;

  document.getElementById('tdsr-monthly').textContent = fmt(monthly);
  document.getElementById('tdsr-ratio').textContent = ratio.toFixed(2) + '%';
  document.getElementById('tdsr-limit').textContent = (limit * 100).toFixed(0) + '%';
  document.getElementById('tdsr-max-loan').textContent = fmt(maxLoan);
  document.getElementById('tdsr-pass').textContent = pass ? 'PASS' : 'FAIL';
  document.getElementById('tdsr-pass').className = 'calc-result-value accent large ' + (pass ? 'pass' : 'fail');
  document.getElementById('tdsr-result').style.display = 'block';
}

/* ---------- BSD helper shared with extra calculators ---------- */
function computeBSD(price) {
  const tiers = [
    { limit: 180000, rate: 0.01 },
    { limit: 180000, rate: 0.02 },
    { limit: 640000, rate: 0.03 },
    { limit: 500000, rate: 0.04 },
    { limit: 1500000, rate: 0.05 },
    { limit: Infinity, rate: 0.06 }
  ];
  let remaining = price;
  let total = 0;
  for (const tier of tiers) {
    if (remaining <= 0) break;
    const taxable = Math.min(remaining, tier.limit);
    total += taxable * tier.rate;
    remaining -= taxable;
  }
  return total;
}
