import { api } from './api.js';

const walletState = {
    overview: null,
    activeTab: 'dashboard', // dashboard | recharge | consumption | refund | alerts
    loading: false,
    selectedPkgId: 'pkg_wa_ssign_starter',
    rechargeChannelFilter: 'ALL',
    rechargeTypeFilter: 'ALL',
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
    const val = Number(n || 0);
    return val.toLocaleString('en-IN');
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

function typeBadgeHtml(type, label, legacyType) {
    const cls = type === 'SSIGN' ? 'se-w-badge-ssign'
        : type === 'ASIGN' ? 'se-w-badge-asign'
            : type === 'NOTIFICATION' ? 'se-w-badge-notif' : 'se-w-badge-free';
    const legacyTag = legacyType
        ? ` <span class="se-w-legacy-pill" title="Pre-cutover transaction mapped to ${escapeHtml(label)}">Legacy · was ${escapeHtml(legacyType)}</span>`
        : '';
    return `<span class="se-w-badge ${cls}">${escapeHtml(label || type)}</span>${legacyTag}`;
}

function statusBadgeHtml(status) {
    const s = (status || 'SUCCESSFUL').toUpperCase();
    if (s === 'SUCCESSFUL') return `<span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2">Successful</span>`;
    if (s === 'PENDING') return `<span class="badge bg-warning-subtle text-warning border border-warning-subtle rounded-pill px-2">Pending</span>`;
    return `<span class="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill px-2">Failed</span>`;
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
 * HB-01..HB-05: Header Balance Quick Overview (Read-only across all views when signed in)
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
                        title="Messaging Wallet Balance Overview (IST)">
                    <i class="fa-solid fa-wallet text-primary"></i>
                    <span class="d-none d-md-inline small fw-semibold">Wallet:</span>
                    <span class="fw-bold small">${totalDisplay}</span>
                    ${!h.active ? `<span class="badge bg-danger rounded-pill" style="font-size:0.6rem;">OFF</span>`
                        : hasWarn ? `<span class="se-w-pulse-dot" title="Action required in wallet"></span>` : ''}
                </button>
                <div class="dropdown-menu dropdown-menu-end shadow-lg border-0 p-3 se-w-header-menu" aria-labelledby="headerWalletDropdownBtn">
                    <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                        <div>
                            <div class="fw-bold small">Messaging Wallet</div>
                            <div class="text-muted" style="font-size: 0.7rem;">Read-only balance breakdown (IST)</div>
                        </div>
                        <span class="badge ${h.active ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} rounded-pill">
                            ${h.active ? 'Active' : 'Deactivated'}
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
                            <div class="small"><span class="fw-semibold text-success">Email · Free</span></div>
                            <div class="small text-success fw-semibold">${fmtNum(h.emailSentToday)} today</div>
                        </div>
                    </div>

                    <div class="p-2 rounded bg-light-subtle border mb-2">
                        <div class="d-flex justify-content-between small mb-1">
                            <span class="text-muted">Credit Line Used</span>
                            <span class="fw-semibold">${fmtNum(h.creditUsed)} / ${fmtNum(h.creditLimit)}</span>
                        </div>
                        <div class="progress" style="height: 5px;">
                            <div class="progress-bar ${Number(h.creditUsed) > 0 ? 'bg-danger' : 'bg-primary'}"
                                 style="width: ${Math.min(100, Math.round(((h.creditUsed || 0) * 100) / (h.creditLimit || 5000)))}%"></div>
                        </div>
                    </div>

                    <a href="#/wallet" class="btn btn-primary btn-sm w-100 fw-semibold rounded-pill">
                        View Wallet <i class="fa-solid fa-arrow-right ms-1"></i>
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

    container.innerHTML = `
        <div class="container py-5 text-center">
            <div class="spinner-border text-primary" role="status"></div>
            <div class="mt-2 text-muted small">Loading Messaging Wallet...</div>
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
                    <h5 class="fw-bold mb-1">Unable to load Wallet</h5>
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
        <div class="container-fluid px-lg-4 py-4 se-wallet-page">
            <!-- W-05: One-time Dismissible Cutover Announcement Banner -->
            ${!ov.bannerDismissed ? `
                <div class="alert se-w-cutover-banner d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 rounded-4 px-3 py-2">
                    <div class="d-flex align-items-center gap-2">
                        <span class="badge bg-primary rounded-pill">New Billing</span>
                        <span class="small fw-semibold">
                            Simplified 6-balance Messaging Wallet is live (<strong>SSign</strong>, <strong>ASign</strong> &amp; <strong>Notification</strong> across WhatsApp &amp; SMS). <strong>Email is Free</strong>.
                        </span>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <button class="btn btn-sm btn-outline-primary rounded-pill py-1 px-3 fw-semibold" id="btnWhatsChanging">
                            See what's changing
                        </button>
                        <button class="btn btn-sm btn-link text-muted text-decoration-none p-1" id="btnDismissWalletBanner" title="Dismiss">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>
            ` : ''}

            <!-- Wallet Header (D-09: Only one green Recharge button at top-right) -->
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                <div>
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <h3 class="fw-bold mb-0"><i class="fa-solid fa-wallet text-primary me-2"></i>Messaging Wallet</h3>
                        <span class="badge ${ov.active ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-danger-subtle text-danger border border-danger-subtle'} rounded-pill px-3 py-1">
                            ${ov.active ? 'Active' : 'Deactivated'}
                        </span>
                        <span class="badge bg-secondary-subtle text-secondary rounded-pill px-2 py-1" style="font-size:0.72rem;">
                            <i class="fa-regular fa-clock me-1"></i>${escapeHtml(ov.timezone)}
                        </span>
                    </div>
                    <div class="text-muted small mt-1">
                        Account: <strong>${escapeHtml(ov.accountName)}</strong> (${escapeHtml(ov.accountEmail)}) &bull; 1 unit = 1 message &bull; 6 paid balances + Free Email
                    </div>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <button class="btn btn-success fw-semibold rounded-pill px-4 py-2 shadow-sm se-w-recharge-btn" id="btnOpenRechargeModal" ${!ov.active ? 'disabled title="Reactivate wallet to recharge"' : ''}>
                        <i class="fa-solid fa-bolt me-2"></i>Recharge
                    </button>
                </div>
            </div>

            ${!ov.active ? `
                <div class="alert alert-danger rounded-4 d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                    <div class="small">
                        <strong><i class="fa-solid fa-ban me-1"></i>Wallet Deactivated:</strong>
                        Paid WhatsApp and SMS sends are blocked. <strong>Email remains Free &amp; unblocked</strong>, and unit refunds continue normally.
                    </div>
                    <button class="btn btn-sm btn-outline-danger rounded-pill fw-semibold" id="btnReactivateBanner">Reactivate Wallet</button>
                </div>
            ` : ''}

            <!-- D-10: 5 Main Tabs -->
            <ul class="nav nav-pills se-w-tabs mb-4 gap-2" role="tablist">
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'dashboard' ? 'active' : ''}" data-wtab="dashboard">
                        <i class="fa-solid fa-gauge-high me-1"></i>Dashboard
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'recharge' ? 'active' : ''}" data-wtab="recharge">
                        <i class="fa-solid fa-receipt me-1"></i>Recharge History <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.recharge}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'consumption' ? 'active' : ''}" data-wtab="consumption">
                        <i class="fa-solid fa-paper-plane me-1"></i>Consumption History <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.consumption}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'refund' ? 'active' : ''}" data-wtab="refund">
                        <i class="fa-solid fa-rotate-left me-1"></i>Refund History <span class="badge bg-secondary-subtle text-secondary ms-1">${counts.refund}</span>
                    </button>
                </li>
                <li class="nav-item">
                    <button class="nav-link ${walletState.activeTab === 'alerts' ? 'active' : ''}" data-wtab="alerts">
                        <i class="fa-solid fa-bell me-1"></i>Alerts &amp; Limits
                    </button>
                </li>
            </ul>

            <div id="walletTabBody"></div>

            <!-- Subtle Sandbox & Presentation Controls (so live accounts stay clean while demos can test FRD TC-01..TC-21) -->
            <div class="card border rounded-4 p-3 mt-4 se-w-demo-bar">
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div class="small text-muted">
                        <i class="fa-solid fa-flask text-primary me-1"></i>
                        <strong>Wallet Simulation &amp; Demo Controls:</strong> Test FRD scenarios (Acme dataset, negative balance credit line settlement, wallet deactivation).
                    </div>
                    <div class="d-flex flex-wrap gap-2">
                        <button class="btn btn-xs btn-outline-primary rounded-pill px-3 py-1" id="btnLoadAcmeDemo">
                            <i class="fa-solid fa-database me-1"></i>Load Acme FRD Demo Dataset
                        </button>
                        <button class="btn btn-xs btn-outline-warning rounded-pill px-3 py-1" id="btnToggleNegativeDemo">
                            <i class="fa-solid fa-arrow-trend-down me-1"></i>Toggle Negative Balance (-1,200)
                        </button>
                        <button class="btn btn-xs btn-outline-danger rounded-pill px-3 py-1" id="btnToggleWalletActive">
                            <i class="fa-solid fa-power-off me-1"></i>${ov.active ? 'Deactivate Wallet' : 'Activate Wallet'}
                        </button>
                    </div>
                </div>
            </div>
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
    if (rechargeBtn) {
        rechargeBtn.addEventListener('click', () => openRechargeModal(container, showToast));
    }

    const whatsBtn = container.querySelector('#btnWhatsChanging');
    if (whatsBtn) {
        whatsBtn.addEventListener('click', () => openWhatsChangingModal());
    }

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
    if (reactivateBtn) {
        reactivateBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletStatus(), 'Wallet status updated.'));
    }

    const toggleActiveBtn = container.querySelector('#btnToggleWalletActive');
    if (toggleActiveBtn) {
        toggleActiveBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletStatus(), 'Wallet status updated.'));
    }

    const acmeBtn = container.querySelector('#btnLoadAcmeDemo');
    if (acmeBtn) {
        acmeBtn.addEventListener('click', () => reloadAndRefresh(() => api.loadWalletAcmeDemo(), 'Loaded Acme Retail FRD Demo Dataset (42,500 units, legacy & refund examples).'));
    }

    const negBtn = container.querySelector('#btnToggleNegativeDemo');
    if (negBtn) {
        negBtn.addEventListener('click', () => reloadAndRefresh(() => api.toggleWalletNegativeDemo(), 'Toggled negative balance on WhatsApp · ASign for testing.'));
    }
}

function renderDashboardTab(tabBody) {
    const ov = walletState.overview;
    const balances = ov.balances || [];
    const waBalances = balances.filter(b => b.channel === 'WHATSAPP');
    const smsBalances = balances.filter(b => b.channel === 'SMS');
    const trend = ov.trend14d || [];
    const maxTrend = Math.max(10, ...trend.map(t => Number(t.total || 0)));
    const totalChannelUnits = Math.max(1, Math.max(0, Number(ov.whatsappUnits)) + Math.max(0, Number(ov.smsUnits)));
    const waPct = Math.round((Math.max(0, Number(ov.whatsappUnits)) * 100) / totalChannelUnits);
    const smsPct = 100 - waPct;
    const creditPct = Math.min(100, Math.round(((ov.creditUsed || 0) * 100) / (ov.creditLimit || 5000)));

    tabBody.innerHTML = `
        <!-- D-02: 4 KPI Cards -->
        <div class="row g-3 mb-4">
            <div class="col-sm-6 col-xl-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small fw-semibold">Total Available Units</div>
                    <div class="fs-3 fw-bold mt-1 ${Number(ov.totalUnits) < 0 ? 'text-danger' : ''}">${fmtNum(ov.totalUnits)}</div>
                    <div class="small text-muted mt-1">Across 6 paid balances (WA + SMS)</div>
                </div>
            </div>
            <div class="col-sm-6 col-xl-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small fw-semibold">Consumed (Last 7 Days)</div>
                    <div class="fs-3 fw-bold mt-1 text-primary">${fmtNum(ov.consumed7d)}</div>
                    <div class="small text-muted mt-1">1 unit = 1 delivered/sent message</div>
                </div>
            </div>
            <div class="col-sm-6 col-xl-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small fw-semibold">Refunded (Last 30 Days)</div>
                    <div class="fs-3 fw-bold mt-1 text-success">${fmtNum(ov.refunded30d)}</div>
                    <div class="small text-muted mt-1">Auto-credited to original channel/type</div>
                </div>
            </div>
            <div class="col-sm-6 col-xl-3">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100 se-w-kpi-card">
                    <div class="text-muted small fw-semibold">Next Expiry (IST)</div>
                    <div class="fs-4 fw-bold mt-1">${escapeHtml(ov.soonestExpiryFormatted)}</div>
                    <div class="small text-muted mt-1">Per-balance validity applies</div>
                </div>
            </div>
        </div>

        <!-- Needs Attention Section -->
        ${(ov.needsAttention && ov.needsAttention.length > 0) ? `
            <div class="card border-0 shadow-sm rounded-4 p-3 mb-4 se-w-attention-card">
                <div class="d-flex align-items-center gap-2 mb-2">
                    <i class="fa-solid fa-triangle-exclamation text-warning"></i>
                    <h6 class="fw-bold mb-0">Needs Attention (${ov.needsAttention.length})</h6>
                </div>
                <div class="d-flex flex-column gap-2">
                    ${ov.needsAttention.map(a => `
                        <div class="alert alert-${a.severity === 'danger' ? 'danger' : 'warning'} mb-0 py-2 px-3 rounded-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                            <div class="small">
                                <span class="badge bg-${a.severity === 'danger' ? 'danger' : 'warning'} text-${a.severity === 'danger' ? 'white' : 'dark'} me-2">${escapeHtml(a.code)}</span>
                                <strong>${escapeHtml(a.title)}</strong>
                                <div class="text-muted" style="font-size:0.78rem;">${escapeHtml(a.subtitle)}</div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : ''}

        <!-- D-03: 6 Paid Channel x Message Type Balance Cards + D-08 Email Free -->
        <div class="row g-3 mb-4">
            <div class="col-lg-6">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100">
                    <div class="d-flex align-items-center justify-content-between mb-3">
                        <h6 class="fw-bold mb-0"><i class="fa-brands fa-whatsapp text-success me-2"></i>WhatsApp Balances (3 Types)</h6>
                        <span class="small text-muted fw-semibold">Total: ${fmtNum(ov.whatsappUnits)}</span>
                    </div>
                    <div class="row g-2">
                        ${waBalances.map(renderBalanceMiniCard).join('')}
                    </div>
                </div>
            </div>
            <div class="col-lg-6">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100">
                    <div class="d-flex align-items-center justify-content-between mb-3">
                        <h6 class="fw-bold mb-0"><i class="fa-solid fa-comment-sms text-primary me-2"></i>SMS Balances (3 Types)</h6>
                        <span class="small text-muted fw-semibold">Total: ${fmtNum(ov.smsUnits)}</span>
                    </div>
                    <div class="row g-2">
                        ${smsBalances.map(renderBalanceMiniCard).join('')}
                    </div>
                </div>
            </div>
        </div>

        <!-- Email Free Strip (E-01..E-03, D-08) -->
        <div class="card border-0 shadow-sm rounded-4 p-3 mb-4 se-w-email-free-card">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
                <div class="d-flex align-items-center gap-3">
                    <div class="se-w-email-icon"><i class="fa-regular fa-envelope fs-5"></i></div>
                    <div>
                        <div class="d-flex align-items-center gap-2">
                            <span class="fw-bold">Email</span>
                            <span class="badge bg-success rounded-pill px-2">Free · 0 units deducted</span>
                        </div>
                        <div class="small text-muted">No package, expiry, spend limits, or alerts. Unblocked even when wallet is deactivated.</div>
                    </div>
                </div>
                <div class="d-flex gap-4">
                    <div>
                        <div class="text-muted" style="font-size:0.75rem;">Sent Today (Free)</div>
                        <div class="fw-bold fs-5">${fmtNum(ov.email?.sentToday)}</div>
                    </div>
                    <div>
                        <div class="text-muted" style="font-size:0.75rem;">Sent This Month (Free)</div>
                        <div class="fw-bold fs-5">${fmtNum(ov.email?.sentMonth)}</div>
                    </div>
                </div>
            </div>
        </div>

        <!-- D-04, D-05, D-06: 14-Day Trend + Usage by Channel + Credit Line -->
        <div class="row g-3 mb-4">
            <div class="col-lg-7">
                <div class="card border-0 shadow-sm rounded-4 p-3 h-100">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <div>
                            <h6 class="fw-bold mb-0">14-Day Consumption Trend (IST)</h6>
                            <div class="small text-muted">WhatsApp vs SMS units consumed per day</div>
                        </div>
                        <div class="d-flex gap-3 small">
                            <span><span class="se-w-dot bg-success"></span> WhatsApp</span>
                            <span><span class="se-w-dot bg-primary"></span> SMS</span>
                        </div>
                    </div>
                    <div class="se-w-chart-wrap">
                        ${trend.map(pt => {
                            const waH = Math.round((Number(pt.whatsapp || 0) * 100) / maxTrend);
                            const smsH = Math.round((Number(pt.sms || 0) * 100) / maxTrend);
                            return `
                                <div class="se-w-bar-col" title="${escapeHtml(pt.label)}: WA ${fmtNum(pt.whatsapp)}, SMS ${fmtNum(pt.sms)}">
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
            <div class="col-lg-5 d-flex flex-column gap-3">
                <div class="card border-0 shadow-sm rounded-4 p-3">
                    <h6 class="fw-bold mb-2">Available Balance Share</h6>
                    <div class="progress rounded-pill mb-2" style="height: 12px;">
                        <div class="progress-bar bg-success" style="width:${waPct}%"></div>
                        <div class="progress-bar bg-primary" style="width:${smsPct}%"></div>
                    </div>
                    <div class="d-flex justify-content-between small">
                        <span><strong class="text-success">WhatsApp:</strong> ${fmtNum(ov.whatsappUnits)} (${waPct}%)</span>
                        <span><strong class="text-primary">SMS:</strong> ${fmtNum(ov.smsUnits)} (${smsPct}%)</span>
                    </div>
                </div>
                <div class="card border-0 shadow-sm rounded-4 p-3 flex-grow-1">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <h6 class="fw-bold mb-0">Credit Line Facility</h6>
                        <span class="badge ${Number(ov.creditUsed) > 0 ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'} rounded-pill">
                            Ceiling: ${fmtNum(ov.creditLimit)} units
                        </span>
                    </div>
                    <div class="small text-muted mb-2">Negative balance permitted per bucket up to credit limit floor; next recharge settles outstanding first.</div>
                    <div class="progress rounded-pill mb-2" style="height: 10px;">
                        <div class="progress-bar ${Number(ov.creditUsed) > 0 ? 'bg-danger' : 'bg-secondary'}" style="width:${creditPct}%"></div>
                    </div>
                    <div class="d-flex justify-content-between small">
                        <span>Used: <strong class="${Number(ov.creditUsed) > 0 ? 'text-danger' : ''}">${fmtNum(ov.creditUsed)}</strong></span>
                        <span>Available Credit: <strong>${fmtNum(ov.creditAvailable)}</strong></span>
                    </div>
                </div>
            </div>
        </div>

        <!-- D-07: Recent Activity -->
        <div class="card border-0 shadow-sm rounded-4 p-3">
            <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="fw-bold mb-0">Recent Wallet Activity</h6>
                <span class="small text-muted">Latest 6 events (IST)</span>
            </div>
            ${(ov.recentActivity && ov.recentActivity.length > 0) ? `
                <div class="table-responsive">
                    <table class="table table-hover align-middle mb-0 small">
                        <thead>
                            <tr>
                                <th>Date &amp; Time (IST)</th>
                                <th>Kind</th>
                                <th>Reference</th>
                                <th>Channel</th>
                                <th>Message Type</th>
                                <th class="text-end">Units</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${ov.recentActivity.map(tx => `
                                <tr>
                                    <td class="text-nowrap">${escapeHtml(tx.createdAtFormatted)}</td>
                                    <td><span class="badge bg-light text-dark border">${escapeHtml(tx.recordKind)}</span></td>
                                    <td class="fw-semibold">${escapeHtml(tx.referenceId)}</td>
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
                    No transactions recorded yet for this account. Send an invite or click <strong>Recharge</strong> (or load the Demo Dataset) to begin.
                </div>
            `}
        </div>
    `;
}

function renderBalanceMiniCard(b) {
    const units = Number(b.units || 0);
    const borderCls = b.isNegative || b.isExpired ? 'border-danger' : (b.isLow || b.expiringSoon ? 'border-warning' : '');
    const dailyPct = b.dailyLimit > 0 ? Math.min(100, Math.round((b.usedToday * 100) / b.dailyLimit)) : 0;

    return `
        <div class="col-md-4">
            <div class="border rounded-3 p-2 h-100 se-w-bal-mini ${borderCls}">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    ${typeBadgeHtml(b.messageType, b.messageTypeLabel, null)}
                    ${b.isNegative ? `<span class="badge bg-danger" style="font-size:0.65rem;">Negative</span>`
                        : b.isLow ? `<span class="badge bg-warning text-dark" style="font-size:0.65rem;">Low</span>`
                        : b.expiringSoon ? `<span class="badge bg-warning text-dark" style="font-size:0.65rem;">Expiring</span>` : ''}
                </div>
                <div class="fs-5 fw-bold mt-1 ${units < 0 ? 'text-danger' : ''}">${fmtNum(units)}</div>
                <div class="text-muted" style="font-size:0.72rem;">
                    ${b.expiryDate ? `Valid till ${escapeHtml(b.expiryFormatted)}` : 'Credit line active'}
                </div>
                <div class="mt-2">
                    <div class="d-flex justify-content-between text-muted" style="font-size:0.68rem;">
                        <span>Today</span>
                        <span>${fmtNum(b.usedToday)} / ${fmtNum(b.dailyLimit)}</span>
                    </div>
                    <div class="progress mt-1" style="height:4px;">
                        <div class="progress-bar ${dailyPct >= 90 ? 'bg-danger' : 'bg-primary'}" style="width:${dailyPct}%"></div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function renderHistoryTab(tabBody, kind, showToast) {
    const f = walletState.historyFilters[kind];
    const data = walletState.historyData[kind] || { items: [], totalCount: 0, filteredCount: 0 };
    const items = data.items || [];

    tabBody.innerHTML = `
        <div class="card border-0 shadow-sm rounded-4 p-3">
            <!-- HF-01..HF-06 Shared Filter & Export Bar -->
            <div class="row g-2 align-items-end mb-3 pb-3 border-bottom">
                <div class="col-md-3">
                    <label class="form-label small fw-semibold mb-1">Search</label>
                    <input type="text" class="form-control form-control-sm" id="hfSearch"
                           placeholder="Ref ID, campaign, payment..." value="${escapeHtml(f.search)}">
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small fw-semibold mb-1">Channel</label>
                    <select class="form-select form-select-sm" id="hfChannel">
                        <option value="ALL" ${f.channel === 'ALL' ? 'selected' : ''}>All Channels</option>
                        <option value="WHATSAPP" ${f.channel === 'WHATSAPP' ? 'selected' : ''}>WhatsApp</option>
                        <option value="SMS" ${f.channel === 'SMS' ? 'selected' : ''}>SMS</option>
                    </select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small fw-semibold mb-1">Message Type</label>
                    <select class="form-select form-select-sm" id="hfType">
                        <option value="ALL" ${f.messageType === 'ALL' ? 'selected' : ''}>All Types</option>
                        <option value="SSIGN" ${f.messageType === 'SSIGN' ? 'selected' : ''}>SSign</option>
                        <option value="ASIGN" ${f.messageType === 'ASIGN' ? 'selected' : ''}>ASign</option>
                        <option value="NOTIFICATION" ${f.messageType === 'NOTIFICATION' ? 'selected' : ''}>Notification</option>
                    </select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small fw-semibold mb-1">Status</label>
                    <select class="form-select form-select-sm" id="hfStatus">
                        <option value="ALL" ${f.status === 'ALL' ? 'selected' : ''}>All Statuses</option>
                        <option value="SUCCESSFUL" ${f.status === 'SUCCESSFUL' ? 'selected' : ''}>Successful</option>
                        <option value="PENDING" ${f.status === 'PENDING' ? 'selected' : ''}>Pending</option>
                        <option value="FAILED" ${f.status === 'FAILED' ? 'selected' : ''}>Failed</option>
                    </select>
                </div>
                ${kind === 'CONSUMPTION' ? `
                    <div class="col-6 col-md-3">
                        <label class="form-label small fw-semibold mb-1">Refund State</label>
                        <select class="form-select form-select-sm" id="hfRefundState">
                            <option value="ALL" ${f.refundState === 'ALL' ? 'selected' : ''}>All Refund States</option>
                            <option value="NOT_REFUNDED" ${f.refundState === 'NOT_REFUNDED' ? 'selected' : ''}>Not Refunded</option>
                            <option value="PARTIALLY_REFUNDED" ${f.refundState === 'PARTIALLY_REFUNDED' ? 'selected' : ''}>Partially Refunded</option>
                            <option value="FULLY_REFUNDED" ${f.refundState === 'FULLY_REFUNDED' ? 'selected' : ''}>Fully Refunded</option>
                        </select>
                    </div>
                ` : ''}
                <div class="col-6 col-md-2">
                    <label class="form-label small fw-semibold mb-1">From (IST)</label>
                    <input type="date" class="form-control form-control-sm" id="hfFrom" value="${escapeHtml(f.dateFrom)}">
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small fw-semibold mb-1">To (IST)</label>
                    <input type="date" class="form-control form-control-sm" id="hfTo" value="${escapeHtml(f.dateTo)}">
                </div>
                <div class="col-md-5 d-flex flex-wrap gap-2 justify-content-md-end ms-auto">
                    <button class="btn btn-sm btn-outline-secondary rounded-pill px-3" id="hfSortBtn">
                        <i class="fa-solid fa-arrow-${f.sortDir === 'DESC' ? 'down-wide-short' : 'up-short-wide'} me-1"></i>
                        ${f.sortDir === 'DESC' ? 'Newest First' : 'Oldest First'}
                    </button>
                    <button class="btn btn-sm btn-outline-secondary rounded-pill px-3" id="hfClearBtn">Clear filters</button>
                    <button class="btn btn-sm btn-primary rounded-pill px-3 fw-semibold" id="hfExportCsvBtn">
                        <i class="fa-solid fa-download me-1"></i>Export CSV
                    </button>
                </div>
            </div>

            <div class="d-flex justify-content-between align-items-center mb-2 small text-muted">
                <span>Showing <strong>${data.filteredCount}</strong> of <strong>${data.totalCount}</strong> records</span>
                <span>All timestamps in IST (UTC+5:30)</span>
            </div>

            ${items.length === 0 ? `
                <div class="text-center py-5">
                    <i class="fa-regular fa-folder-open fs-2 text-muted mb-2 d-block"></i>
                    <div class="fw-semibold">No records match these filters.</div>
                    <button class="btn btn-sm btn-link mt-1" id="hfEmptyResetBtn">Clear filters</button>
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
        f.dateFrom = tabBody.querySelector('#hfFrom').value;
        f.dateTo = tabBody.querySelector('#hfTo').value;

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
    tabBody.querySelector('#hfClearBtn').addEventListener('click', resetFilters);
    const emptyReset = tabBody.querySelector('#hfEmptyResetBtn');
    if (emptyReset) emptyReset.addEventListener('click', resetFilters);

    tabBody.querySelector('#hfExportCsvBtn').addEventListener('click', () => {
        exportHistoryCsv(kind, items);
        if (showToast) showToast(`Exported ${items.length} filtered ${kind.toLowerCase()} row(s) to CSV.`, 'success');
    });
}

function renderHistoryTable(kind, items) {
    if (kind === 'RECHARGE') {
        return `
            <div class="table-responsive">
                <table class="table table-hover align-middle small mb-0">
                    <thead>
                        <tr>
                            <th>Date &amp; Time (IST)</th>
                            <th>Recharge ID</th>
                            <th>Package</th>
                            <th>Channel</th>
                            <th>Message Type</th>
                            <th class="text-end">Units</th>
                            <th class="text-end">Amount</th>
                            <th>Payment Ref</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map(tx => `
                            <tr>
                                <td class="text-nowrap">${escapeHtml(tx.createdAtFormatted)}</td>
                                <td class="fw-semibold">${escapeHtml(tx.referenceId)}</td>
                                <td>
                                    ${escapeHtml(tx.packageName || '—')}
                                    ${Number(tx.appliedToOutstanding) > 0 ? `<div class="text-danger" style="font-size:0.72rem;">Applied to outstanding: ${fmtNum(tx.appliedToOutstanding)} units</div>` : ''}
                                    ${tx.failureReason ? `<div class="text-danger" style="font-size:0.72rem;">${escapeHtml(tx.failureReason)}</div>` : ''}
                                </td>
                                <td>${channelChipHtml(tx.channel, tx.channelLabel)}</td>
                                <td>${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}</td>
                                <td class="text-end fw-bold text-success">+${fmtNum(tx.units)}</td>
                                <td class="text-end fw-semibold">${fmtInr(tx.amountInr)}</td>
                                <td><code>${escapeHtml(tx.paymentRef || '—')}</code></td>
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
                            <th>Date &amp; Time (IST)</th>
                            <th>Charge Ref</th>
                            <th>Source / Campaign ID</th>
                            <th>Channel</th>
                            <th>Message Type</th>
                            <th class="text-end">Units</th>
                            <th>Refund State</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.map(tx => `
                            <tr>
                                <td class="text-nowrap">${escapeHtml(tx.createdAtFormatted)}</td>
                                <td class="fw-semibold">${escapeHtml(tx.referenceId)}</td>
                                <td>
                                    <span class="fw-semibold">${escapeHtml(tx.sourceId || '—')}</span>
                                    ${tx.sourceKind ? `<span class="text-muted ms-1">(${escapeHtml(tx.sourceKind)})</span>` : ''}
                                    ${tx.failureReason ? `<div class="text-danger" style="font-size:0.72rem;">${escapeHtml(tx.failureReason)}</div>` : ''}
                                </td>
                                <td>${channelChipHtml(tx.channel, tx.channelLabel)}</td>
                                <td>${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}</td>
                                <td class="text-end fw-bold text-primary">-${fmtNum(tx.units)}</td>
                                <td>
                                    ${tx.refundState === 'FULLY_REFUNDED'
                                        ? `<span class="badge bg-info-subtle text-info rounded-pill">Fully Refunded (${fmtNum(tx.refundedUnits)})</span>`
                                        : tx.refundState === 'PARTIALLY_REFUNDED'
                                            ? `<span class="badge bg-warning-subtle text-warning rounded-pill">Partially Refunded (${fmtNum(tx.refundedUnits)}/${fmtNum(tx.units)})</span>`
                                            : `<span class="text-muted">Not Refunded</span>`}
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
                        <th>Date &amp; Time (IST)</th>
                        <th>Refund ID</th>
                        <th>Original Charge Ref</th>
                        <th>Trigger</th>
                        <th>Channel</th>
                        <th>Message Type</th>
                        <th class="text-end">Credited Units</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(tx => `
                        <tr>
                            <td class="text-nowrap">${escapeHtml(tx.createdAtFormatted)}</td>
                            <td class="fw-semibold">${escapeHtml(tx.referenceId)}</td>
                            <td><code>${escapeHtml(tx.originalChargeRef || '—')}</code></td>
                            <td><span class="badge bg-light text-dark border">${escapeHtml(tx.refundTrigger || 'SEND_FAILURE')}</span></td>
                            <td>${channelChipHtml(tx.channel, tx.channelLabel)}</td>
                            <td>${typeBadgeHtml(tx.messageType, tx.messageTypeLabel, tx.legacyType)}</td>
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
        headers = ['Date IST', 'Recharge ID', 'Package', 'Channel', 'Message Type', 'Legacy Mapping', 'Units', 'Applied To Outstanding', 'Amount INR', 'Payment Ref', 'Status'];
        rows = items.map(t => [t.createdAtFormatted, t.referenceId, t.packageName, t.channelLabel, t.messageTypeLabel, t.legacyType || '', t.units, t.appliedToOutstanding, t.amountInr, t.paymentRef, t.status]);
    } else if (kind === 'CONSUMPTION') {
        headers = ['Date IST', 'Charge Ref', 'Source ID', 'Source Kind', 'Channel', 'Message Type', 'Legacy Mapping', 'Units', 'Refund State', 'Refunded Units', 'Status', 'Failure Reason'];
        rows = items.map(t => [t.createdAtFormatted, t.referenceId, t.sourceId, t.sourceKind, t.channelLabel, t.messageTypeLabel, t.legacyType || '', t.units, t.refundState, t.refundedUnits, t.status, t.failureReason || '']);
    } else {
        headers = ['Date IST', 'Refund ID', 'Original Charge Ref', 'Trigger', 'Channel', 'Message Type', 'Legacy Mapping', 'Credited Units', 'Status'];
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
        <div class="card border-0 shadow-sm rounded-4 p-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h6 class="fw-bold mb-0">Alerts &amp; Spend Limits (6 Paid Balances)</h6>
                    <div class="small text-muted">
                        Resets at midnight IST &amp; 1st of month IST.
                        ${isAdmin ? '<span class="text-success fw-semibold">Admin Mode: You can customize thresholds &amp; caps below.</span>'
                            : '<span class="text-muted">View-only (only Admins can edit thresholds &amp; limits).</span>'}
                    </div>
                </div>
                <span class="badge bg-success-subtle text-success rounded-pill px-3 py-2">
                    <i class="fa-regular fa-envelope me-1"></i>Email · Free (No limits or alerts needed)
                </span>
            </div>

            <div class="table-responsive">
                <table class="table align-middle small mb-0">
                    <thead>
                        <tr>
                            <th>Channel</th>
                            <th>Message Type</th>
                            <th class="text-end">Current Balance</th>
                            <th class="text-end">Low-Balance Threshold</th>
                            <th>Daily Usage / Cap</th>
                            <th>Monthly Usage / Cap</th>
                            ${isAdmin ? '<th class="text-end">Action</th>' : ''}
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(r => `
                            <tr>
                                <td>${channelChipHtml(r.channel, r.channelLabel)}</td>
                                <td>${typeBadgeHtml(r.messageType, r.messageTypeLabel, null)}</td>
                                <td class="text-end fw-bold ${Number(r.units) < 0 ? 'text-danger' : ''}">${fmtNum(r.units)}</td>
                                <td class="text-end">
                                    ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end d-inline-block" style="width:105px" data-al-th="${r.channel}:${r.messageType}" value="${r.lowBalanceThreshold}">`
                                        : fmtNum(r.lowBalanceThreshold)}
                                </td>
                                <td style="min-width: 170px;">
                                    <div class="d-flex justify-content-between align-items-center mb-1">
                                        <span>${fmtNum(r.usedToday)} used</span>
                                        ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end" style="width:95px" data-al-day="${r.channel}:${r.messageType}" value="${r.dailyLimit}">`
                                            : `<span class="fw-semibold">/ ${fmtNum(r.dailyLimit)}</span>`}
                                    </div>
                                    <div class="progress" style="height:5px;">
                                        <div class="progress-bar ${r.dailyPct >= 90 ? 'bg-danger' : 'bg-primary'}" style="width:${r.dailyPct}%"></div>
                                    </div>
                                </td>
                                <td style="min-width: 180px;">
                                    <div class="d-flex justify-content-between align-items-center mb-1">
                                        <span>${fmtNum(r.usedThisMonth)} used</span>
                                        ${isAdmin ? `<input type="number" class="form-control form-control-sm text-end" style="width:105px" data-al-mon="${r.channel}:${r.messageType}" value="${r.monthlyLimit}">`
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
                    if (showToast) showToast(`Updated alerts & caps for ${channel} · ${messageType}`, 'success');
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
                            <h5 class="modal-title fw-bold mb-0"><i class="fa-solid fa-bolt text-success me-2"></i>Recharge Messaging Balance</h5>
                            <div class="small text-muted">Choose a package (SSign, ASign, or Notification). Email is always free.</div>
                        </div>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body p-4">
                        <div class="row g-4">
                            <div class="col-lg-8">
                                <div class="d-flex flex-wrap gap-2 mb-3">
                                    <select class="form-select form-select-sm w-auto" id="rchFilterChannel">
                                        <option value="ALL">All Channels (WhatsApp + SMS)</option>
                                        <option value="WHATSAPP">WhatsApp Only</option>
                                        <option value="SMS">SMS Only</option>
                                    </select>
                                    <select class="form-select form-select-sm w-auto" id="rchFilterType">
                                        <option value="ALL">All Message Types</option>
                                        <option value="SSIGN">SSign</option>
                                        <option value="ASIGN">ASign</option>
                                        <option value="NOTIFICATION">Notification</option>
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
                        <div class="mb-2">${typeBadgeHtml(p.messageType, p.messageType === 'SSIGN' ? 'SSign' : p.messageType === 'ASIGN' ? 'ASign' : 'Notification', null)}</div>
                        <div class="d-flex justify-content-between align-items-baseline pt-2 border-top mt-auto">
                            <div>
                                <div class="fw-bold text-success fs-5">${fmtNum(p.units)} <span class="small fw-normal text-muted">units</span></div>
                                <div class="text-muted" style="font-size:0.72rem;">Validity: ${p.validityDays} days</div>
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
            <h6 class="fw-bold mb-3">Order Summary</h6>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Package</span>
                <span class="fw-semibold text-end">${escapeHtml(pkg.name)}</span>
            </div>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Target Bucket</span>
                <span>${pkg.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'} · ${pkg.messageType}</span>
            </div>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Current Balance</span>
                <span class="fw-semibold ${current < 0 ? 'text-danger' : ''}">${fmtNum(current)} units</span>
            </div>
            <div class="small mb-2 d-flex justify-content-between">
                <span class="text-muted">Package Credits</span>
                <span class="fw-bold text-success">+${fmtNum(pkg.units)} units</span>
            </div>
            ${outstanding > 0 ? `
                <div class="alert alert-warning py-2 px-2 small mb-2">
                    <i class="fa-solid fa-circle-info me-1"></i>
                    <strong>${fmtNum(outstanding)} units</strong> applied to settle outstanding negative balance first.
                </div>
            ` : ''}
            <hr class="my-2">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="small fw-semibold">Balance After Recharge</span>
                <span class="fw-bold fs-5 text-primary">${fmtNum(after)} units</span>
            </div>
            <div class="d-flex justify-content-between small text-muted mb-3">
                <span>New Expiry Date (IST)</span>
                <span class="fw-semibold">${newExpStr}</span>
            </div>
            <div class="d-flex justify-content-between align-items-center p-2 rounded bg-white border mb-3">
                <span class="small fw-semibold">Total Payable</span>
                <span class="fw-bold fs-5">${fmtInr(pkg.priceInr)}</span>
            </div>
            <button class="btn btn-success w-100 fw-semibold rounded-pill py-2" id="btnConfirmRecharge">
                <i class="fa-solid fa-shield-halved me-2"></i>Pay ${fmtInr(pkg.priceInr)} &amp; Credit Instant
            </button>
            <div class="text-center text-muted mt-2" style="font-size:0.7rem;">
                Simulated Razorpay checkout &bull; Immediate credit &amp; Recharge History entry
            </div>
        `;

        sumPanel.querySelector('#btnConfirmRecharge').addEventListener('click', async () => {
            const btn = sumPanel.querySelector('#btnConfirmRecharge');
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Processing...';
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
                btn.innerHTML = `<i class="fa-solid fa-shield-halved me-2"></i>Pay ${fmtInr(pkg.priceInr)} &amp; Credit Instant`;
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
                        <h5 class="modal-title fw-bold mb-0"><i class="fa-solid fa-arrows-left-right text-primary me-2"></i>What's Changing in Messaging Billing</h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body p-4">
                        <p class="small text-muted mb-3">
                            We simplified our messaging wallet from 8 legacy combinations (across Promotional, Service, OTP, and Notification) into <strong>6 clear paid balances</strong> + <strong>Free Email</strong>:
                        </p>
                        <div class="table-responsive mb-3">
                            <table class="table table-bordered small align-middle mb-0">
                                <thead class="table-light">
                                    <tr>
                                        <th>Channel</th>
                                        <th>Previous Types</th>
                                        <th>New Simplified Types</th>
                                        <th>Notes</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td><strong>WhatsApp</strong></td>
                                        <td>Promotional, Service, OTP, Notification (4)</td>
                                        <td><span class="fw-semibold text-primary">SSign, ASign, Notification (3)</span></td>
                                        <td>Promotional &rarr; SSign; OTP &rarr; Notification; ASign added for Aadhaar signing</td>
                                    </tr>
                                    <tr>
                                        <td><strong>SMS</strong></td>
                                        <td>Promotional, Service, OTP, Notification (4)</td>
                                        <td><span class="fw-semibold text-primary">SSign, ASign, Notification (3)</span></td>
                                        <td>Separate low-balance thresholds, spend caps &amp; validity per bucket</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Email</strong></td>
                                        <td>Tracked with paid buckets</td>
                                        <td><span class="badge bg-success">Free (0 units)</span></td>
                                        <td>No packages, expiry, or limits; never blocked even if wallet is deactivated</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <div class="alert alert-info small mb-0 rounded-3">
                            <strong>No credits lost:</strong> Historical transactions prior to cutover remain viewable in History tagged with <code>Legacy · was Promotional</code> or <code>Legacy · was OTP</code>.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
    new window.bootstrap.Modal(document.getElementById('seWhatsChangingModal')).show();
}
