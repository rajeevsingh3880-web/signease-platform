import { api } from './api.js';

const walletState = {
    overview: null,
    activeTab: 'dashboard', // dashboard | recharge | consumption | refund | alerts
    selectedPkgId: 'pkg_wa_ssign_starter',
    showMoreFilters: false,
    historyData: {
        RECHARGE: { items: [], totalCount: 0, filteredCount: 0, loaded: false },
        CONSUMPTION: { items: [], totalCount: 0, filteredCount: 0, loaded: false },
        REFUND: { items: [], totalCount: 0, filteredCount: 0, loaded: false }
    },
    historyFilters: {
        RECHARGE: { search: '', channel: 'ALL', messageType: 'ALL', status: 'ALL', refundState: 'ALL', dateFrom: '', dateTo: '', sortDir: 'DESC' },
        CONSUMPTION: { search: '', channel: 'ALL', messageType: 'ALL', status: 'ALL', refundState: 'ALL', dateFrom: '', dateTo: '', sortDir: 'DESC' },
        REFUND: { search: '', channel: 'ALL', messageType: 'ALL', status: 'ALL', refundState: 'ALL', dateFrom: '', dateTo: '', sortDir: 'DESC' }
    }
};

function fmtNum(n) {
    return Number(n || 0).toLocaleString('en-IN');
}

function fmtInr(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function typeFriendlyDesc(type) {
    switch ((type || '').toUpperCase()) {
        case 'SSIGN': return 'Standard Signing Invites';
        case 'ASIGN': return 'Aadhaar e-Sign Invites';
        case 'NOTIFICATION': return 'OTPs & Alerts';
        case 'FREE': return 'Unlimited Free Emails';
        default: return '';
    }
}

function typeBadgeHtml(type, label, legacyType) {
    const cls = type === 'SSIGN' ? 'se-w-badge-ssign'
        : type === 'ASIGN' ? 'se-w-badge-asign'
            : type === 'NOTIFICATION' ? 'se-w-badge-notif' : 'se-w-badge-free';
    const legacyTag = legacyType
        ? ` <span class="se-w-legacy-pill" title="Earlier known as ${escapeHtml(legacyType)}">was ${escapeHtml(legacyType)}</span>`
        : '';
    return `<span class="se-w-badge ${cls}">${escapeHtml(label || type)}</span>${legacyTag}`;
}

function statusBadgeHtml(status) {
    const s = (status || 'SUCCESSFUL').toUpperCase();
    if (s === 'SUCCESSFUL') return `<span class="badge bg-success-subtle text-success rounded-pill px-2 py-1 fw-semibold">Done</span>`;
    if (s === 'PENDING') return `<span class="badge bg-warning-subtle text-warning rounded-pill px-2 py-1 fw-semibold">Pending</span>`;
    return `<span class="badge bg-danger-subtle text-danger rounded-pill px-2 py-1 fw-semibold">Failed</span>`;
}

function channelChipHtml(channel, label) {
    if (channel === 'WHATSAPP') {
        return `<span class="se-w-ch-chip se-w-ch-wa"><i class="fa-brands fa-whatsapp me-1"></i>${escapeHtml(label || 'WhatsApp')}</span>`;
    }
    if (channel === 'SMS') {
        return `<span class="se-w-ch-chip se-w-ch-sms"><i class="fa-solid fa-comment-sms me-1"></i>${escapeHtml(label || 'SMS')}</span>`;
    }
    return `<span class="se-w-ch-chip se-w-ch-email"><i class="fa-regular fa-envelope me-1"></i>${escapeHtml(label || 'Email')}</span>`;
}

/**
 * Header Balance Quick Overview (Clean & Read-only)
 */
export async function refreshHeaderWallet(mountId = 'headerWalletMount') {
    const mount = document.getElementById(mountId);
    if (!mount || !api.getToken()) return;

    try {
        const overview = await api.getWalletOverview();
        walletState.overview = overview;
        const h = overview.header || {};
        const total = Number(h.totalUnits || 0);
        const hasWarn = h.hasNegative || !h.active || (overview.needsAttention && overview.needsAttention.length > 0);
        const totalDisplay = total < 0 ? `<span class="text-danger">${fmtNum(total)}</span>` : fmtNum(total);

        mount.innerHTML = `
            <div class="dropdown">
                <button class="btn btn-pill btn-pill-outline btn-sm px-2 px-sm-3 d-flex align-items-center gap-2 se-w-header-trigger"
                        type="button" id="headerWalletDropdownBtn" data-bs-toggle="dropdown" aria-expanded="false"
                        title="Check message credits">
                    <i class="fa-solid fa-wallet text-primary"></i>
                    <span class="d-none d-md-inline small fw-semibold">Credits:</span>
                    <span class="fw-bold small">${totalDisplay}</span>
                    ${!h.active ? `<span class="badge bg-danger rounded-pill" style="font-size:0.6rem;">OFF</span>`
                        : hasWarn ? `<span class="se-w-pulse-dot" title="Check wallet alerts"></span>` : ''}
                </button>
                <div class="dropdown-menu dropdown-menu-end shadow-lg border-0 p-3 se-w-header-menu" aria-labelledby="headerWalletDropdownBtn">
                    <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                        <div class="fw-bold small">Your Message Credits</div>
                        <span class="badge ${h.active ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} rounded-pill">
                            ${h.active ? 'Active' : 'Paused'}
                        </span>
                    </div>

                    <div class="d-flex flex-column gap-1 mb-2">
                        ${(h.balances || []).map(b => `
                            <div class="d-flex justify-content-between align-items-center py-1 px-2 rounded se-w-header-row">
                                <div class="small">
                                    <span class="fw-semibold">${escapeHtml(b.channel)}</span>
                                    <span class="text-muted"> · ${escapeHtml(b.messageType)}</span>
                                </div>
                                <div class="fw-bold small ${Number(b.units) < 0 ? 'text-danger' : (b.state === 'LOW' ? 'text-warning' : '')}">
                                    ${fmtNum(b.units)}
                                </div>
                            </div>
                        `).join('')}
                        <div class="d-flex justify-content-between align-items-center py-1 px-2 rounded se-w-header-row se-w-header-email">
                            <div class="small fw-semibold text-success">Email</div>
                            <div class="small text-success fw-semibold">Free (${fmtNum(h.emailSentToday)} today)</div>
                        </div>
                    </div>

                    <div class="d-flex justify-content-between small text-muted px-1 mb-2">
                        <span>Credit Line Used</span>
                        <span class="fw-semibold">${fmtNum(h.creditUsed)} / ${fmtNum(h.creditLimit)}</span>
                    </div>

                    <a href="#/wallet" class="btn btn-primary btn-sm w-100 fw-semibold rounded-pill">
                        Open Wallet <i class="fa-solid fa-arrow-right ms-1"></i>
                    </a>
                </div>
            </div>
        `;
    } catch (_) {
        // Ignore if unauthenticated
    }
}

export async function renderWallet(container, showToast) {
    const user = api.getUser();
    if (!user) {
        window.location.hash = '#/login';
        return;
    }

    container.innerHTML = `
        <div class="container py-5 text-center">
            <div class="spinner-border text-primary" role="status"></div>
            <div class="mt-2 text-muted small">Loading your wallet...</div>
        </div>
    `;

    try {
        const overview = await api.getWalletOverview();
        walletState.overview = overview;
        await ensureActiveTabLoaded();
        drawWalletPage(container, showToast);
    } catch (err) {
        container.innerHTML = `
            <div class="container py-5">
                <div class="alert alert-danger rounded-4 p-4">
                    <h5 class="fw-bold mb-1">Could not open Wallet</h5>
                    <p class="mb-0 small">${escapeHtml(err.message)}</p>
                </div>
            </div>
        `;
    }
}

async function ensureActiveTabLoaded() {
    const kindMap = { recharge: 'RECHARGE', consumption: 'CONSUMPTION', refund: 'REFUND' };
    const kind = kindMap[walletState.activeTab];
    if (!kind) return;
    const f = walletState.historyFilters[kind];
    const res = await api.getWalletHistory(kind, f);
    walletState.historyData[kind] = { ...res, loaded: true };
}

function drawWalletPage(container, showToast) {
    const ov = walletState.overview;
    if (!ov) return;
    const counts = ov.counts || { recharge: 0, consumption: 0, refund: 0 };

    container.innerHTML = `
        <div class="container py-4 se-wallet-page" style="max-width: 1180px;">
            <!-- Clean Header -->
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                <div>
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <h3 class="fw-bold mb-0"><i class="fa-solid fa-wallet text-primary me-2"></i>Wallet &amp; Credits</h3>
                        <span class="badge ${ov.active ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} rounded-pill px-3 py-1">
                            ${ov.active ? 'Active' : 'Paused'}
                        </span>
                    </div>
                    <p class="text-muted small mb-0 mt-1">
                        1 credit = 1 WhatsApp or SMS message &bull; Emails are <strong>always free</strong> &bull; Account: <strong>${escapeHtml(ov.accountName)}</strong>
                    </p>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <button class="btn btn-sm btn-link text-decoration-none text-muted" id="btnWhatsChanging">
                        <i class="fa-regular fa-circle-question me-1"></i>How billing works
                    </button>
                    <button class="btn btn-success fw-semibold rounded-pill px-4 py-2 shadow-sm se-w-recharge-btn" id="btnOpenRechargeModal" ${!ov.active ? 'disabled title="Activate wallet to recharge"' : ''}>
                        <i class="fa-solid fa-plus me-1"></i>Recharge Credits
                    </button>
                </div>
            </div>

            <!-- Simple One-Time Banner (if not dismissed) -->
            ${!ov.bannerDismissed ? `
                <div class="alert se-w-cutover-banner d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 rounded-4 px-3 py-2">
                    <div class="small">
                        <span class="badge bg-primary rounded-pill me-2">Simple Billing</span>
                        Your credits are neatly grouped into <strong>SSign</strong> (Invites), <strong>ASign</strong> (Aadhaar), and <strong>Notification</strong> (OTPs). <strong>Email is Free.</strong>
                    </div>
                    <button class="btn btn-sm btn-link text-muted text-decoration-none p-1" id="btnDismissWalletBanner" title="Got it">
                        Dismiss <i class="fa-solid fa-xmark ms-1"></i>
                    </button>
                </div>
            ` : ''}

            ${!ov.active ? `
                <div class="alert alert-danger rounded-4 d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                    <div class="small">
                        <strong>Wallet is currently paused:</strong> Paid WhatsApp &amp; SMS messages won't send, but <strong>Email stays free &amp; active</strong>.
                    </div>
                    <button class="btn btn-sm btn-danger rounded-pill fw-semibold px-3" id="btnReactivateBanner">Resume Wallet</button>
                </div>
            ` : ''}

            <!-- Clean Navigation Tabs -->
            <ul class="nav nav-pills se-w-tabs mb-4 gap-2" role="tablist">
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'dashboard' ? 'active' : ''}" data-wtab="dashboard">
                        Overview
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'recharge' ? 'active' : ''}" data-wtab="recharge">
                        Recharges <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.recharge}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'consumption' ? 'active' : ''}" data-wtab="consumption">
                        Usage <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.consumption}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'refund' ? 'active' : ''}" data-wtab="refund">
                        Refunds <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.refund}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'alerts' ? 'active' : ''}" data-wtab="alerts">
                        Limits &amp; Alerts
                    </button>
                </li>
            </ul>

            <div id="walletTabBody"></div>

            <!-- Collapsible Demo / Admin Testing Controls (kept out of the way for clean UX) -->
            <details class="mt-4 se-w-demo-details">
                <summary class="small text-muted fw-semibold py-2 px-3 rounded-3" style="cursor:pointer;">
                    <i class="fa-solid fa-sliders me-2"></i>Demo &amp; Testing Tools (for presentations)
                </summary>
                <div class="card border rounded-4 p-3 mt-2 se-w-demo-bar">
                    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <div class="small text-muted">
                            Test credit line settlement, low-balance alerts, or sample Acme data without changing real user accounts.
                        </div>
                        <div class="d-flex flex-wrap gap-2">
                            <button class="btn btn-sm btn-outline-primary rounded-pill px-3" id="btnLoadAcmeDemo">
                                <i class="fa-solid fa-wand-magic-sparkles me-1"></i>Load Sample Data
                            </button>
                            <button class="btn btn-sm btn-outline-warning rounded-pill px-3" id="btnToggleNegativeDemo">
                                <i class="fa-solid fa-arrow-trend-down me-1"></i>Test Negative Balance (-1,200)
                            </button>
                            <button class="btn btn-sm btn-outline-danger rounded-pill px-3" id="btnToggleWalletActive">
                                <i class="fa-solid fa-power-off me-1"></i>${ov.active ? 'Pause Wallet' : 'Resume Wallet'}
                            </button>
                        </div>
                    </div>
                </div>
            </details>
        </div>
    `;

    bindGlobalWalletListeners(container, showToast);

    const tabBody = container.querySelector('#walletTabBody');
    if (walletState.activeTab === 'dashboard') {
        renderDashboardTab(tabBody);
    } else if (walletState.activeTab === 'alerts') {
        renderAlertsTab(tabBody, container, showToast);
    } else {
        const kind = walletState.activeTab === 'recharge' ? 'RECHARGE'
            : walletState.activeTab === 'consumption' ? 'CONSUMPTION' : 'REFUND';
        renderHistoryTab(tabBody, kind, showToast);
    }
}

function bindGlobalWalletListeners(container, showToast) {
    container.querySelectorAll('[data-wtab]').forEach(btn => {
        btn.addEventListener('click', async () => {
            walletState.activeTab = btn.getAttribute('data-wtab');
            await ensureActiveTabLoaded();
            drawWalletPage(container, showToast);
        });
    });

    const rechargeBtn = container.querySelector('#btnOpenRechargeModal');
    if (rechargeBtn) rechargeBtn.addEventListener('click', () => openRechargeModal(container, showToast));

    const whatsBtn = container.querySelector('#btnWhatsChanging');
    if (whatsBtn) whatsBtn.addEventListener('click', () => openWhatsChangingModal());

    const dismissBtn = container.querySelector('#btnDismissWalletBanner');
    if (dismissBtn) {
        dismissBtn.addEventListener('click', async () => {
            await api.dismissWalletBanner();
            walletState.overview.bannerDismissed = true;
            drawWalletPage(container, showToast);
        });
    }

    const reloadAndRefresh = async (promiseFn, toastMsg) => {
        try {
            const updated = await promiseFn();
            walletState.overview = updated;
            walletState.historyData.RECHARGE.loaded = false;
            walletState.historyData.CONSUMPTION.loaded = false;
            walletState.historyData.REFUND.loaded = false;
            await ensureActiveTabLoaded();
            drawWalletPage(container, showToast);
            refreshHeaderWallet();
            if (showToast && toastMsg) showToast(toastMsg, 'success');
        } catch (e) {
            if (showToast) showToast(e.message, 'danger');
        }
    };

    const reactivateBtn = container.querySelector('#btnReactivateBanner');
    if (reactivateBtn) reactivateBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletStatus(), 'Wallet resumed.'));

    const toggleActiveBtn = container.querySelector('#btnToggleWalletActive');
    if (toggleActiveBtn) toggleActiveBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletStatus(), 'Wallet status updated.'));

    const acmeBtn = container.querySelector('#btnLoadAcmeDemo');
    if (acmeBtn) acmeBtn.addEventListener('click', () => reloadAndRefresh(() => api.loadWalletAcmeDemo(), 'Sample demo credits & transactions loaded!'));

    const negBtn = container.querySelector('#btnToggleNegativeDemo');
    if (negBtn) negBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletNegativeDemo(), 'Toggled negative balance for testing.'));
}

function renderDashboardTab(tabBody) {
    const ov = walletState.overview;
    const balances = ov.balances || [];
    const waBalances = balances.filter(b => b.channel === 'WHATSAPP');
    const smsBalances = balances.filter(b => b.channel === 'SMS');
    const trend = ov.trend14d || [];
    const maxTrend = Math.max(10, ...trend.map(t => Number(t.total || 0)));
    const creditPct = Math.min(100, Math.round(((ov.creditUsed || 0) * 100) / (ov.creditLimit || 5000)));

    tabBody.innerHTML = `
        <!-- 4 Clean Summary Cards -->
        <div class="row g-3 mb-4">
            <div class="col-6 col-lg-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small">Available Credits</div>
                    <div class="fs-3 fw-bold mt-1 ${Number(ov.totalUnits) < 0 ? 'text-danger' : ''}">${fmtNum(ov.totalUnits)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">WhatsApp + SMS combined</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small">Used Last 7 Days</div>
                    <div class="fs-3 fw-bold mt-1 text-primary">${fmtNum(ov.consumed7d)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">Messages sent</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small">Refunded (30 Days)</div>
                    <div class="fs-3 fw-bold mt-1 text-success">${fmtNum(ov.refunded30d)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">Returned on failed sends</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small">Next Pack Expiry</div>
                    <div class="fs-4 fw-bold mt-1">${escapeHtml(ov.soonestExpiryFormatted)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">Earliest pack expiration</div>
                </div>
            </div>
        </div>

        <!-- Plain-English Alerts (only shown when action is needed) -->
        ${(ov.needsAttention && ov.needsAttention.length > 0) ? `
            <div class="card border-0 shadow-sm rounded-4 p-3 mb-4 se-w-attention-card">
                <div class="d-flex align-items-center gap-2 mb-2">
                    <i class="fa-solid fa-bell text-warning"></i>
                    <h6 class="fw-bold mb-0">Attention Needed</h6>
                </div>
                <div class="d-flex flex-column gap-2">
                    ${ov.needsAttention.map(a => `
                        <div class="alert alert-${a.severity === 'danger' ? 'danger' : 'warning'} mb-0 py-2 px-3 rounded-3 small">
                            <strong>${escapeHtml(a.title)}</strong>
                            <div class="opacity-75" style="font-size:0.8rem;">${escapeHtml(a.subtitle)}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : ''}

        <!-- Spacious 2-Column Channel Cards (each with 3 clean horizontal rows) -->
        <div class="row g-3 mb-4">
            <div class="col-lg-6">
                <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4 h-100">
                    <div class="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                        <div class="d-flex align-items-center gap-2">
                            <span class="se-w-ch-chip se-w-ch-wa fs-6"><i class="fa-brands fa-whatsapp"></i></span>
                            <div>
                                <h6 class="fw-bold mb-0">WhatsApp Credits</h6>
                                <div class="text-muted" style="font-size:0.75rem;">Invites, Aadhaar &amp; OTPs</div>
                            </div>
                        </div>
                        <div class="text-end">
                            <div class="fw-bold fs-5">${fmtNum(ov.whatsappUnits)}</div>
                            <div class="text-muted" style="font-size:0.7rem;">Total credits</div>
                        </div>
                    </div>
                    <div class="d-flex flex-column gap-2">
                        ${waBalances.map(renderBalanceRow).join('')}
                    </div>
                </div>
            </div>

            <div class="col-lg-6">
                <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4 h-100">
                    <div class="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                        <div class="d-flex align-items-center gap-2">
                            <span class="se-w-ch-chip se-w-ch-sms fs-6"><i class="fa-solid fa-comment-sms"></i></span>
                            <div>
                                <h6 class="fw-bold mb-0">SMS Credits</h6>
                                <div class="text-muted" style="font-size:0.75rem;">Backup invites &amp; OTPs</div>
                            </div>
                        </div>
                        <div class="text-end">
                            <div class="fw-bold fs-5">${fmtNum(ov.smsUnits)}</div>
                            <div class="text-muted" style="font-size:0.7rem;">Total credits</div>
                        </div>
                    </div>
                    <div class="d-flex flex-column gap-2">
                        ${smsBalances.map(renderBalanceRow).join('')}
                    </div>
                </div>
            </div>
        </div>

        <!-- Email Free Banner -->
        <div class="card border-0 shadow-sm rounded-4 p-3 mb-4 se-w-email-free-card">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
                <div class="d-flex align-items-center gap-3">
                    <div class="se-w-email-icon"><i class="fa-regular fa-envelope fs-5"></i></div>
                    <div>
                        <div class="d-flex align-items-center gap-2">
                            <span class="fw-bold">Email Delivery</span>
                            <span class="badge bg-success rounded-pill px-2">Always Free</span>
                        </div>
                        <div class="small text-muted">Sending emails costs 0 credits and never expires or stops.</div>
                    </div>
                </div>
                <div class="d-flex gap-4">
                    <div class="text-end">
                        <div class="text-muted" style="font-size:0.72rem;">Sent Today</div>
                        <div class="fw-bold fs-5">${fmtNum(ov.email?.sentToday)}</div>
                    </div>
                    <div class="text-end">
                        <div class="text-muted" style="font-size:0.72rem;">This Month</div>
                        <div class="fw-bold fs-5">${fmtNum(ov.email?.sentMonth)}</div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Simple Activity + 14-Day Usage + Credit Buffer -->
        <div class="row g-3 mb-4">
            <div class="col-lg-8">
                <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4 h-100">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <h6 class="fw-bold mb-0">Daily Message Usage (Last 14 Days)</h6>
                        <div class="d-flex gap-3 small">
                            <span><span class="se-w-dot bg-success"></span>WhatsApp</span>
                            <span><span class="se-w-dot bg-primary"></span>SMS</span>
                        </div>
                    </div>
                    <div class="se-w-chart-wrap">
                        ${trend.map(pt => {
                            const waH = Math.round((Number(pt.whatsapp || 0) * 100) / maxTrend);
                            const smsH = Math.round((Number(pt.sms || 0) * 100) / maxTrend);
                            return `
                                <div class="se-w-bar-col" title="${escapeHtml(pt.label)}: WhatsApp ${fmtNum(pt.whatsapp)}, SMS ${fmtNum(pt.sms)}">
                                    <div class="se-w-bar-stack">
                                        <div class="se-w-bar-sms bg-primary" style="height:${smsH}%"></div>
                                        <div class="se-w-bar-wa bg-success" style="height:${waH}%"></div>
                                    </div>
                                    <div class="se-w-bar-lbl">${escapeHtml(pt.label.split(' ')[0])}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>
            <div class="col-lg-4">
                <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4 h-100 d-flex flex-column justify-content-between">
                    <div>
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <h6 class="fw-bold mb-0">Overdraft Protection</h6>
                            <span class="badge bg-primary-subtle text-primary rounded-pill">${fmtNum(ov.creditLimit)} buffer</span>
                        </div>
                        <p class="small text-muted mb-3">
                            If a balance hits 0, you can still send up to <strong>${fmtNum(ov.creditLimit)}</strong> credits so signing never stops mid-flow. Your next recharge settles it automatically.
                        </p>
                    </div>
                    <div>
                        <div class="d-flex justify-content-between small mb-1">
                            <span class="text-muted">Buffer Used</span>
                            <span class="fw-bold ${Number(ov.creditUsed) > 0 ? 'text-danger' : ''}">${fmtNum(ov.creditUsed)} / ${fmtNum(ov.creditLimit)}</span>
                        </div>
                        <div class="progress rounded-pill" style="height: 8px;">
                            <div class="progress-bar ${Number(ov.creditUsed) > 0 ? 'bg-danger' : 'bg-success'}" style="width:${creditPct}%"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Recent Transactions -->
        <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="fw-bold mb-0">Recent Activity</h6>
                <span class="small text-muted">Latest updates</span>
            </div>
            ${(ov.recentActivity && ov.recentActivity.length > 0) ? `
                <div class="table-responsive">
                    <table class="table table-hover align-middle mb-0 small">
                        <thead>
                            <tr>
                                <th>When</th>
                                <th>Activity</th>
                                <th>Channel</th>
                                <th>Type</th>
                                <th class="text-end">Credits</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${ov.recentActivity.map(tx => `
                                <tr>
                                    <td class="text-nowrap text-muted">${escapeHtml(tx.createdAtFormatted.replace(' IST', ''))}</td>
                                    <td class="fw-semibold">${tx.recordKind === 'RECHARGE' ? 'Added Credits' : tx.recordKind === 'REFUND' ? 'Auto-Refund' : 'Message Sent'}</td>
                                    <td>${channelChipHtml(tx.channel, tx.channelLabel)}</td>
                                    <td>${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}</td>
                                    <td class="text-end fw-bold ${tx.recordKind === 'CONSUMPTION' ? 'text-primary' : 'text-success'}">
                                        ${tx.recordKind === 'CONSUMPTION' ? '-' : '+'}${fmtNum(tx.units)}
                                    </td>
                                    <td>${statusBadgeHtml(tx.status)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            ` : `
                <div class="text-center py-4 text-muted small">
                    No activity yet. Send a document via WhatsApp or click <strong>Recharge Credits</strong> to get started.
                </div>
            `}
        </div>
    `;
}

function renderBalanceRow(b) {
    const units = Number(b.units || 0);
    const rowBorder = b.isNegative || b.isExpired ? 'border-danger' : (b.isLow || b.expiringSoon ? 'border-warning' : '');
    const statusPill = b.isNegative ? `<span class="badge bg-danger ms-1" style="font-size:0.65rem;">Negative</span>`
        : b.isLow ? `<span class="badge bg-warning text-dark ms-1" style="font-size:0.65rem;">Low</span>`
        : b.expiringSoon ? `<span class="badge bg-warning text-dark ms-1" style="font-size:0.65rem;">Expiring soon</span>` : '';

    return `
        <div class="border rounded-3 px-3 py-2 d-flex align-items-center justify-content-between gap-2 se-w-bal-row ${rowBorder}">
            <div>
                <div class="d-flex align-items-center flex-wrap gap-1">
                    ${typeBadgeHtml(b.messageType, b.messageTypeLabel, null)}
                    ${statusPill}
                </div>
                <div class="text-muted mt-1" style="font-size:0.75rem;">
                    ${escapeHtml(typeFriendlyDesc(b.messageType))} &bull; ${b.expiryDate ? `Valid till ${escapeHtml(b.expiryFormatted)}` : 'Pay-as-you-go buffer'}
                </div>
            </div>
            <div class="text-end">
                <div class="fs-5 fw-bold ${units < 0 ? 'text-danger' : ''}">${fmtNum(units)}</div>
                <div class="text-muted" style="font-size:0.7rem;">Today: ${fmtNum(b.usedToday)} / ${fmtNum(b.dailyLimit)}</div>
            </div>
        </div>
    `;
}

function renderHistoryTab(tabBody, kind, showToast) {
    const f = walletState.historyFilters[kind];
    const data = walletState.historyData[kind] || { items: [], totalCount: 0, filteredCount: 0 };
    const items = data.items || [];
    const hasAdvanced = f.dateFrom || f.dateTo || (kind === 'CONSUMPTION' && f.refundState !== 'ALL');

    tabBody.innerHTML = `
        <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4">
            <!-- Clean Primary Filter Bar -->
            <div class="row g-2 align-items-center mb-2">
                <div class="col-md-4">
                    <div class="input-group input-group-sm">
                        <span class="input-group-text bg-transparent"><i class="fa-solid fa-magnifying-glass text-muted"></i></span>
                        <input type="text" class="form-control" id="hfSearch" placeholder="Search ID, package, campaign..." value="${escapeHtml(f.search)}">
                    </div>
                </div>
                <div class="col-4 col-md-2">
                    <select class="form-select form-select-sm" id="hfChannel">
                        <option value="ALL" ${f.channel === 'ALL' ? 'selected' : ''}>All Channels</option>
                        <option value="WHATSAPP" ${f.channel === 'WHATSAPP' ? 'selected' : ''}>WhatsApp</option>
                        <option value="SMS" ${f.channel === 'SMS' ? 'selected' : ''}>SMS</option>
                    </select>
                </div>
                <div class="col-4 col-md-2">
                    <select class="form-select form-select-sm" id="hfType">
                        <option value="ALL" ${f.messageType === 'ALL' ? 'selected' : ''}>All Types</option>
                        <option value="SSIGN" ${f.messageType === 'SSIGN' ? 'selected' : ''}>SSign</option>
                        <option value="ASIGN" ${f.messageType === 'ASIGN' ? 'selected' : ''}>ASign</option>
                        <option value="NOTIFICATION" ${f.messageType === 'NOTIFICATION' ? 'selected' : ''}>Notification</option>
                    </select>
                </div>
                <div class="col-4 col-md-2">
                    <select class="form-select form-select-sm" id="hfStatus">
                        <option value="ALL" ${f.status === 'ALL' ? 'selected' : ''}>All Status</option>
                        <option value="SUCCESSFUL" ${f.status === 'SUCCESSFUL' ? 'selected' : ''}>Successful</option>
                        <option value="PENDING" ${f.status === 'PENDING' ? 'selected' : ''}>Pending</option>
                        <option value="FAILED" ${f.status === 'FAILED' ? 'selected' : ''}>Failed</option>
                    </select>
                </div>
                <div class="col-md-2 d-flex gap-1 justify-content-md-end">
                    <button class="btn btn-sm btn-outline-secondary" id="hfMoreBtn" title="Date &amp; extra filters">
                        <i class="fa-solid fa-filter"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary" id="hfSortBtn" title="Sort order">
                        <i class="fa-solid fa-arrow-${f.sortDir === 'DESC' ? 'down-wide-short' : 'up-short-wide'}"></i>
                    </button>
                    <button class="btn btn-sm btn-primary fw-semibold px-2" id="hfExportCsvBtn" title="Download CSV">
                        <i class="fa-solid fa-download me-1"></i>CSV
                    </button>
                </div>
            </div>

            <!-- Collapsible Date & Refund State Filters -->
            <div class="row g-2 align-items-end pt-2 pb-2 mb-2 border-top ${(walletState.showMoreFilters || hasAdvanced) ? '' : 'd-none'}" id="hfAdvancedRow">
                ${kind === 'CONSUMPTION' ? `
                    <div class="col-sm-4 col-md-3">
                        <label class="form-label small text-muted mb-1">Refund State</label>
                        <select class="form-select form-select-sm" id="hfRefundState">
                            <option value="ALL" ${f.refundState === 'ALL' ? 'selected' : ''}>Any</option>
                            <option value="NOT_REFUNDED" ${f.refundState === 'NOT_REFUNDED' ? 'selected' : ''}>Not Refunded</option>
                            <option value="PARTIALLY_REFUNDED" ${f.refundState === 'PARTIALLY_REFUNDED' ? 'selected' : ''}>Partially Refunded</option>
                            <option value="FULLY_REFUNDED" ${f.refundState === 'FULLY_REFUNDED' ? 'selected' : ''}>Fully Refunded</option>
                        </select>
                    </div>
                ` : ''}
                <div class="col-6 col-sm-4 col-md-3">
                    <label class="form-label small text-muted mb-1">From Date (IST)</label>
                    <input type="date" class="form-control form-control-sm" id="hfFrom" value="${escapeHtml(f.dateFrom)}">
                </div>
                <div class="col-6 col-sm-4 col-md-3">
                    <label class="form-label small text-muted mb-1">To Date (IST)</label>
                    <input type="date" class="form-control form-control-sm" id="hfTo" value="${escapeHtml(f.dateTo)}">
                </div>
                <div class="col-md-3 text-md-end">
                    <button class="btn btn-sm btn-link text-decoration-none" id="hfClearBtn">Clear filters</button>
                </div>
            </div>

            <div class="d-flex justify-content-between align-items-center mb-3 small text-muted border-bottom pb-2">
                <span>Showing <strong>${data.filteredCount}</strong> of <strong>${data.totalCount}</strong> records</span>
                <span>${f.sortDir === 'DESC' ? 'Newest first' : 'Oldest first'}</span>
            </div>

            ${items.length === 0 ? `
                <div class="text-center py-5">
                    <i class="fa-regular fa-folder-open fs-2 text-muted mb-2 d-block"></i>
                    <div class="fw-semibold">No records match these filters.</div>
                    <button class="btn btn-sm btn-outline-primary rounded-pill mt-2 px-3" id="hfEmptyResetBtn">Reset Filters</button>
                </div>
            ` : renderHistoryTable(kind, items)}
        </div>
    `;

    const applyFilters = async () => {
        f.search = tabBody.querySelector('#hfSearch').value;
        f.channel = tabBody.querySelector('#hfChannel').value;
        f.messageType = tabBody.querySelector('#hfType').value;
        f.status = tabBody.querySelector('#hfStatus').value;
        const rSel = tabBody.querySelector('#hfRefundState');
        if (rSel) f.refundState = rSel.value;
        const fromEl = tabBody.querySelector('#hfFrom');
        const toEl = tabBody.querySelector('#hfTo');
        if (fromEl) f.dateFrom = fromEl.value;
        if (toEl) f.dateTo = toEl.value;

        const res = await api.getWalletHistory(kind, f);
        walletState.historyData[kind] = { ...res, loaded: true };
        renderHistoryTab(tabBody, kind, showToast);
    };

    let searchTimer = null;
    tabBody.querySelector('#hfSearch').addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applyFilters, 250);
    });
    ['#hfChannel', '#hfType', '#hfStatus', '#hfRefundState', '#hfFrom', '#hfTo'].forEach(sel => {
        const el = tabBody.querySelector(sel);
        if (el) el.addEventListener('change', applyFilters);
    });
    tabBody.querySelector('#hfMoreBtn').addEventListener('click', () => {
        walletState.showMoreFilters = !walletState.showMoreFilters;
        tabBody.querySelector('#hfAdvancedRow').classList.toggle('d-none');
    });
    tabBody.querySelector('#hfSortBtn').addEventListener('click', () => {
        f.sortDir = f.sortDir === 'DESC' ? 'ASC' : 'DESC';
        applyFilters();
    });
    const resetFilters = () => {
        walletState.historyFilters[kind] = { search: '', channel: 'ALL', messageType: 'ALL', status: 'ALL', refundState: 'ALL', dateFrom: '', dateTo: '', sortDir: 'DESC' };
        api.getWalletHistory(kind, walletState.historyFilters[kind]).then(res => {
            walletState.historyData[kind] = { ...res, loaded: true };
            renderHistoryTab(tabBody, kind, showToast);
        });
    };
    const clearBtn = tabBody.querySelector('#hfClearBtn');
    if (clearBtn) clearBtn.addEventListener('click', resetFilters);
    const emptyReset = tabBody.querySelector('#hfEmptyResetBtn');
    if (emptyReset) emptyReset.addEventListener('click', resetFilters);

    tabBody.querySelector('#hfExportCsvBtn').addEventListener('click', () => {
        exportHistoryCsv(kind, items);
        if (showToast) showToast(`Exported ${items.length} row(s) to CSV.`, 'success');
    });
}

function renderHistoryTable(kind, items) {
    if (kind === 'RECHARGE') {
        return `
            <div class="table-responsive">
                <table class="table table-hover align-middle small mb-0">
                    <thead>
                        <tr>
                            <th>Date (IST)</th>
                            <th>Package</th>
                            <th>Channel &amp; Type</th>
                            <th class="text-end">Credits</th>
                            <th class="text-end">Paid</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map(tx => `
                            <tr>
                                <td class="text-nowrap text-muted">${escapeHtml(tx.createdAtFormatted.replace(' IST', ''))}</td>
                                <td>
                                    <div class="fw-semibold">${escapeHtml(tx.packageName || '—')}</div>
                                    <div class="text-muted" style="font-size:0.72rem;">Ref: ${escapeHtml(tx.referenceId)}</div>
                                    ${Number(tx.appliedToOutstanding) > 0 ? `<div class="text-danger" style="font-size:0.72rem;">Settled -${fmtNum(tx.appliedToOutstanding)} negative balance</div>` : ''}
                                    ${tx.failureReason ? `<div class="text-danger" style="font-size:0.72rem;">${escapeHtml(tx.failureReason)}</div>` : ''}
                                </td>
                                <td>
                                    <div class="d-flex flex-wrap gap-1 align-items-center">
                                        ${channelChipHtml(tx.channel, tx.channelLabel)}
                                        ${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}
                                    </div>
                                </td>
                                <td class="text-end fw-bold text-success">+${fmtNum(tx.units)}</td>
                                <td class="text-end fw-semibold">${fmtInr(tx.amountInr)}</td>
                                <td>${statusBadgeHtml(tx.status)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    if (kind === 'CONSUMPTION') {
        return `
            <div class="table-responsive">
                <table class="table table-hover align-middle small mb-0">
                    <thead>
                        <tr>
                            <th>Date (IST)</th>
                            <th>Ref &amp; Source</th>
                            <th>Channel &amp; Type</th>
                            <th class="text-end">Credits Used</th>
                            <th>Refund Info</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map(tx => `
                            <tr>
                                <td class="text-nowrap text-muted">${escapeHtml(tx.createdAtFormatted.replace(' IST', ''))}</td>
                                <td>
                                    <div class="fw-semibold">${escapeHtml(tx.referenceId)}</div>
                                    <div class="text-muted" style="font-size:0.72rem;">${escapeHtml(tx.sourceId || 'Document send')}</div>
                                    ${tx.failureReason ? `<div class="text-danger" style="font-size:0.72rem;">${escapeHtml(tx.failureReason)}</div>` : ''}
                                </td>
                                <td>
                                    <div class="d-flex flex-wrap gap-1 align-items-center">
                                        ${channelChipHtml(tx.channel, tx.channelLabel)}
                                        ${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}
                                    </div>
                                </td>
                                <td class="text-end fw-bold text-primary">-${fmtNum(tx.units)}</td>
                                <td>
                                    ${tx.refundState === 'FULLY_REFUNDED'
                                        ? `<span class="badge bg-info-subtle text-info rounded-pill">Refunded (${fmtNum(tx.refundedUnits)})</span>`
                                        : tx.refundState === 'PARTIALLY_REFUNDED'
                                            ? `<span class="badge bg-warning-subtle text-warning rounded-pill">Partial (${fmtNum(tx.refundedUnits)}/${fmtNum(tx.units)})</span>`
                                            : `<span class="text-muted">—</span>`}
                                </td>
                                <td>${statusBadgeHtml(tx.status)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    return `
        <div class="table-responsive">
            <table class="table table-hover align-middle small mb-0">
                <thead>
                    <tr>
                        <th>Date (IST)</th>
                        <th>Refund ID</th>
                        <th>Reason</th>
                        <th>Channel &amp; Type</th>
                        <th class="text-end">Credits Returned</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(tx => `
                        <tr>
                            <td class="text-nowrap text-muted">${escapeHtml(tx.createdAtFormatted.replace(' IST', ''))}</td>
                            <td>
                                <div class="fw-semibold">${escapeHtml(tx.referenceId)}</div>
                                <div class="text-muted" style="font-size:0.72rem;">From: ${escapeHtml(tx.originalChargeRef || '—')}</div>
                            </td>
                            <td><span class="badge bg-light text-dark border">${escapeHtml(tx.refundTrigger || 'Failed Send')}</span></td>
                            <td>
                                <div class="d-flex flex-wrap gap-1 align-items-center">
                                    ${channelChipHtml(tx.channel, tx.channelLabel)}
                                    ${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}
                                </div>
                            </td>
                            <td class="text-end fw-bold text-success">+${fmtNum(tx.units)}</td>
                            <td>${statusBadgeHtml(tx.status)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function exportHistoryCsv(kind, items) {
    const csvCell = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    let headers, rows;
    if (kind === 'RECHARGE') {
        headers = ['Date IST', 'Recharge ID', 'Package', 'Channel', 'Message Type', 'Legacy Mapping', 'Credits', 'Settled Negative', 'Amount INR', 'Payment Ref', 'Status'];
        rows = items.map(t => [t.createdAtFormatted, t.referenceId, t.packageName, t.channelLabel, t.messageTypeLabel, t.legacyType || '', t.units, t.appliedToOutstanding, t.amountInr, t.paymentRef, t.status]);
    } else if (kind === 'CONSUMPTION') {
        headers = ['Date IST', 'Charge Ref', 'Source ID', 'Source Kind', 'Channel', 'Message Type', 'Legacy Mapping', 'Credits Used', 'Refund State', 'Refunded Units', 'Status', 'Failure Reason'];
        rows = items.map(t => [t.createdAtFormatted, t.referenceId, t.sourceId, t.sourceKind, t.channelLabel, t.messageTypeLabel, t.legacyType || '', t.units, t.refundState, t.refundedUnits, t.status, t.failureReason || '']);
    } else {
        headers = ['Date IST', 'Refund ID', 'Original Charge Ref', 'Trigger', 'Channel', 'Message Type', 'Legacy Mapping', 'Credits Returned', 'Status'];
        rows = items.map(t => [t.createdAtFormatted, t.referenceId, t.originalChargeRef, t.refundTrigger, t.channelLabel, t.messageTypeLabel, t.legacyType || '', t.units, t.status]);
    }
    const csvContent = [headers.map(csvCell).join(','), ...rows.map(r => r.map(csvCell).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `signease-wallet-${kind.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function renderAlertsTab(tabBody, rootContainer, showToast) {
    const ov = walletState.overview;
    const rows = ov.alertLimitRows || [];
    const user = api.getUser();
    const isAdmin = user && ['ADMIN', 'MASTER_ADMIN', 'COMPANY_ADMIN'].includes(user.role);

    tabBody.innerHTML = `
        <div class="card border-0 shadow-sm rounded-4 p-3 p-md-4">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h6 class="fw-bold mb-0">Daily Caps &amp; Low-Balance Alerts</h6>
                    <div class="small text-muted">
                        Daily usage resets every night at midnight IST.
                        ${isAdmin ? '<span class="text-primary fw-semibold">Admins can customize caps below.</span>' : ''}
                    </div>
                </div>
                <span class="badge bg-success-subtle text-success rounded-pill px-3 py-2">
                    <i class="fa-regular fa-envelope me-1"></i>Email: Unlimited &amp; Free
                </span>
            </div>

            <div class="table-responsive">
                <table class="table align-middle small mb-0">
                    <thead>
                        <tr>
                            <th>Bucket</th>
                            <th class="text-end">Balance</th>
                            <th class="text-end">Alert Below</th>
                            <th>Daily Cap</th>
                            <th>Monthly Cap</th>
                            ${isAdmin ? '<th class="text-end">Save</th>' : ''}
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(r => `
                            <tr>
                                <td>
                                    <div class="d-flex align-items-center gap-1 flex-wrap">
                                        ${channelChipHtml(r.channel, r.channelLabel)}
                                        ${typeBadgeHtml(r.messageType, r.messageTypeLabel, null)}
                                    </div>
                                </td>
                                <td class="text-end fw-bold ${Number(r.units) < 0 ? 'text-danger' : ''}">${fmtNum(r.units)}</td>
                                <td class="text-end">
                                    ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end d-inline-block" style="width:95px" data-al-th="${r.channel}:${r.messageType}" value="${r.lowBalanceThreshold}">`
                                        : fmtNum(r.lowBalanceThreshold)}
                                </td>
                                <td style="min-width: 150px;">
                                    <div class="d-flex justify-content-between align-items-center mb-1">
                                        <span>${fmtNum(r.usedToday)} used</span>
                                        ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end" style="width:85px" data-al-day="${r.channel}:${r.messageType}" value="${r.dailyLimit}">`
                                            : `<span class="fw-semibold">/ ${fmtNum(r.dailyLimit)}</span>`}
                                    </div>
                                    <div class="progress" style="height:5px;">
                                        <div class="progress-bar ${r.dailyPct >= 90 ? 'bg-danger' : 'bg-primary'}" style="width:${r.dailyPct}%"></div>
                                    </div>
                                </td>
                                <td style="min-width: 160px;">
                                    <div class="d-flex justify-content-between align-items-center mb-1">
                                        <span>${fmtNum(r.usedThisMonth)} used</span>
                                        ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end" style="width:95px" data-al-mon="${r.channel}:${r.messageType}" value="${r.monthlyLimit}">`
                                            : `<span class="fw-semibold">/ ${fmtNum(r.monthlyLimit)}</span>`}
                                    </div>
                                    <div class="progress" style="height:5px;">
                                        <div class="progress-bar bg-info" style="width:${r.monthlyPct}%"></div>
                                    </div>
                                </td>
                                ${isAdmin ? `
                                    <td class="text-end">
                                        <button class="btn btn-sm btn-outline-primary rounded-pill px-3" data-al-save="${r.channel}:${r.messageType}">Save</button>
                                    </td>
                                ` : ''}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;

    if (isAdmin) {
        tabBody.querySelectorAll('[data-al-save]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const key = btn.getAttribute('data-al-save');
                const [channel, messageType] = key.split(':');
                const lowBalanceThreshold = Number(tabBody.querySelector(`[data-al-th="${key}"]`).value);
                const dailyLimit = Number(tabBody.querySelector(`[data-al-day="${key}"]`).value);
                const monthlyLimit = Number(tabBody.querySelector(`[data-al-mon="${key}"]`).value);
                try {
                    const updated = await api.adminUpdateWalletLimits(user.id, { channel, messageType, lowBalanceThreshold, dailyLimit, monthlyLimit });
                    walletState.overview = updated;
                    drawWalletPage(rootContainer, showToast);
                    refreshHeaderWallet();
                    if (showToast) showToast(`Saved new limits for ${channel} · ${messageType}`, 'success');
                } catch (e) {
                    if (showToast) showToast(e.message, 'danger');
                }
            });
        });
    }
}

function openRechargeModal(rootContainer, showToast) {
    let modalEl = document.getElementById('seWalletRechargeModal');
    if (modalEl) modalEl.remove();

    const ov = walletState.overview;
    const pkgs = ov.packages || [];

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
        <div class="modal fade" id="seWalletRechargeModal" tabindex="-1" aria-hidden="true">
            <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-header border-bottom px-4 py-3">
                        <div>
                            <h5 class="modal-title fw-bold mb-0"><i class="fa-solid fa-bolt text-success me-2"></i>Add Credits</h5>
                            <div class="small text-muted">Pick a WhatsApp or SMS pack below. Email sending is always free.</div>
                        </div>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body p-4">
                        <div class="row g-4">
                            <div class="col-lg-8">
                                <div class="d-flex flex-wrap gap-2 mb-3">
                                    <select class="form-select form-select-sm w-auto" id="rchFilterChannel">
                                        <option value="ALL">All Channels</option>
                                        <option value="WHATSAPP">WhatsApp</option>
                                        <option value="SMS">SMS</option>
                                    </select>
                                    <select class="form-select form-select-sm w-auto" id="rchFilterType">
                                        <option value="ALL">All Purpose Types</option>
                                        <option value="SSIGN">SSign (Standard Invites)</option>
                                        <option value="ASIGN">ASign (Aadhaar e-Sign)</option>
                                        <option value="NOTIFICATION">Notification (OTPs &amp; Alerts)</option>
                                    </select>
                                </div>
                                <div class="row g-2" id="rchPkgGrid"></div>
                            </div>
                            <div class="col-lg-4">
                                <div class="card border rounded-4 p-3 bg-light-subtle" id="rchSummaryPanel"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
    modalEl = document.getElementById('seWalletRechargeModal');
    const modal = new window.bootstrap.Modal(modalEl);

    const renderGrid = () => {
        const chF = modalEl.querySelector('#rchFilterChannel').value;
        const tpF = modalEl.querySelector('#rchFilterType').value;
        const visible = pkgs.filter(p => (chF === 'ALL' || p.channel === chF) && (tpF === 'ALL' || p.messageType === tpF));

        const grid = modalEl.querySelector('#rchPkgGrid');
        grid.innerHTML = visible.map(p => {
            const selected = walletState.selectedPkgId === p.id;
            return `
                <div class="col-md-6">
                    <div class="card rounded-3 p-3 h-100 se-w-pkg-card ${selected ? 'selected' : ''}" data-pkg-id="${escapeHtml(p.id)}">
                        <div class="d-flex justify-content-between align-items-start mb-2">
                            ${channelChipHtml(p.channel, p.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS')}
                            <span class="badge bg-primary-subtle text-primary rounded-pill">${escapeHtml(p.tag)}</span>
                        </div>
                        <div class="fw-bold mb-1">${escapeHtml(p.name)}</div>
                        <div class="small text-muted mb-2">${escapeHtml(typeFriendlyDesc(p.messageType))}</div>
                        <div class="d-flex justify-content-between align-items-baseline pt-2 border-top mt-auto">
                            <div>
                                <div class="fw-bold text-success fs-5">${fmtNum(p.units)} <span class="small fw-normal text-muted">credits</span></div>
                                <div class="text-muted" style="font-size:0.72rem;">Valid ${p.validityDays} days</div>
                            </div>
                            <div class="fw-bold fs-5">${fmtInr(p.priceInr)}</div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        grid.querySelectorAll('[data-pkg-id]').forEach(el => {
            el.addEventListener('click', () => {
                walletState.selectedPkgId = el.getAttribute('data-pkg-id');
                renderGrid();
                renderSummary();
            });
        });
    };

    const renderSummary = () => {
        const pkg = pkgs.find(p => p.id === walletState.selectedPkgId) || pkgs[0];
        const bal = (ov.balances || []).find(b => b.channel === pkg.channel && b.messageType === pkg.messageType) || { units: 0, expiryDate: null };
        const current = Number(bal.units || 0);
        const outstanding = current < 0 ? Math.min(Math.abs(current), pkg.units) : 0;
        const after = current + pkg.units;
        const pkgExpiry = new Date(Date.now() + pkg.validityDays * 86400000);
        const curExpiry = bal.expiryDate ? new Date(bal.expiryDate) : null;
        const newExpiry = (curExpiry && curExpiry > pkgExpiry) ? curExpiry : pkgExpiry;
        const newExpStr = newExpiry.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

        const sumPanel = modalEl.querySelector('#rchSummaryPanel');
        sumPanel.innerHTML = `
            <h6 class="fw-bold mb-3">Summary</h6>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Pack</span>
                <span class="fw-semibold text-end">${escapeHtml(pkg.name)}</span>
            </div>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Current Balance</span>
                <span class="fw-semibold ${current < 0 ? 'text-danger' : ''}">${fmtNum(current)}</span>
            </div>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Adding</span>
                <span class="fw-bold text-success">+${fmtNum(pkg.units)}</span>
            </div>
            ${outstanding > 0 ? `
                <div class="alert alert-warning py-2 px-2 small mb-2">
                    <strong>${fmtNum(outstanding)} credits</strong> will first clear your negative balance.
                </div>
            ` : ''}
            <hr class="my-2">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="small fw-semibold">New Balance</span>
                <span class="fw-bold fs-5 text-primary">${fmtNum(after)}</span>
            </div>
            <div class="d-flex justify-content-between small text-muted mb-3">
                <span>Valid Till</span>
                <span class="fw-semibold">${newExpStr}</span>
            </div>
            <button class="btn btn-success w-100 fw-semibold rounded-pill py-2" id="btnConfirmRecharge">
                <i class="fa-solid fa-check me-2"></i>Confirm &amp; Add (${fmtInr(pkg.priceInr)})
            </button>
        `;

        sumPanel.querySelector('#btnConfirmRecharge').addEventListener('click', async () => {
            const btn = sumPanel.querySelector('#btnConfirmRecharge');
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Adding...';
            try {
                const res = await api.rechargeWallet(pkg.id);
                walletState.overview = res.overview;
                walletState.historyData.RECHARGE.loaded = false;
                await ensureActiveTabLoaded();
                modal.hide();
                drawWalletPage(rootContainer, showToast);
                refreshHeaderWallet();
                if (showToast) showToast(res.message, 'success');
            } catch (e) {
                btn.disabled = false;
                btn.innerHTML = `<i class="fa-solid fa-check me-2"></i>Confirm &amp; Add (${fmtInr(pkg.priceInr)})`;
                if (showToast) showToast(e.message, 'danger');
            }
        });
    };

    modalEl.querySelector('#rchFilterChannel').addEventListener('change', renderGrid);
    modalEl.querySelector('#rchFilterType').addEventListener('change', renderGrid);
    renderGrid();
    renderSummary();
    modal.show();
}

function openWhatsChangingModal() {
    let modalEl = document.getElementById('seWhatsChangingModal');
    if (modalEl) modalEl.remove();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
        <div class="modal fade" id="seWhatsChangingModal" tabindex="-1" aria-hidden="true">
            <div class="modal-dialog modal-lg modal-dialog-centered">
                <div class="modal-content rounded-4 border-0 shadow-lg">
                    <div class="modal-header border-bottom px-4 py-3">
                        <h5 class="modal-title fw-bold mb-0"><i class="fa-regular fa-circle-question text-primary me-2"></i>How Wallet Credits Work</h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body p-4">
                        <div class="row g-3 small mb-3">
                            <div class="col-md-4">
                                <div class="border rounded-3 p-3 h-100">
                                    <div class="fw-bold text-primary mb-1">1. SSign (Invites)</div>
                                    Used when sending standard WhatsApp or SMS document signing invites.
                                </div>
                            </div>
                            <div class="col-md-4">
                                <div class="border rounded-3 p-3 h-100">
                                    <div class="fw-bold text-purple mb-1">2. ASign (Aadhaar)</div>
                                    Used for Aadhaar-verified e-sign document invitations.
                                </div>
                            </div>
                            <div class="col-md-4">
                                <div class="border rounded-3 p-3 h-100">
                                    <div class="fw-bold text-info mb-1">3. Notification (OTP)</div>
                                    Used for WhatsApp verification OTPs and completion alerts.
                                </div>
                            </div>
                        </div>
                        <div class="alert alert-success small rounded-3 mb-2">
                            <strong>Email is always Free:</strong> All email invites and email OTPs use 0 credits and are never blocked.
                        </div>
                        <div class="alert alert-light border small rounded-3 mb-0">
                            <strong>Auto-Refund Protection:</strong> If a WhatsApp message fails to dispatch, the 1 credit is refunded automatically right away.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
    new window.bootstrap.Modal(document.getElementById('seWhatsChangingModal')).show();
}
