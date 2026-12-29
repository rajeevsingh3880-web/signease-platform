import { api } from './api.js';

const wState = {
    overview: null,
    viewAsAdmin: false,
    selectedOrgId: null,
    pageIdx: 0,
    notice: '',
    noticeErr: false,
    filterType: '', // '' | 'Recharge' | 'Usage' | 'Other'
    searchTerm: ''
};

function money(paise) {
    const val = Number(paise || 0) / 100;
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toPaise(rawStr) {
    const clean = String(rawStr || '').trim();
    if (!clean || !/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
    return Math.round(parseFloat(clean) * 100);
}

/**
 * Top Navbar Quick Balance Widget (INR Paise Prepaid Wallet)
 */
export async function refreshHeaderWallet(mountId = 'headerWalletMount') {
    const mount = document.getElementById(mountId);
    if (!mount || !api.getToken()) return;

    try {
        const ov = await api.getWalletOverview(wState.selectedOrgId);
        wState.overview = ov;
        const avail = Number(ov.availableBalancePaise || 0);
        const low = Boolean(ov.isLowBalance);

        mount.innerHTML = `
            <div class="dropdown">
                <button class="btn btn-pill btn-pill-outline btn-sm px-2 px-sm-3 d-flex align-items-center gap-2"
                        type="button" id="headerWalletDropdownBtn" data-bs-toggle="dropdown" aria-expanded="false"
                        title="Organisation Wallet Balance">
                    <i class="fa-solid fa-wallet text-primary"></i>
                    <span class="d-none d-md-inline small fw-semibold">${money(avail)}</span>
                    ${low ? `<span class="se-w-pulse-dot" title="Low balance"></span>` : ''}
                </button>
                <div class="dropdown-menu dropdown-menu-end shadow-lg border-0 p-3 se-w-header-menu" aria-labelledby="headerWalletDropdownBtn">
                    <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                        <div>
                            <div class="fw-bold small">${esc(ov.organizationName)}</div>
                            <div class="text-muted" style="font-size:0.72rem;">${esc(ov.orgCode)} · Shared across all branches</div>
                        </div>
                    </div>
                    <div class="d-flex justify-content-between small py-1">
                        <span class="text-muted">Available</span>
                        <span class="fw-bold text-primary">${money(avail)}</span>
                    </div>
                    <div class="d-flex justify-content-between small py-1">
                        <span class="text-muted">Posted balance</span>
                        <span class="fw-semibold">${money(ov.postedBalancePaise)}</span>
                    </div>
                    <div class="d-flex justify-content-between small py-1 mb-2 pb-2 border-bottom">
                        <span class="text-muted">Pending responses</span>
                        <span class="fw-semibold">${money(ov.pendingPaise)}</span>
                    </div>
                    <div class="d-flex justify-content-between small text-muted mb-2">
                        <span>Aadhaar: <strong>${money(ov.aadhaarTotalPaise)}</strong></span>
                        <span>Simple: <strong>${money(ov.simpleTotalPaise)}</strong></span>
                    </div>
                    <a href="#/wallet" class="btn btn-primary btn-sm w-100 fw-semibold rounded-pill">
                        Open Wallet <i class="fa-solid fa-arrow-right ms-1"></i>
                    </a>
                </div>
            </div>
        `;
    } catch (_) {
        // Silent fail if unauthenticated
    }
}

export async function renderWallet(container, showToast) {
    const user = api.getUser();
    if (!user) {
        window.location.hash = '#/login';
        return;
    }

    container.innerHTML = `<div class="container py-5 text-center"><div class="spinner-border text-primary"></div><div class="mt-2 small text-muted">Loading eSign Wallet...</div></div>`;

    try {
        const ov = await api.getWalletOverview(wState.selectedOrgId);
        wState.overview = ov;
        if (ov.isMasterAdmin && wState.selectedOrgId === null) {
            wState.selectedOrgId = ov.organizationId;
        }
        drawScreen(container, showToast);
    } catch (err) {
        container.innerHTML = `<div class="container py-4"><div class="alert alert-danger rounded-4">${esc(err.message)}</div></div>`;
    }
}

function setNotice(msg, isErr = false) {
    wState.notice = msg || '';
    wState.noticeErr = isErr;
}

function renderLedgerTable(rows, clickableReceipt = false) {
    if (!rows || !rows.length) {
        return `<p class="text-muted small mb-0 mt-2">No matching records</p>`;
    }
    return `
        <table class="se-esw-table">
            <thead>
                <tr>
                    <th>Reference</th>
                    <th>Activity</th>
                    <th>Details</th>
                    <th style="text-align:right">Amount</th>
                    <th>Balance</th>
                </tr>
            </thead>
            <tbody>
                ${rows.map(x => {
                    const pos = Number(x.amountPaise) > 0;
                    const amtStr = (pos ? '+' : '−') + money(Math.abs(x.amountPaise));
                    return `
                        <tr ${clickableReceipt ? `style="cursor:pointer;" data-receipt-ref="${esc(x.referenceId)}" title="Click for receipt / invoice details"` : ''}>
                            <td>
                                <strong>${esc(x.referenceId)}</strong>
                                <div class="text-muted" style="font-size:11px;">${esc((x.createdAtFormatted || '').replace(' IST', ''))}</div>
                            </td>
                            <td>
                                ${esc(x.activityName)}
                                ${x.corrected ? `<span class="badge bg-secondary ms-1" style="font-size:10px;">Corrected</span>` : ''}
                            </td>
                            <td>${esc(x.details)}</td>
                            <td style="text-align:right"><span class="${pos ? 'se-esw-green' : ''}">${amtStr}</span></td>
                            <td>${money(x.runningBalancePaise)}</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

function drawScreen(container, showToast) {
    const ov = wState.overview;
    if (!ov) return;

    const admin = Boolean(ov.canSwitchRole || ov.isMasterAdmin) && wState.viewAsAdmin;
    const tabs = admin
        ? ['Overview', 'Manual requests', 'Pricing & packages', 'Corrections', 'Statement', 'Audit log']
        : ['Overview', 'Recharge', 'Test signatures', 'Statement', 'Alerts'];
    if (wState.pageIdx >= tabs.length) wState.pageIdx = 0;

    const p = wState.pageIdx;
    const avail = Number(ov.availableBalancePaise || 0);
    const posted = Number(ov.postedBalancePaise || 0);
    const pending = Number(ov.pendingPaise || 0);
    const ledger = ov.ledger || [];
    const reqs = ov.manualRequests || [];
    const lots = ov.creditLots || [];
    const holds = ov.pendingHolds || [];
    const audits = ov.auditLogs || [];
    const pendingReqCount = reqs.filter(x => x.status === 'PENDING').length;

    const decBarPx = Math.min(96, Math.max(18, Math.round(((ov.currentMonthSpendPaise || 0) / 100) / 50)));
    const monthBars = [
        { lbl: 'Jul', h: 42, amt: 2100 },
        { lbl: 'Aug', h: 56, amt: 2800 },
        { lbl: 'Sep', h: 35, amt: 1750 },
        { lbl: 'Oct', h: 80, amt: 4000 },
        { lbl: 'Nov', h: 62, amt: 3100 },
        { lbl: 'Dec', h: Math.max(20, decBarPx), amt: Math.round((ov.currentMonthSpendPaise || 0) / 100) }
    ];

    let bodyHtml = `
        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <div>
                <small class="text-muted text-uppercase fw-semibold" style="font-size:13px;">
                    ${esc(ov.organizationName)} &nbsp;/&nbsp; ${esc(ov.orgCode)}
                </small>
                <h1 class="fw-bold mb-0" style="font-size:28px; letter-spacing:-0.8px;">${esc(tabs[p])}</h1>
            </div>
            <span class="se-esw-tag">Shared across all branches</span>
        </div>
    `;

    if (ov.isLowBalance) {
        bodyHtml += `<div class="alert alert-warning rounded-3 py-2 px-3 small mb-3"><strong>Low balance</strong> · Available funds are at or below your threshold (${money(ov.lowBalanceThresholdPaise)}). Recharge before the next signature.</div>`;
    }

    if (pendingReqCount > 0 && !admin && (ov.canSwitchRole || ov.isMasterAdmin)) {
        bodyHtml += `
            <div class="alert alert-info rounded-3 py-2 px-3 small mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span><strong>${pendingReqCount} payment claim(s) awaiting approval</strong> · Approve to credit wallet balance &amp; ledger.</span>
                <button class="se-esw-btn primary" data-open-admin-requests="1">Review &amp; Approve</button>
            </div>
        `;
    }

    // PAGE 0: OVERVIEW
    if (p === 0) {
        bodyHtml += `
            <div class="se-esw-grid">
                <article class="se-esw-card se-esw-hero m-0">
                    <small>Available balance</small>
                    <b class="se-esw-big">${money(avail)}</b>
                    <div class="d-flex flex-wrap gap-4">
                        <div>
                            <small>Posted balance</small>
                            <div class="fw-semibold">${money(posted)}</div>
                        </div>
                        <div>
                            <small>Pending responses</small>
                            <div class="fw-semibold">${money(pending)}</div>
                        </div>
                        <div>
                            <small>Next expiry (${esc(ov.nextExpiryDate)})</small>
                            <div class="fw-semibold">${money(ov.nextExpiryAmountPaise)}</div>
                        </div>
                    </div>
                    <div class="mt-2">
                        <button class="se-esw-hbtn" data-nav="1">${admin ? `Review requests (${pendingReqCount})` : '+ Recharge'}</button>
                        <button class="se-esw-hbtn" data-nav="2">${admin ? 'Manage rates' : 'Test signatures'}</button>
                    </div>
                </article>

                <article class="se-esw-card m-0">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <h2 class="fw-bold mb-0" style="font-size:18px;">Monthly spending</h2>
                        <small class="text-muted">IST · INR</small>
                    </div>
                    <div class="se-esw-bars">
                        ${monthBars.map(m => `<div title="₹${m.amt.toLocaleString('en-IN')}" style="height:${m.h}%"><small>${m.lbl}</small></div>`).join('')}
                    </div>
                    <small class="text-muted">Current month posted usage &nbsp; <strong>${money(ov.currentMonthSpendPaise)}</strong></small>
                </article>
            </div>

            <section class="se-esw-card d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                    <b>Signature rates · incl. ${ov.taxPercent}% tax</b>
                    <div class="small text-muted">Base: Aadhaar ${money(ov.aadhaarRatePaise)} &bull; Simple ${money(ov.simpleRatePaise)}</div>
                </div>
                <div class="d-flex flex-wrap gap-4">
                    <div>Aadhaar eSign &nbsp; <b class="text-primary">${money(ov.aadhaarTotalPaise)}</b></div>
                    <div>Simple signature &nbsp; <b class="text-primary">${money(ov.simpleTotalPaise)}</b></div>
                </div>
            </section>

            ${lots.length ? `
                <section class="se-esw-card">
                    <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <h2 class="fw-bold mb-0" style="font-size:18px;">Active credit expiry lots (Earliest used first)</h2>
                        ${admin ? `<button class="se-esw-btn" id="btnRunExpirySweep">Run expiry sweep</button>` : ''}
                    </div>
                    <table class="se-esw-table">
                        <thead><tr><th>Source</th><th>Type</th><th>Remaining</th><th>Protected (Pending)</th><th>Expires (IST)</th><th>Status</th></tr></thead>
                        <tbody>
                            ${lots.slice(0, 5).map(l => `
                                <tr>
                                    <td><strong>${esc(l.sourceTxRef)}</strong></td>
                                    <td>${esc(l.lotType)}</td>
                                    <td>${money(l.remainingPaise)}</td>
                                    <td>${money(l.reservedPaise)}</td>
                                    <td>${esc(l.expiresAtFormatted)}</td>
                                    <td>${l.expired ? `<span class="badge bg-secondary">Expired</span>` : `<span class="badge bg-success-subtle text-success">Active</span>`}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>
            ` : ''}

            <section class="se-esw-card">
                <div class="d-flex justify-content-between align-items-center mb-2">
                    <h2 class="fw-bold mb-0" style="font-size:18px;">Recent transactions</h2>
                    <button class="se-esw-btn" data-nav="${admin ? 4 : 3}">Full statement &rarr;</button>
                </div>
                ${renderLedgerTable(ledger.slice(0, 5), true)}
            </section>

            ${reqs.length ? `
                <section class="se-esw-card">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                        <h2 class="fw-bold mb-0" style="font-size:18px;">Submitted Razorpay.me / Bank Payments</h2>
                        ${!admin ? `<button class="se-esw-btn" data-nav="1">+ Record Payment</button>` : ''}
                    </div>
                    <table class="se-esw-table">
                        <thead><tr><th>Reference</th><th>Submitted</th><th>Amount</th><th>Status</th><th>Note</th></tr></thead>
                        <tbody>
                            ${reqs.slice(0, 5).map(r => `
                                <tr>
                                    <td><strong>${esc(r.paymentRef)}</strong></td>
                                    <td class="text-muted">${esc(r.createdAtFormatted)}</td>
                                    <td>${money(r.amountPaise)}</td>
                                    <td><span class="badge ${r.status === 'APPROVED' ? 'bg-success-subtle text-success' : r.status === 'REJECTED' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-dark'}">${esc(r.status)}</span></td>
                                    <td>${esc(r.decisionReason || r.proofNote || '—')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>
            ` : ''}
        `;
    }

    // PAGE 1: CLIENT RECHARGE OR MASTER MANUAL REQUESTS
    if (p === 1) {
        bodyHtml += `
            <section class="se-esw-card se-esw-form">
                <h2 class="fw-bold mb-2">${admin ? 'Record a fallback payment' : 'Add funds'}</h2>
                ${!admin ? `
                    <div class="d-flex flex-wrap gap-2 mb-2">
                        <button class="se-esw-btn" data-quick-amt="1.00">₹1.00 Test</button>
                        <button class="se-esw-btn" data-quick-amt="100.00">₹100.00</button>
                        <button class="se-esw-btn" data-quick-amt="500.00">₹500.00</button>
                        <button class="se-esw-btn" id="btnQuickPack">${money(ov.packageAmountPaise)} + ${money(ov.packageBonusPaise)} bonus</button>
                    </div>
                ` : ''}
                <label class="d-block small text-muted mt-3">Amount in ₹ · any positive INR amount (max 2 decimals)</label>
                <input class="form-control mt-1 mb-2" id="wAmtInput" type="number" step="0.01" min="0.01" value="${(ov.packageAmountPaise / 100).toFixed(2)}">

                ${!admin ? `
                    <p class="small text-muted mb-3">Package bonus applies only to a matching Razorpay payment. New credits expire in ${ov.creditValidityDays} days.</p>

                    <div class="p-3 rounded-3 border mb-3" style="background: var(--bg-subtle);">
                        <div class="fw-bold small mb-1"><i class="fa-solid fa-building-columns text-primary me-1"></i> Pay Directly to Aadvik Techie Views Private Limited</div>
                        <p class="small text-muted mb-2">
                            <strong>Step 1:</strong> Pay your chosen amount (e.g. ₹1) on Razorpay.me.<br>
                            <strong>Step 2:</strong> External Razorpay.me links do not notify this site automatically — enter your Razorpay Payment ID (<code>pay_...</code>) or UPI UTR below and click submit so it appears in your payment history and credits your wallet.
                        </p>
                        <div class="d-flex flex-wrap gap-2">
                            <a href="${esc(ov.razorpayPaymentLink || 'https://razorpay.me/@aadviktechieviewsprivatelimit')}" target="_blank" rel="noopener"
                               class="se-esw-btn primary text-decoration-none d-inline-flex align-items-center" id="btnOpenRazorpayLink">
                                <i class="fa-solid fa-arrow-up-right-from-square me-2"></i>Pay on Razorpay.me (@aadviktechieviewsprivatelimit)
                            </a>
                        </div>
                    </div>

                    ${ov.razorpayConfigured ? `
                        <button class="se-esw-btn primary mb-3" id="btnPayRazorpay">
                            <i class="fa-solid fa-bolt me-1"></i>Instant Razorpay Checkout
                        </button>
                    ` : `
                        <details class="mb-3">
                            <summary class="small text-muted fw-semibold" style="cursor:pointer;">Test Simulation Controls (until Razorpay API Keys are added)</summary>
                            <div class="mt-2">
                                <label class="d-block small text-muted">Simulated Razorpay outcome</label>
                                <select class="form-select mt-1 mb-2" id="wRzpOutcome">
                                    <option value="Captured">Captured</option>
                                    <option value="Failed">Failed</option>
                                    <option value="Cancelled">Cancelled</option>
                                    <option value="Pending">Pending</option>
                                </select>
                                <button class="se-esw-btn" id="btnPayRazorpay">Simulate Razorpay Checkout</button>
                            </div>
                        </details>
                    `}
                    <hr>
                ` : ''}

                <h3 class="fw-bold mt-2" style="font-size:16px;">${admin ? 'Manual payment entry' : 'Step 2: Record / Verify Your Razorpay.me Payment'}</h3>
                <label class="d-block small text-muted mt-2">Payment reference (Razorpay Payment ID e.g. pay_... or UPI UTR)</label>
                <input class="form-control mt-1 mb-2" id="wManualRef" type="text" placeholder="e.g. pay_P9xK2L8v1M or UTR9823411">
                <label class="d-block small text-muted mt-2">${admin ? 'Mandatory reason / proof note' : 'Proof / payer note (optional)'}</label>
                <input class="form-control mt-1 mb-3" id="wManualProof" type="text" placeholder="Paid via razorpay.me/@aadviktechieviewsprivatelimit">
                <button class="se-esw-btn primary" id="btnSubmitManual">${(!admin && ov.razorpayConfigured) ? 'Verify Payment ID &amp; Credit Wallet' : 'Record Payment &amp; Submit'}</button>
            </section>

            <section class="se-esw-card">
                <h2 class="fw-bold mb-2">Manual requests</h2>
                <table class="se-esw-table">
                    <thead><tr><th>Payment reference</th><th>Submitted by</th><th>Amount</th><th>Status</th><th>Decision</th></tr></thead>
                    <tbody>
                        ${reqs.length ? reqs.map(x => `
                            <tr>
                                <td><strong>${esc(x.paymentRef)}</strong><div class="text-muted" style="font-size:11px;">${esc(x.proofNote)}</div></td>
                                <td>${esc(x.submittedByEmail)}</td>
                                <td>${money(x.amountPaise)}</td>
                                <td><span class="badge ${x.status === 'APPROVED' ? 'bg-success-subtle text-success' : x.status === 'REJECTED' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-dark'}">${esc(x.status)}</span></td>
                                <td>
                                    ${admin && x.status === 'PENDING' ? `
                                        <button class="se-esw-btn me-1" data-decide="approve" data-req-id="${esc(x.id)}">Approve</button>
                                        <button class="se-esw-btn" data-decide="reject" data-req-id="${esc(x.id)}">Reject</button>
                                    ` : esc(x.decisionReason || '—')}
                                </td>
                            </tr>
                        `).join('') : `<tr><td colspan="5" class="text-muted text-center">No manual payment requests yet.</td></tr>`}
                    </tbody>
                </table>
            </section>
        `;
    }

    // PAGE 2: CLIENT TEST SIGNATURES OR MASTER PRICING
    if (p === 2 && !admin) {
        bodyHtml += `
            <section class="se-esw-card se-esw-form">
                <h2 class="fw-bold mb-1">Simulate a signature request</h2>
                <p class="small text-muted mb-3">Available: <strong>${money(avail)}</strong> &bull; Reserved pending: <strong>${money(pending)}</strong></p>

                <label class="d-block small text-muted">Signature type (incl. ${ov.taxPercent}% tax)</label>
                <select class="form-select mt-1 mb-3" id="wSimMethod">
                    <option value="AADHAAR">Aadhaar eSign · ${money(ov.aadhaarTotalPaise)}</option>
                    <option value="SIMPLE">Simple signature · ${money(ov.simpleTotalPaise)}</option>
                    <option value="BOTH">Both · ${money(ov.aadhaarTotalPaise + ov.simpleTotalPaise)}</option>
                </select>

                <label class="d-block small text-muted">API result</label>
                <select class="form-select mt-1 mb-2" id="wSimResult">
                    <option value="200">200 · Success</option>
                    <option value="422">422 · Invalid data</option>
                    <option value="500">500 · Server error</option>
                    <option value="TIMEOUT">Timeout · No response</option>
                    <option value="LOCAL_FAIL">Local validation failed</option>
                </select>
                <p class="small text-muted mb-3">Every returned response is charged once. A timeout reserves funds as Pending until resolved.</p>
                <button class="se-esw-btn primary" id="btnRunSim">Run simulation</button>

                ${holds.length ? `
                    <div class="mt-4 pt-3 border-top">
                        <h3 class="fw-bold mb-2" style="font-size:15px;">Pending reservations (${holds.length})</h3>
                        ${holds.map(h => `
                            <div class="border rounded-3 p-3 mb-2 d-flex justify-content-between align-items-center flex-wrap gap-2">
                                <div>
                                    <strong>${esc(h.label)}</strong> · ${money(h.totalPaise)} pending
                                    <div class="small text-muted">${esc(h.createdAtFormatted)}</div>
                                </div>
                                <div>
                                    <button class="se-esw-btn me-1" data-hold-resolve="true" data-hold-id="${esc(h.id)}">Late response</button>
                                    <button class="se-esw-btn" data-hold-resolve="false" data-hold-id="${esc(h.id)}">Confirmed no response</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
            </section>
        `;
    }

    if (p === 2 && admin) {
        bodyHtml += `
            <section class="se-esw-card se-esw-form">
                <h2 class="fw-bold mb-3">Organisation pricing &amp; packages</h2>
                <label class="d-block small text-muted">Aadhaar eSign · ₹ before tax</label>
                <input class="form-control mt-1 mb-2" id="pAaRate" type="number" step="0.01" value="${(ov.aadhaarRatePaise / 100).toFixed(2)}">

                <label class="d-block small text-muted">Simple signature · ₹ before tax</label>
                <input class="form-control mt-1 mb-2" id="pSsRate" type="number" step="0.01" value="${(ov.simpleRatePaise / 100).toFixed(2)}">

                <label class="d-block small text-muted">Tax % ${ov.hasTaxAuthority ? '(Super/Master Admin editable)' : '(Read-only: requires Super Admin Tax Authority)'}</label>
                <input class="form-control mt-1 mb-3" id="pTax" type="number" step="1" value="${ov.taxPercent}" ${ov.hasTaxAuthority ? '' : 'readonly'}>

                <hr>
                <label class="d-block small text-muted">Package amount · ₹</label>
                <input class="form-control mt-1 mb-2" id="pPackAmt" type="number" step="0.01" value="${(ov.packageAmountPaise / 100).toFixed(2)}">

                <label class="d-block small text-muted">Package bonus · ₹</label>
                <input class="form-control mt-1 mb-2" id="pBonus" type="number" step="0.01" value="${(ov.packageBonusPaise / 100).toFixed(2)}">

                <label class="d-block small text-muted">New credit validity · days</label>
                <input class="form-control mt-1 mb-2" id="pDays" type="number" step="1" value="${ov.creditValidityDays}">

                <label class="d-block small text-muted">Mandatory reason</label>
                <input class="form-control mt-1 mb-3" id="pReason" type="text" placeholder="e.g. Annual commercial renewal">

                <button class="se-esw-btn primary" id="btnSavePricing">Save changes</button>
            </section>
        `;
    }

    // PAGE 3 (ADMIN): CORRECTIONS
    if (p === 3 && admin) {
        const eligibleOrig = ledger.filter(x => !x.corrected && x.entryType !== 'Correction');
        bodyHtml += `
            <section class="se-esw-card se-esw-form">
                <h2 class="fw-bold mb-3">Correct an entry / Issue credit</h2>
                <label class="d-block small text-muted">Original transaction (for reversal or service refund)</label>
                <select class="form-select mt-1 mb-2" id="cOrigRef">
                    ${eligibleOrig.length ? eligibleOrig.map(x => `<option value="${esc(x.referenceId)}">${esc(x.referenceId)} · ${esc(x.activityName)} · ${money(Math.abs(x.amountPaise))}</option>`).join('')
                        : `<option value="">No eligible un-corrected entries</option>`}
                </select>

                <label class="d-block small text-muted">Action</label>
                <select class="form-select mt-1 mb-2" id="cAction">
                    <option value="0">Reverse full entry</option>
                    <option value="1">Refund full service charge (Usage only)</option>
                    <option value="2">Promotional credit</option>
                    <option value="3">Cashback</option>
                </select>

                <label class="d-block small text-muted">Amount for promotion or cashback · ₹</label>
                <input class="form-control mt-1 mb-2" id="cExtra" type="number" step="0.01" placeholder="e.g. 250.00">

                <label class="d-block small text-muted">Mandatory reason</label>
                <input class="form-control mt-1 mb-3" id="cReason" type="text" placeholder="Ticket ID or reconciliation note">

                <button class="se-esw-btn primary" id="btnPostCorrection">Post adjustment</button>
            </section>
        `;
    }

    // STATEMENT PAGE: CLIENT (3) OR ADMIN (4)
    if (p === (admin ? 4 : 3)) {
        const q = (wState.searchTerm || '').trim().toLowerCase();
        const filteredRows = ledger.filter(x => {
            if (wState.filterType === 'Other') {
                if (x.entryType === 'Recharge' || x.entryType === 'Usage') return false;
            } else if (wState.filterType && x.entryType !== wState.filterType) {
                return false;
            }
            if (q && !(String(x.referenceId).toLowerCase().includes(q)
                    || String(x.activityName).toLowerCase().includes(q)
                    || String(x.details).toLowerCase().includes(q))) return false;
            return true;
        });
        bodyHtml += `
            <section class="se-esw-card">
                <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                    <h2 class="fw-bold mb-0">Wallet statement</h2>
                    <div class="d-flex gap-2 no-print">
                        <button class="se-esw-btn" id="btnPrintStmt">Print / PDF</button>
                        <button class="se-esw-btn" id="btnExportCsv">Export CSV</button>
                    </div>
                </div>
                <p class="small text-muted mb-3">
                    Closing <strong>${money(posted)}</strong> &nbsp;&bull;&nbsp; Pending holds <strong>${money(pending)}</strong> &nbsp;&bull;&nbsp;
                    Ledger integrity: <span class="badge ${ov.reconciled ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}">${ov.reconciled ? 'Balanced ✓' : 'Mismatch'}</span>
                </p>
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 no-print">
                    <div class="d-flex flex-wrap gap-1">
                        ${['', 'Recharge', 'Usage', 'Other'].map(t => `
                            <button class="se-esw-btn ${wState.filterType === t ? 'active' : ''}" data-stmt-filter="${esc(t)}">${t || 'All'}</button>
                        `).join('')}
                    </div>
                    <input class="form-control form-control-sm" style="max-width:240px;" id="stmtSearchInput" placeholder="Search Ref, activity..." value="${esc(wState.searchTerm)}">
                </div>
                ${renderLedgerTable(filteredRows, true)}
                <div class="small text-muted mt-2 no-print">Tip: Click any transaction row to view its GST / receipt breakdown.</div>
            </section>

            ${reqs.length ? `
                <section class="se-esw-card">
                    <h2 class="fw-bold mb-2">Submitted Razorpay.me / Manual Payment Claims</h2>
                    <table class="se-esw-table">
                        <thead><tr><th>Payment reference</th><th>Submitted by</th><th>Amount</th><th>Status</th><th>Decision / Note</th></tr></thead>
                        <tbody>
                            ${reqs.map(x => `
                                <tr>
                                    <td><strong>${esc(x.paymentRef)}</strong><div class="text-muted" style="font-size:11px;">${esc(x.createdAtFormatted)}</div></td>
                                    <td>${esc(x.submittedByEmail)}</td>
                                    <td>${money(x.amountPaise)}</td>
                                    <td><span class="badge ${x.status === 'APPROVED' ? 'bg-success-subtle text-success' : x.status === 'REJECTED' ? 'bg-danger-subtle text-danger' : 'bg-warning-subtle text-dark'}">${esc(x.status)}</span></td>
                                    <td>${esc(x.decisionReason || x.proofNote || '—')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </section>
            ` : ''}
        `;
    }

    // ALERTS PAGE (CLIENT 4)
    if (!admin && p === 4) {
        bodyHtml += `
            <section class="se-esw-card se-esw-form">
                <h2 class="fw-bold mb-2">Low-balance alerts</h2>
                <label class="d-block small text-muted">Low balance threshold · ₹</label>
                <input class="form-control mt-1 mb-2" id="wLimitInput" type="number" step="0.01" value="${(ov.lowBalanceThresholdPaise / 100).toFixed(2)}">
                <p class="small text-muted mb-3">Channels: <strong>Dashboard &bull; WhatsApp &bull; Email &bull; SMS</strong>. Alerts trigger once when crossing below threshold until recovery.</p>
                <button class="se-esw-btn primary" id="btnSaveThreshold">Save threshold</button>
            </section>
        `;
    }

    // AUDIT LOG PAGE (ADMIN 5)
    if (admin && p === 5) {
        bodyHtml += `
            <section class="se-esw-card">
                <h2 class="fw-bold mb-3">Master Admin activity &middot; newest first</h2>
                <table class="se-esw-table">
                    <thead><tr><th>Time (IST)</th><th>Actor</th><th>Action</th><th>Before &rarr; After</th><th>Reason</th></tr></thead>
                    <tbody>
                        ${audits.length ? audits.map(a => `
                            <tr>
                                <td class="text-muted">${esc(a.createdAtFormatted)}</td>
                                <td>${esc(a.actorEmail)}</td>
                                <td><strong>${esc(a.action)}</strong></td>
                                <td>${esc(a.beforeState)} &rarr; ${esc(a.afterState)}</td>
                                <td>${esc(a.reason)}</td>
                            </tr>
                        `).join('') : `<tr><td colspan="5" class="text-muted text-center">No Master Admin actions recorded yet.</td></tr>`}
                    </tbody>
                </table>
            </section>
        `;
    }

    container.innerHTML = `
        <div class="se-esw-shell">
            <div class="se-esw-topbar">
                <div class="se-esw-brand">
                    <span class="se-esw-badge-i">&#x223F;</span>eSign &nbsp;/&nbsp; Wallet
                </div>
                <div class="d-flex align-items-center flex-wrap gap-2">
                    ${(ov.canSwitchRole || ov.isMasterAdmin) ? `
                        <select class="form-select form-select-sm w-auto fw-semibold" aria-label="View as" id="wRoleSelect">
                            <option value="0" ${!wState.viewAsAdmin ? 'selected' : ''}>Client Admin</option>
                            <option value="1" ${wState.viewAsAdmin ? 'selected' : ''}>Master Admin</option>
                        </select>
                    ` : ''}
                    ${(ov.isMasterAdmin && ov.organizations && ov.organizations.length) ? `
                        <select class="form-select form-select-sm w-auto" aria-label="Organisation" id="wOrgSelect">
                            ${ov.organizations.map(o => `<option value="${esc(o.id)}" ${o.id === ov.organizationId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
                        </select>
                    ` : ''}
                </div>
            </div>

            <nav class="se-esw-subnav">
                ${tabs.map((name, i) => `<button class="se-esw-tabbtn ${p === i ? 'active' : ''}" data-tab="${i}">${esc(name)}</button>`).join('')}
            </nav>

            <main class="se-esw-main">
                ${wState.notice ? `<div class="se-esw-notice ${wState.noticeErr ? 'err' : ''}" role="status">${esc(wState.notice)}</div>` : ''}
                ${bodyHtml}
            </main>
        </div>
    `;

    bindEvents(container, showToast);
}

function bindEvents(container, showToast) {
    const ov = wState.overview;
    const refresh = async (fn, successFallback = '') => {
        try {
            const res = await fn();
            if (res && res.overview) wState.overview = res.overview;
            else wState.overview = await api.getWalletOverview(wState.selectedOrgId);
            setNotice((res && res.message) || successFallback, res && res.success === false);
            drawScreen(container, showToast);
            refreshHeaderWallet();
        } catch (err) {
            setNotice(err.message, true);
            drawScreen(container, showToast);
            if (showToast) showToast(err.message, 'danger');
        }
    };

    container.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            wState.pageIdx = Number(btn.getAttribute('data-tab'));
            setNotice('');
            drawScreen(container, showToast);
        });
    });

    container.querySelectorAll('[data-nav]').forEach(btn => {
        btn.addEventListener('click', () => {
            wState.pageIdx = Number(btn.getAttribute('data-nav'));
            setNotice('');
            drawScreen(container, showToast);
        });
    });

    const roleSel = container.querySelector('#wRoleSelect');
    if (roleSel) {
        roleSel.addEventListener('change', () => {
            const switchingToAdmin = roleSel.value === '1';
            wState.viewAsAdmin = switchingToAdmin;
            wState.pageIdx = 0;
            const roleTitle = switchingToAdmin ? 'Master Admin' : 'Client Admin';
            const popMsg = switchingToAdmin
                ? 'Switched to Master Admin view: Manual requests, Pricing & packages, Corrections, Statement, and Audit log are now active.'
                : 'Switched to Client Admin view: Overview, Recharge, Test signatures, Statement, and Alerts are now active.';
            setNotice(popMsg, false);
            drawScreen(container, showToast);
            showRoleSwitchPopup(roleTitle, popMsg, switchingToAdmin);
            if (showToast) showToast(popMsg, 'info');
        });
    }

    const orgSel = container.querySelector('#wOrgSelect');
    if (orgSel) {
        orgSel.addEventListener('change', async () => {
            wState.selectedOrgId = orgSel.value;
            wState.pageIdx = 0;
            setNotice('');
            await refresh(() => api.getWalletOverview(wState.selectedOrgId));
        });
    }

    const expiryBtn = container.querySelector('#btnRunExpirySweep');
    if (expiryBtn) {
        expiryBtn.addEventListener('click', () => refresh(() => api.runWalletExpirySweep(wState.selectedOrgId)));
    }

    const quickPackBtn = container.querySelector('#btnQuickPack');
    if (quickPackBtn) {
        quickPackBtn.addEventListener('click', () => {
            const inp = container.querySelector('#wAmtInput');
            if (inp) inp.value = (ov.packageAmountPaise / 100).toFixed(2);
        });
    }

    container.querySelectorAll('[data-quick-amt]').forEach(btn => {
        btn.addEventListener('click', () => {
            const inp = container.querySelector('#wAmtInput');
            if (inp) inp.value = btn.getAttribute('data-quick-amt');
        });
    });

    container.querySelectorAll('[data-open-admin-requests]').forEach(btn => {
        btn.addEventListener('click', () => {
            wState.viewAsAdmin = true;
            wState.pageIdx = 1;
            setNotice('Switched to Master Admin · Manual requests');
            drawScreen(container, showToast);
        });
    });

    const payBtn = container.querySelector('#btnPayRazorpay');
    if (payBtn) {
        payBtn.addEventListener('click', async () => {
            const paise = toPaise(container.querySelector('#wAmtInput').value);
            if (!Number.isSafeInteger(paise) || paise <= 0) {
                setNotice('Enter a positive INR amount (max 2 decimals).', true);
                return drawScreen(container, showToast);
            }

            if (ov.razorpayConfigured && typeof window.Razorpay === 'function') {
                try {
                    const order = await api.createRazorpayOrder({ orgId: wState.selectedOrgId, amountPaise: paise });
                    const rzp = new window.Razorpay({
                        key: order.keyId,
                        amount: order.amountPaise,
                        currency: order.currency || 'INR',
                        name: 'Aadvik Techie Views Pvt. Ltd.',
                        description: `${ov.organizationName} (${ov.orgCode}) eSign Wallet`,
                        order_id: order.orderId,
                        prefill: { email: ov.actorEmail },
                        theme: { color: '#0d6efd' },
                        handler: async (resp) => {
                            await refresh(() => api.verifyRazorpayPayment({
                                orgId: wState.selectedOrgId,
                                amountPaise: order.amountPaise,
                                razorpay_order_id: resp.razorpay_order_id,
                                razorpay_payment_id: resp.razorpay_payment_id,
                                razorpay_signature: resp.razorpay_signature
                            }));
                            wState.pageIdx = 0;
                            drawScreen(container, showToast);
                        },
                        modal: {
                            ondismiss: () => {
                                setNotice('Razorpay checkout cancelled · No credit posted.', true);
                                drawScreen(container, showToast);
                            }
                        }
                    });
                    rzp.on('payment.failed', (resp) => {
                        setNotice('Payment failed: ' + (resp.error?.description || 'Transaction rejected') + ' · No credit posted.', true);
                        drawScreen(container, showToast);
                    });
                    rzp.open();
                } catch (err) {
                    setNotice(err.message, true);
                    drawScreen(container, showToast);
                }
            } else {
                const outcome = container.querySelector('#wRzpOutcome')?.value || 'Captured';
                const orderRef = 'ORD-' + Date.now().toString().slice(-6);
                refresh(() => api.razorpayRecharge({ orgId: wState.selectedOrgId, amountPaise: paise, outcome, orderRef }));
                if (outcome === 'Captured') wState.pageIdx = 0;
            }
        });
    }

    const manBtn = container.querySelector('#btnSubmitManual');
    if (manBtn) {
        manBtn.addEventListener('click', () => {
            const paise = toPaise(container.querySelector('#wAmtInput').value);
            const paymentRef = container.querySelector('#wManualRef').value.trim();
            const proofNote = container.querySelector('#wManualProof').value.trim();
            if (!Number.isSafeInteger(paise) || paise <= 0 || !paymentRef) {
                setNotice('Enter a positive amount and a unique payment reference.', true);
                return drawScreen(container, showToast);
            }
            refresh(() => api.submitManualWalletRequest({ orgId: wState.selectedOrgId, paymentRef, amountPaise: paise, proofNote }));
        });
    }

    container.querySelectorAll('[data-decide]').forEach(btn => {
        btn.addEventListener('click', () => {
            const approve = btn.getAttribute('data-decide') === 'approve';
            const id = btn.getAttribute('data-req-id');
            const reason = window.prompt(`Enter mandatory reason to ${approve ? 'approve' : 'reject'} this request:`);
            if (!reason || !reason.trim()) {
                setNotice('Decision requires a mandatory reason.', true);
                return drawScreen(container, showToast);
            }
            refresh(() => api.decideManualWalletRequest(id, { orgId: wState.selectedOrgId, approve, reason: reason.trim() }));
        });
    });

    const simBtn = container.querySelector('#btnRunSim');
    if (simBtn) {
        simBtn.addEventListener('click', () => {
            const method = container.querySelector('#wSimMethod').value;
            const result = container.querySelector('#wSimResult').value;
            refresh(() => api.simulateWalletSign({
                orgId: wState.selectedOrgId,
                method,
                result,
                documentRef: 'SIM-' + Date.now().toString().slice(-4),
                signerRef: ov.actorEmail
            }));
        });
    }

    container.querySelectorAll('[data-hold-resolve]').forEach(btn => {
        btn.addEventListener('click', () => {
            const lateResponse = btn.getAttribute('data-hold-resolve') === 'true';
            const id = btn.getAttribute('data-hold-id');
            refresh(() => api.resolveWalletHold(id, { orgId: wState.selectedOrgId, lateResponse }));
        });
    });

    const savePriceBtn = container.querySelector('#btnSavePricing');
    if (savePriceBtn) {
        savePriceBtn.addEventListener('click', () => {
            const aa = toPaise(container.querySelector('#pAaRate').value);
            const ss = toPaise(container.querySelector('#pSsRate').value);
            const taxPercent = parseInt(container.querySelector('#pTax').value, 10);
            const pack = toPaise(container.querySelector('#pPackAmt').value);
            const bonus = toPaise(container.querySelector('#pBonus').value);
            const days = parseInt(container.querySelector('#pDays').value, 10);
            const reason = container.querySelector('#pReason').value.trim();
            if (!reason || isNaN(aa) || isNaN(ss) || isNaN(pack) || isNaN(bonus) || isNaN(days) || aa <= 0 || ss <= 0 || pack <= 0 || days <= 0) {
                setNotice('Check rates, package amounts, validity days, and mandatory reason.', true);
                return drawScreen(container, showToast);
            }
            refresh(() => api.saveWalletPricing({
                orgId: wState.selectedOrgId,
                aadhaarRatePaise: aa,
                simpleRatePaise: ss,
                taxPercent,
                packageAmountPaise: pack,
                packageBonusPaise: bonus,
                creditValidityDays: days,
                reason
            }));
            wState.pageIdx = 0;
        });
    }

    const corrBtn = container.querySelector('#btnPostCorrection');
    if (corrBtn) {
        corrBtn.addEventListener('click', () => {
            const originalRef = container.querySelector('#cOrigRef').value;
            const actionCode = parseInt(container.querySelector('#cAction').value, 10);
            const extraRaw = container.querySelector('#cExtra').value.trim();
            const extraPaise = actionCode >= 2 ? toPaise(extraRaw) : 0;
            const reason = container.querySelector('#cReason').value.trim();
            if (!reason || (actionCode >= 2 && (isNaN(extraPaise) || extraPaise <= 0))) {
                setNotice('Enter a mandatory reason (and positive INR amount for promo/cashback).', true);
                return drawScreen(container, showToast);
            }
            refresh(() => api.postWalletCorrection({
                orgId: wState.selectedOrgId,
                originalRef,
                actionCode,
                extraPaise,
                reason
            }));
            wState.pageIdx = 4;
        });
    }

    const thBtn = container.querySelector('#btnSaveThreshold');
    if (thBtn) {
        thBtn.addEventListener('click', () => {
            const paise = toPaise(container.querySelector('#wLimitInput').value);
            if (isNaN(paise) || paise <= 0) {
                setNotice('Enter a positive threshold amount.', true);
                return drawScreen(container, showToast);
            }
            refresh(() => api.updateWalletThreshold({ orgId: wState.selectedOrgId, thresholdPaise: paise }));
            wState.pageIdx = 0;
        });
    }

    container.querySelectorAll('[data-stmt-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
            wState.filterType = btn.getAttribute('data-stmt-filter');
            drawScreen(container, showToast);
        });
    });

    const stmtSearch = container.querySelector('#stmtSearchInput');
    if (stmtSearch) {
        stmtSearch.addEventListener('input', () => {
            wState.searchTerm = stmtSearch.value;
            drawScreen(container, showToast);
            const refocused = container.querySelector('#stmtSearchInput');
            if (refocused) {
                refocused.focus();
                refocused.setSelectionRange(refocused.value.length, refocused.value.length);
            }
        });
    }

    const printBtn = container.querySelector('#btnPrintStmt');
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    const csvBtn = container.querySelector('#btnExportCsv');
    if (csvBtn) {
        csvBtn.addEventListener('click', () => {
            const q = (wState.searchTerm || '').trim().toLowerCase();
            const rows = (ov.ledger || []).filter(x => {
                if (wState.filterType === 'Other') {
                    if (x.entryType === 'Recharge' || x.entryType === 'Usage') return false;
                } else if (wState.filterType && x.entryType !== wState.filterType) {
                    return false;
                }
                if (q && !(String(x.referenceId).toLowerCase().includes(q)
                        || String(x.activityName).toLowerCase().includes(q)
                        || String(x.details).toLowerCase().includes(q))) return false;
                return true;
            });
            const lines = [
                'Reference,Date IST,Type,Activity,Details,Base INR,Tax INR,Amount INR,Balance INR',
                ...rows.map(r => [
                    r.referenceId,
                    `"${r.createdAtFormatted}"`,
                    r.entryType,
                    `"${r.activityName}"`,
                    `"${String(r.details).replace(/"/g, '""')}"`,
                    (Number(r.basePaise || 0) / 100).toFixed(2),
                    (Number(r.taxPaise || 0) / 100).toFixed(2),
                    (Number(r.amountPaise || 0) / 100).toFixed(2),
                    (Number(r.runningBalancePaise || 0) / 100).toFixed(2)
                ].join(','))
            ].join('\n');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([lines], { type: 'text/csv;charset=utf-8;' }));
            a.download = `esign-wallet-statement-${ov.orgCode}.csv`;
            a.click();
        });
    }

    // GST Invoice / Receipt popup on clicking a ledger row
    container.querySelectorAll('[data-receipt-ref]').forEach(row => {
        row.addEventListener('click', () => {
            const ref = row.getAttribute('data-receipt-ref');
            const tx = (ov.ledger || []).find(e => e.referenceId === ref);
            if (!tx) return;
            openReceiptModal(tx, ov);
        });
    });
}

function openReceiptModal(tx, ov) {
    let el = document.getElementById('seEswReceiptModal');
    if (el) el.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = `
        <div class="modal fade" id="seEswReceiptModal" tabindex="-1">
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-header border-bottom">
                        <h6 class="modal-title fw-bold mb-0">Receipt / Tax Details &mdash; ${esc(tx.referenceId)}</h6>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body small">
                        <div class="d-flex justify-content-between py-1"><span>Organisation</span><strong>${esc(ov.organizationName)} (${esc(ov.orgCode)})</strong></div>
                        <div class="d-flex justify-content-between py-1"><span>Date &amp; Time</span><span>${esc(tx.createdAtFormatted)}</span></div>
                        <div class="d-flex justify-content-between py-1"><span>Entry Type</span><span>${esc(tx.entryType)}</span></div>
                        <div class="d-flex justify-content-between py-1"><span>Activity</span><strong>${esc(tx.activityName)}</strong></div>
                        <div class="d-flex justify-content-between py-1"><span>Details</span><span>${esc(tx.details)}</span></div>
                        ${Number(tx.basePaise) > 0 ? `
                            <hr class="my-2">
                            <div class="d-flex justify-content-between py-1"><span>Taxable Base</span><span>${money(tx.basePaise)}</span></div>
                            <div class="d-flex justify-content-between py-1"><span>Tax (${tx.taxPercent}%)</span><span>${money(tx.taxPaise)}</span></div>
                        ` : ''}
                        <hr class="my-2">
                        <div class="d-flex justify-content-between py-1 fs-6"><span>Net Amount</span><strong>${money(tx.amountPaise)}</strong></div>
                        <div class="d-flex justify-content-between py-1"><span>Running Posted Balance</span><strong>${money(tx.runningBalancePaise)}</strong></div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrap.firstElementChild);
    new window.bootstrap.Modal(document.getElementById('seEswReceiptModal')).show();
}

function showRoleSwitchPopup(roleTitle, message, isMaster) {
    let existing = document.getElementById('seEswRoleSwitchModal');
    if (existing) existing.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = `
        <div class="modal fade" id="seEswRoleSwitchModal" tabindex="-1" aria-hidden="true">
            <div class="modal-dialog modal-dialog-centered modal-sm">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-body p-4 text-center">
                        <div class="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
                             style="width:52px;height:52px;background:${isMaster ? 'rgba(13,110,253,0.14)' : 'rgba(16,185,129,0.14)'};color:${isMaster ? 'var(--primary)' : 'var(--success)'};">
                            <i class="fa-solid fa-${isMaster ? 'user-shield' : 'user-tie'} fs-4"></i>
                        </div>
                        <h6 class="fw-bold mb-1">Changed to ${esc(roleTitle)}</h6>
                        <p class="small text-muted mb-3">${esc(message)}</p>
                        <button type="button" class="btn btn-primary btn-sm rounded-pill px-4 fw-semibold" data-bs-dismiss="modal">OK</button>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrap.firstElementChild);
    const modalEl = document.getElementById('seEswRoleSwitchModal');
    const modal = new window.bootstrap.Modal(modalEl);
    modal.show();
}
