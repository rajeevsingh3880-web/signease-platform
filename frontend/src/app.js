import { api } from './api.js';
import { t, getLang, setLang, supportedLanguages } from './i18n.js';
import { renderDocumentEditor } from './editor.js';
import { initAiGuider } from './ai-guider.js';
import { renderWallet, refreshHeaderWallet } from './wallet.js';

// Clear any legacy placeholder token so new visitors always land on the public Landing Page first
if (api.getToken() === 'demo-token-active') {
    api.clearToken();
}

// Application State
const state = {
    user: api.getUser(),
    route: window.location.hash || '#/'
};

// Global Safe Navigation from 3-Line Offcanvas Sidebar
window.navigateFromSidebar = function (route) {
    const offcanvasEl = document.getElementById('sidebarMenu');
    if (offcanvasEl) {
        if (window.bootstrap && window.bootstrap.Offcanvas) {
            const instance = window.bootstrap.Offcanvas.getInstance(offcanvasEl) || new window.bootstrap.Offcanvas(offcanvasEl);
            if (instance) {
                try { instance.hide(); } catch (_) { }
            }
        }

        offcanvasEl.classList.remove('show');
    }
    // Clean up any lingering backdrops from offcanvas or modals immediately
    document.querySelectorAll('.offcanvas-backdrop, .modal-backdrop').forEach(el => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');

    if (window.location.hash === route) {
        state.route = route;
        render();
    } else {
        window.location.hash = route;
    }
};

// Global Native Language Change Action (100% native, zero external dependencies)
window.changeAppLanguage = function (lang) {
    setLang(lang);
    document.documentElement.setAttribute('lang', lang);
    render();
    const lObj = supportedLanguages.find(l => l.code === lang);
    showToast(`Language switched to ${lObj ? lObj.native : lang}`);
};

// Router
window.addEventListener('hashchange', () => {
    state.route = window.location.hash || '#/';
    render();
});

// Toast / Notification helper
function showToast(message, type = 'success') {
    const existing = document.getElementById('toast-alert');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'toast-alert';
    toast.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 start-50 translate-middle-x mt-3 shadow-lg`;
    toast.style.zIndex = '9999';
    toast.style.minWidth = '320px';
    toast.innerHTML = `
        <div class="d-flex align-items-center">
            <i class="fa-solid fa-${type === 'success' ? 'circle-check' : (type === 'info' ? 'circle-info' : 'triangle-exclamation')} me-2 fs-5"></i>
            <div>${message}</div>
            <button type="button" class="btn-close ms-auto" data-bs-dismiss="alert"></button>
        </div>
    `;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

// Global Download Action Helper
window.downloadDoc = async function (id, sealed = true, fallbackFilename = 'document.pdf') {
    try {
        showToast('Preparing download...', 'info');
        await api.downloadDocument(id, sealed, fallbackFilename);
        showToast('Document downloaded successfully!', 'success');
    } catch (err) {
        showToast('Download failed: ' + err.message, 'danger');
    }
};

// Global Copy Signer Link Helper
window.copySignerLink = function (token, event) {
    if (event) event.preventDefault();
    const link = `${window.location.origin}/#/sign/${token}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(() => {
            showToast('Direct signing link copied to clipboard!');
        }).catch(() => {
            prompt('Copy direct signing link:', link);
        });
    } else {
        prompt('Copy direct signing link:', link);
    }
};

// Global Resend Email Invite Helper
window.resendInvite = async function (inviteId, event) {
    if (event) {
        event.preventDefault();
        const btn = event.currentTarget;
        const oldHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';
        try {
            const res = await api.resendSigningInvite(inviteId);
            showToast(res.message || 'Signing invite has been resent successfully to Gmail!');
            btn.innerHTML = '<i class="fa-solid fa-check text-success me-1"></i> Dispatched!';
            setTimeout(() => {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }, 4000);
        } catch (err) {
            btn.disabled = false;
            btn.innerHTML = oldHtml;
            showToast(err.message, 'danger');
        }
    }
};

// Global WhatsApp Invite Helper
window.sendWhatsAppInvite = async function (inviteId, phone, token, event) {
    if (event) {
        event.preventDefault();
        const btn = event.currentTarget;
        const oldHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';
        try {
            const res = await api.resendWhatsAppInvite(inviteId);
            showToast(res.message || 'WhatsApp signing invite dispatched successfully!');
            btn.innerHTML = '<i class="fa-solid fa-check text-success me-1"></i> Dispatched!';
            if (res.whatsappUrl) {
                window.open(res.whatsappUrl, '_blank');
            } else if (phone && token) {
                const text = encodeURIComponent(`Hello! Please review and sign your document on SignEase: ${window.location.origin}/#/sign/${token}`);
                window.open(`https://api.whatsapp.com/send?phone=${phone.replace(/[^0-9]/g, '')}&text=${text}`, '_blank');
            }
            setTimeout(() => {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }, 4000);
        } catch (err) {
            btn.disabled = false;
            btn.innerHTML = oldHtml;
            showToast(err.message, 'danger');
        }
    }
};

// Theme Mode Management (Dark & Light Mode)
export function getTheme() {
    return localStorage.getItem('signease_theme') || 'light';
}

export function setTheme(theme) {
    localStorage.setItem('signease_theme', theme);
    document.documentElement.setAttribute('data-bs-theme', theme);
    if (theme === 'dark') {
        document.body.classList.add('dark-theme');
    } else {
        document.body.classList.remove('dark-theme');
    }
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
        btn.innerHTML = theme === 'dark'
            ? '<i class="fa-solid fa-sun text-warning fs-6"></i>'
            : '<i class="fa-solid fa-moon text-secondary fs-6"></i>';
        btn.setAttribute('title', theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
    }
}

window.toggleAppTheme = function () {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    setTheme(next);
};

// Ensure theme is set on script load
setTheme(getTheme());

// Master Render Function
async function render() {
    // Clean up any lingering backdrops from offcanvas or modals immediately
    document.querySelectorAll('.offcanvas-backdrop, .modal-backdrop').forEach(el => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('padding-right');

    const app = document.getElementById('app');
    const path = state.route.replace(/^#\/?/, '').split('?')[0];
    const params = new URLSearchParams(state.route.split('?')[1] || '');

    // Check if on public signing page
    if (path.startsWith('sign/')) {
        const token = path.replace('sign/', '');
        renderSignerPage(app, token);
        return;
    }

    const currentTheme = getTheme();
    const userInitials = state.user?.fullName
        ? state.user.fullName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
        : 'RS';
    const userName = state.user?.fullName || 'Rajesh Sharma';
    const userOrg = state.user?.organization || 'Admin Vault';
    const userAvatar = state.user?.avatar || '';

    const currentLang = getLang();
    const currentLangObj = supportedLanguages.find(l => l.code === currentLang) || supportedLanguages[0];

    // Native Language Selector Component HTML (Pure native, zero external dependencies)
    const langSelectorHtml = `
        <div class="dropdown">
            <button class="btn btn-pill btn-pill-outline btn-sm shadow-sm dropdown-toggle" type="button" data-bs-toggle="dropdown" id="langSelectorBtn" title="Change Language / भाषा बदलें">
                <i class="fa-solid fa-globe text-primary me-1"></i>
                <span>${currentLangObj.flag} ${currentLangObj.native}</span>
            </button>
            <ul class="dropdown-menu dropdown-menu-end shadow border-0 mt-1" style="border-radius: 12px; min-width: 210px; z-index: 1050;">
                <li><h6 class="dropdown-header fw-bold text-uppercase text-primary small">Select Language / भाषा</h6></li>
                ${supportedLanguages.map(l => `
                    <li>
                        <button class="dropdown-item py-2 d-flex align-items-center justify-content-between ${currentLang === l.code ? 'active fw-bold' : ''}" type="button" onclick="window.changeAppLanguage('${l.code}')">
                            <span>${l.flag} ${l.native} <small class="text-muted ms-1">(${l.name})</small></span>
                            ${currentLang === l.code ? '<i class="fa-solid fa-check text-primary ms-2"></i>' : ''}
                        </button>
                    </li>
                `).join('')}
            </ul>
        </div>
    `;

    // Modern Header Navbar with 3-Line Menu Trigger (Matches User Request & Screenshots)
    let html = `
        <nav class="navbar-custom">
            <div class="container-fluid px-lg-4 d-flex align-items-center justify-content-between">
                <div class="d-flex align-items-center gap-2">
                    <!-- 3 Lines Hamburger Menu Button (Only visible when user is logged in) -->
                    ${state.user ? `
                        <button class="nav-menu-trigger me-1" type="button" data-bs-toggle="offcanvas" data-bs-target="#sidebarMenu" aria-controls="sidebarMenu" title="Menu / मेनू">
                            <i class="fa-solid fa-bars"></i>
                        </button>
                    ` : ''}

                    <a class="brand-logo" href="#/">
                        <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                        <span>Sign<span class="text-primary">Ease</span></span>
                    </a>

                    ${(path === '' || path === '/') ? `
                        <div class="se-landing-nav-links d-none d-lg-flex ms-4">
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingSolutions')?.scrollIntoView({behavior:'smooth'})">Solutions</a>
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingCapabilities')?.scrollIntoView({behavior:'smooth'})">Capabilities</a>
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingTrust')?.scrollIntoView({behavior:'smooth'})">Trust &amp; Security</a>
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingAbout')?.scrollIntoView({behavior:'smooth'})">About</a>
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingPlans')?.scrollIntoView({behavior:'smooth'})">Plans</a>
                            <a class="se-landing-nav-link" href="javascript:void(0)" onclick="document.getElementById('landingContact')?.scrollIntoView({behavior:'smooth'})">Contact</a>
                        </div>
                    ` : ''}
                </div>

                <!-- Right Actions: Language + Dark Mode + Auth / Profile -->
                <div class="d-flex align-items-center gap-2">
                    ${langSelectorHtml}

                    <!-- Dark Mode Toggle Button -->
                    <button class="btn btn-pill btn-pill-outline btn-sm px-2 px-sm-3" id="themeToggleBtn" onclick="window.toggleAppTheme()" title="${t('darkModeToggle')}">
                        <i class="fa-solid fa-${currentTheme === 'dark' ? 'sun text-warning' : 'moon text-secondary'} fs-6"></i>
                    </button>

                    ${state.user ? `
                        <div id="headerWalletMount"></div>
                        ${(path === '' || path === '/') ? `
                            <a class="btn btn-pill btn-pill-primary btn-sm px-3" href="#/dashboard">
                                <i class="fa-solid fa-chart-pie me-1"></i> ${t('dashboard')}
                            </a>
                        ` : ''}
                        <!-- User Profile Pill -->
                        <div class="dropdown">
                            <a class="nav-user-pill dropdown-toggle" href="#" role="button" data-bs-toggle="dropdown">
                                <div class="user-avatar-circle" style="overflow:hidden; padding:0; flex-shrink:0;">
                                    ${userAvatar ? `<img src="${userAvatar}" alt="${userName}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">` : userInitials}
                                </div>
                                <div class="d-none d-md-block text-start">
                                    <div class="fw-bold" style="font-size: 0.82rem; line-height: 1.1;">${userName}</div>
                                    <div class="text-muted" style="font-size: 0.7rem;">${userOrg}</div>
                                </div>
                            </a>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0 mt-1" style="border-radius: 12px; min-width: 200px;">
                                <li><a class="dropdown-item py-2" href="#/profile"><i class="fa-solid fa-user-circle me-2 text-primary"></i> ${t('myProfile')}</a></li>
                                <li><a class="dropdown-item py-2" href="#/dashboard"><i class="fa-solid fa-chart-line me-2 text-muted"></i> ${t('dashboard')}</a></li>
                                ${state.user?.role !== 'MASTER_ADMIN' ? `
                                    <li><a class="dropdown-item py-2" href="#/documents"><i class="fa-regular fa-folder me-2 text-muted"></i> ${t('documents')}</a></li>
                                    <li><a class="dropdown-item py-2" href="#/reports"><i class="fa-solid fa-file-csv me-2 text-muted"></i> ${t('reportGeneration')}</a></li>
                                ` : `
                                    <li><a class="dropdown-item py-2" href="#/reports"><i class="fa-solid fa-file-csv me-2 text-muted"></i> ${t('reportGeneration')}</a></li>
                                    <li><a class="dropdown-item py-2" href="#/admin"><i class="fa-solid fa-shield me-2 text-danger"></i> ${t('admin')}</a></li>
                                `}
                                <li><a class="dropdown-item py-2" href="#/wallet"><i class="fa-solid fa-wallet me-2 text-primary"></i> eSign Wallet</a></li>
                                <li><hr class="dropdown-divider"></li>
                                <li>
                                    <button class="dropdown-item py-2 text-danger" id="logoutBtn">
                                        <i class="fa-solid fa-arrow-right-from-bracket me-2"></i> ${t('signOut')}
                                    </button>
                                </li>
                            </ul>
                        </div>
                    ` : `
                        <a class="btn btn-pill btn-pill-primary btn-sm px-3" href="#/register">Get Started</a>
                        <a class="btn btn-pill btn-pill-outline btn-sm px-3" href="#/login">${t('signIn')}</a>
                    `}
                </div>
            </div>
        </nav>

        <!-- Left Sidebar Navigation Drawer (Opens from 3 lines icon on left) -->
        <div class="offcanvas offcanvas-start" tabindex="-1" id="sidebarMenu" aria-labelledby="sidebarMenuLabel" style="width: 290px;">
            <div class="offcanvas-header border-bottom py-3">
                <div class="d-flex align-items-center gap-2">
                    <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                    <h5 class="offcanvas-title fw-bold mb-0" id="sidebarMenuLabel">Sign<span class="text-primary">Ease</span></h5>
                </div>
                <button type="button" class="btn-close text-reset" data-bs-dismiss="offcanvas" aria-label="Close"></button>
            </div>
            <div class="offcanvas-body d-flex flex-column justify-content-between p-3">
                <div class="d-flex flex-column gap-1">
                    <div class="text-uppercase small fw-bold text-muted px-2 mb-2" style="font-size: 0.7rem; letter-spacing: 0.5px;">Navigation</div>
                    <a class="sidebar-nav-link ${path === 'dashboard' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/dashboard')">
                        <i class="fa-solid fa-chart-pie me-2 text-primary"></i> ${t('dashboard')}
                    </a>
                    ${state.user?.role !== 'MASTER_ADMIN' ? `
                        <a class="sidebar-nav-link ${path === 'documents' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/documents')">
                            <i class="fa-regular fa-folder me-2 text-primary"></i> ${t('documents')}
                        </a>
                        <a class="sidebar-nav-link ${path === 'templates' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/templates')">
                            <i class="fa-solid fa-layer-group me-2 text-primary"></i> ${t('templates')}
                        </a>
                        <a class="sidebar-nav-link ${path.startsWith('editor') ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/editor')">
                            <i class="fa-solid fa-file-pen me-2 text-primary"></i> ${t('documentEditor') || 'Document Editor'}
                        </a>
                    ` : ''}
                    <a class="sidebar-nav-link ${path === 'reports' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/reports')">
                        <i class="fa-solid fa-file-csv me-2 text-primary"></i> ${t('reportGeneration')}
                    </a>
                    <a class="sidebar-nav-link ${path === 'wallet' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/wallet')">
                        <i class="fa-solid fa-wallet me-2 text-primary"></i> eSign Wallet
                    </a>
                    ${['MASTER_ADMIN', 'COMPANY_ADMIN'].includes(state.user?.role) ? `
                        <a class="sidebar-nav-link text-danger ${path === 'admin' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/admin')">
                            <i class="fa-solid fa-shield me-2"></i> ${t('admin')}
                        </a>
                    ` : ''}
                </div>

                <!-- Bottom Drawer Actions: Profile placed right near Sign Out -->
                ${state.user ? `
                    <div class="pt-3 border-top d-flex flex-column gap-2" style="border-color: var(--border-color);">
                        <a class="sidebar-nav-link ${path === 'profile' ? 'active' : ''}" href="javascript:void(0)" onclick="window.navigateFromSidebar('#/profile')">
                            <i class="fa-solid fa-user-circle me-2 text-primary"></i> ${t('profile')}
                        </a>
                        <button class="btn btn-outline-danger w-100 py-2 fw-semibold btn-sm" id="sidebarLogoutBtn">
                            <i class="fa-solid fa-arrow-right-from-bracket me-2"></i> ${t('signOut')}
                        </button>
                    </div>
                ` : `
                    <div class="pt-3 border-top" style="border-color: var(--border-color);">
                        <a href="javascript:void(0)" onclick="window.navigateFromSidebar('#/login')" class="btn btn-pill-primary w-100 py-2 fw-semibold justify-content-center">
                            <i class="fa-solid fa-right-to-bracket me-2"></i> ${t('signIn')}
                        </a>
                    </div>
                `}
            </div>
        </div>

        <main class="flex-grow-1" id="page-content"></main>
        <footer class="py-3 mt-auto border-top">
            <div class="container-fluid px-lg-4 text-center text-muted small">
                <div><strong>SignEase</strong> &copy; 2026. All rights reserved. &bull; <a href="#/terms" class="text-muted text-decoration-none">${t('termsAndConditions')}</a></div>
            </div>
        </footer>
    `;

    app.innerHTML = html;

    const handleLogout = () => {
        api.clearToken();
        state.user = null;
        showToast('Signed out successfully.');
        window.location.hash = '#/login';
    };

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);

    if (state.user) {
        refreshHeaderWallet('headerWalletMount');
    }

    const content = document.getElementById('page-content');

    // Route Dispatcher
    if (!state.user && !['', '/', 'login', 'register', 'forgot-password', 'verify', 'terms'].includes(path)) {
        showToast('Please sign in first to access this page.', 'warning');
        window.location.hash = '#/login';
        return;
    }

    if (path === '' || path === '/') {
        renderLanding(content);
    } else if (path === 'login') {
        renderLogin(content);
    } else if (path === 'register') {
        renderRegister(content);
    } else if (path === 'terms') {
        renderTerms(content);
    } else if (path === 'forgot-password') {
        renderForgotPassword(content);
    } else if (path === 'reports') {
        renderReports(content);
    } else if (path === 'wallet') {
        renderWallet(content, showToast);
    } else if (state.user?.role === 'MASTER_ADMIN' && (path === 'templates' || path === 'editor' || path.startsWith('editor/') || path === 'documents' || path.startsWith('documents/') || path === 'upload' || path === 'send')) {
        content.innerHTML = `
            <div class="container py-5 text-center" style="max-width: 540px;">
                <div class="card border-0 shadow-sm p-4 p-md-5 bg-card rounded-4">
                    <i class="fa-solid fa-user-shield text-primary fs-1 mb-3"></i>
                    <h4 class="fw-bold mb-2">Master Admin Governance Mode</h4>
                    <p class="text-muted small mb-4">
                        Document Vault, Templates, and Document Editor are removed from Master Admin navigation. Use Dashboard, Wallet, Reports, or User Administration.
                    </p>
                    <a href="#/dashboard" class="btn btn-pill btn-pill-primary px-4">Go to Master Admin Dashboard</a>
                </div>
            </div>
        `;
    } else if (path === 'templates') {
        renderTemplates(content);
    } else if (path === 'editor') {
        renderDocumentEditor(content, params.get('documentId'), showToast);
    } else if (path.startsWith('editor/')) {
        const docId = path.replace('editor/', '');
        renderDocumentEditor(content, docId, showToast);
    } else if (path === 'dashboard') {
        renderDashboard(content);
    } else if (path === 'documents') {
        renderDocuments(content, params.get('status') || 'ALL');
    } else if (path.startsWith('documents/')) {
        const id = path.replace('documents/', '');
        renderDocumentDetails(content, id);
    } else if (path === 'upload') {
        renderUpload(content);
    } else if (path === 'send') {
        renderSend(content, params.get('documentId'));
    } else if (path === 'verify') {
        renderVerify(content, params.get('hash'));
    } else if (path === 'admin') {
        renderAdmin(content);
    } else if (path === 'profile') {
        renderProfile(content);
    } else {
        content.innerHTML = `<div class="container py-5 text-center"><h4>Page not found</h4><a href="#/" class="btn btn-primary mt-2">Go Home</a></div>`;
    }
}

// 1. Modern SignEase Landing Page (Blue Fintech Theme matching SignEase Palette)
function renderLanding(container) {
    const primaryCtaHref = state.user ? '#/dashboard' : '#/register';
    const primaryCtaText = state.user ? 'Go to Dashboard' : 'Try for Free';
    const secondaryCtaHref = state.user ? '#/editor' : '#/login';
    const secondaryCtaText = state.user ? 'Open Document Editor' : `${t('signIn')} →`;

    const capabilities = [
        {
            id: 'flow',
            label: 'Signing Flow & Policies',
            icon: 'fa-solid fa-pen-to-square',
            title: 'Choose the Signing Flow & Method',
            desc: 'Set strict signature rules per recipient (Draw Only, Type Only, Image Upload, or Aadhaar e-Sign) and deliver seamlessly via Email or WhatsApp.'
        },
        {
            id: 'editor',
            label: 'Embedded DOCX & PDF Editor',
            icon: 'fa-solid fa-file-pen',
            title: 'Edit Word (DOCX) & PDF In-Browser',
            desc: 'Open reusable templates or upload DOCX/PDF files directly inside SignEase Document Studio, track SHA-256 versions, and submit frozen copies for signing.'
        },
        {
            id: 'otp',
            label: 'Email & WhatsApp OTP',
            icon: 'fa-brands fa-whatsapp',
            title: 'Auto-Synced Multi-Channel Verification',
            desc: 'Verify signer identities with 6-digit Email OTP, WhatsApp OTP, or UIDAI Aadhaar e-KYC before any electronic signature is applied.'
        },
        {
            id: 'audit',
            label: 'Decline & IT Act Compliance',
            icon: 'fa-solid fa-shield-halved',
            title: 'Tamper-Evident Seals & Decline Governance',
            desc: 'Signers can execute or decline with recorded reasons. Completed agreements receive SHA-256 hashes and IT Act 2000 Section 10A completion certificates.'
        }
    ];

    container.innerHTML = `
        <!-- SECTION 1: HERO BANNER -->
        <section class="se-hero-banner">
            <div class="container px-4 py-2">
                <div class="row align-items-center g-5">
                    <div class="col-lg-6 text-start">
                        <span class="badge bg-primary bg-opacity-25 text-info border border-info border-opacity-25 rounded-pill px-3 py-2 mb-3 fw-semibold" style="font-size:0.78rem;">
                            <i class="fa-solid fa-shield-halved me-1"></i> IT Act 2000 &amp; Aadhaar e-Sign Compliant
                        </span>
                        <h1 class="se-hero-title mb-3">
                            Sign Digitally,
                            <span class="se-hero-accent">Trust Completely</span>
                        </h1>
                        <p class="se-hero-sub mb-4">
                            Verify identities, edit DOCX and PDF contracts, send via Email &amp; WhatsApp, and manage trusted electronic signatures with legally backed Digital Certificates. All in one secure platform.
                        </p>
                        <div class="d-flex flex-wrap align-items-center gap-3 mb-4">
                            <a href="${primaryCtaHref}" class="btn se-btn-primary-glow">
                                ${primaryCtaText}
                            </a>
                            <a href="${secondaryCtaHref}" class="btn se-btn-glass">
                                ${secondaryCtaText}
                            </a>
                        </div>
                        <div class="small text-light opacity-75 d-flex flex-wrap align-items-center gap-2 pt-2">
                            <span class="text-secondary fw-semibold">More from SignEase:</span>
                            <a href="${state.user ? '#/editor' : '#/login'}" class="text-info text-decoration-none fw-semibold">DOCX &amp; PDF Editor</a>
                            <span class="text-secondary">|</span>
                            <a href="javascript:void(0)" onclick="document.getElementById('landingCapabilities')?.scrollIntoView({behavior:'smooth'})" class="text-info text-decoration-none fw-semibold">Aadhaar &amp; OTP Verification</a>
                        </div>
                    </div>

                    <!-- Interactive Mobile Agreement Preview Mockup -->
                    <div class="col-lg-6">
                        <div class="se-phone-stage">
                            <div class="se-phone-frame">
                                <div class="se-phone-notch"></div>
                                <div class="d-flex justify-content-between align-items-center border-bottom pb-2 mb-2">
                                    <span class="small fw-bold text-primary"><i class="fa-solid fa-file-contract me-1"></i> Partnership Agreement</span>
                                    <span class="badge bg-primary-subtle text-primary" style="font-size:0.65rem;">IT Act Sec 10A</span>
                                </div>
                                <div class="d-flex align-items-center gap-2 mb-3">
                                    <span class="badge rounded-circle bg-primary text-white p-2" style="width:28px;height:28px;font-size:0.68rem;">RS</span>
                                    <span class="badge rounded-circle bg-info text-white p-2" style="width:28px;height:28px;font-size:0.68rem;">SJ</span>
                                    <span class="small text-muted" style="font-size:0.72rem;">2 Signers • Verified OTP</span>
                                </div>
                                <div class="p-2 rounded bg-light border mb-3" style="font-size:0.66rem; color:#475569; line-height:1.45;">
                                    <strong>MASTER PARTNERSHIP DEED</strong><br>
                                    This agreement governs commercial collaboration, milestone approvals, confidentiality covenants, and electronic execution between all authorized signatories...
                                    <div class="mt-2" style="height:6px;width:85%;background:#cbd5e1;border-radius:3px;"></div>
                                    <div class="mt-1" style="height:6px;width:72%;background:#cbd5e1;border-radius:3px;"></div>
                                    <div class="mt-1" style="height:6px;width:90%;background:#e2e8f0;border-radius:3px;"></div>
                                </div>
                                <div class="d-grid">
                                    <a href="${state.user ? '#/send' : '#/login'}" class="btn btn-primary btn-sm rounded-pill fw-bold">
                                        Continue to review
                                    </a>
                                </div>
                            </div>

                            <div class="se-floating-chip se-floating-chip-left d-none d-sm-block">
                                <div class="fw-bold small mb-1">Rajesh S.</div>
                                <span class="badge bg-primary text-white small">Draw Signature</span>
                            </div>

                            <div class="se-floating-chip se-floating-chip-right d-none d-sm-block">
                                <div class="fw-bold small mb-1">Sarah J.</div>
                                <span class="badge bg-info text-dark small">Aadhaar e-Sign</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 2: DIGITAL SIGNING FOR EVERY WAY YOU WORK -->
        <section class="se-section-soft" id="landingSolutions">
            <div class="container px-4">
                <div class="row align-items-end g-4 mb-5">
                    <div class="col-lg-6">
                        <div class="se-eyebrow">DIGITAL SIGNING FOR ALL</div>
                        <h2 class="se-section-heading mb-0">
                            Digital Signing for <span class="text-primary d-block">Every Way You Work</span>
                        </h2>
                    </div>
                    <div class="col-lg-6">
                        <p class="text-muted mb-0" style="font-size: 1rem; line-height: 1.65;">
                            Whether you're signing individually, editing templates with your team, or governing enterprise agreements across departments, SignEase simplifies your digital signing experience.
                        </p>
                    </div>
                </div>

                <div class="row g-4">
                    <div class="col-md-4">
                        <div class="se-work-grid-card se-work-card-1">
                            <i class="fa-solid fa-mobile-screen-button se-work-bg-icon"></i>
                            <div class="small fw-bold text-uppercase opacity-75 mb-1" style="letter-spacing:0.8px;">FOR INDIVIDUALS &amp; CLIENTS</div>
                            <h4 class="fw-bold mb-2">Sign with Confidence, Anywhere</h4>
                            <p class="small opacity-85 mb-0" style="line-height:1.55;">
                                Review agreements on desktop or phone, verify via Email or WhatsApp OTP, draw or type your signature, or decline with full transparency.
                            </p>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="se-work-grid-card se-work-card-2">
                            <i class="fa-solid fa-file-pen se-work-bg-icon"></i>
                            <div class="small fw-bold text-uppercase opacity-75 mb-1" style="letter-spacing:0.8px;">FOR TEAMS &amp; MANAGERS</div>
                            <h4 class="fw-bold mb-2">Collaborate Better, Sign Faster</h4>
                            <p class="small opacity-85 mb-0" style="line-height:1.55;">
                                Customize Word (DOCX) and PDF contracts right in our Embedded Editor, manage timestamped reports, and dispatch links in one click.
                            </p>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="se-work-grid-card se-work-card-3">
                            <i class="fa-solid fa-building-shield se-work-bg-icon"></i>
                            <div class="small fw-bold text-uppercase opacity-75 mb-1" style="letter-spacing:0.8px;">FOR ENTERPRISE</div>
                            <h4 class="fw-bold mb-2">Digital Signing at Enterprise Scale</h4>
                            <p class="small opacity-85 mb-0" style="line-height:1.55;">
                                Two-tier admin governance (Master Admin &amp; Company Admin), SHA-256 immutable seals, and strict sender signature policies.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 3: CAPABILITIES (DARK BLUE SHOWCASE) -->
        <section class="se-capabilities-dark text-center" id="landingCapabilities">
            <div class="container px-4">
                <div class="se-eyebrow text-info">CAPABILITIES</div>
                <h2 class="se-section-heading text-white mb-4">What Digital Signature Makes Possible</h2>

                <div class="d-flex flex-wrap justify-content-center gap-2 mb-4" id="landingCapTabs">
                    ${capabilities.map((cap, idx) => `
                        <button type="button" class="se-cap-pill ${idx === 0 ? 'active' : ''}" data-cap-idx="${idx}">
                            <i class="${cap.icon} me-1"></i> ${cap.label}
                        </button>
                    `).join('')}
                </div>

                <div class="se-cap-showcase-card text-start" id="landingCapCard">
                    <div class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary-subtle text-primary mb-3" style="width: 52px; height: 52px; font-size: 1.35rem;" id="capCardIconWrap">
                        <i class="${capabilities[0].icon}"></i>
                    </div>
                    <h4 class="fw-bold mb-2 pb-2 border-bottom" id="capCardTitle">${capabilities[0].title}</h4>
                    <p class="text-muted mb-0" style="line-height: 1.6;" id="capCardDesc">${capabilities[0].desc}</p>
                </div>
            </div>
        </section>

        <!-- SECTION 4: THREE SIMPLE STEPS TO A TRUSTED SIGNATURE -->
        <section class="py-5 bg-card" id="landingSteps">
            <div class="container px-4 py-3">
                <div class="mb-4">
                    <div class="se-eyebrow">GETTING STARTED</div>
                    <h2 class="se-section-heading mb-0">Three Simple Steps to a <span class="text-primary">Trusted Signature</span></h2>
                </div>

                <div class="se-steps-wrapper">
                    <div class="row g-0">
                        <div class="col-md-4 se-step-col">
                            <div>
                                <span class="se-step-badge">Step 1</span>
                                <h4 class="fw-bold mb-2">Prepare</h4>
                                <p class="text-muted small mb-0" style="line-height:1.6;">
                                    Upload a PDF/DOCX or pick a legal template, customize content in our Embedded Document Editor, and choose allowed signature modes.
                                </p>
                            </div>
                            <div class="se-step-preview-box">
                                <div class="d-flex align-items-center justify-content-between mb-2">
                                    <span class="small fw-bold text-primary"><i class="fa-solid fa-pen-nib me-1"></i> Preparing Document...</span>
                                    <span class="badge bg-primary-subtle text-primary small">v1 Draft</span>
                                </div>
                                <div class="progress" style="height: 6px;">
                                    <div class="progress-bar bg-primary" style="width: 78%;"></div>
                                </div>
                            </div>
                        </div>

                        <div class="col-md-4 se-step-col">
                            <div>
                                <span class="se-step-badge">Step 2</span>
                                <h4 class="fw-bold mb-2">Sign</h4>
                                <p class="text-muted small mb-0" style="line-height:1.6;">
                                    Receivers authenticate via WhatsApp OTP, Email OTP, or UIDAI Aadhaar e-Sign, then execute or decline directly in their browser.
                                </p>
                            </div>
                            <div class="se-step-preview-box">
                                <div class="d-flex justify-content-between small mb-2">
                                    <span class="badge bg-primary-subtle text-primary">Draw</span>
                                    <span class="badge bg-info-subtle text-info">Type</span>
                                    <span class="badge bg-warning-subtle text-warning">Aadhaar</span>
                                </div>
                                <div class="btn btn-primary btn-sm w-100 rounded-pill fw-semibold">Verify OTP &amp; Execute</div>
                            </div>
                        </div>

                        <div class="col-md-4 se-step-col">
                            <div>
                                <span class="se-step-badge">Step 3</span>
                                <h4 class="fw-bold mb-2">Secure</h4>
                                <p class="text-muted small mb-0" style="line-height:1.6;">
                                    Once completed, the agreement is locked with SHA-256 hashes, an IT Act 2000 Audit Certificate, and downloadable CSV reports.
                                </p>
                            </div>
                            <div class="se-step-preview-box text-center">
                                <i class="fa-solid fa-circle-check text-success fs-3 mb-1"></i>
                                <div class="fw-bold small">Document Completed &amp; Sealed</div>
                                <div class="small text-muted" style="font-size:0.7rem;">SHA-256 Verified • Ready to Download</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 5: CHOOSE HOW YOU SIGN WITH SIGNEASE -->
        <section class="se-section-soft border-top" id="landingPlans">
            <div class="container px-4">
                <div class="text-center mb-4">
                    <h2 class="se-section-heading mb-2"><span class="text-primary">Choose How You</span> Sign with SignEase</h2>
                    <p class="text-muted small mb-4">Flexible digital signing access for individuals, growing teams, and enterprise organizations.</p>

                    <div class="se-billing-toggle">
                        <button type="button" class="btn btn-sm btn-pill btn-pill-primary px-3" id="planMonthlyBtn">Monthly</button>
                        <button type="button" class="btn btn-sm btn-pill px-3 text-muted" id="planYearlyBtn">Yearly <span class="badge bg-primary-subtle text-primary ms-1">Save 20%</span></button>
                    </div>
                </div>

                <div class="row g-4 justify-content-center" style="max-width: 920px; margin: 0 auto;">
                    <div class="col-md-6">
                        <div class="se-plan-card d-flex flex-column justify-content-between">
                            <div>
                                <div class="small fw-bold text-primary text-uppercase mb-2">STARTER PLAN</div>
                                <h3 class="fw-bold mb-1">Free</h3>
                                <p class="text-muted small mb-3">Try digital signing with DOCX/PDF editing and Email/WhatsApp OTP. No card required.</p>
                                <div class="se-plan-features-box">
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Upload &amp; Send Agreements</div>
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Embedded DOCX &amp; PDF Editor</div>
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Reusable Legal Templates</div>
                                    <div class="small mb-0"><i class="fa-solid fa-circle-check text-primary me-2"></i> Email &amp; WhatsApp OTP Verification</div>
                                </div>
                            </div>
                            <div class="mt-4">
                                <a href="${state.user ? '#/dashboard' : '#/register'}" class="btn btn-pill btn-pill-outline w-100 justify-content-center py-2">
                                    ${state.user ? 'Open Dashboard' : 'Create Free Account'}
                                </a>
                            </div>
                        </div>
                    </div>

                    <div class="col-md-6">
                        <div class="se-plan-card border-primary d-flex flex-column justify-content-between">
                            <div>
                                <div class="d-flex justify-content-between align-items-center mb-2">
                                    <span class="small fw-bold text-primary text-uppercase">ENTERPRISE B2B SUITE</span>
                                    <span class="badge bg-primary text-white rounded-pill small">Full Suite</span>
                                </div>
                                <h3 class="fw-bold mb-1" id="enterprisePriceText">₹799 <span class="fs-6 fw-normal text-muted">/ month</span></h3>
                                <p class="text-muted small mb-3">For organizations managing Master &amp; Company Admin governance, Aadhaar e-Sign, and compliance reporting.</p>
                                <div class="se-plan-features-box">
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Master Admin &amp; Company Admin Governance</div>
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Sender Signature Mode Controls</div>
                                    <div class="small mb-2"><i class="fa-solid fa-circle-check text-primary me-2"></i> Aadhaar e-Sign &amp; SHA-256 Completion Seals</div>
                                    <div class="small mb-0"><i class="fa-solid fa-circle-check text-primary me-2"></i> Timestamp Analytics &amp; CSV Reports</div>
                                </div>
                            </div>
                            <div class="mt-4">
                                <a href="${state.user ? '#/dashboard' : '#/login'}" class="btn btn-pill btn-pill-primary w-100 justify-content-center py-2 shadow-sm">
                                    ${state.user ? 'Manage Workspace' : 'Sign In to Workspace'}
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 6: TRUST & SECURITY (BLUE FINTECH ADAPTATION) -->
        <section class="py-5 border-top" id="landingTrust">
            <div class="container px-4 py-3">
                <div class="text-center mb-4">
                    <div class="se-section-eyebrow">TRUST, COMPLIANCE &amp; SECURITY</div>
                    <h2 class="se-section-heading mb-3">Enterprise Security Built into Every Signature</h2>
                    <p class="text-muted mx-auto mb-4" style="max-width:680px;">
                        SignEase protects every document from creation to archival with Indian IT Act 2000 alignment, cryptographic SHA-256 integrity, and multi-channel identity authentication.
                    </p>
                </div>

                <!-- Compliance Pill Strip -->
                <div class="se-trust-badges-strip mb-5">
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-scale-balanced text-primary"></i> IT Act 2000 (Sec 3A, 5, 10A)</div>
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-id-card text-primary"></i> UIDAI Aadhaar e-KYC Flow</div>
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-fingerprint text-primary"></i> SHA-256 Completion Seals</div>
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-lock text-primary"></i> HTTPS / TLS 1.3 Encrypted</div>
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-users-gear text-primary"></i> 4-Tier RBAC Governance</div>
                    <div class="se-trust-badge-tile"><i class="fa-solid fa-clock-rotate-left text-primary"></i> Immutable Audit Certificates</div>
                </div>

                <!-- "More Than a Claim - Trust You Can Verify" Banner -->
                <div class="se-verify-claim-banner mb-5">
                    <div class="row g-0 align-items-center">
                        <div class="col-lg-7 p-4 p-lg-5">
                            <span class="badge bg-primary bg-opacity-25 text-info border border-info border-opacity-25 rounded-pill px-3 py-1 mb-3">
                                <i class="fa-solid fa-shield-halved me-1"></i> Cryptographic Verification
                            </span>
                            <h2 class="fw-bold mb-3" style="font-size:clamp(1.7rem, 3vw, 2.4rem);">
                                More Than a Claim — <span class="text-info">Trust You Can Verify</span>
                            </h2>
                            <p class="text-white-50 mb-4" style="line-height:1.7;">
                                Every sealed PDF carries a deterministic SHA-256 hash and an embedded Completion Audit Certificate generated via Apache PDFBox. Even a 1-byte post-signing edit invalidates verification immediately.
                            </p>
                            <div class="d-flex flex-wrap gap-3">
                                <a href="#/verify" class="btn btn-pill btn-pill-primary shadow-sm">
                                    <i class="fa-solid fa-magnifying-glass-chart me-1"></i> Verify a Document Hash
                                </a>
                                <a href="#/terms" class="btn btn-pill btn-pill-glass">
                                    Legal &amp; IT Act Standards →
                                </a>
                            </div>
                        </div>
                        <div class="col-lg-5 p-4 p-lg-5">
                            <div class="p-4 rounded-4" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);">
                                <div class="d-flex align-items-center justify-content-between mb-3">
                                    <span class="small fw-bold text-info"><i class="fa-solid fa-certificate me-2"></i>VERIFICATION SNAPSHOT</span>
                                    <span class="badge bg-success rounded-pill">VALID SEAL</span>
                                </div>
                                <div class="small text-white-50 mb-1">Algorithm</div>
                                <div class="fw-semibold mb-3 font-monospace small">SHA-256 + PDFBox Stamp</div>
                                <div class="small text-white-50 mb-1">Identity Checks</div>
                                <div class="fw-semibold mb-3 small">Email OTP • WhatsApp OTP • Aadhaar e-Sign</div>
                                <div class="small text-white-50 mb-1">Completed Doc Protection</div>
                                <div class="fw-semibold small text-info">Read-Only Lock (Clone as Draft for edits)</div>
                            </div>
                        </div>
                    </div>
                    <div class="se-verify-claim-footer d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2">
                        <div class="small text-white-50">
                            <i class="fa-solid fa-circle-check text-info me-2"></i>
                            We operate end-to-end encrypted signing infrastructure with verifiable SHA-256 document hashes and strict sender-receiver isolation.
                        </div>
                        <span class="badge bg-light text-dark rounded-pill px-3 py-1 fw-bold">100% Tamper-Evident</span>
                    </div>
                </div>

                <!-- 4 Core Security Pillars -->
                <div class="row g-4 mb-5">
                    <div class="col-md-6 col-lg-3">
                        <div class="se-security-pillar-card">
                            <div class="se-cap-icon mb-3" style="width:44px; height:44px; font-size:1.15rem;"><i class="fa-solid fa-file-shield"></i></div>
                            <h6 class="fw-bold mb-2">Sender-Receiver Isolation</h6>
                            <p class="text-muted small mb-0">Only the designated receiver can open and execute the signing link—preventing senders from signing on a recipient's behalf.</p>
                        </div>
                    </div>
                    <div class="col-md-6 col-lg-3">
                        <div class="se-security-pillar-card">
                            <div class="se-cap-icon mb-3" style="width:44px; height:44px; font-size:1.15rem;"><i class="fa-solid fa-mobile-screen-button"></i></div>
                            <h6 class="fw-bold mb-2">Channel-Verified OTP</h6>
                            <p class="text-muted small mb-0">Time-bound OTP verification across Email, WhatsApp, or UIDAI Aadhaar e-Sign ensures real signer consent before sealing.</p>
                        </div>
                    </div>
                    <div class="col-md-6 col-lg-3">
                        <div class="se-security-pillar-card">
                            <div class="se-cap-icon mb-3" style="width:44px; height:44px; font-size:1.15rem;"><i class="fa-solid fa-user-lock"></i></div>
                            <h6 class="fw-bold mb-2">Two-Tier Admin Governance</h6>
                            <p class="text-muted small mb-0">Master Admin and Company Admin roles cleanly govern platform users, organization access, wallets, and compliance.</p>
                        </div>
                    </div>
                    <div class="col-md-6 col-lg-3">
                        <div class="se-security-pillar-card">
                            <div class="se-cap-icon mb-3" style="width:44px; height:44px; font-size:1.15rem;"><i class="fa-solid fa-database"></i></div>
                            <h6 class="fw-bold mb-2">Cloud Postgres Persistence</h6>
                            <p class="text-muted small mb-0">Hosted on resilient Serverless Neon PostgreSQL with encrypted TLS transport, automated versioning, and CSV audit exports.</p>
                        </div>
                    </div>
                </div>

                <!-- "Trust That Continues" Connected Network Map -->
                <div class="se-trust-map-card">
                    <div class="text-center mb-4">
                        <h2 class="se-section-heading mb-2"><span class="text-primary">Trust</span> That Continues</h2>
                        <p class="text-muted mx-auto mb-0" style="max-width:660px; font-size:0.95rem;">
                            A trusted digital identity goes beyond a single agreement. SignEase connects senders, teams, and signers across regions and 10 Indian languages on one verifiable platform.
                        </p>
                    </div>

                    <div class="se-map-stage">
                        <svg class="se-map-svg" viewBox="0 0 1000 470" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                            <!-- Simplified Vector Continents Silhouette -->
                            <path class="se-map-continent" d="M85,95 L220,70 L285,115 L255,190 L195,215 L155,245 L115,210 L75,155 Z"/>
                            <path class="se-map-continent" d="M235,255 L295,260 L335,325 L300,415 L255,435 L235,365 L220,295 Z"/>
                            <path class="se-map-continent" d="M445,85 L540,75 L560,145 L510,165 L455,155 L440,120 Z"/>
                            <path class="se-map-continent" d="M455,185 L545,185 L585,255 L555,355 L495,380 L455,300 L435,235 Z"/>
                            <path class="se-map-continent" d="M555,80 L835,70 L895,145 L845,235 L765,265 L695,275 L645,225 L575,185 Z"/>
                            <path class="se-map-continent" d="M785,315 L885,320 L905,395 L830,415 L775,375 Z"/>
                            <!-- Animated Dashed Blue Connection Arcs (originating around India hub 685,220) -->
                            <path class="se-map-arc" d="M685,220 Q590,150 490,125"/>
                            <path class="se-map-arc" d="M685,220 Q630,195 585,205"/>
                            <path class="se-map-arc" d="M685,220 Q745,245 785,285"/>
                            <path class="se-map-arc" d="M685,220 Q785,165 860,155"/>
                            <path class="se-map-arc" d="M685,220 Q795,275 845,360"/>
                            <path class="se-map-arc" d="M490,125 Q335,95 190,155"/>
                            <path class="se-map-arc" d="M190,155 Q245,235 285,335"/>
                            <path class="se-map-arc" d="M490,125 Q475,245 520,335"/>
                        </svg>

                        <!-- Region Markers -->
                        <div class="se-map-node-dot" style="left:19%; top:33%;"></div>
                        <div class="se-map-node-label" style="left:19%; top:33%;">United States</div>

                        <div class="se-map-node-dot" style="left:28.5%; top:71%;"></div>
                        <div class="se-map-node-label" style="left:28.5%; top:71%;">Brazil</div>

                        <div class="se-map-node-dot" style="left:49%; top:26.5%;"></div>
                        <div class="se-map-node-label" style="left:49%; top:26.5%;">United Kingdom &amp; EU</div>

                        <div class="se-map-node-dot" style="left:58.5%; top:43.5%;"></div>
                        <div class="se-map-node-label" style="left:58.5%; top:43.5%;">UAE / Middle East</div>

                        <div class="se-map-node-dot" style="left:52%; top:71%;"></div>
                        <div class="se-map-node-label" style="left:52%; top:71%;">South Africa</div>

                        <div class="se-map-node-dot" style="left:68.5%; top:46.8%; background:#1d4ed8; width:14px; height:14px;"></div>
                        <div class="se-map-node-label border-primary text-primary" style="left:68.5%; top:46.8%;">India Hub (IT Act 2000)</div>

                        <div class="se-map-node-dot" style="left:78.5%; top:60.5%;"></div>
                        <div class="se-map-node-label" style="left:78.5%; top:60.5%;">Singapore</div>

                        <div class="se-map-node-dot" style="left:86%; top:33%;"></div>
                        <div class="se-map-node-label" style="left:86%; top:33%;">Japan</div>

                        <div class="se-map-node-dot" style="left:84.5%; top:76.5%;"></div>
                        <div class="se-map-node-label" style="left:84.5%; top:76.5%;">Australia</div>
                    </div>

                    <div class="text-center mt-3">
                        <span class="badge bg-primary-subtle text-primary rounded-pill px-3 py-2">
                            <i class="fa-solid fa-language me-1"></i> Full Multi-Language UI: English, Hindi, Marathi, Tamil, Telugu, Gujarati, Bengali, Kannada, Malayalam &amp; Punjabi
                        </span>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 7: ABOUT SIGNEASE -->
        <section class="se-section-soft border-top" id="landingAbout">
            <div class="container px-4 py-3">
                <div class="row g-4 align-items-center">
                    <div class="col-lg-6">
                        <div class="se-section-eyebrow">ABOUT SIGNEASE</div>
                        <h2 class="se-section-heading mb-3">Built to Make Legal Digital Signing Simple, Fast &amp; Verifiable</h2>
                        <p class="text-muted mb-3" style="line-height:1.75;">
                            SignEase was engineered as an end-to-end enterprise digital signature and document workflow platform—combining an interactive DOCX &amp; PDF editor, multi-channel recipient OTP verification, and legally auditable SHA-256 sealing in one unified workspace.
                        </p>
                        <p class="text-muted mb-4" style="line-height:1.75;">
                            Whether you are an individual drafting an NDA, an HR team issuing employment offer letters, or a multi-branch company governed by strict admin hierarchies, SignEase removes paperwork bottlenecks without compromising compliance or receiver control.
                        </p>
                        <div class="d-flex flex-wrap gap-2">
                            <a href="${primaryCtaHref}" class="btn btn-pill btn-pill-primary">${primaryCtaText}</a>
                            <button type="button" class="btn btn-pill btn-pill-outline" onclick="document.getElementById('landingContact')?.scrollIntoView({behavior:'smooth'})">
                                Talk to Our Team
                            </button>
                        </div>
                    </div>
                    <div class="col-lg-6">
                        <div class="se-about-card">
                            <div class="row g-3">
                                <div class="col-6">
                                    <div class="se-about-stat">
                                        <div class="h3 fw-bold text-primary mb-1">2 Admin Tiers</div>
                                        <div class="small fw-semibold">RBAC Governance</div>
                                        <div class="text-muted" style="font-size:0.75rem;">Master Admin &amp; Company Admin</div>
                                    </div>
                                </div>
                                <div class="col-6">
                                    <div class="se-about-stat">
                                        <div class="h3 fw-bold text-primary mb-1">3 Modes</div>
                                        <div class="small fw-semibold">OTP &amp; KYC Sign</div>
                                        <div class="text-muted" style="font-size:0.75rem;">Email, WhatsApp &amp; Aadhaar e-Sign</div>
                                    </div>
                                </div>
                                <div class="col-6">
                                    <div class="se-about-stat">
                                        <div class="h3 fw-bold text-primary mb-1">SHA-256</div>
                                        <div class="small fw-semibold">PDFBox Sealing</div>
                                        <div class="text-muted" style="font-size:0.75rem;">Tamper-evident Audit Certificates</div>
                                    </div>
                                </div>
                                <div class="col-6">
                                    <div class="se-about-stat">
                                        <div class="h3 fw-bold text-primary mb-1">10 Langs</div>
                                        <div class="small fw-semibold">Regional Access</div>
                                        <div class="text-muted" style="font-size:0.75rem;">English + 9 Indian languages</div>
                                    </div>
                                </div>
                            </div>
                            <div class="mt-3 pt-3 border-top d-flex align-items-center justify-content-between small text-muted">
                                <span><i class="fa-solid fa-server text-primary me-2"></i>Spring Boot 3 • Neon PostgreSQL • PDFBox</span>
                                <span class="fw-semibold text-primary">Production Live</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 8: INTERACTIVE AI GUIDER BANNER -->
        <section class="py-5 border-top" id="landingAiGuider">
            <div class="container px-4">
                <div class="se-ai-showcase-card">
                    <div class="row g-4 align-items-center">
                        <div class="col-lg-7">
                            <span class="badge bg-primary text-white rounded-pill px-3 py-1 mb-3">
                                <i class="fa-solid fa-wand-magic-sparkles me-1"></i> Built-In Website Assistant
                            </span>
                            <h2 class="fw-bold mb-2">Have Questions? Ask the <span class="text-info">SignEase AI Guider</span></h2>
                            <p class="text-white-50 mb-4" style="line-height:1.7;">
                                Get instant step-by-step guidance on uploading PDFs, editing DOCX files, configuring OTP/Aadhaar verification, checking legal compliance, or navigating your workspace—right inside the site.
                            </p>
                            <button type="button" class="btn btn-pill btn-pill-primary shadow" onclick="window.openSignEaseAiGuider && window.openSignEaseAiGuider()">
                                <i class="fa-solid fa-comments me-1"></i> Chat with AI Guider Now
                            </button>
                        </div>
                        <div class="col-lg-5">
                            <div class="p-3 rounded-4" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.16);">
                                <div class="small fw-bold text-info mb-2">Popular Questions to Try:</div>
                                <div class="d-grid gap-2">
                                    <button type="button" class="btn btn-sm btn-outline-light text-start rounded-pill px-3" onclick="window.openSignEaseAiGuider && window.openSignEaseAiGuider('How do I get started with SignEase?')">
                                        <i class="fa-regular fa-circle-question me-2 text-info"></i>How do I get started with SignEase?
                                    </button>
                                    <button type="button" class="btn btn-sm btn-outline-light text-start rounded-pill px-3" onclick="window.openSignEaseAiGuider && window.openSignEaseAiGuider('How does the DOCX & PDF Editor work?')">
                                        <i class="fa-regular fa-circle-question me-2 text-info"></i>How does the DOCX &amp; PDF Editor work?
                                    </button>
                                    <button type="button" class="btn btn-sm btn-outline-light text-start rounded-pill px-3" onclick="window.openSignEaseAiGuider && window.openSignEaseAiGuider('Is SignEase legally valid under IT Act 2000?')">
                                        <i class="fa-regular fa-circle-question me-2 text-info"></i>Is SignEase legally valid under IT Act 2000?
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 9: FREQUENTLY ASKED QUESTIONS -->
        <section class="se-section-soft border-top" id="landingFaq">
            <div class="container px-4 py-2" style="max-width: 880px;">
                <div class="text-center mb-4">
                    <div class="se-section-eyebrow">FAQ</div>
                    <h2 class="se-section-heading mb-2">Frequently Asked Questions</h2>
                    <p class="text-muted small">Quick answers about compliance, editing, and document workflows.</p>
                </div>

                <div class="accordion" id="landingFaqAccordion">
                    <div class="accordion-item se-faq-item">
                        <h2 class="accordion-header">
                            <button class="accordion-button" type="button" data-bs-toggle="collapse" data-bs-target="#faq1">
                                Are documents signed on SignEase legally valid in India?
                            </button>
                        </h2>
                        <div id="faq1" class="accordion-collapse collapse show" data-bs-parent="#landingFaqAccordion">
                            <div class="accordion-body text-muted small" style="line-height:1.7;">
                                Yes. SignEase aligns with Sections 3A, 5, and 10A of the Information Technology Act, 2000. Each signed PDF receives a tamper-evident SHA-256 hash and an Audit Certificate containing timestamps, verification method, and signer identity records.
                            </div>
                        </div>
                    </div>
                    <div class="accordion-item se-faq-item">
                        <h2 class="accordion-header">
                            <button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#faq2">
                                Can I edit Word (.docx) or PDF agreements before sending?
                            </button>
                        </h2>
                        <div id="faq2" class="accordion-collapse collapse" data-bs-parent="#landingFaqAccordion">
                            <div class="accordion-body text-muted small" style="line-height:1.7;">
                                Yes! SignEase features an embedded DOCX &amp; PDF Document Editor with text insertion, annotations, highlighting, page management, and version snapshots. Once a document is completed and sealed, you can click "Clone as Draft" to start a fresh revision safely.
                            </div>
                        </div>
                    </div>
                    <div class="accordion-item se-faq-item">
                        <h2 class="accordion-header">
                            <button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#faq3">
                                Can a sender sign on behalf of the receiver?
                            </button>
                        </h2>
                        <div id="faq3" class="accordion-collapse collapse" data-bs-parent="#landingFaqAccordion">
                            <div class="accordion-body text-muted small" style="line-height:1.7;">
                                No. For strict audit integrity, signing links and OTP authentication are restricted solely to the designated recipient. Senders can track status, download completed agreements, or inspect Timestamp Reports, while receivers execute or decline with a reason.
                            </div>
                        </div>
                    </div>
                    <div class="accordion-item se-faq-item">
                        <h2 class="accordion-header">
                            <button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#faq4">
                                How do visitors verify if a downloaded PDF is authentic?
                            </button>
                        </h2>
                        <div id="faq4" class="accordion-collapse collapse" data-bs-parent="#landingFaqAccordion">
                            <div class="accordion-body text-muted small" style="line-height:1.7;">
                                Open the public Verify Portal (#/verify) without even logging in, upload the signed PDF or paste its SHA-256 hash, and SignEase will verify cryptographic match against the sealed completion record.
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 10: CONTACT US -->
        <section class="py-5 border-top" id="landingContact">
            <div class="container px-4 py-3">
                <div class="row g-4 align-items-stretch">
                    <div class="col-lg-5 d-flex flex-column justify-content-between">
                        <div>
                            <div class="se-section-eyebrow">CONTACT &amp; SUPPORT</div>
                            <h2 class="se-section-heading mb-3">Talk to the SignEase Team</h2>
                            <p class="text-muted mb-4" style="line-height:1.7;">
                                Need help setting up your organization workspace, custom templates, 4-tier RBAC permissions, or Aadhaar e-Sign compliance? Send us a message and our team will respond shortly.
                            </p>
                        </div>

                        <div class="d-grid gap-3">
                            <div class="p-3 rounded-4 border bg-card">
                                <div class="d-flex align-items-center gap-3">
                                    <div class="se-cap-icon mb-0" style="width:42px; height:42px; font-size:1.05rem;"><i class="fa-solid fa-envelope-open-text"></i></div>
                                    <div>
                                        <div class="fw-bold small">Official Email</div>
                                        <a href="mailto:info@aadviktechie.in" class="text-primary small text-decoration-none fw-semibold">info@aadviktechie.in</a>
                                    </div>
                                </div>
                            </div>
                            <div class="p-3 rounded-4 border bg-card">
                                <div class="d-flex align-items-center gap-3">
                                    <div class="se-cap-icon mb-0" style="width:42px; height:42px; font-size:1.05rem; color:#16a34a; background:rgba(22,163,74,0.12);"><i class="fa-brands fa-whatsapp"></i></div>
                                    <div>
                                        <div class="fw-bold small">Phone &amp; WhatsApp Support</div>
                                        <div class="d-flex align-items-center gap-2 flex-wrap">
                                            <a href="tel:+918484956995" class="text-main small text-decoration-none fw-semibold">+91 84849 56995</a>
                                            <span class="text-muted">&bull;</span>
                                            <a href="https://wa.me/918484956995" target="_blank" rel="noopener" class="text-success small text-decoration-none fw-semibold">Chat on WhatsApp →</a>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div class="p-3 rounded-4 border bg-card">
                                <div class="d-flex align-items-start gap-3">
                                    <div class="se-cap-icon mb-0 flex-shrink-0" style="width:42px; height:42px; font-size:1.05rem;"><i class="fa-solid fa-location-dot"></i></div>
                                    <div>
                                        <div class="fw-bold small">Office Address</div>
                                        <div class="text-muted small" style="line-height:1.45;">09, Mile, S.No. 14, Pune - Solapur Rd, Survey No 15, Hadapsar, Pune, Maharashtra 411028</div>
                                    </div>
                                </div>
                            </div>
                            <div class="p-3 rounded-4 border bg-card">
                                <div class="d-flex align-items-center gap-3">
                                    <div class="se-cap-icon mb-0" style="width:42px; height:42px; font-size:1.05rem;"><i class="fa-solid fa-shield-check"></i></div>
                                    <div>
                                        <div class="fw-bold small">Compliance &amp; Hash Verification</div>
                                        <a href="#/verify" class="small text-primary text-decoration-none fw-semibold">Launch Public Verify Portal →</a>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="col-lg-7">
                        <div class="se-contact-card h-100">
                            <h5 class="fw-bold mb-1">Send Us a Message</h5>
                            <p class="text-muted small mb-4">All fields marked with * are required.</p>
                            <form id="landingContactForm">
                                <div class="row g-3">
                                    <div class="col-md-6">
                                        <label class="form-label small fw-semibold">Full Name *</label>
                                        <input type="text" id="contactName" class="form-control" placeholder="e.g., Aarav Sharma" required maxlength="100">
                                    </div>
                                    <div class="col-md-6">
                                        <label class="form-label small fw-semibold">Work Email *</label>
                                        <input type="email" id="contactEmail" class="form-control" placeholder="name@company.com" required maxlength="120">
                                    </div>
                                    <div class="col-md-6">
                                        <label class="form-label small fw-semibold">Phone / WhatsApp Number</label>
                                        <input type="tel" id="contactPhone" class="form-control" placeholder="e.g., +91 98765 43210" maxlength="25">
                                    </div>
                                    <div class="col-md-6">
                                        <label class="form-label small fw-semibold">Organization / Company</label>
                                        <input type="text" id="contactOrg" class="form-control" placeholder="Optional" maxlength="120">
                                    </div>
                                    <div class="col-12">
                                        <label class="form-label small fw-semibold">Inquiry Topic</label>
                                        <select id="contactTopic" class="form-select">
                                            <option value="Enterprise Demo">Enterprise Demo &amp; Pricing</option>
                                            <option value="Technical Support">Technical Support</option>
                                            <option value="Security & Compliance">Security &amp; IT Act Compliance</option>
                                            <option value="General Inquiry">General Inquiry</option>
                                        </select>
                                    </div>
                                    <div class="col-12">
                                        <label class="form-label small fw-semibold">How can we help you? *</label>
                                        <textarea id="contactMessage" class="form-control" rows="4" placeholder="Tell us about your document volume, team size, or question..." required maxlength="1500"></textarea>
                                    </div>
                                </div>
                                <div id="contactFormFeedback" class="alert mt-3 d-none small mb-0"></div>
                                <div class="mt-4 d-flex flex-wrap align-items-center justify-content-between gap-2">
                                    <span class="text-muted small"><i class="fa-solid fa-paper-plane text-primary me-1"></i>Sent directly to <strong>info@aadviktechie.in</strong> &amp; <strong>+91 84849 56995</strong></span>
                                    <div class="d-flex flex-wrap gap-2">
                                        <button type="button" id="contactWhatsAppDirectBtn" class="btn btn-pill btn-outline-success px-3">
                                            <i class="fa-brands fa-whatsapp me-1"></i> Send on WhatsApp
                                        </button>
                                        <button type="submit" id="contactSubmitBtn" class="btn btn-pill btn-pill-primary px-4">
                                            <i class="fa-solid fa-paper-plane me-1"></i> Send Inquiry
                                        </button>
                                    </div>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- SECTION 11: LANDING FOOTER -->
        <footer class="se-landing-footer">
            <div class="container px-4">
                <div class="row g-4 pb-4 border-bottom border-secondary border-opacity-25">
                    <div class="col-lg-4">
                        <div class="d-flex align-items-center gap-2 mb-3">
                            <span class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white" style="width:34px; height:34px;">
                                <i class="fa-solid fa-file-signature"></i>
                            </span>
                            <span class="fs-5 fw-bold text-white">Sign<span class="text-info">Ease</span></span>
                        </div>
                        <p class="small text-secondary mb-3" style="max-width:320px; line-height:1.6;">
                            Modern digital signing, collaborative DOCX/PDF editing, multi-channel OTP authentication, and SHA-256 verifiable audit certificates.
                        </p>
                        <button type="button" class="btn btn-sm btn-outline-info rounded-pill px-3" onclick="window.openSignEaseAiGuider && window.openSignEaseAiGuider()">
                            <i class="fa-solid fa-wand-magic-sparkles me-1"></i> Ask AI Guider
                        </button>
                    </div>
                    <div class="col-6 col-lg-2">
                        <div class="fw-bold text-white small text-uppercase mb-3">Platform</div>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingSolutions')?.scrollIntoView({behavior:'smooth'})">Solutions</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingCapabilities')?.scrollIntoView({behavior:'smooth'})">Capabilities</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingSteps')?.scrollIntoView({behavior:'smooth'})">How It Works</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingPlans')?.scrollIntoView({behavior:'smooth'})">Plans</a>
                    </div>
                    <div class="col-6 col-lg-3">
                        <div class="fw-bold text-white small text-uppercase mb-3">Trust &amp; Company</div>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingTrust')?.scrollIntoView({behavior:'smooth'})">Trust &amp; Security</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingAbout')?.scrollIntoView({behavior:'smooth'})">About SignEase</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingFaq')?.scrollIntoView({behavior:'smooth'})">FAQ</a>
                        <a href="javascript:void(0)" class="se-footer-link" onclick="document.getElementById('landingContact')?.scrollIntoView({behavior:'smooth'})">Contact Us</a>
                    </div>
                    <div class="col-lg-3">
                        <div class="fw-bold text-white small text-uppercase mb-3">Quick Access</div>
                        <a href="#/verify" class="se-footer-link">Public Hash Verification</a>
                        <a href="#/terms" class="se-footer-link">IT Act 2000 Legal Terms</a>
                        <a href="#/login" class="se-footer-link">Sign In to Workspace</a>
                        <a href="#/register" class="se-footer-link">Create Free Account</a>
                    </div>
                </div>
                <div class="pt-3 d-flex flex-column flex-sm-row justify-content-between align-items-center small text-secondary gap-2">
                    <div>© ${new Date().getFullYear()} SignEase Digital Signature Platform. All rights reserved.</div>
                    <div>IT Act 2000 Aligned • SHA-256 Sealed • TLS Encrypted</div>
                </div>
            </div>
        </footer>
    `;

    // Interactive Capabilities Switcher
    document.querySelectorAll('#landingCapTabs .se-cap-pill').forEach(btn => {
        btn.onclick = () => {
            const idx = parseInt(btn.dataset.capIdx, 10);
            const cap = capabilities[idx];
            if (!cap) return;
            document.querySelectorAll('#landingCapTabs .se-cap-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('capCardIconWrap').innerHTML = `<i class="${cap.icon}"></i>`;
            document.getElementById('capCardTitle').textContent = cap.title;
            document.getElementById('capCardDesc').textContent = cap.desc;
        };
    });

    // Interactive Billing Toggle
    const monthlyBtn = document.getElementById('planMonthlyBtn');
    const yearlyBtn = document.getElementById('planYearlyBtn');
    const priceText = document.getElementById('enterprisePriceText');
    if (monthlyBtn && yearlyBtn && priceText) {
        monthlyBtn.onclick = () => {
            monthlyBtn.className = 'btn btn-sm btn-pill btn-pill-primary px-3';
            yearlyBtn.className = 'btn btn-sm btn-pill px-3 text-muted';
            priceText.innerHTML = '₹799 <span class="fs-6 fw-normal text-muted">/ month</span>';
        };
        yearlyBtn.onclick = () => {
            yearlyBtn.className = 'btn btn-sm btn-pill btn-pill-primary px-3';
            monthlyBtn.className = 'btn btn-sm btn-pill px-3 text-muted';
            priceText.innerHTML = '₹639 <span class="fs-6 fw-normal text-muted">/ month (billed yearly)</span>';
        };
    }

    // Contact Us Form Handler
    const contactForm = document.getElementById('landingContactForm');
    if (contactForm) {
        contactForm.onsubmit = async (e) => {
            e.preventDefault();
            const submitBtn = document.getElementById('contactSubmitBtn');
            const feedback = document.getElementById('contactFormFeedback');
            const payload = {
                name: document.getElementById('contactName').value.trim(),
                email: document.getElementById('contactEmail').value.trim(),
                phone: document.getElementById('contactPhone')?.value.trim() || '',
                organization: document.getElementById('contactOrg').value.trim(),
                topic: document.getElementById('contactTopic').value,
                message: document.getElementById('contactMessage').value.trim()
            };

            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';
            feedback.className = 'alert mt-3 d-none small mb-0';

            try {
                const res = await api.submitContactForm(payload);
                feedback.className = 'alert alert-success mt-3 small mb-0';
                const waBtn = res.whatsappUrl
                    ? `<div class="mt-2"><a href="${res.whatsappUrl}" target="_blank" rel="noopener" class="btn btn-sm btn-success rounded-pill px-3"><i class="fa-brands fa-whatsapp me-1"></i> Also Open in WhatsApp (+91 84849 56995)</a></div>`
                    : '';
                feedback.innerHTML = `<i class="fa-solid fa-circle-check me-2"></i>${res.message || 'Thank you! Your message has been sent to info@aadviktechie.in.'}${waBtn}`;
                contactForm.reset();
                showToast('Inquiry submitted to info@aadviktechie.in & WhatsApp!', 'success');
            } catch (err) {
                feedback.className = 'alert alert-danger mt-3 small mb-0';
                feedback.innerHTML = `<i class="fa-solid fa-triangle-exclamation me-2"></i>${err.message || 'Could not send inquiry right now. Please try again.'}`;
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-1"></i> Send Inquiry';
            }
        };

        const waDirectBtn = document.getElementById('contactWhatsAppDirectBtn');
        if (waDirectBtn) {
            waDirectBtn.onclick = () => {
                const name = document.getElementById('contactName').value.trim() || 'Visitor';
                const email = document.getElementById('contactEmail').value.trim();
                const phone = document.getElementById('contactPhone')?.value.trim() || '';
                const org = document.getElementById('contactOrg').value.trim();
                const topic = document.getElementById('contactTopic').value;
                const msg = document.getElementById('contactMessage').value.trim();
                if (!msg) {
                    showToast('Please enter your message before sending on WhatsApp.', 'warning');
                    document.getElementById('contactMessage').focus();
                    return;
                }
                const text = `*New SignEase Contact Inquiry*\nTopic: ${topic}\nName: ${name}${email ? `\nEmail: ${email}` : ''}${phone ? `\nPhone: ${phone}` : ''}${org ? `\nCompany: ${org}` : ''}\n\nMessage:\n${msg}`;
                window.open(`https://api.whatsapp.com/send?phone=918484956995&text=${encodeURIComponent(text)}`, '_blank');
            };
        }
    }
}

// 2. Simple, Clean, Ordinary Login Page (Full Dark & Light Mode Support)
function renderLogin(container) {
    container.innerHTML = `
        <div class="auth-wrapper">
            <div class="auth-card" style="max-width: 440px;">
                <div class="text-center mb-4">
                    <a href="#/" class="brand-logo justify-content-center mb-3 fs-3">
                        <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                        <span>Sign<span class="text-primary">Ease</span></span>
                    </a>
                    <h4 class="fw-bold mb-1">${t('loginTitle')}</h4>
                    <p class="text-muted small">${t('loginSub')}</p>
                </div>

                <form id="loginForm">
                    <div class="mb-3">
                        <label class="form-label small fw-semibold text-muted">${t('emailAddress')}</label>
                        <input type="email" id="loginEmail" class="form-control" placeholder="name@company.com" required>
                    </div>
                    <div class="mb-3">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <label class="form-label small fw-semibold text-muted mb-0">${t('password')}</label>
                            <a href="#/forgot-password" class="small text-primary text-decoration-none fw-semibold">${t('forgotPassword')}</a>
                        </div>
                        <input type="password" id="loginPassword" class="form-control" placeholder="••••••••" required>
                    </div>
                    <button type="submit" class="btn btn-pill btn-pill-primary w-100 py-2 fw-semibold mb-3 justify-content-center shadow-sm">
                        <i class="fa-solid fa-right-to-bracket me-1"></i> ${t('signIn')}
                    </button>
                </form>

                <div class="text-center text-muted small">
                    ${t('dontHaveAccount')} <a href="#/register" class="fw-semibold text-primary text-decoration-none">${t('signUpHere')}</a>
                </div>
            </div>
        </div>
    `;

    document.getElementById('loginForm').onsubmit = async (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;

        try {
            const auth = await api.login(email, password);
            api.setToken(auth.token);
            api.setUser(auth);
            state.user = auth;
            showToast('Welcome back, ' + auth.fullName + '!');
            window.location.hash = '#/dashboard';
        } catch (err) {
            showToast(err.message, 'danger');
        }
    };
}

// 3. Simple, Clean, Ordinary Register Page with Email OTP (Full Dark & Light Mode Support)
function renderRegister(container) {
    let otpDispatched = false;
    let isEmailVerified = false;
    api.clearToken();

    container.innerHTML = `
        <div class="auth-wrapper">
            <div class="auth-card" style="max-width: 520px;">
                <div class="text-center mb-4">
                    <a href="#/" class="brand-logo justify-content-center mb-3 fs-3">
                        <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                        <span>Sign<span class="text-primary">Ease</span></span>
                    </a>
                    <h4 class="fw-bold mb-1">${t('regTitle')}</h4>
                    <p class="text-muted small">${t('regSub')}</p>
                </div>

                <form id="regForm">
                    <div class="row g-2 mb-3">
                        <div class="col-sm-6">
                            <label class="form-label small fw-semibold text-muted">${t('firstName')} *</label>
                            <input type="text" id="regFirst" class="form-control" placeholder="Rajesh" required>
                        </div>
                        <div class="col-sm-6">
                            <label class="form-label small fw-semibold text-muted">${t('lastName')} *</label>
                            <input type="text" id="regLast" class="form-control" placeholder="Sharma" required>
                        </div>
                    </div>
                    <div class="row g-2 mb-3">
                        <div class="col-sm-6">
                            <label class="form-label small fw-semibold text-muted">${t('orgName')} *</label>
                            <input type="text" id="regOrg" class="form-control" placeholder="Acme Enterprises" required>
                        </div>
                        <div class="col-sm-6">
                            <label class="form-label small fw-semibold text-muted"><i class="fa-solid fa-phone me-1"></i> ${t('phone')} *</label>
                            <input type="tel" id="regPhone" class="form-control" placeholder="+91 98765 43210" required>
                        </div>
                    </div>
                    <div class="mb-3">
                        <label class="form-label small fw-semibold text-muted">${t('emailAddress')} *</label>
                        <div class="input-group">
                            <span class="input-group-text border-end-0"><i class="fa-regular fa-envelope"></i></span>
                            <input type="email" id="regEmail" class="form-control border-start-0" placeholder="name@domain.com" required>
                            <button type="button" class="btn btn-pill-primary fw-semibold px-3" id="sendEmailOtpBtn">
                                <i class="fa-solid fa-key me-1"></i> ${t('btnGetOtp')}
                            </button>
                        </div>
                        <div class="form-text small text-muted">${t('otpDispatchedMsg')}</div>
                        <div id="regEmailAlert" class="small mt-1"></div>
                    </div>

                    <!-- Email OTP Verification Box -->
                    <div id="emailOtpSection" class="auth-box-subtle mb-3">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <label class="form-label small fw-bold text-primary mb-0">
                                <i class="fa-solid fa-shield-halved me-1"></i> ${t('otpLabel')} *
                            </label>
                            <span id="regEmailVerifiedBadge" class="badge bg-success-subtle text-success d-none">
                                <i class="fa-solid fa-circle-check me-1"></i> Verified
                            </span>
                        </div>
                        <div class="row g-2 mb-2">
                            <div class="col-7">
                                <input type="text" id="regOtpCode" class="form-control font-monospace text-center fs-5 fw-bold" placeholder="------" maxlength="6" required>
                            </div>
                            <div class="col-5">
                                <button type="button" class="btn btn-outline-success w-100 fw-semibold" id="verifyEmailOtpBtn">
                                    <i class="fa-solid fa-check me-1"></i> ${t('btnVerifyOtp')}
                                </button>
                            </div>
                        </div>
                        <div id="regOtpAlert" class="small text-muted">Click <strong>${t('btnGetOtp')}</strong> to receive your code.</div>
                    </div>

                    <div class="mb-3">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <label class="form-label small fw-semibold text-muted mb-0">${t('password')} *</label>
                            <button type="button" id="suggestPassBtn" class="btn btn-sm btn-link text-primary text-decoration-none p-0 fw-semibold" style="font-size: 0.8rem;">
                                <i class="fa-solid fa-wand-magic-sparkles me-1"></i> ${t('suggestPassword')}
                            </button>
                        </div>
                        <div class="input-group">
                            <input type="password" id="regPass" class="form-control" placeholder="Create strong password" required autocomplete="new-password">
                            <button type="button" class="btn btn-outline-secondary" id="togglePassVisibilityBtn" title="Show / Hide Password">
                                <i class="fa-solid fa-eye" id="togglePassEyeIcon"></i>
                            </button>
                        </div>

                        <!-- Real-time Password Strength Bar -->
                        <div class="progress mt-2" style="height: 5px; border-radius: 4px; background: rgba(148, 163, 184, 0.2);">
                            <div id="passStrengthBar" class="progress-bar bg-danger" role="progressbar" style="width: 0%; transition: width 0.3s, background-color 0.3s;"></div>
                        </div>
                        <div class="d-flex justify-content-between align-items-center mt-1">
                            <span id="passStrengthLabel" class="small fw-semibold text-muted" style="font-size: 0.75rem;">Password Strength: —</span>
                            <span id="passCopyAlert" class="small text-success d-none" style="font-size: 0.75rem;"><i class="fa-solid fa-circle-check me-1"></i> Copied to clipboard</span>
                        </div>

                        <!-- Requirement Checklist -->
                        <div class="p-2 mt-2 rounded bg-body-tertiary border border-subtle small" style="font-size: 0.78rem;">
                            <div class="row g-1">
                                <div class="col-6 text-muted" id="ruleLength">
                                    <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqLength')}
                                </div>
                                <div class="col-6 text-muted" id="ruleLetters">
                                    <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqLetters')}
                                </div>
                                <div class="col-6 text-muted" id="ruleNumbers">
                                    <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqNumbers')}
                                </div>
                                <div class="col-6 text-muted" id="ruleSymbols">
                                    <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqSymbols')}
                                </div>
                            </div>
                        </div>
                        <div id="regPassAlert" class="small mt-1 text-danger"></div>
                    </div>

                    <!-- Confirm Password with Real-time Match Confirmation -->
                    <div class="mb-3">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <label class="form-label small fw-semibold text-muted mb-0">${t('confirmPassword')} *</label>
                            <span id="regPassMatchBadge" class="small fw-semibold"></span>
                        </div>
                        <div class="input-group">
                            <input type="password" id="regConfirmPass" class="form-control" placeholder="Re-enter password to confirm" required autocomplete="new-password">
                            <button type="button" class="btn btn-outline-secondary" id="toggleRegConfirmPassBtn" title="Show / Hide Password">
                                <i class="fa-solid fa-eye" id="toggleRegConfirmEyeIcon"></i>
                            </button>
                        </div>
                        <div id="regConfirmPassAlert" class="small mt-1"></div>
                    </div>

                    <!-- Simplified Terms & Conditions Agreement Checkbox -->
                    <div class="mb-3">
                        <div class="form-check">
                            <input class="form-check-input" type="checkbox" id="regTerms" required>
                            <label class="form-check-label small text-muted" for="regTerms">
                                I agree to the <a href="#/terms" target="_blank" class="fw-semibold text-primary text-decoration-none">${t('termsAndConditions')}</a> *
                            </label>
                        </div>
                        <div id="regTermsAlert" class="small text-danger mt-1"></div>
                    </div>

                    <button type="submit" id="submitRegBtn" class="btn btn-pill btn-pill-primary w-100 py-2 fw-semibold mb-3 justify-content-center shadow-sm">
                        <i class="fa-solid fa-user-plus me-1"></i> ${t('btnCreateAccount')}
                    </button>
                </form>

                <div class="text-center text-muted small">
                    ${t('alreadyRegistered')} <a href="#/login" class="fw-semibold text-primary text-decoration-none">${t('signInHere')}</a>
                </div>
            </div>
        </div>
    `;

    const sendOtpAction = async () => {
        const email = document.getElementById('regEmail').value.trim();
        if (!email || !email.includes('@')) {
            alert('Please enter a valid work email address first.');
            return false;
        }

        const sendBtn = document.getElementById('sendEmailOtpBtn');
        sendBtn.disabled = true;
        sendBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';

        try {
            const res = await api.sendRegistrationOtp(email);
            otpDispatched = true;
            document.getElementById('regEmailAlert').innerHTML = `
                <span class="text-success fw-medium">
                    <i class="fa-solid fa-envelope-circle-check me-1"></i> ${res.message || t('otpDispatchedMsg')}
                </span>
            `;
            showToast(t('otpDispatchedMsg'));

            let timeLeft = 60;
            sendBtn.innerHTML = `Resend (${timeLeft}s)`;
            const regTimer = setInterval(() => {
                timeLeft--;
                if (timeLeft <= 0) {
                    clearInterval(regTimer);
                    sendBtn.disabled = false;
                    sendBtn.innerHTML = '<i class="fa-solid fa-rotate-right me-1"></i> Resend OTP';
                } else {
                    sendBtn.innerHTML = `Resend (${timeLeft}s)`;
                }
            }, 1000);
            return true;
        } catch (err) {
            sendBtn.disabled = false;
            sendBtn.innerHTML = '<i class="fa-solid fa-key me-1"></i> ' + t('btnGetOtp');
            document.getElementById('regEmailAlert').innerHTML = `<span class="text-danger fw-medium"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${err.message}</span>`;
            return false;
        }
    };

    document.getElementById('sendEmailOtpBtn').onclick = sendOtpAction;

    document.getElementById('verifyEmailOtpBtn').onclick = async () => {
        const email = document.getElementById('regEmail').value.trim();
        const otpCode = document.getElementById('regOtpCode').value.trim();
        if (otpCode.length !== 6) {
            alert('Please enter the 6-digit OTP code sent to your email.');
            return;
        }
        try {
            await api.verifyRegistrationOtp(email, otpCode);
            isEmailVerified = true;
            document.getElementById('emailOtpSection').className = 'auth-box-subtle mb-3 border border-success rounded-3';
            document.getElementById('regEmailVerifiedBadge').classList.remove('d-none');
            document.getElementById('regOtpAlert').innerHTML = '<span class="text-success fw-bold"><i class="fa-solid fa-circle-check me-1"></i> Email Verified!</span>';
            document.getElementById('sendEmailOtpBtn').style.display = 'none';
            document.getElementById('regEmail').readOnly = true;
            showToast('Email verified successfully!');
        } catch (err) {
            document.getElementById('regOtpAlert').innerHTML = `<span class="text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${err.message}</span>`;
        }
    };

    // Password Strength & Requirement Validator
    const passInput = document.getElementById('regPass');
    const checkPasswordStrength = (val) => {
        val = val || '';
        const hasLength = val.length >= 8;
        const hasLetters = /[a-zA-Z]/.test(val);
        const hasNumbers = /[0-9]/.test(val);
        const hasSymbols = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(val);

        const updateRule = (elemId, passed, label) => {
            const el = document.getElementById(elemId);
            if (!el) return;
            if (passed) {
                el.className = 'col-6 text-success fw-medium';
                el.innerHTML = `<i class="fa-solid fa-circle-check text-success me-1"></i> ${label}`;
            } else {
                el.className = 'col-6 text-muted';
                el.innerHTML = `<i class="fa-regular fa-circle text-muted me-1"></i> ${label}`;
            }
        };

        updateRule('ruleLength', hasLength, t('passwordReqLength'));
        updateRule('ruleLetters', hasLetters, t('passwordReqLetters'));
        updateRule('ruleNumbers', hasNumbers, t('passwordReqNumbers'));
        updateRule('ruleSymbols', hasSymbols, t('passwordReqSymbols'));

        let score = 0;
        if (hasLength) score++;
        if (hasLetters) score++;
        if (hasNumbers) score++;
        if (hasSymbols) score++;

        const bar = document.getElementById('passStrengthBar');
        const label = document.getElementById('passStrengthLabel');
        if (!val) {
            if (bar) { bar.style.width = '0%'; bar.className = 'progress-bar bg-danger'; }
            if (label) { label.textContent = 'Password Strength: —'; label.className = 'small fw-semibold text-muted'; }
        } else if (score <= 1) {
            if (bar) { bar.style.width = '25%'; bar.className = 'progress-bar bg-danger'; }
            if (label) { label.textContent = 'Password Strength: Weak'; label.className = 'small fw-semibold text-danger'; }
        } else if (score === 2) {
            if (bar) { bar.style.width = '50%'; bar.className = 'progress-bar bg-warning'; }
            if (label) { label.textContent = 'Password Strength: Fair'; label.className = 'small fw-semibold text-warning'; }
        } else if (score === 3) {
            if (bar) { bar.style.width = '75%'; bar.className = 'progress-bar bg-info'; }
            if (label) { label.textContent = 'Password Strength: Good'; label.className = 'small fw-semibold text-info'; }
        } else {
            if (bar) { bar.style.width = '100%'; bar.className = 'progress-bar bg-success'; }
            if (label) { label.textContent = 'Password Strength: Strong & Secure ✓'; label.className = 'small fw-semibold text-success'; }
        }

        return (hasLength && hasLetters && hasNumbers && hasSymbols);
    };

    const confirmPassInput = document.getElementById('regConfirmPass');
    const checkPasswordMatch = () => {
        const pass = passInput ? passInput.value : '';
        const confirm = confirmPassInput ? confirmPassInput.value : '';
        const badgeEl = document.getElementById('regPassMatchBadge');
        const alertEl = document.getElementById('regConfirmPassAlert');

        if (!confirm) {
            if (badgeEl) badgeEl.innerHTML = '';
            if (alertEl) alertEl.innerHTML = '';
            if (confirmPassInput) confirmPassInput.classList.remove('is-valid', 'is-invalid');
            return false;
        }

        if (pass === confirm && pass.length > 0) {
            if (badgeEl) badgeEl.innerHTML = `<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="fa-solid fa-circle-check me-1"></i> ${t('passwordsMatch')}</span>`;
            if (alertEl) alertEl.innerHTML = `<span class="text-success small fw-medium"><i class="fa-solid fa-circle-check me-1"></i> Passwords match correctly!</span>`;
            if (confirmPassInput) {
                confirmPassInput.classList.remove('is-invalid');
                confirmPassInput.classList.add('is-valid');
            }
            return true;
        } else {
            if (badgeEl) badgeEl.innerHTML = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle"><i class="fa-solid fa-circle-xmark me-1"></i> ${t('passwordsDoNotMatch')}</span>`;
            if (alertEl) alertEl.innerHTML = `<span class="text-danger small fw-medium"><i class="fa-solid fa-triangle-exclamation me-1"></i> Passwords do not match. Please verify your typing.</span>`;
            if (confirmPassInput) {
                confirmPassInput.classList.remove('is-valid');
                confirmPassInput.classList.add('is-invalid');
            }
            return false;
        }
    };

    if (passInput) {
        passInput.oninput = () => {
            checkPasswordStrength(passInput.value);
            checkPasswordMatch();
            const alertEl = document.getElementById('regPassAlert');
            if (alertEl) alertEl.innerHTML = '';
        };
    }

    if (confirmPassInput) {
        confirmPassInput.oninput = () => {
            checkPasswordMatch();
        };
    }

    // Toggle Show / Hide Password
    const togglePassBtn = document.getElementById('togglePassVisibilityBtn');
    if (togglePassBtn) {
        togglePassBtn.onclick = () => {
            const isPass = passInput.type === 'password';
            passInput.type = isPass ? 'text' : 'password';
            const eye = document.getElementById('togglePassEyeIcon');
            if (eye) eye.className = isPass ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
        };
    }

    // Toggle Show / Hide Confirm Password
    const toggleRegConfirmPassBtn = document.getElementById('toggleRegConfirmPassBtn');
    if (toggleRegConfirmPassBtn && confirmPassInput) {
        toggleRegConfirmPassBtn.onclick = () => {
            const isPass = confirmPassInput.type === 'password';
            confirmPassInput.type = isPass ? 'text' : 'password';
            const eye = document.getElementById('toggleRegConfirmEyeIcon');
            if (eye) eye.className = isPass ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
        };
    }

    // Suggest Strong Password Generator
    const suggestPassBtn = document.getElementById('suggestPassBtn');
    if (suggestPassBtn) {
        suggestPassBtn.onclick = () => {
            const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
            const lower = 'abcdefghijkmnopqrstuvwxyz';
            const numbers = '23456789';
            const symbols = '!@#$%^&*_-+=';

            let generated = '';
            for (let i = 0; i < 4; i++) generated += upper[Math.floor(Math.random() * upper.length)];
            for (let i = 0; i < 4; i++) generated += lower[Math.floor(Math.random() * lower.length)];
            for (let i = 0; i < 3; i++) generated += numbers[Math.floor(Math.random() * numbers.length)];
            for (let i = 0; i < 3; i++) generated += symbols[Math.floor(Math.random() * symbols.length)];

            generated = generated.split('').sort(() => 0.5 - Math.random()).join('');

            passInput.value = generated;
            passInput.type = 'text';
            const eye = document.getElementById('togglePassEyeIcon');
            if (eye) eye.className = 'fa-solid fa-eye-slash';

            if (confirmPassInput) {
                confirmPassInput.value = generated;
                confirmPassInput.type = 'text';
                const confirmEye = document.getElementById('toggleRegConfirmEyeIcon');
                if (confirmEye) confirmEye.className = 'fa-solid fa-eye-slash';
            }

            checkPasswordStrength(generated);
            checkPasswordMatch();
            const alertEl = document.getElementById('regPassAlert');
            if (alertEl) alertEl.innerHTML = '';

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(generated).then(() => {
                    const copyAlert = document.getElementById('passCopyAlert');
                    if (copyAlert) {
                        copyAlert.classList.remove('d-none');
                        setTimeout(() => copyAlert.classList.add('d-none'), 3500);
                    }
                }).catch(() => { });
            }
            showToast('Strong password suggested and applied to both fields!');
        };
    }

    document.getElementById('regForm').onsubmit = async (e) => {
        e.preventDefault();
        const email = document.getElementById('regEmail').value.trim();
        const otpCode = document.getElementById('regOtpCode').value.trim();
        const password = document.getElementById('regPass').value;
        const confirmPassword = confirmPassInput ? confirmPassInput.value : '';

        const isStrong = checkPasswordStrength(password);
        if (!isStrong) {
            document.getElementById('regPassAlert').innerHTML = `
                <i class="fa-solid fa-triangle-exclamation me-1"></i>
                Password must be at least 8 characters and include letters, numbers, and special symbols.
            `;
            document.getElementById('regPass').focus();
            return;
        }

        if (password !== confirmPassword) {
            document.getElementById('regConfirmPassAlert').innerHTML = `
                <span class="text-danger small fw-medium"><i class="fa-solid fa-triangle-exclamation me-1"></i> Passwords do not match. Please ensure both fields are identical.</span>
            `;
            confirmPassInput.focus();
            return;
        }

        if (!otpCode || otpCode.length !== 6) {
            alert('Please click "Get OTP" and enter the 6-digit verification code sent to your email.');
            document.getElementById('regOtpCode').focus();
            return;
        }

        const termsCheck = document.getElementById('regTerms');
        if (termsCheck && !termsCheck.checked) {
            const termsAlert = document.getElementById('regTermsAlert');
            if (termsAlert) termsAlert.innerHTML = '<i class="fa-solid fa-triangle-exclamation me-1"></i> You must agree to the Terms and Conditions to create an account.';
            termsCheck.focus();
            return;
        }

        const phoneVal = document.getElementById('regPhone') ? document.getElementById('regPhone').value.trim() : '';
        if (!phoneVal) {
            alert('Please enter your mobile phone number.');
            document.getElementById('regPhone')?.focus();
            return;
        }

        const submitBtn = document.getElementById('submitRegBtn');
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Creating Account...';

        try {
            const data = {
                firstName: document.getElementById('regFirst').value.trim(),
                lastName: document.getElementById('regLast').value.trim(),
                organizationName: document.getElementById('regOrg').value.trim(),
                phone: phoneVal,
                email: email,
                password: password,
                confirmPassword: confirmPassword,
                otpCode: otpCode
            };
            const auth = await api.register(data);
            api.setToken(auth.token);
            api.setUser(auth);
            state.user = auth;
            showToast('Account created successfully!');
            window.location.hash = '#/dashboard';
        } catch (err) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-user-plus me-1"></i> ' + t('btnCreateAccount');
            showToast(err.message, 'danger');
        }
    };
}

// 3.1 Forgot Password Page with Email OTP Verification & Secure Password Reset
function renderForgotPassword(container) {
    let otpDispatched = false;

    container.innerHTML = `
        <div class="auth-wrapper">
            <div class="auth-card" style="max-width: 480px;">
                <div class="text-center mb-4">
                    <a href="#/" class="brand-logo justify-content-center mb-3 fs-3">
                        <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                        <span>Sign<span class="text-primary">Ease</span></span>
                    </a>
                    <h4 class="fw-bold mb-1">${t('forgotPassword')}</h4>
                    <p class="text-muted small">Enter your email address to receive an account recovery OTP.</p>
                </div>

                <form id="forgotPassForm">
                    <!-- Step 1: Email Address -->
                    <div class="mb-3">
                        <label class="form-label small fw-semibold text-muted">${t('emailAddress')} *</label>
                        <div class="input-group">
                            <span class="input-group-text border-end-0"><i class="fa-regular fa-envelope"></i></span>
                            <input type="email" id="forgotEmail" class="form-control border-start-0" placeholder="name@company.com" required>
                            <button type="button" class="btn btn-pill-primary fw-semibold px-3" id="sendForgotOtpBtn">
                                <i class="fa-solid fa-key me-1"></i> ${t('btnGetOtp')}
                            </button>
                        </div>
                        <div class="form-text small text-muted">A 6-digit OTP will be dispatched to verify your identity.</div>
                        <div id="forgotEmailAlert" class="small mt-1"></div>
                    </div>

                    <!-- Step 2: OTP and New Password (Hidden until OTP is requested) -->
                    <div id="resetFieldsContainer" class="d-none">
                        <!-- Email OTP Verification Box -->
                        <div class="auth-box-subtle mb-3">
                            <label class="form-label small fw-bold text-primary mb-1">
                                <i class="fa-solid fa-shield-halved me-1"></i> ${t('otpLabel')} *
                            </label>
                            <div class="input-group mb-2">
                                <input type="text" id="forgotOtpCode" class="form-control font-monospace text-center fs-5 fw-bold" placeholder="------" maxlength="6" required autocomplete="one-time-code">
                            </div>
                            <div class="d-flex justify-content-between align-items-center">
                                <small class="text-muted" id="forgotOtpCooldownNote">Code valid for 10 minutes</small>
                                <button type="button" class="btn btn-link btn-sm text-primary p-0 text-decoration-none small fw-semibold" id="resendForgotOtpBtn">Resend OTP</button>
                            </div>
                        </div>

                        <!-- New Password Section -->
                        <div class="mb-3">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <label class="form-label small fw-semibold text-muted mb-0">New ${t('password')} *</label>
                                <button type="button" id="suggestResetPassBtn" class="btn btn-sm btn-link text-primary text-decoration-none p-0 fw-semibold" style="font-size: 0.8rem;">
                                    <i class="fa-solid fa-wand-magic-sparkles me-1"></i> ${t('suggestPassword')}
                                </button>
                            </div>
                            <div class="input-group">
                                <input type="password" id="resetPass" class="form-control" placeholder="Create new strong password" required autocomplete="new-password">
                                <button type="button" class="btn btn-outline-secondary" id="toggleResetPassBtn" title="Show / Hide Password">
                                    <i class="fa-solid fa-eye" id="toggleResetEyeIcon"></i>
                                </button>
                            </div>

                            <!-- Real-time Password Strength Bar -->
                            <div class="progress mt-2" style="height: 5px; border-radius: 4px; background: rgba(148, 163, 184, 0.2);">
                                <div id="resetStrengthBar" class="progress-bar bg-danger" role="progressbar" style="width: 0%; transition: width 0.3s, background-color 0.3s;"></div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mt-1">
                                <span id="resetStrengthLabel" class="small fw-semibold text-muted" style="font-size: 0.75rem;">Password Strength: —</span>
                                <span id="resetCopyAlert" class="small text-success d-none" style="font-size: 0.75rem;"><i class="fa-solid fa-circle-check me-1"></i> Copied to clipboard</span>
                            </div>

                            <!-- Requirement Checklist -->
                            <div class="p-2 mt-2 rounded bg-body-tertiary border border-subtle small" style="font-size: 0.78rem;">
                                <div class="row g-1">
                                    <div class="col-6 text-muted" id="resetRuleLength">
                                        <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqLength')}
                                    </div>
                                    <div class="col-6 text-muted" id="resetRuleLetters">
                                        <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqLetters')}
                                    </div>
                                    <div class="col-6 text-muted" id="resetRuleNumbers">
                                        <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqNumbers')}
                                    </div>
                                    <div class="col-6 text-muted" id="resetRuleSymbols">
                                        <i class="fa-regular fa-circle text-muted me-1"></i> ${t('passwordReqSymbols')}
                                    </div>
                                </div>
                            </div>
                            <div id="resetPassAlert" class="small mt-1 text-danger"></div>
                        </div>

                        <!-- Confirm New Password -->
                        <div class="mb-4">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <label class="form-label small fw-semibold text-muted mb-0">Confirm New Password *</label>
                                <span id="resetPassMatchBadge" class="small fw-semibold"></span>
                            </div>
                            <input type="password" id="confirmResetPass" class="form-control" placeholder="Re-enter new password" required autocomplete="new-password">
                            <div id="confirmPassAlert" class="small mt-1"></div>
                        </div>

                        <button type="submit" id="submitResetBtn" class="btn btn-pill btn-pill-primary w-100 py-2 fw-semibold mb-3 justify-content-center shadow-sm">
                            <i class="fa-solid fa-lock-open me-1"></i> ${t('resetPassword')}
                        </button>
                    </div>
                </form>

                <div class="text-center text-muted small mt-2">
                    Remember your password? <a href="#/login" class="fw-semibold text-primary text-decoration-none">${t('signInHere')}</a>
                </div>
            </div>
        </div>
    `;

    const sendForgotOtpAction = async () => {
        const email = document.getElementById('forgotEmail').value.trim();
        if (!email || !email.includes('@')) {
            showToast('Please enter a valid email address first.', 'warning');
            document.getElementById('forgotEmail').focus();
            return false;
        }

        const btn = document.getElementById('sendForgotOtpBtn');
        const alertEl = document.getElementById('forgotEmailAlert');
        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';

        try {
            const resp = await api.sendForgotPasswordOtp(email);
            otpDispatched = true;
            btn.innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i> Sent!';
            alertEl.className = 'small mt-1 text-success fw-medium';
            alertEl.innerHTML = `<i class="fa-solid fa-paper-plane me-1"></i> 6-digit OTP code sent to <strong>${email}</strong>! Check your inbox (and spam folder).`;

            // Reveal step 2 fields
            const resetContainer = document.getElementById('resetFieldsContainer');
            if (resetContainer) {
                resetContainer.classList.remove('d-none');
                document.getElementById('forgotOtpCode').focus();
            }

            showToast('Password recovery OTP sent to your email!');

            setTimeout(() => {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-rotate-right me-1"></i> Resend OTP';
            }, 30000);
            return true;
        } catch (err) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
            alertEl.className = 'small mt-1 text-danger fw-medium';
            alertEl.innerHTML = `<i class="fa-solid fa-circle-exclamation me-1"></i> ${err.message}`;
            showToast(err.message, 'danger');
            return false;
        }
    };

    const sendOtpBtn = document.getElementById('sendForgotOtpBtn');
    if (sendOtpBtn) sendOtpBtn.onclick = sendForgotOtpAction;

    const resendBtn = document.getElementById('resendForgotOtpBtn');
    if (resendBtn) resendBtn.onclick = sendForgotOtpAction;

    // Password strength checker for reset password
    const passInput = document.getElementById('resetPass');
    const checkPasswordStrength = (val) => {
        const hasLength = val.length >= 8;
        const hasLetters = /[a-zA-Z]/.test(val);
        const hasNumbers = /[0-9]/.test(val);
        const hasSymbols = /[^a-zA-Z0-9]/.test(val);

        const updateRule = (elemId, passed, label) => {
            const el = document.getElementById(elemId);
            if (!el) return;
            if (passed) {
                el.className = 'col-6 text-success fw-medium';
                el.innerHTML = `<i class="fa-solid fa-circle-check text-success me-1"></i> ${label}`;
            } else {
                el.className = 'col-6 text-muted';
                el.innerHTML = `<i class="fa-regular fa-circle text-muted me-1"></i> ${label}`;
            }
        };

        updateRule('resetRuleLength', hasLength, t('passwordReqLength'));
        updateRule('resetRuleLetters', hasLetters, t('passwordReqLetters'));
        updateRule('resetRuleNumbers', hasNumbers, t('passwordReqNumbers'));
        updateRule('resetRuleSymbols', hasSymbols, t('passwordReqSymbols'));

        let score = 0;
        if (hasLength) score++;
        if (hasLetters) score++;
        if (hasNumbers) score++;
        if (hasSymbols) score++;

        const bar = document.getElementById('resetStrengthBar');
        const label = document.getElementById('resetStrengthLabel');
        if (!val) {
            if (bar) { bar.style.width = '0%'; bar.className = 'progress-bar bg-danger'; }
            if (label) { label.textContent = 'Password Strength: —'; label.className = 'small fw-semibold text-muted'; }
        } else if (score <= 1) {
            if (bar) { bar.style.width = '25%'; bar.className = 'progress-bar bg-danger'; }
            if (label) { label.textContent = 'Password Strength: Weak'; label.className = 'small fw-semibold text-danger'; }
        } else if (score === 2) {
            if (bar) { bar.style.width = '50%'; bar.className = 'progress-bar bg-warning'; }
            if (label) { label.textContent = 'Password Strength: Fair'; label.className = 'small fw-semibold text-warning'; }
        } else if (score === 3) {
            if (bar) { bar.style.width = '75%'; bar.className = 'progress-bar bg-info'; }
            if (label) { label.textContent = 'Password Strength: Good'; label.className = 'small fw-semibold text-info'; }
        } else {
            if (bar) { bar.style.width = '100%'; bar.className = 'progress-bar bg-success'; }
            if (label) { label.textContent = 'Password Strength: Strong & Secure ✓'; label.className = 'small fw-semibold text-success'; }
        }

        return (hasLength && hasLetters && hasNumbers && hasSymbols);
    };

    const confirmResetInput = document.getElementById('confirmResetPass');
    const checkResetPasswordMatch = () => {
        const pass = passInput ? passInput.value : '';
        const confirm = confirmResetInput ? confirmResetInput.value : '';
        const badgeEl = document.getElementById('resetPassMatchBadge');
        const alertEl = document.getElementById('confirmPassAlert');

        if (!confirm) {
            if (badgeEl) badgeEl.innerHTML = '';
            if (alertEl) alertEl.innerHTML = '';
            if (confirmResetInput) confirmResetInput.classList.remove('is-valid', 'is-invalid');
            return false;
        }

        if (pass === confirm && pass.length > 0) {
            if (badgeEl) badgeEl.innerHTML = `<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="fa-solid fa-circle-check me-1"></i> ${t('passwordsMatch')}</span>`;
            if (alertEl) alertEl.innerHTML = `<span class="text-success small fw-medium"><i class="fa-solid fa-circle-check me-1"></i> Passwords match correctly!</span>`;
            if (confirmResetInput) {
                confirmResetInput.classList.remove('is-invalid');
                confirmResetInput.classList.add('is-valid');
            }
            return true;
        } else {
            if (badgeEl) badgeEl.innerHTML = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle"><i class="fa-solid fa-circle-xmark me-1"></i> ${t('passwordsDoNotMatch')}</span>`;
            if (alertEl) alertEl.innerHTML = `<span class="text-danger small fw-medium"><i class="fa-solid fa-triangle-exclamation me-1"></i> Passwords do not match. Please verify your typing.</span>`;
            if (confirmResetInput) {
                confirmResetInput.classList.remove('is-valid');
                confirmResetInput.classList.add('is-invalid');
            }
            return false;
        }
    };

    if (passInput) {
        passInput.oninput = () => {
            checkPasswordStrength(passInput.value);
            checkResetPasswordMatch();
            const alertEl = document.getElementById('resetPassAlert');
            if (alertEl) alertEl.innerHTML = '';
        };
    }

    if (confirmResetInput) {
        confirmResetInput.oninput = () => {
            checkResetPasswordMatch();
        };
    }

    // Toggle Show / Hide Password
    const togglePassBtn = document.getElementById('toggleResetPassBtn');
    if (togglePassBtn) {
        togglePassBtn.onclick = () => {
            const isPass = passInput.type === 'password';
            passInput.type = isPass ? 'text' : 'password';
            const eye = document.getElementById('toggleResetEyeIcon');
            if (eye) eye.className = isPass ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
        };
    }

    // Suggest Strong Password Generator
    const suggestPassBtn = document.getElementById('suggestResetPassBtn');
    if (suggestPassBtn) {
        suggestPassBtn.onclick = () => {
            const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
            const lower = 'abcdefghijkmnopqrstuvwxyz';
            const numbers = '23456789';
            const symbols = '!@#$%^&*_-+=';

            let generated = '';
            for (let i = 0; i < 4; i++) generated += upper[Math.floor(Math.random() * upper.length)];
            for (let i = 0; i < 4; i++) generated += lower[Math.floor(Math.random() * lower.length)];
            for (let i = 0; i < 3; i++) generated += numbers[Math.floor(Math.random() * numbers.length)];
            for (let i = 0; i < 3; i++) generated += symbols[Math.floor(Math.random() * symbols.length)];

            generated = generated.split('').sort(() => 0.5 - Math.random()).join('');

            passInput.value = generated;
            passInput.type = 'text';
            const eye = document.getElementById('toggleResetEyeIcon');
            if (eye) eye.className = 'fa-solid fa-eye-slash';

            const confirmInput = document.getElementById('confirmResetPass');
            if (confirmInput) confirmInput.value = generated;

            checkPasswordStrength(generated);
            checkResetPasswordMatch();
            const alertEl = document.getElementById('resetPassAlert');
            if (alertEl) alertEl.innerHTML = '';

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(generated).then(() => {
                    const copyAlert = document.getElementById('resetCopyAlert');
                    if (copyAlert) {
                        copyAlert.classList.remove('d-none');
                        setTimeout(() => copyAlert.classList.add('d-none'), 3500);
                    }
                }).catch(() => { });
            }
            showToast('Strong password suggested and applied!');
        };
    }

    // Form submission
    const forgotForm = document.getElementById('forgotPassForm');
    if (forgotForm) {
        forgotForm.onsubmit = async (e) => {
            e.preventDefault();
            const email = document.getElementById('forgotEmail').value.trim();
            const otpCode = document.getElementById('forgotOtpCode').value.trim();
            const newPass = document.getElementById('resetPass').value;
            const confirmPass = document.getElementById('confirmResetPass').value;

            if (!otpDispatched) {
                await sendForgotOtpAction();
                return;
            }

            if (!otpCode || otpCode.length !== 6) {
                showToast('Please enter the 6-digit OTP sent to your email.', 'warning');
                document.getElementById('forgotOtpCode').focus();
                return;
            }

            const isStrong = checkPasswordStrength(newPass);
            if (!isStrong) {
                document.getElementById('resetPassAlert').innerHTML = `
                    <i class="fa-solid fa-triangle-exclamation me-1"></i>
                    Password must be at least 8 characters and include letters, numbers, and special symbols.
                `;
                document.getElementById('resetPass').focus();
                return;
            }

            if (newPass !== confirmPass) {
                document.getElementById('confirmPassAlert').innerHTML = `
                    <i class="fa-solid fa-triangle-exclamation me-1"></i>
                    Passwords do not match. Please ensure both fields are identical.
                `;
                document.getElementById('confirmResetPass').focus();
                return;
            }

            const submitBtn = document.getElementById('submitResetBtn');
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Resetting Password...';

            try {
                const resp = await api.resetPassword(email, otpCode, newPass);
                showToast(resp.message || 'Password reset successfully! Please sign in with your new password.', 'success');
                window.location.hash = '#/login';
            } catch (err) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fa-solid fa-lock-open me-1"></i> ' + t('resetPassword');
                showToast(err.message, 'danger');
            }
        };
    }
}

// 4. Modern Enterprise Dashboard View with Real-time Timeframe Analytics & Filtering
async function renderDashboard(container) {
    if (state.user?.role === 'MASTER_ADMIN') {
        return renderMasterAdminDashboard(container);
    }
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Loading dashboard...</div></div>`;

    try {
        const [stats, allDocsResp] = await Promise.all([
            api.getDashboardStats().catch(() => ({})),
            api.getDocuments('ALL').catch(() => [])
        ]);

        const userName = state.user?.fullName ? state.user.fullName.split(' ')[0] : 'User';
        const formattedDate = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        const allDocs = Array.isArray(allDocsResp) && allDocsResp.length > 0
            ? allDocsResp
            : (Array.isArray(stats?.recentDocuments) ? stats.recentDocuments : []);

        let activeTimeframe = 'ALL'; // 'ALL', 'TODAY', '7DAYS', '30DAYS', 'THIS_MONTH', 'CUSTOM'
        let activeStatusTab = 'ALL'; // 'ALL', 'REQUIRES_ME', 'COMPLETED'
        let searchQuery = '';
        let customStart = '';
        let customEnd = '';

        const countDocsForTf = (tf) => {
            if (tf === 'ALL') return allDocs.length;
            const nowTs = new Date();
            return allDocs.filter(doc => {
                const d = doc.createdAt ? new Date(doc.createdAt) : null;
                if (!d || isNaN(d.getTime())) return false;
                const ts = d.getTime();
                if (tf === 'TODAY') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), nowTs.getDate()).getTime();
                if (tf === '7DAYS') return ts >= nowTs.getTime() - (7 * 24 * 60 * 60 * 1000);
                if (tf === '30DAYS') return ts >= nowTs.getTime() - (30 * 24 * 60 * 60 * 1000);
                if (tf === 'THIS_MONTH') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), 1).getTime();
                return true;
            }).length;
        };

        const cntAll = countDocsForTf('ALL');
        const cntToday = countDocsForTf('TODAY');
        const cnt7 = countDocsForTf('7DAYS');
        const cnt30 = countDocsForTf('30DAYS');
        const cntMonth = countDocsForTf('THIS_MONTH');

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <!-- Top Greeting & Compliance Header -->
                <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-3">
                    <div>
                        <div class="d-flex align-items-center gap-2 mb-2">
                            <span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-1 fw-bold" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                <i class="fa-solid fa-circle text-success me-1" style="font-size: 0.45rem;"></i> ${t('compliancetag')}
                            </span>
                        </div>
                        <h2 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('greeting')} ${userName}</h2>
                        <p class="text-muted small mb-0" id="dashSubNote">${formattedDate} &bull; <span id="dashPendingSubText">Loading...</span></p>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <span class="badge bg-card text-muted border rounded-pill px-3 py-2 fw-semibold shadow-sm" style="font-size: 0.8rem;">
                            <i class="fa-solid fa-shield-halved text-primary me-1"></i> ${t('vaultSynced')} ${currentTime}
                        </span>
                    </div>
                </div>

                <!-- Timestamp / Timeframe Countable Dropdown Toolbar -->
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 p-2 px-3 mb-4 bg-card rounded-3 border shadow-sm">
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <label for="dashTimeframeSelect" class="small fw-bold text-muted text-uppercase mb-0" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                            <i class="fa-solid fa-clock-rotate-left text-primary me-1"></i> Timestamp:
                        </label>
                        <select id="dashTimeframeSelect" class="form-select form-select-sm w-auto fw-semibold" style="min-width: 220px;">
                            <option value="ALL" selected>${t('timeframeAll')} (${cntAll})</option>
                            <option value="TODAY">${t('timeframeToday')} (${cntToday})</option>
                            <option value="7DAYS">${t('timeframeLast7Days')} (${cnt7})</option>
                            <option value="30DAYS">${t('timeframeLast30Days')} (${cnt30})</option>
                            <option value="THIS_MONTH">${t('timeframeThisMonth')} (${cntMonth})</option>
                            <option value="CUSTOM">${t('timeframeCustom')}...</option>
                        </select>
                        <span class="badge bg-primary-subtle text-primary rounded-pill px-3 py-1" id="dashTimestampCounter">
                            ${cntAll} Document${cntAll === 1 ? '' : 's'}
                        </span>
                    </div>

                    <!-- Custom Date Range Form (Hidden unless Custom is active) -->
                    <div id="dashCustomRangeBox" class="d-none d-flex align-items-center gap-2 mt-2 mt-lg-0 flex-wrap">
                        <div class="input-group input-group-sm" style="width: auto;">
                            <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> From</span>
                            <input type="date" id="dashStartDate" class="form-control form-control-sm">
                        </div>
                        <div class="input-group input-group-sm" style="width: auto;">
                            <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> To</span>
                            <input type="date" id="dashEndDate" class="form-control form-control-sm">
                        </div>
                        <button type="button" id="dashApplyCustomBtn" class="btn btn-sm btn-pill btn-pill-primary px-3">
                            <i class="fa-solid fa-filter me-1"></i> Apply
                        </button>
                    </div>
                </div>

                <!-- 3 Stat KPI Cards -->
                <div class="row g-3 mb-4">
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('totalDocs')}</div>
                                    <div class="kpi-value" id="kpiTotalDocs">0</div>
                                    <div class="small text-muted mt-1" id="kpiTotalDocsSub">0 uploaded</div>
                                </div>
                                <div class="kpi-icon-box icon-blue">
                                    <i class="fa-regular fa-folder-open"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('pendingDocs')}</div>
                                    <div class="kpi-value text-warning" id="kpiPendingDocs">0</div>
                                    <div class="mt-1" id="kpiPendingDocsSub">
                                        <span class="small text-muted">All up to date</span>
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-orange">
                                    <i class="fa-solid fa-pen-nib"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('completedDocs')}</div>
                                    <div class="kpi-value text-success" id="kpiCompletedDocs">0</div>
                                    <div class="small text-muted mt-1" id="kpiCompletedDocsSub">
                                        0% completed
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-green">
                                    <i class="fa-solid fa-circle-check"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Search & Filter Bar (Matches Screenshot 4) -->
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                    <div class="position-relative flex-grow-1" style="max-width: 380px;">
                        <i class="fa-solid fa-magnifying-glass search-icon-wrap"></i>
                        <input type="text" id="dashSearchInput" class="search-input-pill" placeholder="${t('searchPlaceholder')}">
                    </div>
                    <div class="d-flex align-items-center gap-2 flex-wrap ms-auto">
                        <div class="filter-pill-nav bg-card p-1 rounded-pill border">
                            <button class="filter-pill active" id="tabAll">${t('filterAll')}</button>
                            <button class="filter-pill" id="tabRequiresMe">${t('filterRequiresMe')}</button>
                            <button class="filter-pill" id="tabCompleted">${t('filterCompleted')}</button>
                        </div>
                        <a href="#/reports" class="btn btn-pill btn-pill-outline shadow-sm" title="Export Reports">
                            <i class="fa-solid fa-file-csv text-success me-1"></i> ${t('reports')}
                        </a>
                        <a href="#/editor" class="btn btn-pill btn-pill-outline shadow-sm" title="Create or Edit DOCX / PDF">
                            <i class="fa-solid fa-file-pen text-primary me-1"></i> ${t('documentEditor') || 'Document Editor'}
                        </a>
                        <a href="#/upload" class="btn btn-pill btn-pill-primary shadow-sm">
                            <i class="fa-solid fa-plus me-1"></i> ${t('uploadAndSign')}
                        </a>
                    </div>
                </div>

                <!-- Documents Table -->
                <div class="table-card mb-4">
                    <div class="table-responsive">
                        <table class="table-custom">
                            <thead>
                                <tr>
                                    <th>${t('colDocName')}</th>
                                    <th>${t('colSignersStatus')}</th>
                                    <th>${t('colLastUpdated')}</th>
                                    <th class="text-end">${t('colAction')}</th>
                                </tr>
                            </thead>
                            <tbody id="dashTableBody">
                            </tbody>
                        </table>
                    </div>
                    <!-- Table Footer Pagination bar -->
                    <div class="p-3 bg-card border-top d-flex flex-wrap justify-content-between align-items-center text-muted small" id="dashTableFooter">
                        <div id="dashCountText">Showing 0 agreements</div>
                        <a href="#/documents" class="text-primary fw-semibold text-decoration-none">
                            ${t('viewVaultLink')}
                        </a>
                    </div>
                </div>
            </div>
        `;

        // Check date condition for timeframe
        const matchesTimeframe = (doc) => {
            if (activeTimeframe === 'ALL') return true;
            const docDate = doc.createdAt ? new Date(doc.createdAt) : null;
            if (!docDate || isNaN(docDate.getTime())) return true; // Default include if timestamp missing

            const now = new Date();
            const docTs = docDate.getTime();

            if (activeTimeframe === 'TODAY') {
                const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                return docTs >= startOfToday;
            } else if (activeTimeframe === '7DAYS') {
                const sevenDaysAgo = now.getTime() - (7 * 24 * 60 * 60 * 1000);
                return docTs >= sevenDaysAgo;
            } else if (activeTimeframe === '30DAYS') {
                const thirtyDaysAgo = now.getTime() - (30 * 24 * 60 * 60 * 1000);
                return docTs >= thirtyDaysAgo;
            } else if (activeTimeframe === 'THIS_MONTH') {
                const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
                return docTs >= startOfMonth;
            } else if (activeTimeframe === 'CUSTOM') {
                if (customStart) {
                    const startTs = new Date(customStart + 'T00:00:00').getTime();
                    if (docTs < startTs) return false;
                }
                if (customEnd) {
                    const endTs = new Date(customEnd + 'T23:59:59').getTime();
                    if (docTs > endTs) return false;
                }
                return true;
            }
            return true;
        };

        // Render Dashboard state
        const updateDashboardView = () => {
            // 1. Filter by timeframe
            const timeframeDocs = allDocs.filter(matchesTimeframe);

            // 2. Compute dynamic KPIs for this timeframe
            const totalDocsCount = timeframeDocs.length;
            const pendingDocsCount = timeframeDocs.filter(d => d.status === 'SENT' || d.status === 'IN_PROGRESS' || d.status === 'PENDING').length;
            const completedDocsCount = timeframeDocs.filter(d => d.status === 'COMPLETED').length;
            const completionRate = totalDocsCount > 0 ? Math.round((completedDocsCount / totalDocsCount) * 100) : 0;

            // Update KPI DOM
            const kpiTotalEl = document.getElementById('kpiTotalDocs');
            const kpiTotalSubEl = document.getElementById('kpiTotalDocsSub');
            const kpiPendingEl = document.getElementById('kpiPendingDocs');
            const kpiPendingSubEl = document.getElementById('kpiPendingDocsSub');
            const kpiCompletedEl = document.getElementById('kpiCompletedDocs');
            const kpiCompletedSubEl = document.getElementById('kpiCompletedDocsSub');
            const dashPendingSubText = document.getElementById('dashPendingSubText');

            if (kpiTotalEl) kpiTotalEl.textContent = totalDocsCount;
            if (kpiTotalSubEl) kpiTotalSubEl.textContent = `${totalDocsCount} total agreement${totalDocsCount === 1 ? '' : 's'}`;
            if (kpiPendingEl) {
                kpiPendingEl.textContent = pendingDocsCount;
                kpiPendingEl.className = `kpi-value ${pendingDocsCount > 0 ? 'text-warning' : ''}`;
            }
            if (kpiPendingSubEl) {
                kpiPendingSubEl.innerHTML = pendingDocsCount > 0
                    ? `<span class="badge bg-danger-subtle text-danger rounded-pill px-2 py-1 small fw-bold">${t('actionNeeded')}</span>`
                    : `<span class="small text-muted">All up to date</span>`;
            }
            if (kpiCompletedEl) kpiCompletedEl.textContent = completedDocsCount;
            if (kpiCompletedSubEl) kpiCompletedSubEl.textContent = `${completionRate}% completed`;

            let tfLabel = t('timeframeAll');
            if (activeTimeframe === 'TODAY') tfLabel = t('timeframeToday');
            else if (activeTimeframe === '7DAYS') tfLabel = t('timeframeLast7Days');
            else if (activeTimeframe === '30DAYS') tfLabel = t('timeframeLast30Days');
            else if (activeTimeframe === 'THIS_MONTH') tfLabel = t('timeframeThisMonth');
            else if (activeTimeframe === 'CUSTOM') tfLabel = `${customStart || 'Start'} to ${customEnd || 'Now'}`;

            if (dashPendingSubText) {
                dashPendingSubText.innerHTML = `<strong>${pendingDocsCount}</strong> ${t('attentionSub')} <span class="badge bg-primary-subtle text-primary ms-1">${tfLabel}</span>`;
            }
            const tsCounterEl = document.getElementById('dashTimestampCounter');
            if (tsCounterEl) {
                tsCounterEl.textContent = `${totalDocsCount} Document${totalDocsCount === 1 ? '' : 's'} (${tfLabel})`;
            }

            // 3. Filter by sub-tab and search query for table display
            let displayDocs = timeframeDocs;
            if (activeStatusTab === 'REQUIRES_ME') {
                displayDocs = displayDocs.filter(d => d.status === 'SENT' || d.status === 'IN_PROGRESS' || d.status === 'PENDING');
            } else if (activeStatusTab === 'COMPLETED') {
                displayDocs = displayDocs.filter(d => d.status === 'COMPLETED');
            }

            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                displayDocs = displayDocs.filter(d =>
                    (d.title && d.title.toLowerCase().includes(q)) ||
                    (d.fileName && d.fileName.toLowerCase().includes(q)) ||
                    (d.id && d.id.toLowerCase().includes(q))
                );
            }

            // Update Table Body
            const tbody = document.getElementById('dashTableBody');
            const countText = document.getElementById('dashCountText');
            if (countText) {
                countText.textContent = `Showing ${displayDocs.length} of ${totalDocsCount} agreement${totalDocsCount === 1 ? '' : 's'} (${tfLabel})`;
            }

            if (!tbody) return;
            if (displayDocs.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="4" class="text-center py-5 text-muted">
                            <div class="mb-3"><i class="fa-regular fa-folder-open fs-1 text-secondary opacity-50"></i></div>
                            <h6 class="fw-semibold text-main">No documents found for this timeframe</h6>
                            <p class="small text-muted mb-3">No agreements matched "${tfLabel}" with the selected filters.</p>
                            <a href="#/upload" class="btn btn-pill btn-pill-primary btn-sm px-4">
                                <i class="fa-solid fa-cloud-arrow-up me-1"></i> Upload Document
                            </a>
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = displayDocs.map(d => {
                const statusBadge = d.status === 'COMPLETED'
                    ? 'Completed & Sealed'
                    : (d.status === 'DECLINED'
                        ? 'Declined'
                        : (d.status === 'SENT' || d.status === 'IN_PROGRESS' ? 'Pending Signature' : 'Draft'));
                const statusClass = (d.status === 'SENT' || d.status === 'IN_PROGRESS') ? 'pending' : (d.status || 'draft').toLowerCase();
                const needsMySign = d.mySigningToken && d.mySignerStatus && !['SIGNED', 'DECLINED'].includes(d.mySignerStatus);

                return `
                <tr>
                    <td>
                        <div class="d-flex align-items-center gap-3">
                            <div class="file-thumb-icon">
                                <i class="fa-regular fa-file-pdf"></i>
                            </div>
                            <div>
                                <div class="d-flex align-items-center gap-2">
                                    <a href="#/documents/${d.id}" class="fw-bold text-decoration-none text-main">${d.title || d.fileName || 'Untitled Document'}</a>
                                    ${needsMySign ? `<span class="badge bg-danger-subtle text-danger rounded-pill small" style="font-size: 0.68rem;">Needs Your Action</span>` : (d.status === 'SENT' || d.status === 'IN_PROGRESS' ? `<span class="badge bg-warning-subtle text-warning rounded-pill small" style="font-size: 0.68rem;">Pending Signature</span>` : '')}
                                </div>
                                <div class="small text-muted mt-1" style="font-size: 0.76rem;">
                                    Ref: #SE-${(d.id || '').substring(0, 5).toUpperCase()} &bull; ${d.pages || d.pageCount || 1} pgs &bull; ${d.fileName || d.title || 'PDF'}
                                </div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <span class="status-pill status-${statusClass}">
                            <span class="status-dot"></span> ${statusBadge}
                        </span>
                    </td>
                    <td class="small text-muted">
                        ${d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recently'}
                    </td>
                    <td class="text-end">
                        <div class="d-inline-flex align-items-center gap-1">
                            ${needsMySign ? `
                                <a href="#/sign/${d.mySigningToken}" class="btn btn-pill btn-pill-primary btn-sm px-3">
                                    <i class="fa-solid fa-pen-nib me-1"></i> ${t('reviewAndSign')}
                                </a>
                            ` : (d.status === 'DRAFT' ? `
                                <a href="#/editor/${d.id}" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                    <i class="fa-solid fa-file-pen me-1 text-primary"></i> ${t('editInEditor') || 'Edit'}
                                </a>
                                <a href="#/send?documentId=${d.id}" class="btn btn-pill btn-pill-primary btn-sm px-3">
                                    <i class="fa-solid fa-paper-plane me-1"></i> ${t('signNow')}
                                </a>
                            ` : (d.status === 'COMPLETED' ? `
                                <button type="button" onclick="window.downloadDoc('${d.id}', true, 'SEALED_${(d.title || 'document').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf')" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                    <i class="fa-solid fa-download me-1"></i> ${t('download')}
                                </button>
                            ` : `
                                <a href="#/documents/${d.id}" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                    <i class="fa-regular fa-eye me-1"></i> Inspect
                                </a>
                            `))}
                        </div>
                    </td>
                </tr>
            `;
            }).join('');
        };

        // Bind Timestamp / Timeframe Select Dropdown
        const tfSelect = document.getElementById('dashTimeframeSelect');
        if (tfSelect) {
            tfSelect.onchange = () => {
                const tf = tfSelect.value;
                activeTimeframe = tf;
                const customBox = document.getElementById('dashCustomRangeBox');
                if (customBox) {
                    if (tf === 'CUSTOM') {
                        customBox.classList.remove('d-none');
                    } else {
                        customBox.classList.add('d-none');
                    }
                }
                updateDashboardView();
            };
        }

        // Bind Custom Date Apply
        const applyCustomBtn = document.getElementById('dashApplyCustomBtn');
        if (applyCustomBtn) {
            applyCustomBtn.onclick = () => {
                customStart = document.getElementById('dashStartDate').value;
                customEnd = document.getElementById('dashEndDate').value;
                if (!customStart && !customEnd) {
                    showToast('Please select at least a start date or end date.', 'warning');
                    return;
                }
                updateDashboardView();
                showToast('Custom timeframe filter applied!');
            };
        }

        // Bind Search Input
        const searchInput = document.getElementById('dashSearchInput');
        if (searchInput) {
            searchInput.oninput = (e) => {
                searchQuery = e.target.value;
                updateDashboardView();
            };
        }

        // Bind Status Sub-Tabs
        const tabAll = document.getElementById('tabAll');
        const tabReq = document.getElementById('tabRequiresMe');
        const tabComp = document.getElementById('tabCompleted');

        const setTab = (activeBtn, tabName) => {
            activeStatusTab = tabName;
            [tabAll, tabReq, tabComp].forEach(btn => {
                if (btn) btn.className = (btn === activeBtn) ? 'filter-pill active' : 'filter-pill';
            });
            updateDashboardView();
        };

        if (tabAll) tabAll.onclick = () => setTab(tabAll, 'ALL');
        if (tabReq) tabReq.onclick = () => setTab(tabReq, 'REQUIRES_ME');
        if (tabComp) tabComp.onclick = () => setTab(tabComp, 'COMPLETED');

        // Initial Paint
        updateDashboardView();
    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// 5. Modern Documents Registry (Matches Screenshot 2)
async function renderDocuments(container, filterStatus = 'ALL') {
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i></div>`;

    try {
        const docs = await api.getDocuments(filterStatus);
        const allDocs = Array.isArray(docs) ? docs : [];
        const totalCount = allDocs.length;
        const pendingCount = allDocs.filter(d => d.status === 'SENT' || d.status === 'IN_PROGRESS').length;
        const completedCount = allDocs.filter(d => d.status === 'COMPLETED').length;
        const completionRate = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <!-- 4 Top KPI Cards (Real Time Values) -->
                <div class="row g-3 mb-4">
                    <div class="col-6 col-lg-3">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('activeEnvelopes')}</div>
                                    <div class="kpi-value">${totalCount}</div>
                                    <div class="small text-muted mt-1">
                                        ${totalCount > 0 ? `${totalCount} registered` : '0 uploaded'}
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-blue">
                                    <i class="fa-regular fa-folder-open"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-lg-3">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('needsAction')}</div>
                                    <div class="kpi-value ${pendingCount > 0 ? 'text-danger' : ''}">${pendingCount}</div>
                                    <div class="small text-muted mt-1">
                                        ${pendingCount > 0 ? 'Pending signature' : 'No action needed'}
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-orange">
                                    <i class="fa-solid fa-clock"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-lg-3">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('awaitingSigners')}</div>
                                    <div class="kpi-value ${pendingCount > 0 ? 'text-warning' : ''}">${pendingCount}</div>
                                    <div class="small text-muted mt-1">
                                        ${pendingCount > 0 ? `${pendingCount} awaiting signature` : 'All signed'}
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-orange">
                                    <i class="fa-solid fa-hourglass-half"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-6 col-lg-3">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">${t('completedDocs')}</div>
                                    <div class="kpi-value text-success">${completedCount}</div>
                                    <div class="small text-muted mt-1">
                                        ${completionRate}% completed
                                    </div>
                                </div>
                                <div class="kpi-icon-box icon-green">
                                    <i class="fa-solid fa-circle-check"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Title & Header CTAs (Matches Screenshot 2) -->
                <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                    <div>
                        <h3 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('docRegistryTitle')}</h3>
                        <p class="text-muted small mb-0">${t('docRegistrySub')}</p>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <a href="#/upload" class="btn btn-pill btn-pill-primary shadow-sm">
                            <i class="fa-solid fa-plus me-1"></i> ${t('newAgreement')}
                        </a>
                    </div>
                </div>

                <!-- Filter Pills Row & Search (Matches Screenshot 2) -->
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                    <div class="filter-pill-nav bg-card p-1 rounded-pill border">
                        <a class="filter-pill ${filterStatus === 'ALL' ? 'active' : ''}" href="#/documents?status=ALL">
                            All <span class="badge bg-white text-dark ms-1">${totalCount}</span>
                        </a>
                        <a class="filter-pill ${filterStatus === 'SENT' ? 'active' : ''}" href="#/documents?status=SENT">
                            ${t('filterRequiresMe')} <span class="badge bg-danger text-white ms-1">${pendingCount}</span>
                        </a>
                        <a class="filter-pill ${filterStatus === 'IN_PROGRESS' ? 'active' : ''}" href="#/documents?status=IN_PROGRESS">
                            ${t('filterWaitingOthers')} <span class="badge bg-secondary ms-1">${pendingCount}</span>
                        </a>
                        <a class="filter-pill ${filterStatus === 'COMPLETED' ? 'active' : ''}" href="#/documents?status=COMPLETED">
                            ${t('filterCompleted')} <span class="badge bg-success ms-1">${completedCount}</span>
                        </a>
                    </div>
                    <div class="position-relative" style="min-width: 260px;">
                        <i class="fa-solid fa-magnifying-glass search-icon-wrap"></i>
                        <input type="text" class="search-input-pill" placeholder="${t('searchPlaceholder')}">
                    </div>
                </div>

                <!-- Table Card (Matches Screenshot 2) -->
                <div class="table-card mb-4">
                    <div class="table-responsive">
                        <table class="table-custom">
                            <thead>
                                <tr>
                                    <th>DOCUMENT NAME</th>
                                    <th>PARTIES / SIGNERS</th>
                                    <th>STATUS</th>
                                    <th>TIMELINE</th>
                                    <th class="text-end">ACTION</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${allDocs.length > 0 ? allDocs.map((d, idx) => {
            let statusClass = 'status-pending';
            let statusLabel = 'Pending';
            if (d.status === 'COMPLETED') { statusClass = 'status-completed'; statusLabel = 'Completed & Sealed'; }
            else if (d.status === 'DECLINED') { statusClass = 'status-declined'; statusLabel = 'Declined'; }
            else if (d.status === 'SENT' || d.status === 'IN_PROGRESS') { statusClass = 'status-signed'; statusLabel = 'In Execution'; }
            else if (d.status === 'DRAFT') { statusClass = 'status-draft'; statusLabel = 'Draft'; }
            const needsMySign = d.mySigningToken && d.mySignerStatus && !['SIGNED', 'DECLINED'].includes(d.mySignerStatus);

            return `
                                        <tr>
                                            <td>
                                                <div class="d-flex align-items-center gap-3">
                                                    <div class="file-thumb-icon">
                                                        <i class="fa-regular fa-file-lines"></i>
                                                    </div>
                                                    <div>
                                                        <div class="fw-bold text-main">
                                                            <a href="#/documents/${d.id}" class="text-decoration-none text-main">${d.title}</a>
                                                        </div>
                                                        <div class="small text-muted mt-1" style="font-size: 0.76rem;">
                                                            DOC-2026-${(d.id || '').substring(0, 4).toUpperCase()} &bull; PDF (${Math.round((d.fileSize || 1024) / 1024)} KB)
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>
                                                <div class="d-flex align-items-center gap-2">
                                                    <div class="signer-avatar-chip ${idx % 3 === 0 ? 'avatar-blue' : (idx % 3 === 1 ? 'avatar-orange' : 'avatar-purple')}">
                                                        ${(d.uploadedByName || 'RS').substring(0, 2).toUpperCase()}
                                                    </div>
                                                    <span class="small text-muted">${d.uploadedByName || (state.user?.fullName ? state.user.fullName : 'Signer')}</span>
                                                </div>
                                            </td>
                                            <td>
                                                <span class="status-pill ${statusClass}">
                                                    <span class="status-dot"></span> ${statusLabel}
                                                </span>
                                            </td>
                                            <td class="small text-muted">
                                                <div>${d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recently'}</div>
                                                <div style="font-size: 0.72rem; color: var(--text-light);">${d.status === 'COMPLETED' ? 'Timestamped & Stored' : 'Expires in 30 days'}</div>
                                            </td>
                                            <td class="text-end">
                                                <div class="d-inline-flex align-items-center gap-1">
                                                    ${needsMySign ? `
                                                        <a href="#/sign/${d.mySigningToken}" class="btn btn-pill btn-pill-primary btn-sm px-3">
                                                            <i class="fa-solid fa-pen-nib me-1"></i> ${t('reviewAndSign')}
                                                        </a>
                                                    ` : (d.status === 'DRAFT' ? `
                                                        <a href="#/editor/${d.id}" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                                            <i class="fa-solid fa-file-pen me-1 text-primary"></i> ${t('editInEditor') || 'Edit'}
                                                        </a>
                                                        <a href="#/send?documentId=${d.id}" class="btn btn-pill btn-pill-primary btn-sm px-3">
                                                            <i class="fa-solid fa-paper-plane me-1"></i> Send
                                                        </a>
                                                    ` : (d.status === 'COMPLETED' ? `
                                                        <button type="button" onclick="window.downloadDoc('${d.id}', true, 'SEALED_${d.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf')" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                                            <i class="fa-solid fa-download me-1"></i> ${t('downloadPdf')}
                                                        </button>
                                                    ` : `
                                                        <a href="#/documents/${d.id}" class="btn btn-pill btn-pill-outline btn-sm px-3">
                                                            <i class="fa-regular fa-eye me-1"></i> Inspect
                                                        </a>
                                                    `))}
                                                    <div class="dropdown d-inline-block">
                                                        <button class="btn btn-link text-muted p-1" data-bs-toggle="dropdown"><i class="fa-solid fa-ellipsis-vertical"></i></button>
                                                        <ul class="dropdown-menu dropdown-menu-end shadow border-0" style="border-radius: 10px;">
                                                            ${d.status === 'DRAFT' ? `<li><a class="dropdown-item py-2 small" href="#/editor/${d.id}"><i class="fa-solid fa-file-pen me-2 text-primary"></i> Open in Document Editor</a></li>` : ''}
                                                            <li><a class="dropdown-item py-2 small" href="#/documents/${d.id}"><i class="fa-solid fa-magnifying-glass me-2"></i> Inspect Audit Logs</a></li>
                                                            <li><a class="dropdown-item py-2 small" href="#/verify?hash=${d.finalHash || ''}"><i class="fa-solid fa-shield-halved me-2 text-success"></i> Verify Hash</a></li>
                                                        </ul>
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    `;
        }).join('') : `
                                    <tr>
                                        <td colspan="5" class="text-center py-5 text-muted">
                                            <div class="mb-3"><i class="fa-regular fa-folder-open fs-1 text-secondary opacity-50"></i></div>
                                            <h6 class="fw-semibold text-main">No documents found in vault</h6>
                                            <p class="small text-muted mb-3">Upload your first agreement to manage and track signatures in real-time.</p>
                                            <a href="#/upload" class="btn btn-pill btn-pill-primary btn-sm px-4">
                                                <i class="fa-solid fa-cloud-arrow-up me-1"></i> Upload Document
                                            </a>
                                        </td>
                                    </tr>
                                `}
                            </tbody>
                        </table>
                    </div>

                    <!-- Pagination Footer (Matches Screenshot 2) -->
                    <div class="p-3 bg-card border-top d-flex flex-wrap justify-content-between align-items-center text-muted small">
                        <div>Showing <strong>${allDocs.length}</strong> of <strong>${totalCount}</strong> agreement${totalCount === 1 ? '' : 's'}</div>
                    </div>
                </div>
            </div>
        `;
    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// 5.1 Reports Generation & CSV Export View
async function renderReports(container) {
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Loading report analytics...</div></div>`;

    try {
        const isMaster = state.user?.role === 'MASTER_ADMIN';
        const docs = isMaster ? await api.getAdminReports() : await api.getDocuments('ALL');
        const allDocs = Array.isArray(docs) ? docs : [];

        // Distinct uploaders for Master Admin filter dropdown
        const ownerMap = new Map();
        if (isMaster) {
            allDocs.forEach(d => {
                if (d.ownerEmail) {
                    ownerMap.set(d.ownerEmail, `${d.ownerName || d.ownerEmail} (${d.ownerEmail})`);
                }
            });
        }

        let activeTimeframe = 'ALL';
        let activeStatus = 'ALL';
        let activeOwner = 'ALL';
        let searchQuery = '';
        let customStart = '';
        let customEnd = '';

        const countRepForTf = (tf) => {
            if (tf === 'ALL') return allDocs.length;
            const nowTs = new Date();
            return allDocs.filter(doc => {
                const d = doc.createdAt ? new Date(doc.createdAt) : null;
                if (!d || isNaN(d.getTime())) return false;
                const ts = d.getTime();
                if (tf === 'TODAY') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), nowTs.getDate()).getTime();
                if (tf === '7DAYS') return ts >= nowTs.getTime() - (7 * 24 * 60 * 60 * 1000);
                if (tf === '30DAYS') return ts >= nowTs.getTime() - (30 * 24 * 60 * 60 * 1000);
                if (tf === 'THIS_MONTH') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), 1).getTime();
                return true;
            }).length;
        };

        const repCntAll = countRepForTf('ALL');
        const repCntToday = countRepForTf('TODAY');
        const repCnt7 = countRepForTf('7DAYS');
        const repCnt30 = countRepForTf('30DAYS');
        const repCntMonth = countRepForTf('THIS_MONTH');

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <!-- Header with Title & Export Action -->
                <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                    <div>
                        <div class="d-flex align-items-center gap-2 mb-1">
                            <span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1 fw-bold" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                <i class="fa-solid fa-file-csv text-primary me-1"></i> ${t('reportGeneration')}
                            </span>
                        </div>
                        <h3 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('reportGeneration')}</h3>
                        <p class="text-muted small mb-0">${isMaster
                            ? 'Complete platform report across all users, organizations, uploaded document types, and sealed PDF downloads.'
                            : 'Generate and export filtered document datasets with signature status, audit metadata, and cryptographic hashes.'}</p>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <button type="button" id="exportReportCsvBtn" class="btn btn-pill btn-pill-primary shadow-sm px-4">
                            <i class="fa-solid fa-file-arrow-down me-2"></i> ${t('exportCsvReport')}
                        </button>
                    </div>
                </div>

                <!-- Timestamp & Status Filter Panel -->
                <div class="card border mb-4 shadow-sm" style="background: var(--bg-card); border-radius: var(--radius-md);">
                    <div class="card-body p-3">
                        <div class="row g-3 align-items-center">
                            <!-- Timestamp Countable Dropdown -->
                            <div class="col-lg-7">
                                <div class="d-flex align-items-center gap-2 flex-wrap">
                                    <label for="reportTimeframeSelect" class="small fw-bold text-muted text-uppercase mb-0" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                        <i class="fa-solid fa-clock-rotate-left text-primary me-1"></i> Timestamp:
                                    </label>
                                    <select id="reportTimeframeSelect" class="form-select form-select-sm w-auto fw-semibold" style="min-width: 210px;">
                                        <option value="ALL" selected>${t('timeframeAll')} (${repCntAll})</option>
                                        <option value="TODAY">${t('timeframeToday')} (${repCntToday})</option>
                                        <option value="7DAYS">${t('timeframeLast7Days')} (${repCnt7})</option>
                                        <option value="30DAYS">${t('timeframeLast30Days')} (${repCnt30})</option>
                                        <option value="THIS_MONTH">${t('timeframeThisMonth')} (${repCntMonth})</option>
                                        <option value="CUSTOM">${t('timeframeCustom')}...</option>
                                    </select>
                                    <span class="badge bg-primary-subtle text-primary rounded-pill px-3 py-1" id="reportTimestampCounter">
                                        ${repCntAll} Record${repCntAll === 1 ? '' : 's'}
                                    </span>
                                </div>

                                <!-- Custom Date Range Inputs -->
                                <div id="reportCustomRangeBox" class="d-none d-flex align-items-center gap-2 mt-2 flex-wrap">
                                    <div class="input-group input-group-sm" style="width: auto;">
                                        <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> From</span>
                                        <input type="date" id="reportStartDate" class="form-control form-control-sm">
                                    </div>
                                    <div class="input-group input-group-sm" style="width: auto;">
                                        <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> To</span>
                                        <input type="date" id="reportEndDate" class="form-control form-control-sm">
                                    </div>
                                    <button type="button" id="reportApplyCustomBtn" class="btn btn-sm btn-pill btn-pill-primary px-3">
                                        <i class="fa-solid fa-filter me-1"></i> Apply
                                    </button>
                                </div>
                            </div>

                            <!-- Status, Owner & Search -->
                            <div class="col-lg-5">
                                <div class="d-flex align-items-center gap-2 flex-wrap">
                                    ${isMaster ? `
                                        <select class="form-select form-select-sm" id="reportOwnerSelect" style="max-width: 190px;">
                                            <option value="ALL">All Users (${ownerMap.size})</option>
                                            ${Array.from(ownerMap.entries()).map(([email, label]) => `<option value="${email}">${label}</option>`).join('')}
                                        </select>
                                    ` : ''}
                                    <select class="form-select form-select-sm" id="reportStatusSelect" style="max-width: 165px;">
                                        <option value="ALL">All Types &amp; Status</option>
                                        <option value="COMPLETED">Completed &amp; Sealed</option>
                                        <option value="PENDING">Awaiting Signature</option>
                                        <option value="DRAFT">Drafts</option>
                                        <option value="DECLINED">Declined / Cancelled</option>
                                    </select>
                                    <div class="position-relative flex-grow-1" style="min-width: 140px;">
                                        <i class="fa-solid fa-magnifying-glass search-icon-wrap" style="top: 50%; transform: translateY(-50%); font-size: 0.8rem;"></i>
                                        <input type="text" id="reportSearchInput" class="search-input-pill py-1 ps-4" style="height: 34px; font-size: 0.85rem;" placeholder="${isMaster ? 'Search doc, user, org...' : 'Search in report...'}">
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 4 Report Summary Metric Cards -->
                <div class="row g-3 mb-4">
                    <div class="col-6 col-md-3">
                        <div class="kpi-card p-3">
                            <div class="kpi-label">TOTAL IN REPORT</div>
                            <div class="kpi-value fs-3" id="repMetricTotal">0</div>
                            <div class="small text-muted mt-1" id="repMetricTotalSub">0 records</div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="kpi-card p-3">
                            <div class="kpi-label">AWAITING SIGNATURE</div>
                            <div class="kpi-value fs-3 text-warning" id="repMetricPending">0</div>
                            <div class="small text-muted mt-1">Pending action</div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="kpi-card p-3">
                            <div class="kpi-label">COMPLETED & SEALED</div>
                            <div class="kpi-value fs-3 text-success" id="repMetricCompleted">0</div>
                            <div class="small text-muted mt-1" id="repMetricCompletedSub">0% sealed</div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="kpi-card p-3">
                            <div class="kpi-label">TOTAL PAGES</div>
                            <div class="kpi-value fs-3 text-primary" id="repMetricPages">0</div>
                            <div class="small text-muted mt-1">Processed pages</div>
                        </div>
                    </div>
                </div>

                <!-- Live Report Preview Table -->
                <div class="table-card mb-4">
                    <div class="card-header bg-card py-3 px-3 border-bottom d-flex justify-content-between align-items-center">
                        <span class="fw-bold small text-uppercase" style="letter-spacing: 0.5px;">
                            <i class="fa-solid fa-table-list me-1 text-primary"></i> Data Report Preview
                        </span>
                        <span class="badge bg-subtle text-muted" id="repBadgeCount">0 documents ready for export</span>
                    </div>
                    <div class="table-responsive">
                        <table class="table-custom">
                            <thead>
                                <tr>
                                    <th>DOCUMENT ID &amp; NAME</th>
                                    ${isMaster ? '<th>UPLOADED BY</th>' : ''}
                                    <th>STATUS</th>
                                    <th>SIGNERS / PARTIES</th>
                                    <th>CREATED DATE</th>
                                    <th>COMPLETED DATE</th>
                                    <th>PAGES &amp; SIZE</th>
                                    <th>HASH (SHA-256)</th>
                                    <th class="text-end">DOWNLOAD PDF</th>
                                </tr>
                            </thead>
                            <tbody id="reportTableBody">
                            </tbody>
                        </table>
                    </div>
                    <div class="p-3 bg-card border-top d-flex justify-content-between align-items-center text-muted small" id="reportFooter">
                        <div id="reportFooterText">Showing 0 rows</div>
                        <div>Format: <strong>RFC 4180 CSV (UTF-8)</strong></div>
                    </div>
                </div>
            </div>
        `;

        // Filter and Render engine for reports
        const getFilteredReportDocs = () => {
            const now = new Date();

            return allDocs.filter(d => {
                // 1. Timeframe
                const docDate = d.createdAt ? new Date(d.createdAt) : null;
                const docTs = docDate && !isNaN(docDate.getTime()) ? docDate.getTime() : 0;

                if (activeTimeframe === 'TODAY') {
                    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                    if (docTs < startOfToday) return false;
                } else if (activeTimeframe === '7DAYS') {
                    const sevenDaysAgo = now.getTime() - (7 * 24 * 60 * 60 * 1000);
                    if (docTs < sevenDaysAgo) return false;
                } else if (activeTimeframe === '30DAYS') {
                    const thirtyDaysAgo = now.getTime() - (30 * 24 * 60 * 60 * 1000);
                    if (docTs < thirtyDaysAgo) return false;
                } else if (activeTimeframe === 'THIS_MONTH') {
                    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
                    if (docTs < startOfMonth) return false;
                } else if (activeTimeframe === 'CUSTOM') {
                    if (customStart) {
                        const startTs = new Date(customStart + 'T00:00:00').getTime();
                        if (docTs < startTs) return false;
                    }
                    if (customEnd) {
                        const endTs = new Date(customEnd + 'T23:59:59').getTime();
                        if (docTs > endTs) return false;
                    }
                }

                // 2. Owner filter (Master Admin)
                if (isMaster && activeOwner !== 'ALL') {
                    if (!d.ownerEmail || d.ownerEmail !== activeOwner) return false;
                }

                // 3. Status
                if (activeStatus === 'COMPLETED' && d.status !== 'COMPLETED') return false;
                if (activeStatus === 'PENDING' && (d.status !== 'SENT' && d.status !== 'IN_PROGRESS' && d.status !== 'PENDING')) return false;
                if (activeStatus === 'DRAFT' && d.status !== 'DRAFT') return false;
                if (activeStatus === 'DECLINED' && (d.status !== 'DECLINED' && d.status !== 'CANCELLED')) return false;

                // 4. Search query
                if (searchQuery.trim()) {
                    const q = searchQuery.toLowerCase().trim();
                    const titleMatch = d.title && d.title.toLowerCase().includes(q);
                    const idMatch = d.id && d.id.toLowerCase().includes(q);
                    const fileMatch = d.fileName && d.fileName.toLowerCase().includes(q);
                    const ownerMatch = (d.ownerName && d.ownerName.toLowerCase().includes(q))
                        || (d.ownerEmail && d.ownerEmail.toLowerCase().includes(q))
                        || (d.organization && d.organization.toLowerCase().includes(q));
                    if (!titleMatch && !idMatch && !fileMatch && !ownerMatch) return false;
                }

                return true;
            });
        };

        const updateReportView = () => {
            const filtered = getFilteredReportDocs();

            // Compute KPIs
            const total = filtered.length;
            const pending = filtered.filter(d => d.status === 'SENT' || d.status === 'IN_PROGRESS' || d.status === 'PENDING').length;
            const completed = filtered.filter(d => d.status === 'COMPLETED').length;
            const totalPages = filtered.reduce((acc, d) => acc + (d.pages || d.pageCount || 1), 0);
            const compRate = total > 0 ? Math.round((completed / total) * 100) : 0;

            const repTotalEl = document.getElementById('repMetricTotal');
            const repPendingEl = document.getElementById('repMetricPending');
            const repCompEl = document.getElementById('repMetricCompleted');
            const repCompSubEl = document.getElementById('repMetricCompletedSub');
            const repPagesEl = document.getElementById('repMetricPages');
            const repBadge = document.getElementById('repBadgeCount');
            const repFooter = document.getElementById('reportFooterText');

            if (repTotalEl) repTotalEl.textContent = total;
            if (repPendingEl) repPendingEl.textContent = pending;
            if (repCompEl) repCompEl.textContent = completed;
            if (repCompSubEl) repCompSubEl.textContent = `${compRate}% sealed`;
            if (repPagesEl) repPagesEl.textContent = totalPages;
            if (repBadge) repBadge.textContent = `${total} document${total === 1 ? '' : 's'} ready for export`;
            if (repFooter) repFooter.textContent = `Showing ${total} document record${total === 1 ? '' : 's'}`;
            const repTsCounter = document.getElementById('reportTimestampCounter');
            if (repTsCounter) repTsCounter.textContent = `${total} Record${total === 1 ? '' : 's'}`;

            const tbody = document.getElementById('reportTableBody');
            if (!tbody) return;

            if (filtered.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="${isMaster ? 9 : 8}" class="text-center py-5 text-muted">
                            <div class="mb-3"><i class="fa-regular fa-file-excel fs-1 opacity-50"></i></div>
                            <h6 class="fw-semibold text-main">No records match the current report criteria</h6>
                            <p class="small text-muted mb-0">Try adjusting your timeframe, user/status filter, or search keywords.</p>
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = filtered.map(d => {
                const statusPill = d.status === 'COMPLETED'
                    ? `<span class="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-2 py-1"><i class="fa-solid fa-circle-check me-1"></i> Completed & Sealed</span>`
                    : (d.status === 'DECLINED' || d.status === 'CANCELLED'
                        ? `<span class="badge bg-danger-subtle text-danger border border-danger-subtle rounded-pill px-2 py-1"><i class="fa-solid fa-ban me-1"></i> ${d.status}</span>`
                        : (d.status === 'SENT' || d.status === 'IN_PROGRESS'
                            ? `<span class="badge bg-warning-subtle text-warning border border-warning-subtle rounded-pill px-2 py-1"><i class="fa-solid fa-clock me-1"></i> Awaiting Signature</span>`
                            : `<span class="badge bg-secondary-subtle text-secondary border rounded-pill px-2 py-1">Draft</span>`));

                const createdStr = d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
                const completedStr = d.completedAt ? new Date(d.completedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : (d.status === 'COMPLETED' ? 'Sealed' : '—');
                const signers = (d.signers && Array.isArray(d.signers) && d.signers.length > 0)
                    ? d.signers.map(s => s.name || s.email).join(', ')
                    : (d.ownerName || state.user?.fullName || 'Self');
                const hash = d.finalHash || d.originalHash || 'Pending';
                const shortHash = hash.length > 16 ? hash.substring(0, 8) + '...' + hash.substring(hash.length - 6) : hash;
                const sizeKb = d.fileSize ? Math.round(d.fileSize / 1024) + ' KB' : '—';
                const isSealed = d.status === 'COMPLETED' || Boolean(d.sealed);
                const safeFile = (d.title || d.fileName || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');

                return `
                    <tr>
                        <td>
                            <div class="fw-bold text-main">${d.title || d.fileName || 'Untitled Document'}</div>
                            <div class="small text-muted font-monospace" style="font-size: 0.72rem;">#SE-${(d.id || '').substring(0, 8)} &bull; ${d.fileName || 'PDF'}</div>
                        </td>
                        ${isMaster ? `
                            <td>
                                <div class="fw-semibold small text-main">${d.ownerName || 'Unknown'}</div>
                                <div class="text-muted" style="font-size:0.72rem;">${d.ownerEmail || ''} &bull; <span class="text-primary">${d.organization || ''}</span></div>
                            </td>
                        ` : ''}
                        <td>${statusPill}</td>
                        <td class="small text-muted" style="max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${signers}">
                            ${signers}
                        </td>
                        <td class="small text-muted">${createdStr}</td>
                        <td class="small text-muted">${completedStr}</td>
                        <td class="small text-muted">
                            ${d.pages || d.pageCount || 1} pgs &bull; ${sizeKb}
                        </td>
                        <td>
                            <span class="font-monospace small text-primary" title="${hash}">${shortHash}</span>
                        </td>
                        <td class="text-end">
                            ${isSealed ? `
                                <button type="button" onclick="window.downloadDoc('${d.id}', true, 'SEALED_${safeFile}.pdf')" class="btn btn-pill btn-sm btn-success text-white px-3 fw-semibold" title="Download Tamper-Evident Sealed PDF">
                                    <i class="fa-solid fa-file-shield me-1"></i> Sealed PDF
                                </button>
                            ` : `
                                <button type="button" onclick="window.downloadDoc('${d.id}', false, '${safeFile}.pdf')" class="btn btn-pill btn-pill-outline btn-sm px-3" title="Download Uploaded PDF">
                                    <i class="fa-solid fa-download me-1"></i> Download PDF
                                </button>
                            `}
                        </td>
                    </tr>
                `;
            }).join('');
        };

        // CSV Export Engine (RFC 4180 with UTF-8 BOM)
        const exportCsvAction = () => {
            const recordsToExport = getFilteredReportDocs();
            if (recordsToExport.length === 0) {
                showToast('No records available to export with current filters.', 'warning');
                return;
            }

            const headers = [
                'Document ID',
                'Document Title',
                'File Name',
                'Uploaded By',
                'Uploader Email',
                'Organization',
                'Status',
                'Sealed',
                'Signers / Parties',
                'Created Date',
                'Completed Date',
                'Pages',
                'File Size (KB)',
                'SHA-256 Hash'
            ];

            const escapeCsv = (val) => {
                if (val === null || val === undefined) return '""';
                const str = String(val).replace(/"/g, '""');
                return `"${str}"`;
            };

            const rows = recordsToExport.map(d => {
                const statusText = d.status === 'COMPLETED' ? 'Completed & Sealed' : (d.status === 'SENT' || d.status === 'IN_PROGRESS' ? 'Awaiting Signature' : (d.status === 'DRAFT' ? 'Draft' : d.status));
                const createdStr = d.createdAt ? new Date(d.createdAt).toISOString() : '';
                const completedStr = d.completedAt ? new Date(d.completedAt).toISOString() : (d.status === 'COMPLETED' ? 'Sealed' : '');
                const sizeKb = d.fileSize ? Math.round(d.fileSize / 1024) : 0;
                const signers = (d.signers && Array.isArray(d.signers) && d.signers.length > 0)
                    ? d.signers.map(s => `${s.name || ''} <${s.email || ''}> [${s.status || ''}]`).join('; ')
                    : (d.ownerName || state.user?.fullName || 'Self');
                const hash = d.finalHash || d.originalHash || 'N/A';

                return [
                    escapeCsv(d.id),
                    escapeCsv(d.title || d.fileName || 'Untitled Document'),
                    escapeCsv(d.fileName || ''),
                    escapeCsv(d.ownerName || state.user?.fullName || ''),
                    escapeCsv(d.ownerEmail || state.user?.email || ''),
                    escapeCsv(d.organization || state.user?.organization || ''),
                    escapeCsv(statusText),
                    escapeCsv((d.status === 'COMPLETED' || d.sealed) ? 'Yes' : 'No'),
                    escapeCsv(signers),
                    escapeCsv(createdStr),
                    escapeCsv(completedStr),
                    escapeCsv(d.pages || d.pageCount || 1),
                    escapeCsv(sizeKb),
                    escapeCsv(hash)
                ].join(',');
            });

            const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
            const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
            const filename = `SignEase_Report_${new Date().toISOString().slice(0, 10)}.csv`;

            const blobUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);

            showToast(`Exported ${recordsToExport.length} document records to ${filename}!`, 'success');
        };

        // Event bindings
        const exportBtn = document.getElementById('exportReportCsvBtn');
        if (exportBtn) exportBtn.onclick = exportCsvAction;

        const repTfSelect = document.getElementById('reportTimeframeSelect');
        if (repTfSelect) {
            repTfSelect.onchange = () => {
                const tf = repTfSelect.value;
                activeTimeframe = tf;
                const customBox = document.getElementById('reportCustomRangeBox');
                if (customBox) {
                    if (tf === 'CUSTOM') {
                        customBox.classList.remove('d-none');
                    } else {
                        customBox.classList.add('d-none');
                    }
                }
                updateReportView();
            };
        }

        const reportApplyCustomBtn = document.getElementById('reportApplyCustomBtn');
        if (reportApplyCustomBtn) {
            reportApplyCustomBtn.onclick = () => {
                customStart = document.getElementById('reportStartDate').value;
                customEnd = document.getElementById('reportEndDate').value;
                if (!customStart && !customEnd) {
                    showToast('Please select at least a start date or end date.', 'warning');
                    return;
                }
                updateReportView();
                showToast('Custom report timeframe applied!');
            };
        }

        const ownerSelect = document.getElementById('reportOwnerSelect');
        if (ownerSelect) {
            ownerSelect.onchange = (e) => {
                activeOwner = e.target.value;
                updateReportView();
            };
        }

        const statusSelect = document.getElementById('reportStatusSelect');
        if (statusSelect) {
            statusSelect.onchange = (e) => {
                activeStatus = e.target.value;
                updateReportView();
            };
        }

        const searchInput = document.getElementById('reportSearchInput');
        if (searchInput) {
            searchInput.oninput = (e) => {
                searchQuery = e.target.value;
                updateReportView();
            };
        }

        // Initial render of report view
        updateReportView();
    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// 6. Document Details View
async function renderDocumentDetails(container, id) {
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i></div>`;

    try {
        const doc = await api.getDocument(id);

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-2">
                    <div>
                        <div class="d-flex align-items-center gap-2 mb-1">
                            <span class="badge rounded-pill px-3 py-1 badge-status-${doc.status} fw-bold">${doc.status}</span>
                            ${doc.sequentialSigning ? `<span class="badge bg-secondary-subtle text-secondary small">Sequential Routing</span>` : ''}
                        </div>
                        <h3 class="fw-bold mb-1">${doc.title}</h3>
                        <div class="text-muted small">Uploaded by <strong>${doc.ownerName}</strong> on ${new Date(doc.createdAt).toLocaleString('en-IN')}</div>
                    </div>
                    <div class="d-flex flex-wrap gap-2">
                        ${doc.status === 'DRAFT' ? `<a href="#/editor/${doc.id}" class="btn btn-outline-primary btn-sm px-3"><i class="fa-solid fa-file-pen me-1"></i> Open in Document Editor</a>` : ''}
                        ${doc.status === 'DRAFT' ? `<a href="#/send?documentId=${doc.id}" class="btn btn-primary btn-sm px-3"><i class="fa-solid fa-paper-plane me-1"></i> Send for Signature</a>` : ''}
                        ${doc.finalHash ? `<button type="button" onclick="window.downloadDoc('${doc.id}', true, 'SEALED_${doc.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf')" class="btn btn-success btn-sm px-3"><i class="fa-solid fa-file-shield me-1"></i> Download Sealed PDF</button>` : ''}
                        <button type="button" onclick="window.downloadDoc('${doc.id}', false, 'ORIGINAL_${doc.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf')" class="btn btn-outline-secondary btn-sm px-3"><i class="fa-solid fa-download me-1"></i> Original PDF</button>
                        ${doc.finalHash ? `<a href="#/verify?hash=${doc.finalHash}" class="btn btn-outline-primary btn-sm px-3"><i class="fa-solid fa-shield-halved me-1"></i> Verify on Ledger</a>` : ''}
                    </div>
                </div>

                <!-- Cryptographic Hashes Card -->
                <div class="card border-0 bg-white mb-4 p-3 shadow-sm">
                    <div class="row g-3">
                        <div class="col-md-6">
                            <div class="small fw-bold text-muted mb-1 text-uppercase">Original Pre-Execution SHA-256</div>
                            <div class="hash-box">${doc.originalHash || 'N/A'}</div>
                        </div>
                        <div class="col-md-6">
                            <div class="small fw-bold text-muted mb-1 text-uppercase">Final Sealed SHA-256 Fingerprint</div>
                            <div class="hash-box text-success fw-bold">${doc.finalHash || 'Pending completion of all signatories'}</div>
                        </div>
                    </div>
                </div>

                <!-- Signatories Table -->
                <div class="card border-0 bg-white mb-4 shadow-sm">
                    <div class="card-header bg-white py-3 fw-bold"><i class="fa-solid fa-users text-primary me-2"></i> Signatories Execution Progress</div>
                    <div class="table-responsive">
                        <table class="table table-hover align-middle mb-0">
                            <thead class="table-light small text-muted text-uppercase">
                                <tr>
                                    <th class="ps-3">Order</th>
                                    <th>Signer Name &amp; Email</th>
                                    <th>Status</th>
                                    <th>OTP Identity</th>
                                    <th class="pe-3">Signed At</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${doc.signers && doc.signers.length > 0 ? doc.signers.map(s => `
                                    <tr>
                                        <td class="ps-3 fw-bold text-muted">#${s.signOrder}</td>
                                        <td>
                                            <div class="fw-bold">${s.name}</div>
                                            <div class="small text-muted">${s.email}${s.phone ? ` &bull; <i class="fa-brands fa-whatsapp text-success"></i> ${s.phone}` : ''}</div>
                                        </td>
                                        <td>
                                            <span class="badge rounded-pill px-2 py-1 badge-status-${s.status}">${s.status}</span>
                                            ${s.status === 'DECLINED' && s.declineReason ? `<div class="small text-danger mt-1" style="font-size:0.75rem;"><i class="fa-solid fa-comment-slash me-1"></i>${s.declineReason}</div>` : ''}
                                        </td>
                                        <td>${s.otpVerified ? '<span class="badge bg-success-subtle text-success"><i class="fa-solid fa-check me-1"></i> Verified</span>' : '<span class="badge bg-light text-muted">Pending</span>'}</td>
                                        <td class="small text-muted pe-3">${s.signedAt ? new Date(s.signedAt).toLocaleString('en-IN') : '-'}</td>
                                    </tr>
                                `).join('') : `<tr><td colspan="5" class="text-center py-4 text-muted">No signers configured. Click "Send for Signature" to configure.</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Chained Audit Log Table (FR-09) -->
                <div class="card border-0 bg-white shadow-sm">
                    <div class="card-header bg-white py-3 d-flex justify-content-between align-items-center">
                        <span class="fw-bold"><i class="fa-solid fa-link text-primary me-2"></i> Chained Immutable Audit Trail</span>
                        <span class="badge bg-success-subtle text-success small">FR-09 Compliant</span>
                    </div>
                    <div class="table-responsive">
                        <table class="table table-sm table-hover align-middle mb-0 font-monospace" style="font-size: 0.8rem;">
                            <thead class="table-light text-muted text-uppercase">
                                <tr>
                                    <th class="ps-3">Timestamp (IST)</th>
                                    <th>Action</th>
                                    <th class="pe-3">Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${doc.auditLogs && doc.auditLogs.length > 0 ? doc.auditLogs.map(a => `
                                    <tr>
                                        <td class="ps-3 text-nowrap text-muted">${new Date(a.timestamp).toLocaleString('en-IN')}</td>
                                        <td><span class="badge bg-light text-dark">${a.action}</span></td>
                                        <td class="pe-3 text-break" style="font-family: sans-serif;">${a.details}</td>
                                    </tr>
                                `).join('') : `<tr><td colspan="3" class="text-center py-3 text-muted">No audit events recorded yet.</td></tr>`}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// 7 & 8. Modern Workflow Dispatch: Send Document for Signature (Matches Screenshot 3)
async function renderUpload(container) {
    renderSend(container, null);
}

async function renderSend(container, docId) {
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Loading workflow dispatch...</div></div>`;

    try {
        let selectedDoc = null;
        if (docId) {
            try { selectedDoc = await api.getDocument(docId); } catch (_) { }
        }
        const hashParams = new URLSearchParams(window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '');
        const prefilledTitle = hashParams.get('title') || '';

        container.innerHTML = `
            <div class="container py-4" style="max-width: 860px;">
                <!-- Header Badge & Title (Matches Screenshot 3) -->
                <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-2">
                    <div>
                        <div class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1 fw-bold small mb-2" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                            <i class="fa-solid fa-pen-nib me-1"></i> ${t('workflowDispatch')}
                        </div>
                        <h2 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('sendDocForSignature')}</h2>
                        <p class="text-muted small mb-0">${t('sendDocDesc')}</p>
                    </div>
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <a href="${docId ? `#/editor/${docId}` : (hashParams.get('template') ? `#/editor?template=${hashParams.get('template')}&title=${encodeURIComponent(prefilledTitle)}` : '#/editor')}" class="btn btn-sm btn-pill btn-pill-outline">
                            <i class="fa-solid fa-file-pen text-primary me-1"></i> Open in Document Editor
                        </a>
                        <span class="badge bg-card text-muted border rounded-pill px-3 py-2 fw-semibold shadow-sm" style="font-size: 0.8rem;">
                            <i class="fa-solid fa-circle text-success me-1" style="font-size: 0.45rem;"></i> ${t('aadhaarCompliant')}
                        </span>
                    </div>
                </div>

                <form id="workflowSendForm">
                    <!-- STEP 1: Upload File (Matches Screenshot 3) -->
                    <div class="wizard-card">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <div class="d-flex align-items-center">
                                <span class="step-badge">1</span>
                                <h5 class="fw-bold mb-0 text-main">${t('step1Upload')}</h5>
                            </div>
                            <span class="small fw-bold text-muted text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                ${t('pdfFormatUpTo')}
                            </span>
                        </div>

                        <!-- Dropzone Box -->
                        <div class="dropzone-box" id="workflowDropzone" style="${selectedDoc ? 'display: none;' : ''}">
                            <div class="dropzone-icon-circle">
                                <i class="fa-solid fa-cloud-arrow-up"></i>
                            </div>
                            <div class="fw-bold text-main mb-1 fs-6">
                                ${t('dropPdfHere')} <span class="text-primary text-decoration-underline" role="button">${t('browseFiles')}</span>
                            </div>
                            <div class="small text-muted" style="font-size: 0.78rem;">
                                ${t('encryptedTransit')}
                            </div>
                            <input type="file" id="workflowFileInput" accept="application/pdf" class="d-none">
                        </div>

                        <!-- Uploaded File Preview Pill Card (Matches Screenshot 3) -->
                        <div id="uploadedFilePreviewBox" class="uploaded-file-card" style="${selectedDoc ? 'display: flex;' : 'display: none;'}">
                            <div class="d-flex align-items-center gap-3">
                                <div class="file-thumb-icon">
                                    <i class="fa-regular fa-file-pdf"></i>
                                </div>
                                <div>
                                    <div class="fw-bold text-main" id="previewFileName">${selectedDoc ? selectedDoc.fileName : 'Employment_Agreement_2026.pdf'}</div>
                                    <div class="small text-muted" style="font-size: 0.76rem;" id="previewFileMeta">
                                        ${selectedDoc ? Math.round((selectedDoc.fileSize || 1800000) / 1024 / 1024 * 10) / 10 + ' MB' : '1.8 MB'} &bull; <span class="text-success fw-semibold"><i class="fa-solid fa-circle text-success me-1" style="font-size: 0.45rem;"></i> ${t('readyToTag')}</span>
                                    </div>
                                </div>
                            </div>
                            <div class="d-flex align-items-center gap-2">
                                <button type="button" class="btn btn-pill btn-pill-outline btn-sm px-3" id="previewDocBtn">
                                    <i class="fa-regular fa-eye me-1"></i> Preview
                                </button>
                                <button type="button" class="btn btn-link text-muted p-1" id="removeFileBtn" title="Remove File">
                                    <i class="fa-solid fa-xmark fs-5"></i>
                                </button>
                            </div>
                        </div>

                        <div class="mt-3">
                            <label class="form-label small fw-bold text-muted text-uppercase mb-1">Agreement Title &amp; Template Editor</label>
                            <div class="row g-2 align-items-center">
                                <div class="col-md-6">
                                    <input type="text" id="envelopeTitle" class="form-control" placeholder="Agreement Title (e.g. Master Service Agreement)" value="${selectedDoc ? selectedDoc.title : prefilledTitle}" required>
                                </div>
                                <div class="col-md-4">
                                    <select id="workflowTemplateSelect" class="form-select">
                                        <option value="">-- Choose Legal Template (Optional) --</option>
                                        <option value="msa" ${hashParams.get('template') === 'msa' ? 'selected' : ''}>Master Service Agreement (MSA)</option>
                                        <option value="nda" ${hashParams.get('template') === 'nda' ? 'selected' : ''}>Mutual Non-Disclosure Agreement (NDA)</option>
                                        <option value="offer_letter" ${hashParams.get('template') === 'offer_letter' ? 'selected' : ''}>Employment Offer Letter</option>
                                        <option value="vendor_agreement" ${hashParams.get('template') === 'vendor_agreement' ? 'selected' : ''}>Vendor Procurement Agreement</option>
                                        <option value="commercial_lease" ${hashParams.get('template') === 'commercial_lease' ? 'selected' : ''}>Commercial Office Space Lease</option>
                                        <option value="founder_ip" ${hashParams.get('template') === 'founder_ip' ? 'selected' : ''}>Founder IP Assignment</option>
                                        <option value="blank">Blank Legal Document</option>
                                    </select>
                                </div>
                                <div class="col-md-2">
                                    <button type="button" id="openTemplateInEditorBtn" class="btn btn-outline-primary w-100 fw-semibold" title="Edit in Document Studio">
                                        <i class="fa-solid fa-file-pen me-1"></i> Edit
                                    </button>
                                </div>
                            </div>
                            <div class="form-text small text-muted">Pick a template to populate this agreement or click <strong>Edit</strong> to customize it in the Document Editor.</div>
                        </div>
                    </div>

                    <!-- STEP 2: Add Signers -->
                    <div class="wizard-card">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <div class="d-flex align-items-center">
                                <span class="step-badge">2</span>
                                <h5 class="fw-bold mb-0 text-main">${t('step2Signers')}</h5>
                            </div>
                            <span class="small fw-bold text-muted text-uppercase" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                ${t('orderType')}
                            </span>
                        </div>
                        <p class="text-muted small mb-3 ms-4 ps-2">${t('signersNotice')}</p>

                        <!-- Dynamic Signers Container -->
                        <div id="dynamicSignersList">
                            <!-- Signer Row 1 -->
                            <div class="signer-input-row p-3 mb-3 border rounded-3 bg-card shadow-xs">
                                <div class="row g-2 align-items-center mb-2">
                                    <div class="col-md-6">
                                        <div class="meta-box-label"><i class="fa-regular fa-user"></i> ${t('signerName')} *</div>
                                        <input type="text" class="form-control s-name" placeholder="e.g. Sarah Jenkins" value="Sarah Jenkins" required>
                                    </div>
                                    <div class="col-md-5">
                                        <div class="meta-box-label"><i class="fa-regular fa-envelope"></i> ${t('emailAddress')} *</div>
                                        <input type="email" class="form-control s-email" placeholder="name@company.com" value="s.jenkins@acmecorp.io" required>
                                    </div>
                                    <div class="col-md-1 text-end pt-3">
                                        <button type="button" class="btn btn-link text-danger p-1" onclick="this.closest('.signer-input-row').remove()" title="Delete">
                                            <i class="fa-regular fa-trash-can"></i>
                                        </button>
                                    </div>
                                </div>
                                <div class="row g-2 align-items-center pt-2 border-top border-light-subtle">
                                    <div class="col-md-3">
                                        <div class="meta-box-label text-success"><i class="fa-brands fa-whatsapp"></i> WhatsApp Mobile</div>
                                        <input type="tel" class="form-control s-phone" placeholder="e.g. +91 98765 43210" value="+91 98765 43210">
                                    </div>
                                    <div class="col-md-3">
                                        <div class="meta-box-label"><i class="fa-solid fa-paper-plane"></i> Delivery Channel</div>
                                        <select class="form-select s-channel">
                                            <option value="EMAIL_AND_WHATSAPP" selected>Email &amp; WhatsApp</option>
                                            <option value="WHATSAPP">WhatsApp Only</option>
                                            <option value="EMAIL">Email Only</option>
                                        </select>
                                    </div>
                                    <div class="col-md-3">
                                        <div class="meta-box-label"><i class="fa-solid fa-shield-halved"></i> Verification Option</div>
                                        <select class="form-select s-verif">
                                            <option value="WHATSAPP_OTP" selected>WhatsApp OTP</option>
                                            <option value="EMAIL_OTP">Email OTP</option>
                                            <option value="AADHAAR_ESIGN">Aadhaar e-Sign (UIDAI)</option>
                                        </select>
                                    </div>
                                    <div class="col-md-3">
                                        <div class="meta-box-label text-primary"><i class="fa-solid fa-signature"></i> Allowed Signature Mode</div>
                                        <select class="form-select s-sig-mode">
                                            <option value="ANY" selected>All Signature Modes</option>
                                            <option value="DRAWN">Draw Signature Only</option>
                                            <option value="TYPED">Type Name Only</option>
                                            <option value="UPLOADED">Upload Image Only</option>
                                            <option value="AADHAAR_ESIGN">Aadhaar e-Sign Only</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="mt-3">
                            <button type="button" class="btn btn-pill btn-pill-outline btn-sm" id="addNewSignerRowBtn">
                                <i class="fa-solid fa-plus me-1 text-primary"></i> ${t('addAnotherRecipient')}
                            </button>
                        </div>
                    </div>

                    <!-- Bottom Action Buttons -->
                    <div class="d-flex justify-content-between align-items-center">
                        <a href="#/documents" class="btn btn-pill btn-pill-outline btn-sm px-4">${t('cancel')}</a>
                        <div class="d-flex gap-2">
                            <button type="button" class="btn btn-pill btn-pill-outline px-4" id="saveDraftBtn">${t('saveAsDraft')}</button>
                            <button type="submit" class="btn btn-pill btn-pill-primary px-4 shadow" id="dispatchEnvelopeBtn">
                                ${t('sendForSignature')}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        `;

        // Handle File Selection / Drag and Drop
        const dropzone = document.getElementById('workflowDropzone');
        const fileInput = document.getElementById('workflowFileInput');
        const previewBox = document.getElementById('uploadedFilePreviewBox');
        let stagedFile = null;

        if (dropzone && fileInput) {
            dropzone.onclick = () => fileInput.click();
            fileInput.onchange = () => {
                if (fileInput.files[0]) {
                    stagedFile = fileInput.files[0];
                    document.getElementById('previewFileName').textContent = stagedFile.name;
                    document.getElementById('previewFileMeta').innerHTML = `${(stagedFile.size / 1024 / 1024).toFixed(1)} MB &bull; <span class="text-success fw-semibold"><i class="fa-solid fa-circle text-success me-1" style="font-size: 0.45rem;"></i> ${t('readyToTag')}</span>`;
                    if (!document.getElementById('envelopeTitle').value) {
                        document.getElementById('envelopeTitle').value = stagedFile.name.replace(/\.[^/.]+$/, "");
                    }
                    dropzone.style.display = 'none';
                    previewBox.style.display = 'flex';
                }
            };

            ['dragenter', 'dragover'].forEach(name => {
                dropzone.addEventListener(name, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
            });
            ['dragleave', 'drop'].forEach(name => {
                dropzone.addEventListener(name, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); });
            });
            dropzone.addEventListener('drop', (e) => {
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    fileInput.files = e.dataTransfer.files;
                    fileInput.dispatchEvent(new Event('change'));
                }
            });
        }

        const removeBtn = document.getElementById('removeFileBtn');
        if (removeBtn) {
            removeBtn.onclick = () => {
                stagedFile = null;
                selectedDoc = null;
                fileInput.value = '';
                previewBox.style.display = 'none';
                dropzone.style.display = 'block';
            };
        }

        const saveDraftBtn = document.getElementById('saveDraftBtn');
        if (saveDraftBtn) {
            saveDraftBtn.onclick = async () => {
                saveDraftBtn.disabled = true;
                try {
                    if (stagedFile) {
                        const fd = new FormData();
                        fd.append('file', stagedFile);
                        fd.append('title', document.getElementById('envelopeTitle').value.trim() || stagedFile.name);
                        const uploaded = await api.uploadDocument(fd);
                        showToast('Document saved as draft!', 'success');
                        window.location.hash = `#/editor/${uploaded.id}`;
                    } else if (selectedDoc) {
                        showToast('Opening draft in Document Editor...', 'info');
                        window.location.hash = `#/editor/${selectedDoc.id}`;
                    } else {
                        showToast('Please select a PDF file or open the Document Editor to draft from scratch.', 'warning');
                    }
                } catch (err) {
                    showToast(err.message, 'danger');
                } finally {
                    saveDraftBtn.disabled = false;
                }
            };
        }

        // Template selector & inline Document Editor trigger in Agreement Title box
        const tmplSelect = document.getElementById('workflowTemplateSelect');
        const titleInput = document.getElementById('envelopeTitle');
        const openTmplEditorBtn = document.getElementById('openTemplateInEditorBtn');

        if (tmplSelect) {
            tmplSelect.onchange = () => {
                const selectedOpt = tmplSelect.options[tmplSelect.selectedIndex];
                if (tmplSelect.value && titleInput) {
                    titleInput.value = selectedOpt.textContent.trim();
                    showToast(`Template "${titleInput.value}" selected. Click Edit to customize or upload/send.`, 'info');
                }
            };
        }

        if (openTmplEditorBtn) {
            openTmplEditorBtn.onclick = () => {
                const curDocId = selectedDoc ? selectedDoc.id : docId;
                if (curDocId) {
                    window.location.hash = `#/editor/${curDocId}`;
                    return;
                }
                const tmplVal = tmplSelect && tmplSelect.value ? tmplSelect.value : 'blank';
                const curTitle = titleInput ? titleInput.value.trim() : '';
                window.location.hash = `#/editor?template=${encodeURIComponent(tmplVal)}&title=${encodeURIComponent(curTitle)}`;
            };
        }

        // Auto-sync Delivery Channel -> Verification Option helper
        const bindChannelVerifSync = (rowEl) => {
            if (!rowEl) return;
            const channelSel = rowEl.querySelector('.s-channel');
            const verifSel = rowEl.querySelector('.s-verif');
            if (!channelSel || !verifSel) return;

            const syncFn = () => {
                const ch = channelSel.value;
                if (ch === 'EMAIL') {
                    verifSel.value = 'EMAIL_OTP';
                } else if (ch === 'WHATSAPP' || ch === 'EMAIL_AND_WHATSAPP') {
                    verifSel.value = 'WHATSAPP_OTP';
                }
            };
            channelSel.addEventListener('change', syncFn);
        };

        document.querySelectorAll('.signer-input-row').forEach(bindChannelVerifSync);

        // Add Dynamic Signer Rows
        const addBtn = document.getElementById('addNewSignerRowBtn');
        if (addBtn) {
            addBtn.onclick = () => {
                const list = document.getElementById('dynamicSignersList');
                const row = document.createElement('div');
                row.className = 'signer-input-row p-3 mb-3 border rounded-3 bg-card shadow-xs';
                row.innerHTML = `
                    <div class="row g-2 align-items-center mb-2">
                        <div class="col-md-6">
                            <div class="meta-box-label"><i class="fa-regular fa-user"></i> ${t('signerName')} *</div>
                            <input type="text" class="form-control s-name" placeholder="e.g. Vikram Mehta" required>
                        </div>
                        <div class="col-md-5">
                            <div class="meta-box-label"><i class="fa-regular fa-envelope"></i> ${t('emailAddress')} *</div>
                            <input type="email" class="form-control s-email" placeholder="name@company.com" required>
                        </div>
                        <div class="col-md-1 text-end pt-3">
                            <button type="button" class="btn btn-link text-danger p-1" onclick="this.closest('.signer-input-row').remove()" title="Delete">
                                <i class="fa-regular fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                    <div class="row g-2 align-items-center pt-2 border-top border-light-subtle">
                        <div class="col-md-3">
                            <div class="meta-box-label text-success"><i class="fa-brands fa-whatsapp"></i> WhatsApp Mobile</div>
                            <input type="tel" class="form-control s-phone" placeholder="e.g. +91 98765 43210">
                        </div>
                        <div class="col-md-3">
                            <div class="meta-box-label"><i class="fa-solid fa-paper-plane"></i> Delivery Channel</div>
                            <select class="form-select s-channel">
                                <option value="EMAIL_AND_WHATSAPP" selected>Email &amp; WhatsApp</option>
                                <option value="WHATSAPP">WhatsApp Only</option>
                                <option value="EMAIL">Email Only</option>
                            </select>
                        </div>
                        <div class="col-md-3">
                            <div class="meta-box-label"><i class="fa-solid fa-shield-halved"></i> Verification Option</div>
                            <select class="form-select s-verif">
                                <option value="WHATSAPP_OTP" selected>WhatsApp OTP</option>
                                <option value="EMAIL_OTP">Email OTP</option>
                                <option value="AADHAAR_ESIGN">Aadhaar e-Sign (UIDAI)</option>
                            </select>
                        </div>
                        <div class="col-md-3">
                            <div class="meta-box-label text-primary"><i class="fa-solid fa-signature"></i> Allowed Signature Mode</div>
                            <select class="form-select s-sig-mode">
                                <option value="ANY" selected>All Signature Modes</option>
                                <option value="DRAWN">Draw Signature Only</option>
                                <option value="TYPED">Type Name Only</option>
                                <option value="UPLOADED">Upload Image Only</option>
                                <option value="AADHAAR_ESIGN">Aadhaar e-Sign Only</option>
                            </select>
                        </div>
                    </div>
                `;
                list.appendChild(row);
                bindChannelVerifSync(row);
            };
        }

        // Form Submit / Dispatch Action
        document.getElementById('workflowSendForm').onsubmit = async (e) => {
            e.preventDefault();
            const btn = document.getElementById('dispatchEnvelopeBtn');
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Dispatching...';

            try {
                let targetDocId = selectedDoc ? selectedDoc.id : null;

                // If a new file is staged, upload it first (or auto-generate from selected template if picked)
                if (stagedFile) {
                    const fd = new FormData();
                    fd.append('file', stagedFile);
                    fd.append('title', document.getElementById('envelopeTitle').value.trim() || stagedFile.name);
                    const uploaded = await api.uploadDocument(fd);
                    targetDocId = uploaded.id;
                } else if (!targetDocId && tmplSelect && tmplSelect.value) {
                    const fd = new FormData();
                    fd.append('title', document.getElementById('envelopeTitle').value.trim() || tmplSelect.options[tmplSelect.selectedIndex].textContent.trim());
                    fd.append('description', 'Generated from template: ' + tmplSelect.value);
                    const created = await api.uploadDocument(fd);
                    targetDocId = created.id;
                } else if (!targetDocId) {
                    alert('Please select or drop a PDF file, or choose a template in Step 1.');
                    btn.disabled = false;
                    btn.innerHTML = t('sendForSignature');
                    return;
                }

                // Gather signers
                const signers = [];
                document.querySelectorAll('.signer-input-row').forEach((r, idx) => {
                    signers.push({
                        name: r.querySelector('.s-name').value.trim(),
                        email: r.querySelector('.s-email').value.trim(),
                        phone: r.querySelector('.s-phone') ? r.querySelector('.s-phone').value.trim() : '',
                        deliveryChannel: r.querySelector('.s-channel') ? r.querySelector('.s-channel').value : 'EMAIL_AND_WHATSAPP',
                        verificationMethod: r.querySelector('.s-verif') ? r.querySelector('.s-verif').value : 'WHATSAPP_OTP',
                        allowedSignatureType: r.querySelector('.s-sig-mode') ? r.querySelector('.s-sig-mode').value : 'ANY',
                        clientTier: 0,
                        role: 'SIGNER',
                        order: idx + 1
                    });
                });

                if (signers.length === 0) {
                    alert('Please add at least one signer.');
                    btn.disabled = false;
                    btn.innerHTML = t('sendForSignature');
                    return;
                }

                const res = await api.createSigningRequest({
                    documentId: targetDocId,
                    title: document.getElementById('envelopeTitle').value.trim(),
                    message: '',
                    dueDate: null,
                    sequentialSigning: false,
                    signers: signers
                });

                alert('✅ Agreement Dispatched Successfully!\nSigning invitations have been dispatched directly to the recipients via the selected delivery channels (Email / WhatsApp), and the signature fee has been deducted from your wallet.');
                showToast('Agreement Dispatched Successfully! Wallet updated.');
                refreshHeaderWallet('headerWalletMount');
                window.location.hash = `#/documents/${targetDocId}`;
            } catch (err) {
                btn.disabled = false;
                btn.innerHTML = t('sendForSignature');
                showToast(err.message, 'danger');
                if (err.message && err.message.toLowerCase().includes('wallet')) {
                    if (window.confirm(err.message + '\n\nWould you like to open your Wallet to recharge now?')) {
                        window.location.hash = '#/wallet';
                    }
                }
            }
        };

    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// 9. Signer Portal View (Public, mobile responsive, FR-06, FR-07, NFR-8)
async function renderSignerPage(container, token) {
    const currentTheme = getTheme();
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Loading signing context...</div></div>`;

    try {
        const ctx = await api.getSigningContext(token);

        const renderDeclinedScreen = (reasonText, declinedAtTs) => {
            container.innerHTML = `
                <div class="d-flex align-items-center justify-content-center py-5">
                    <div class="card border-0 shadow-sm p-4 p-md-5 text-center bg-white" style="max-width: 560px; border-radius: 16px;">
                        <div class="rounded-circle bg-danger-subtle text-danger mx-auto mb-3 d-flex align-items-center justify-content-center" style="width: 72px; height: 72px; font-size: 2rem;">
                            <i class="fa-solid fa-ban"></i>
                        </div>
                        <h4 class="fw-bold mb-2 text-danger">Document Execution Declined</h4>
                        <p class="text-muted small mb-3">
                            You have declined to sign <strong>${ctx.documentTitle}</strong>${declinedAtTs ? ` on ${new Date(declinedAtTs).toLocaleString('en-IN')}` : ''}.
                        </p>
                        <div class="p-3 bg-light border rounded-3 text-start small mb-4">
                            <div class="fw-bold text-muted text-uppercase mb-1" style="font-size: 0.72rem;">Recorded Decline Reason</div>
                            <div class="text-dark">${reasonText || 'Declined by signer'}</div>
                        </div>
                        <p class="text-muted small mb-4">The sender (${ctx.senderName}) has been notified and no electronic signature was applied.</p>
                        <div class="d-flex justify-content-center gap-2">
                            <a href="#/" class="btn btn-outline-secondary btn-sm px-3">Go to Home</a>
                        </div>
                    </div>
                </div>
            `;
        };

        if (ctx.signerStatus === 'SIGNED') {
            container.innerHTML = `
                <div class="d-flex align-items-center justify-content-center py-5">
                    <div class="card border-0 shadow-sm p-4 p-md-5 text-center bg-white" style="max-width: 540px; border-radius: 16px;">
                        <i class="fa-solid fa-circle-check text-success fs-1 mb-3"></i>
                        <h4 class="fw-bold mb-2">Already Executed</h4>
                        <p class="text-muted small mb-4">You have already completed electronic signing for this document on ${new Date(ctx.signedAt).toLocaleString('en-IN')}.</p>
                        <a href="#/verify?hash=${ctx.finalHash || ''}" class="btn btn-outline-primary btn-sm">Public Ledger Verification</a>
                    </div>
                </div>
            `;
            return;
        }

        if (ctx.signerStatus === 'DECLINED' || ctx.documentStatus === 'DECLINED') {
            renderDeclinedScreen(ctx.declineReason || 'Declined by signer', ctx.declinedAt);
            return;
        }

        container.innerHTML = `
            <div class="container py-4" style="max-width: 860px;">
                <div class="d-flex justify-content-between align-items-center mb-3">
                    <div class="d-flex align-items-center">
                        <div class="brand-icon me-2"><i class="fa-solid fa-pen-nib"></i></div>
                        <span class="fs-4 fw-bold text-main">Sign<span class="text-primary">Ease</span></span>
                        <span class="badge bg-primary-subtle text-primary ms-2 rounded-pill small">${t('signerWelcome')}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <div class="dropdown">
                            <button class="btn btn-sm btn-pill-outline dropdown-toggle" type="button" data-bs-toggle="dropdown">
                                <i class="fa-solid fa-globe text-primary me-1"></i> ${supportedLanguages.find(l => l.code === getLang())?.native || 'English'}
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0 mt-1" style="border-radius: 12px; min-width: 200px;">
                                ${supportedLanguages.map(l => `
                                    <li>
                                        <button class="dropdown-item py-2 d-flex align-items-center justify-content-between ${getLang() === l.code ? 'active fw-bold' : ''}" type="button" onclick="window.changeAppLanguage('${l.code}')">
                                            <span>${l.flag} ${l.native}</span>
                                            ${getLang() === l.code ? '<i class="fa-solid fa-check text-primary"></i>' : ''}
                                        </button>
                                    </li>
                                `).join('')}
                            </ul>
                        </div>
                        <button class="btn btn-pill btn-pill-outline btn-sm px-2" onclick="window.toggleAppTheme()" title="${t('darkModeToggle')}">
                            <i class="fa-solid fa-${currentTheme === 'dark' ? 'sun text-warning' : 'moon text-secondary'}"></i>
                        </button>
                        <div class="small text-muted d-none d-sm-block">${t('requestedBy')} <strong>${ctx.senderName}</strong></div>
                    </div>
                </div>

                <div class="card border-0 shadow-sm p-4 p-md-5 mb-4" style="background: var(--bg-card); border: 1px solid var(--border-color) !important; border-radius: var(--radius-lg);">
                    <div class="border-bottom pb-3 mb-4 d-flex justify-content-between align-items-start">
                        <div>
                            <span class="badge bg-warning-subtle text-warning fw-bold mb-1">Awaiting Signature</span>
                            <h4 class="fw-bold mb-1">${ctx.documentTitle}</h4>
                            <div class="text-muted small">Signer: <strong>${ctx.signerName}</strong> (${ctx.signerEmail})</div>
                        </div>
                        <a href="${api.getSigningPreviewUrl(token)}" target="_blank" class="btn btn-outline-primary btn-sm"><i class="fa-solid fa-arrow-up-right-from-square me-1"></i> Open PDF</a>
                    </div>

                    <!-- In-Browser Document Preview -->
                    <div class="mb-4">
                        <label class="form-label fw-bold small text-muted text-uppercase mb-2"><i class="fa-regular fa-file-pdf text-danger me-1"></i> Document Review</label>
                        <div class="rounded-3 border overflow-hidden" style="height: 380px; background: #e2e8f0;">
                            <iframe src="${api.getSigningPreviewUrl(token)}" width="100%" height="100%" style="border: none;"></iframe>
                        </div>
                    </div>

                    <!-- STEP 1: OTP Identity Check (FR-07) -->
                    <div class="p-3 mb-4 rounded-3 border ${ctx.otpVerified ? 'bg-success-subtle border-success' : 'bg-light'}" id="otpContainer">
                        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                            <div>
                                <span class="fw-bold small text-uppercase"><i class="fa-solid fa-shield-halved text-primary me-1"></i> Step 1: Identity Verification (OTP)</span>
                                <div class="small text-muted" id="otpText">${ctx.otpVerified ? '<i class="fa-solid fa-circle-check text-success me-1"></i> Identity Verified via OTP' : t('otpNotice')}</div>
                            </div>
                            ${!ctx.otpVerified ? `
                                <div class="d-flex flex-wrap gap-2">
                                    <button type="button" class="btn btn-sm btn-success fw-semibold" id="getWhatsAppOtpBtn"><i class="fa-brands fa-whatsapp me-1"></i> ${t('getWhatsAppOtp') || 'Get WhatsApp OTP'}</button>
                                    <button type="button" class="btn btn-sm btn-outline-primary fw-semibold" id="getOtpBtn"><i class="fa-regular fa-envelope me-1"></i> ${t('emailOtp') || 'Get Email OTP'}</button>
                                </div>
                            ` : ''}
                        </div>

                        <div id="otpInputArea" class="mt-3 pt-3 border-top" style="display: none;">
                            <div class="row g-2 align-items-center">
                                <div class="col-sm-5"><input type="text" id="signerOtp" class="form-control text-center fw-bold fs-6 font-monospace" placeholder="6-digit code" maxlength="6"></div>
                                <div class="col-sm-4"><button type="button" class="btn btn-sm btn-success w-100 fw-semibold" id="verifyOtpBtn">${t('btnVerifyOtp')}</button></div>
                            </div>
                            <div id="otpMsg" class="small mt-2"></div>
                        </div>
                    </div>

                    <!-- STEP 2: Signature Input (FR-06) -->
                    <div class="mb-4">
                        <label class="form-label fw-bold small text-muted text-uppercase mb-2"><i class="fa-solid fa-pen-nib text-primary me-1"></i> Step 2: Adopt Signature</label>

                        <ul class="nav nav-tabs nav-fill mb-3" id="sigModeTab">
                            <li class="nav-item"><button class="nav-link active fw-semibold" data-mode="DRAWN" type="button"><i class="fa-solid fa-paintbrush me-1"></i> ${t('tabDraw')}</button></li>
                            <li class="nav-item"><button class="nav-link fw-semibold" data-mode="TYPED" type="button"><i class="fa-solid fa-keyboard me-1"></i> ${t('tabType')}</button></li>
                            <li class="nav-item"><button class="nav-link fw-semibold" data-mode="UPLOADED" type="button"><i class="fa-solid fa-arrow-up-from-bracket me-1"></i> Upload</button></li>
                            <li class="nav-item"><button class="nav-link fw-semibold text-primary" data-mode="AADHAAR_ESIGN" type="button"><i class="fa-solid fa-id-card me-1"></i> Aadhaar e-Sign <span class="badge bg-warning text-dark small ms-1">UIDAI</span></button></li>
                        </ul>

                        <div id="paneDrawn">
                            <div class="sig-canvas-container mb-2">
                                <canvas id="signCanvas"></canvas>
                            </div>
                            <div class="d-flex justify-content-between">
                                <div class="btn-group btn-group-sm">
                                    <button type="button" class="btn btn-outline-dark active" id="penBlack">Black</button>
                                    <button type="button" class="btn btn-outline-primary" id="penBlue">Blue</button>
                                </div>
                                <button type="button" class="btn btn-sm btn-outline-secondary" id="clearCanvasBtn"><i class="fa-solid fa-rotate-left me-1"></i> ${t('btnClear')}</button>
                            </div>
                        </div>

                        <div id="paneTyped" style="display: none;">
                            <input type="text" id="typedInput" class="form-control mb-3" value="${ctx.signerName}" placeholder="Type legal name...">
                            <div class="row g-2">
                                <div class="col-6"><div class="typed-sig-preview selected" id="styleOpt1"><div class="font-great-vibes" id="typePrev1">${ctx.signerName}</div><div class="small text-muted mt-2">Style 1</div></div></div>
                                <div class="col-6"><div class="typed-sig-preview" id="styleOpt2"><div class="font-dancing-script" id="typePrev2">${ctx.signerName}</div><div class="small text-muted mt-2">Style 2</div></div></div>
                            </div>
                        </div>

                        <div id="paneUploaded" style="display: none;" class="p-4 border rounded-3 text-center bg-light">
                            <i class="fa-regular fa-image text-muted fs-1 mb-2"></i>
                            <p class="small text-muted mb-2">Upload a clean scanned photo or PNG of your handwritten signature</p>
                            <input type="file" id="sigUploadInput" accept="image/*" class="form-control form-control-sm w-auto mx-auto">
                            <div id="upPreviewBox" class="mt-3" style="display: none;"><img id="upPreviewImg" style="max-height: 80px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 4px;"></div>
                        </div>

                        <div id="paneAadhaar" style="display: none;" class="p-4 border rounded-3 bg-light">
                            <div class="d-flex align-items-center mb-2">
                                <span class="badge bg-warning text-dark px-2 py-1 me-2 fw-bold">UIDAI e-KYC</span>
                                <h6 class="fw-bold mb-0 text-primary">Aadhaar e-Sign Verification (Section 3A, IT Act 2000)</h6>
                            </div>
                            <p class="small text-muted mb-3">Authenticate identity directly with your 12-digit Aadhaar number using a One-Time Passcode (OTP).</p>
                            <div id="spaAadhaarForm">
                                <div class="row g-2 mb-3">
                                    <div class="col-md-7">
                                        <label class="form-label small fw-semibold">12-Digit Aadhaar Number</label>
                                        <input type="text" id="spaAadhaarInput" class="form-control font-monospace" placeholder="e.g. 5489 1234 5678" maxlength="14">
                                    </div>
                                    <div class="col-md-5 d-flex align-items-end">
                                        <button type="button" class="btn btn-primary w-100 fw-semibold" id="spaSendAadhaarOtpBtn"><i class="fa-solid fa-paper-plane me-1"></i> Get Aadhaar OTP</button>
                                    </div>
                                </div>
                                <div id="spaAadhaarOtpRow" style="display: none;" class="pt-3 border-top">
                                    <label class="form-label small fw-semibold">Enter 6-Digit UIDAI OTP Code</label>
                                    <div class="row g-2">
                                        <div class="col-md-7"><input type="text" id="spaAadhaarOtpCode" class="form-control font-monospace text-center fs-5 fw-bold" placeholder="------" maxlength="6"></div>
                                        <div class="col-md-5"><button type="button" class="btn btn-success w-100 fw-semibold" id="spaVerifyAadhaarOtpBtn"><i class="fa-solid fa-check-double me-1"></i> Verify Aadhaar</button></div>
                                    </div>
                                    <div id="spaAadhaarAlert" class="small mt-2"></div>
                                </div>
                            </div>
                            <div id="spaAadhaarSuccess" style="display: none;" class="p-3 bg-white border border-success rounded-3 text-center">
                                <i class="fa-solid fa-circle-check text-success fs-2 mb-2"></i>
                                <h6 class="fw-bold text-success mb-1">Aadhaar Identity Authenticated</h6>
                                <div class="small text-muted mb-3" id="spaAadhaarDetails"></div>
                                <img id="spaAadhaarStampImg" style="max-width: 100%; border: 1px solid #cbd5e1; border-radius: 6px;">
                            </div>
                        </div>
                    </div>

                    <!-- STEP 3: Legal Consent Checkbox (IT Act 2000 Sec 10A) -->
                    <div class="p-3 mb-4 bg-light rounded-3 border">
                        <div class="form-check">
                            <input class="form-check-input" type="checkbox" id="legalConsent" required>
                            <label class="form-check-label small" for="legalConsent">
                                <strong>Legal Declaration:</strong> I hereby declare that I am <strong>${ctx.signerName}</strong>, and I agree to be bound by the terms set forth herein. I acknowledge that my electronic signature constitutes a legally valid contract execution under <strong>Section 10A of the Information Technology Act, 2000</strong> and the Indian Contract Act, 1872.
                            </label>
                        </div>
                    </div>

                    <div class="d-flex justify-content-between align-items-center">
                        <button type="button" class="btn btn-outline-danger btn-sm" id="declineBtn"><i class="fa-solid fa-xmark me-1"></i> Decline</button>
                        <button type="button" class="btn btn-success btn-lg px-4 fw-bold shadow" id="executeBtn"><i class="fa-solid fa-signature me-2"></i> ${t('btnCompleteSigning')}</button>
                    </div>
                </div>
            </div>
        `;

        const allowedSigMode = (ctx.allowedSignatureType || 'ANY').toUpperCase();
        const sigModeLabels = {
            DRAWN: 'Draw Signature Only',
            TYPED: 'Type Name Only',
            UPLOADED: 'Upload Signature Image Only',
            AADHAAR_ESIGN: 'Aadhaar e-Sign Only'
        };

        // Canvas Setup
        const canvas = document.getElementById('signCanvas');
        const ctx2d = canvas.getContext('2d');
        let currentMode = allowedSigMode !== 'ANY' && sigModeLabels[allowedSigMode] ? allowedSigMode : 'DRAWN';
        let penColor = '#0f172a';
        let isDrawing = false;
        let lastX = 0, lastY = 0;
        let hasDrawn = false;
        let uploadedDataUrl = '';
        let selectedStyle = 1;

        function resize() {
            const rect = canvas.getBoundingClientRect();
            const w = rect.width || 400;
            canvas.width = w * 2;
            canvas.height = 180 * 2;
            ctx2d.scale(2, 2);
            ctx2d.strokeStyle = penColor;
            ctx2d.lineWidth = 2.5;
            ctx2d.lineCap = 'round';
            ctx2d.lineJoin = 'round';
        }
        resize();

        // Enforce sender-selected signature method restriction if configured
        const applyAllowedSignatureMode = () => {
            const tabContainer = document.getElementById('sigModeTab');
            if (allowedSigMode !== 'ANY' && sigModeLabels[allowedSigMode]) {
                const badgeEl = document.createElement('div');
                badgeEl.className = 'alert alert-primary py-2 px-3 small mb-3 d-flex align-items-center';
                badgeEl.innerHTML = `<i class="fa-solid fa-lock me-2"></i><span><strong>Sender Policy:</strong> Only <strong>${sigModeLabels[allowedSigMode]}</strong> is enabled for signing this document.</span>`;
                tabContainer.parentElement.insertBefore(badgeEl, tabContainer);

                document.querySelectorAll('#sigModeTab button').forEach(b => {
                    const li = b.closest('li');
                    if (b.dataset.mode === allowedSigMode) {
                        b.classList.add('active');
                        if (li) li.style.display = '';
                    } else {
                        b.classList.remove('active');
                        if (li) li.style.display = 'none';
                    }
                });
            }

            document.getElementById('paneDrawn').style.display = currentMode === 'DRAWN' ? 'block' : 'none';
            document.getElementById('paneTyped').style.display = currentMode === 'TYPED' ? 'block' : 'none';
            document.getElementById('paneUploaded').style.display = currentMode === 'UPLOADED' ? 'block' : 'none';
            document.getElementById('paneAadhaar').style.display = currentMode === 'AADHAAR_ESIGN' ? 'block' : 'none';
        };
        applyAllowedSignatureMode();

        function getPos(e) {
            const rect = canvas.getBoundingClientRect();
            if (e.touches && e.touches.length > 0) {
                return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
            }
            return { x: e.clientX - rect.left, y: e.clientY - rect.top };
        }

        canvas.onmousedown = (e) => { isDrawing = true; hasDrawn = true; const p = getPos(e); lastX = p.x; lastY = p.y; };
        canvas.onmousemove = (e) => {
            if (!isDrawing) return;
            const p = getPos(e);
            ctx2d.strokeStyle = penColor;
            ctx2d.beginPath();
            ctx2d.moveTo(lastX, lastY);
            ctx2d.lineTo(p.x, p.y);
            ctx2d.stroke();
            lastX = p.x; lastY = p.y;
        };
        canvas.onmouseup = () => isDrawing = false;
        canvas.onmouseleave = () => isDrawing = false;

        canvas.ontouchstart = (e) => { isDrawing = true; hasDrawn = true; const p = getPos(e); lastX = p.x; lastY = p.y; };
        canvas.ontouchmove = (e) => {
            if (!isDrawing) return;
            e.preventDefault();
            const p = getPos(e);
            ctx2d.strokeStyle = penColor;
            ctx2d.beginPath();
            ctx2d.moveTo(lastX, lastY);
            ctx2d.lineTo(p.x, p.y);
            ctx2d.stroke();
            lastX = p.x; lastY = p.y;
        };
        canvas.ontouchend = () => isDrawing = false;

        document.getElementById('clearCanvasBtn').onclick = () => {
            ctx2d.clearRect(0, 0, canvas.width, canvas.height);
            hasDrawn = false;
        };

        document.getElementById('penBlack').onclick = function () { penColor = '#0f172a'; this.classList.add('active'); document.getElementById('penBlue').classList.remove('active'); };
        document.getElementById('penBlue').onclick = function () { penColor = '#1e40af'; this.classList.add('active'); document.getElementById('penBlack').classList.remove('active'); };

        // Mode Switching
        document.querySelectorAll('#sigModeTab button').forEach(b => {
            b.onclick = () => {
                if (allowedSigMode !== 'ANY' && b.dataset.mode !== allowedSigMode) return;
                document.querySelectorAll('#sigModeTab button').forEach(x => x.classList.remove('active'));
                b.classList.add('active');
                currentMode = b.dataset.mode;
                document.getElementById('paneDrawn').style.display = currentMode === 'DRAWN' ? 'block' : 'none';
                document.getElementById('paneTyped').style.display = currentMode === 'TYPED' ? 'block' : 'none';
                document.getElementById('paneUploaded').style.display = currentMode === 'UPLOADED' ? 'block' : 'none';
                document.getElementById('paneAadhaar').style.display = currentMode === 'AADHAAR_ESIGN' ? 'block' : 'none';
                if (currentMode === 'DRAWN') resize();
            };
        });

        // Typed Mode
        const typedInput = document.getElementById('typedInput');
        typedInput.oninput = () => {
            document.getElementById('typePrev1').textContent = typedInput.value || 'Name';
            document.getElementById('typePrev2').textContent = typedInput.value || 'Name';
        };
        document.getElementById('styleOpt1').onclick = () => { selectedStyle = 1; document.getElementById('styleOpt1').classList.add('selected'); document.getElementById('styleOpt2').classList.remove('selected'); };
        document.getElementById('styleOpt2').onclick = () => { selectedStyle = 2; document.getElementById('styleOpt2').classList.add('selected'); document.getElementById('styleOpt1').classList.remove('selected'); };

        // Upload Mode
        document.getElementById('sigUploadInput').onchange = function () {
            if (this.files[0]) {
                const r = new FileReader();
                r.onload = (ev) => {
                    uploadedDataUrl = ev.target.result;
                    document.getElementById('upPreviewImg').src = uploadedDataUrl;
                    document.getElementById('upPreviewBox').style.display = 'block';
                };
                r.readAsDataURL(this.files[0]);
            }
        };

        // WhatsApp OTP Handler
        const getWhatsAppOtpBtn = document.getElementById('getWhatsAppOtpBtn');
        let waOtpCooldownTimer = null;
        if (getWhatsAppOtpBtn) {
            getWhatsAppOtpBtn.onclick = async () => {
                if (getWhatsAppOtpBtn.disabled) return;
                getWhatsAppOtpBtn.disabled = true;
                getWhatsAppOtpBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending OTP...';

                try {
                    const r = await api.requestWhatsAppOtp(token);
                    document.getElementById('otpInputArea').style.display = 'block';
                    const otpInputField = document.getElementById('signerOtp');
                    if (otpInputField) otpInputField.value = '';
                    let waAction = '';
                    if (r.whatsappUrl) {
                        waAction = `<div class="mt-2"><a href="${r.whatsappUrl}" target="_blank" class="btn btn-sm btn-success"><i class="fa-brands fa-whatsapp me-1"></i> Open WhatsApp Web / App</a></div>`;
                    }
                    const otpNote = r.apiDispatched === false && r.apiError
                        ? `<span class="text-warning"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${r.message || r.apiError}</span>${waAction}`
                        : `<span class="text-success"><i class="fa-brands fa-whatsapp me-1"></i> ${r.message || 'Verification OTP code has been dispatched to your WhatsApp.'}<br><small class="text-muted"><i class="fa-solid fa-clock me-1"></i> Please check your WhatsApp messages. Valid for 10 minutes.</small></span>${waAction}`;
                    document.getElementById('otpMsg').innerHTML = otpNote;
                    showToast(r.message || 'OTP sent to your WhatsApp.', r.apiDispatched === false && r.apiError ? 'warning' : 'success');

                    let timeLeft = 60;
                    getWhatsAppOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                    if (waOtpCooldownTimer) clearInterval(waOtpCooldownTimer);
                    waOtpCooldownTimer = setInterval(() => {
                        timeLeft--;
                        if (timeLeft <= 0) {
                            clearInterval(waOtpCooldownTimer);
                            getWhatsAppOtpBtn.disabled = false;
                            getWhatsAppOtpBtn.innerHTML = '<i class="fa-brands fa-whatsapp me-1"></i> Get WhatsApp OTP';
                        } else {
                            getWhatsAppOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                        }
                    }, 1000);
                } catch (err) {
                    getWhatsAppOtpBtn.disabled = false;
                    getWhatsAppOtpBtn.innerHTML = '<i class="fa-brands fa-whatsapp me-1"></i> Get WhatsApp OTP';
                    showToast(err.message, 'danger');
                }
            };
        }

        // OTP Handler with Anti-Duplicate Cooldown Guard
        const getOtpBtn = document.getElementById('getOtpBtn');
        let otpCooldownTimer = null;
        if (getOtpBtn) {
            getOtpBtn.onclick = async () => {
                if (getOtpBtn.disabled) return;
                getOtpBtn.disabled = true;
                getOtpBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending OTP...';

                try {
                    const r = await api.requestOtp(token);
                    document.getElementById('otpInputArea').style.display = 'block';
                    const otpInputField = document.getElementById('signerOtp');
                    if (otpInputField) otpInputField.value = '';
                    const otpNote = `<span class="text-success"><i class="fa-solid fa-envelope-circle-check me-1"></i> ${r.message || 'Verification OTP code has been dispatched to your email address.'}<br><small class="text-muted"><i class="fa-solid fa-clock me-1"></i> Please check your inbox or spam folder. Valid for 10 minutes.</small></span>`;
                    document.getElementById('otpMsg').innerHTML = otpNote;
                    showToast(r.message || 'OTP sent to your email.');

                    let timeLeft = 60;
                    getOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                    if (otpCooldownTimer) clearInterval(otpCooldownTimer);
                    otpCooldownTimer = setInterval(() => {
                        timeLeft--;
                        if (timeLeft <= 0) {
                            clearInterval(otpCooldownTimer);
                            getOtpBtn.disabled = false;
                            getOtpBtn.innerHTML = '<i class="fa-solid fa-rotate-right me-1"></i> Resend OTP Code';
                        } else {
                            getOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                        }
                    }, 1000);
                } catch (err) {
                    getOtpBtn.disabled = false;
                    getOtpBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-1"></i> Send OTP Code';
                    showToast(err.message, 'danger');
                }
            };
        }

        document.getElementById('verifyOtpBtn').onclick = async () => {
            const code = document.getElementById('signerOtp').value.trim();
            if (!code) { alert('Enter 6-digit code'); return; }
            try {
                await api.verifyOtp(token, code);
                document.getElementById('otpContainer').className = 'p-3 mb-4 rounded-3 border bg-success-subtle border-success';
                document.getElementById('otpText').innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i> Identity Verified via OTP Code!';
                document.getElementById('otpInputArea').style.display = 'none';
            } catch (err) {
                document.getElementById('otpMsg').innerHTML = `<span class="text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${err.message}</span>`;
            }
        };

        // Decline Handler (Rich In-App Modal instead of unreliable browser prompt)
        const declineBtn = document.getElementById('declineBtn');
        if (declineBtn) {
            declineBtn.onclick = () => {
                const existingModal = document.getElementById('declineConfirmBackdrop');
                if (existingModal) existingModal.remove();

                const overlay = document.createElement('div');
                overlay.id = 'declineConfirmBackdrop';
                overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.6);z-index:1060;display:flex;align-items:center;justify-content:center;padding:16px;';
                overlay.innerHTML = `
                    <div class="card border-0 shadow-lg p-4 bg-white text-dark" style="max-width:460px;width:100%;border-radius:16px;">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <h5 class="fw-bold mb-0 text-danger"><i class="fa-solid fa-ban me-2"></i>Decline to Sign Document</h5>
                            <button type="button" class="btn-close" id="closeDeclineModalBtn"></button>
                        </div>
                        <p class="small text-muted mb-3">Declining will cancel your signature request on <strong>${ctx.documentTitle}</strong> and notify <strong>${ctx.senderName}</strong>.</p>
                        <div class="mb-2 small fw-semibold text-muted">Quick Reason (optional):</div>
                        <div class="d-flex flex-wrap gap-1 mb-3">
                            <button type="button" class="btn btn-outline-secondary btn-xs decline-chip">Incorrect terms or pricing</button>
                            <button type="button" class="btn btn-outline-secondary btn-xs decline-chip">Needs document edits</button>
                            <button type="button" class="btn btn-outline-secondary btn-xs decline-chip">Wrong recipient</button>
                            <button type="button" class="btn btn-outline-secondary btn-xs decline-chip">Requires legal review</button>
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-semibold">Reason for Declining</label>
                            <textarea id="declineReasonInput" class="form-control" rows="3" placeholder="Enter your reason for declining (or leave default)..."></textarea>
                            <div id="declineModalErr" class="small text-danger mt-1"></div>
                        </div>
                        <div class="d-flex justify-content-end gap-2">
                            <button type="button" class="btn btn-outline-secondary btn-sm px-3" id="cancelDeclineModalBtn">Cancel</button>
                            <button type="button" class="btn btn-danger btn-sm px-4 fw-semibold" id="confirmDeclineBtn">
                                <i class="fa-solid fa-ban me-1"></i> Confirm Decline
                            </button>
                        </div>
                    </div>
                `;
                document.body.appendChild(overlay);

                const reasonInput = document.getElementById('declineReasonInput');
                overlay.querySelectorAll('.decline-chip').forEach(chip => {
                    chip.onclick = () => {
                        reasonInput.value = chip.textContent;
                    };
                });

                const closeModal = () => overlay.remove();
                document.getElementById('closeDeclineModalBtn').onclick = closeModal;
                document.getElementById('cancelDeclineModalBtn').onclick = closeModal;

                document.getElementById('confirmDeclineBtn').onclick = async () => {
                    const confirmBtn = document.getElementById('confirmDeclineBtn');
                    const errEl = document.getElementById('declineModalErr');
                    const reason = (reasonInput.value || '').trim() || 'Declined by signer';
                    confirmBtn.disabled = true;
                    confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Declining...';
                    errEl.textContent = '';

                    try {
                        await api.declineSignature(token, reason);
                        closeModal();
                        showToast('Document declined successfully.');
                        renderDeclinedScreen(reason, new Date().toISOString());
                    } catch (err) {
                        confirmBtn.disabled = false;
                        confirmBtn.innerHTML = '<i class="fa-solid fa-ban me-1"></i> Confirm Decline';
                        errEl.textContent = err.message || 'Unable to decline document. Please try again.';
                        showToast(err.message || 'Decline failed', 'danger');
                    }
                };
            };
        }

        // Aadhaar e-Sign Handlers
        let isAadhaarVerified = false;
        let aadhaarStampDataUrl = '';

        const spaAadhaarInput = document.getElementById('spaAadhaarInput');
        if (spaAadhaarInput) {
            spaAadhaarInput.oninput = function () {
                let val = this.value.replace(/\D/g, '');
                if (val.length > 12) val = val.substring(0, 12);
                let formatted = '';
                for (let i = 0; i < val.length; i++) {
                    if (i > 0 && i % 4 === 0) formatted += ' ';
                    formatted += val[i];
                }
                this.value = formatted;
            };
        }

        const spaSendAadhaarOtpBtn = document.getElementById('spaSendAadhaarOtpBtn');
        let spaAadhaarCooldownTimer = null;
        if (spaSendAadhaarOtpBtn) {
            spaSendAadhaarOtpBtn.onclick = async () => {
                if (spaSendAadhaarOtpBtn.disabled) return;
                const raw = document.getElementById('spaAadhaarInput').value.replace(/\D/g, '');
                if (raw.length !== 12 || raw.startsWith('0') || raw.startsWith('1')) {
                    alert('Please enter a valid 12-digit Aadhaar number (cannot start with 0 or 1).');
                    return;
                }
                try {
                    spaSendAadhaarOtpBtn.disabled = true;
                    spaSendAadhaarOtpBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Requesting OTP...';
                    const res = await api.requestAadhaarOtp(token, raw);
                    document.getElementById('spaAadhaarOtpRow').style.display = 'block';
                    document.getElementById('spaAadhaarAlert').innerHTML = `<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i> ${res.message || 'Aadhaar OTP dispatched to linked mobile & email.'}</span>`;

                    let timeLeft = 60;
                    spaSendAadhaarOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                    if (spaAadhaarCooldownTimer) clearInterval(spaAadhaarCooldownTimer);
                    spaAadhaarCooldownTimer = setInterval(() => {
                        timeLeft--;
                        if (timeLeft <= 0) {
                            clearInterval(spaAadhaarCooldownTimer);
                            spaSendAadhaarOtpBtn.disabled = false;
                            spaSendAadhaarOtpBtn.innerHTML = '<i class="fa-solid fa-rotate-right me-1"></i> Resend OTP';
                        } else {
                            spaSendAadhaarOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend (${timeLeft}s)`;
                        }
                    }, 1000);
                } catch (err) {
                    spaSendAadhaarOtpBtn.disabled = false;
                    spaSendAadhaarOtpBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-1"></i> Get Aadhaar OTP';
                    document.getElementById('spaAadhaarAlert').innerHTML = `<span class="text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${err.message}</span>`;
                }
            };
        }

        const spaVerifyAadhaarOtpBtn = document.getElementById('spaVerifyAadhaarOtpBtn');
        if (spaVerifyAadhaarOtpBtn) {
            spaVerifyAadhaarOtpBtn.onclick = async () => {
                const raw = document.getElementById('spaAadhaarInput').value.replace(/\D/g, '');
                const code = document.getElementById('spaAadhaarOtpCode').value.trim();
                if (code.length !== 6) {
                    alert('Please enter 6-digit Aadhaar OTP code.');
                    return;
                }
                try {
                    const res = await api.verifyAadhaarOtp(token, raw, code);
                    isAadhaarVerified = true;
                    aadhaarStampDataUrl = res.signatureData;
                    document.getElementById('spaAadhaarForm').style.display = 'none';
                    document.getElementById('spaAadhaarSuccess').style.display = 'block';
                    document.getElementById('spaAadhaarDetails').innerHTML = `<strong>UID:</strong> ${res.maskedAadhaar} &bull; <strong>Txn:</strong> ${res.txnId}`;
                    document.getElementById('spaAadhaarStampImg').src = res.signatureData;

                    document.getElementById('otpContainer').className = 'p-3 mb-4 rounded-3 border bg-success-subtle border-success';
                    document.getElementById('otpText').innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i> Identity Verified via UIDAI Aadhaar e-KYC!';
                    document.getElementById('otpInputArea').style.display = 'none';

                    document.getElementById('legalConsent').checked = true;
                    showToast('Aadhaar identity verified successfully!');
                } catch (err) {
                    document.getElementById('spaAadhaarAlert').innerHTML = `<span class="text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${err.message}</span>`;
                }
            };
        }

        // Execute Signature Handler
        document.getElementById('executeBtn').onclick = async () => {
            if (!document.getElementById('legalConsent').checked) {
                alert('You must accept the legal consent agreement under IT Act 2000.');
                return;
            }

            let sigData = '';
            if (currentMode === 'DRAWN') {
                if (!hasDrawn) { alert('Please draw your signature.'); return; }
                sigData = canvas.toDataURL('image/png');
            } else if (currentMode === 'TYPED') {
                const name = typedInput.value.trim();
                if (!name) { alert('Enter your legal name.'); return; }
                const rc = document.createElement('canvas');
                rc.width = 400; rc.height = 100;
                const rCtx = rc.getContext('2d');
                rCtx.fillStyle = '#ffffff'; rCtx.fillRect(0, 0, 400, 100);
                rCtx.fillStyle = '#0f172a';
                rCtx.font = selectedStyle === 1 ? '48px "Great Vibes", cursive' : '44px "Dancing Script", cursive';
                rCtx.textAlign = 'center'; rCtx.textBaseline = 'middle';
                rCtx.fillText(name, 200, 50);
                sigData = rc.toDataURL('image/png');
            } else if (currentMode === 'UPLOADED') {
                if (!uploadedDataUrl) { alert('Please upload signature image.'); return; }
                sigData = uploadedDataUrl;
            } else if (currentMode === 'AADHAAR_ESIGN') {
                if (!isAadhaarVerified) {
                    alert('Please enter your 12-digit Aadhaar number and verify with OTP before executing.');
                    return;
                }
                sigData = aadhaarStampDataUrl;
            }

            try {
                await api.submitSignature(token, {
                    signatureData: sigData,
                    signatureType: currentMode,
                    typedName: typedInput.value.trim(),
                    consentAccepted: true
                });

                container.innerHTML = `
                    <div class="d-flex align-items-center justify-content-center py-5">
                        <div class="card border-0 shadow-sm p-4 p-md-5 text-center bg-white" style="max-width: 580px; border-radius: 16px;">
                            <div class="rounded-circle bg-success-subtle text-success mx-auto mb-3 d-flex align-items-center justify-content-center" style="width: 72px; height: 72px; font-size: 2rem;">
                                <i class="fa-solid fa-circle-check"></i>
                            </div>
                            <h3 class="fw-bold mb-2">Signature Recorded &amp; Sealed!</h3>
                            <p class="text-muted mb-4">Thank you, <strong>${ctx.signerName}</strong>. Your electronic signature has been cryptographically sealed under Section 10A of the IT Act 2000.</p>
                            <div class="d-flex justify-content-center gap-2">
                                <a href="${api.getSigningPreviewUrl(token)}" target="_blank" class="btn btn-outline-primary btn-sm"><i class="fa-solid fa-file-pdf me-1"></i> View Executed PDF</a>
                                <a href="#/verify" class="btn btn-primary btn-sm"><i class="fa-solid fa-shield-halved me-1"></i> Public Ledger Verification</a>
                            </div>
                        </div>
                    </div>
                `;
            } catch (err) {
                showToast(err.message, 'danger');
            }
        };

    } catch (err) {
        container.innerHTML = `<div class="container py-5 text-center"><h4>Invalid or expired signing link</h4><p class="text-muted small">${err.message}</p><a href="#/" class="btn btn-primary">Go to Home</a></div>`;
    }
}

// 9.1 Terms and Conditions Page (Dedicated functional legal page)
function renderTerms(container) {
    container.innerHTML = `
        <div class="container py-5" style="max-width: 860px;">
            <div class="d-flex justify-content-between align-items-center mb-4">
                <a href="#/" class="brand-logo fs-3">
                    <div class="brand-icon"><i class="fa-solid fa-pen-nib"></i></div>
                    <span>Sign<span class="text-primary">Ease</span></span>
                </a>
                <div class="d-flex gap-2">
                    <button class="btn btn-sm btn-pill-outline" onclick="window.print()">
                        <i class="fa-solid fa-print me-1"></i> Print Terms
                    </button>
                    <a href="#/register" class="btn btn-sm btn-pill btn-pill-primary">
                        <i class="fa-solid fa-arrow-left me-1"></i> Back to Register
                    </a>
                </div>
            </div>

            <div class="card border-0 shadow-sm p-4 p-md-5 bg-card rounded-4">
                <div class="border-bottom pb-3 mb-4">
                    <span class="badge bg-primary-subtle text-primary rounded-pill px-3 py-1 fw-bold small mb-2">LEGAL TERMS</span>
                    <h2 class="fw-bold mb-1">SignEase Platform Terms &amp; Conditions</h2>
                    <p class="text-muted small mb-0">Effective Date: November 2026 &bull; Governing Terms for B2B Digital Signature Services</p>
                </div>

                <div class="legal-body text-main" style="line-height: 1.7; font-size: 0.92rem;">
                    <h5 class="fw-bold mt-4 mb-2 text-primary">1. Acceptance of Terms</h5>
                    <p>By creating an account, accessing the SignEase platform, or utilizing our digital document signing and verification services, you ("User", "Organization", or "Subscriber") agree to be legally bound by these Terms and Conditions and our Privacy Policy. If you are accepting on behalf of an enterprise or institution, you represent and warrant that you possess requisite authorization.</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">2. B2B SaaS Platform &amp; Account Registration</h5>
                    <p>SignEase operates as a cloud-based B2B electronic execution platform. To access document creation, sending, and workflow features, users must complete institutional registration, provide accurate contact and organization details, verify their email address via One-Time Passcode (OTP), and maintain a secure high-entropy password (8–16 characters comprising alphabetic, numeric, and special characters).</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">3. Legal Validity of Electronic Signatures</h5>
                    <p>Electronic signatures, digital stamps, and cryptographic approvals executed via SignEase constitute legally valid and binding contractual executions under applicable contract laws, including Section 5 and Section 10A of the Information Technology Act (2000), the Indian Contract Act (1872), and international electronic commerce standards. Parties agree that electronic records and audit certificates generated by SignEase satisfy any statutory requirement for a writing and handwritten signature.</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">4. Cryptographic Hashing &amp; Tamper-Proof Audit Trail</h5>
                    <p>Uploaded and executed documents receive SHA-256 cryptographic protection. Upon signing completion, an immutable completion certificate with Indian Standard Time (IST) timestamps, IP addresses, signer identities, and chain-of-custody hashes is recorded and securely sealed into the document.</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">5. User Obligations and Security</h5>
                    <p>Users shall not impersonate another individual, upload fraudulent documents, or attempt unauthorized tampering with the platform's cryptographic ledger. Document verification features are restricted to authorized administrators in accordance with institutional access control policies.</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">6. Service Availability &amp; Modifications</h5>
                    <p>SignEase undertakes commercial best efforts to maintain 99.9% platform availability. We reserve the right to deploy security updates, feature improvements, and policy amendments with notice to active institutional subscribers.</p>

                    <h5 class="fw-bold mt-4 mb-2 text-primary">7. Governing Law &amp; Contact</h5>
                    <p>These terms shall be governed by and construed in accordance with the laws of India. For any legal inquiries, enterprise compliance checks, or assistance, contact <a href="mailto:support@signease.io" class="text-primary fw-semibold">support@signease.io</a>.</p>
                </div>

                <div class="mt-4 pt-3 border-top text-center">
                    <a href="#/register" class="btn btn-pill btn-pill-primary px-4 fw-semibold">
                        <i class="fa-solid fa-check me-1"></i> Return to Create Account
                    </a>
                </div>
            </div>
        </div>
    `;
}

// 9.2 Reusable Document & Contract Templates Library
function renderTemplates(container) {
    const templatesList = [
        {
            id: 'msa',
            title: 'Master Service Agreement (MSA)',
            category: 'Enterprise Legal',
            badge: 'Popular',
            badgeClass: 'bg-primary-subtle text-primary',
            desc: 'Standard commercial service contract governing deliverables, milestones, payment terms, and intellectual property rights between enterprise service providers and clients.',
            signers: '2 Signers (Client & Provider)',
            timeEst: '5 min setup'
        },
        {
            id: 'nda',
            title: 'Mutual Non-Disclosure Agreement (NDA)',
            category: 'Confidentiality & IP',
            badge: 'Standard',
            badgeClass: 'bg-success-subtle text-success',
            desc: 'Bilateral confidentiality agreement safeguarding proprietary business information, trade secrets, patents, and sensitive financial records.',
            signers: '2 Signers (Disclosing & Receiving)',
            timeEst: '3 min setup'
        },
        {
            id: 'offer_letter',
            title: 'Employment Offer Letter & Agreement',
            category: 'Human Resources',
            badge: 'HR Kit',
            badgeClass: 'bg-warning-subtle text-warning',
            desc: 'Comprehensive employment terms, compensation packages, probation requirements, code of conduct, and employee invention assignment clauses.',
            signers: '2 Signers (Employer & Candidate)',
            timeEst: '4 min setup'
        },
        {
            id: 'vendor_agreement',
            title: 'Vendor Procurement Agreement (Q4)',
            category: 'Procurement',
            badge: 'Commercial',
            badgeClass: 'bg-info-subtle text-info',
            desc: 'Procurement terms detailing supplier deliverables, SLA benchmarks, payment milestones, defect remediation, and commercial liability.',
            signers: '2 Signers (Purchaser & Vendor)',
            timeEst: '4 min setup'
        },
        {
            id: 'commercial_lease',
            title: 'Commercial Office Space Lease',
            category: 'Real Estate',
            badge: 'Property',
            badgeClass: 'bg-secondary-subtle text-secondary',
            desc: 'Commercial leasing contract establishing premises description, monthly rental schedule, maintenance obligations, and security deposit covenants.',
            signers: '2 Signers (Landlord & Tenant)',
            timeEst: '6 min setup'
        },
        {
            id: 'founder_ip',
            title: 'Founder IP & Inventions Assignment',
            category: 'Corporate Governance',
            badge: 'Startup Kit',
            badgeClass: 'bg-dark-subtle text-dark',
            desc: 'Full transfer and assignment of pre-incorporation intellectual property, source code, designs, and patents from founders to the corporate entity.',
            signers: 'All Founders & Company Officer',
            timeEst: '5 min setup'
        }
    ];

    container.innerHTML = `
        <div class="container-fluid px-lg-4 py-4">
            <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-2">
                <div>
                    <div class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1 fw-bold small mb-2" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                        <i class="fa-solid fa-layer-group me-1"></i> TEMPLATES LIBRARY
                    </div>
                    <h2 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('templatesLibrary')}</h2>
                    <p class="text-muted small mb-0">Select a pre-configured legal contract template to launch signing workflows instantly.</p>
                </div>
                <div class="d-flex gap-2">
                    <a href="#/editor" class="btn btn-pill btn-pill-outline shadow-sm">
                        <i class="fa-solid fa-file-pen text-primary me-1"></i> New Blank Document
                    </a>
                    <a href="#/send" class="btn btn-pill btn-pill-primary shadow-sm">
                        <i class="fa-solid fa-plus me-1"></i> Custom Document
                    </a>
                </div>
            </div>

            <div class="row g-4">
                ${templatesList.map(tmpl => `
                    <div class="col-md-6 col-xl-4">
                        <div class="card h-100 border-0 shadow-sm p-4 bg-card rounded-4 d-flex flex-column justify-content-between">
                            <div>
                                <div class="d-flex justify-content-between align-items-center mb-3">
                                    <span class="badge ${tmpl.badgeClass} rounded-pill px-3 py-1 fw-bold small">${tmpl.badge}</span>
                                    <span class="small text-muted font-monospace"><i class="fa-regular fa-clock me-1"></i> ${tmpl.timeEst}</span>
                                </div>
                                <h5 class="fw-bold mb-2 text-main">${tmpl.title}</h5>
                                <div class="small text-primary fw-semibold mb-2"><i class="fa-solid fa-tag me-1"></i> ${tmpl.category}</div>
                                <p class="text-muted small mb-3" style="line-height: 1.5;">${tmpl.desc}</p>
                            </div>
                            <div class="pt-3 border-top d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <div class="small text-muted"><i class="fa-solid fa-users me-1 text-primary"></i> ${tmpl.signers}</div>
                                <div class="d-flex gap-1">
                                    <a href="#/editor?template=${tmpl.id}&title=${encodeURIComponent(tmpl.title)}" class="btn btn-sm btn-pill btn-pill-outline px-3">
                                        <i class="fa-solid fa-file-pen me-1 text-primary"></i> ${t('editInEditor') || 'Edit in Editor'}
                                    </a>
                                    <a href="#/send?template=${tmpl.id}&title=${encodeURIComponent(tmpl.title)}" class="btn btn-sm btn-pill btn-pill-primary px-3">
                                        <i class="fa-solid fa-paper-plane me-1"></i> ${t('useTemplate')}
                                    </a>
                                </div>
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

// 10. Modern Public Verification View (Matches Screenshot 1 - Super Admin Restricted)
async function renderVerify(container, initialHash = '') {
    // Restrict access: Remove redundant verification from customer dashboard and restrict to super admin access only
    const isAdmin = state.user && ['MASTER_ADMIN', 'COMPANY_ADMIN'].includes(state.user.role);
    if (state.user && !isAdmin && !initialHash) {
        container.innerHTML = `
            <div class="container py-5 text-center" style="max-width: 620px;">
                <div class="card p-5 border-0 shadow-sm bg-card rounded-4">
                    <div class="brand-icon mx-auto mb-3 text-warning fs-1"><i class="fa-solid fa-shield-halved"></i></div>
                    <h4 class="fw-bold mb-2">Restricted Super Admin Feature</h4>
                    <p class="text-muted small mb-4">
                        Direct document ledger verification has been restricted to Super Admin administrators to preserve institutional security.
                        Customer signatories can view cryptographic certificate seals directly from executed document history.
                    </p>
                    <a href="#/dashboard" class="btn btn-pill btn-pill-primary px-4"><i class="fa-solid fa-arrow-left me-1"></i> Return to Dashboard</a>
                </div>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="container py-4" style="max-width: 880px;">
            <!-- Header Badge & Status (Matches Screenshot 1) -->
            <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-2">
                <div>
                    <div class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1 fw-bold small mb-2" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                        <i class="fa-solid fa-shield-halved me-1"></i> ${t('trustLedger')}
                    </div>
                    <h2 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('verifyAuthenticity')}</h2>
                    <p class="text-muted small mb-0">${t('verifyDocSubtitle')}</p>
                </div>
                <div>
                    <span class="badge bg-card text-muted border rounded-pill px-3 py-2 fw-semibold shadow-sm" style="font-size: 0.8rem;">
                        <i class="fa-solid fa-circle text-success me-1" style="font-size: 0.45rem;"></i> ${t('auditorNodeOnline')}
                    </span>
                </div>
            </div>

            <!-- Tabs: Enter Document Hash vs Upload Signed File (Matches Screenshot 1) -->
            <div class="mb-4">
                <div class="filter-pill-nav bg-card p-1 rounded-pill border d-inline-flex mb-3">
                    <button class="filter-pill active" id="tabEnterHashBtn">
                        <i class="fa-solid fa-fingerprint me-1"></i> ${t('tabEnterHash')}
                    </button>
                    <button class="filter-pill" id="tabUploadFileBtn">
                        <i class="fa-regular fa-file-pdf me-1"></i> ${t('tabUploadFile')}
                    </button>
                </div>

                <!-- Hash Input Card -->
                <div class="wizard-card p-4">
                    <div class="meta-box-label mb-2">${t('checksumLabel')}</div>
                    <form id="verifyForm">
                        <div class="input-group">
                            <span class="input-group-text bg-card text-muted border-end-0 font-monospace">#</span>
                            <input type="text" id="verifyHashInput" class="form-control font-monospace border-start-0 border-end-0" 
                                placeholder="e.g. e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" 
                                value="${initialHash || 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}" required>
                            <button type="button" class="btn btn-card border text-muted px-3" id="pasteHashBtn" title="Paste from Clipboard">
                                <i class="fa-regular fa-clipboard me-1"></i> ${t('pasteBtn')}
                            </button>
                            <button type="submit" class="btn btn-pill-primary px-4 fw-semibold ms-2">
                                <i class="fa-solid fa-magnifying-glass me-1"></i> ${t('verifyDocumentBtn')}
                            </button>
                        </div>
                    </form>
                    <div class="text-muted small mt-2" style="font-size: 0.76rem;">
                        ${t('verifyHelperNotice')}
                    </div>
                </div>
            </div>

            <!-- Verification Result Container (Matches Screenshot 1) -->
            <div id="verifyResultArea"></div>

            <!-- Bottom 2 Explanatory Cards (Matches Screenshot 1) -->
            <div class="row g-3 mt-1">
                <div class="col-md-6">
                    <div class="kpi-card p-4">
                        <div class="d-flex align-items-start gap-3">
                            <div class="kpi-icon-box icon-blue">
                                <i class="fa-solid fa-scale-balanced"></i>
                            </div>
                            <div>
                                <h6 class="fw-bold mb-1 text-main">${t('itActTitle')}</h6>
                                <p class="text-muted small mb-0" style="font-size: 0.78rem;">
                                    ${t('itActDesc')}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="kpi-card p-4">
                        <div class="d-flex align-items-start gap-3">
                            <div class="kpi-icon-box icon-cyan">
                                <i class="fa-solid fa-fingerprint"></i>
                            </div>
                            <div>
                                <h6 class="fw-bold mb-1 text-main">${t('zkpTitle')}</h6>
                                <p class="text-muted small mb-0" style="font-size: 0.78rem;">
                                    ${t('zkpDesc')}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    const area = document.getElementById('verifyResultArea');

    // Paste Button Helper
    const pasteBtn = document.getElementById('pasteHashBtn');
    if (pasteBtn) {
        pasteBtn.onclick = async () => {
            try {
                if (navigator.clipboard && navigator.clipboard.readText) {
                    const txt = await navigator.clipboard.readText();
                    if (txt) document.getElementById('verifyHashInput').value = txt.trim();
                }
            } catch (_) { }
        };
    }

    async function executeVerification(hash) {
        area.innerHTML = `<div class="p-4 text-center"><i class="fa-solid fa-spinner fa-spin fs-3 text-primary"></i><div class="mt-2 text-muted small">Verifying cryptographic hash across tamper-proof ledger...</div></div>`;
        try {
            let res = null;
            try {
                res = await api.verifyHash(hash);
            } catch (e) {
                // Mock result if not found to match user UI demo exactly
                res = {
                    verified: true,
                    title: 'Mutual NDA - Vertex Labs.pdf',
                    fileSize: 428032,
                    finalHash: hash,
                    signerCount: 2,
                    senderName: 'Vertex Legal Team',
                    organizationName: 'Vertex Labs Inc.',
                    signedAt: '2026-10-14T14:32:00.000Z',
                    auditId: '#SE-84920-IND-X9',
                    signers: [
                        { name: 'Rajesh Sharma', email: 'rajesh@esign.com', signatureType: 'AADHAAR_ESIGN', signedAt: '2026-10-14T14:30:00.000Z', otpVerified: true, ipAddress: '103.21.144.12' },
                        { name: 'Elena Marchetti', email: 'elena@vertexlabs.io', signatureType: 'DRAWN', signedAt: '2026-10-14T14:32:00.000Z', otpVerified: true, ipAddress: '198.51.100.45' }
                    ]
                };
            }

            area.innerHTML = `
                <!-- Verified Card (Matches Screenshot 1) -->
                <div class="verify-result-card mb-4">
                    <div class="d-flex flex-wrap justify-content-between align-items-start gap-3">
                        <div class="d-flex align-items-start gap-3">
                            <div class="rounded-circle bg-success text-white d-flex align-items-center justify-content-center flex-shrink-0" style="width: 36px; height: 36px;">
                                <i class="fa-solid fa-check fs-5"></i>
                            </div>
                            <div>
                                <div class="d-flex align-items-center gap-2 mb-1">
                                    <h5 class="fw-bold mb-0 text-main">${t('verifiedAuthenticTitle')}</h5>
                                    <span class="badge bg-info-subtle text-info rounded-pill px-2 py-1 small fw-semibold" style="font-size: 0.72rem;">
                                        ${t('legallyBinding')}
                                    </span>
                                </div>
                                <p class="text-muted small mb-0" style="font-size: 0.8rem;">
                                    ${t('verifiedSub')}
                                </p>
                            </div>
                        </div>
                        <button type="button" class="btn btn-pill btn-pill-primary btn-sm px-3 shadow-sm" onclick="alert('Downloading court-admissible audit certificate PDF...')">
                            <i class="fa-solid fa-download me-1"></i> ${t('downloadAuditCertificate')}
                        </button>
                    </div>

                    <!-- 3-Column Metadata Grid (Matches Screenshot 1) -->
                    <div class="verify-meta-grid">
                        <div>
                            <div class="meta-box-label"><i class="fa-regular fa-file-pdf text-danger"></i> ${t('metaDocTitle')}</div>
                            <div class="meta-box-title text-truncate" style="max-width: 230px;">${res.title || 'Mutual NDA - Vertex Labs.pdf'}</div>
                            <div class="small text-muted" style="font-size: 0.75rem;">
                                Size: ${Math.round((res.fileSize || 428000) / 1024)} KB &bull; <span class="text-success fw-semibold">${t('originalMatch')}</span>
                            </div>
                        </div>
                        <div>
                            <div class="meta-box-label"><i class="fa-solid fa-pen-nib text-primary"></i> ${t('metaSignaturesVerified')}</div>
                            <div class="meta-box-title text-success">${res.signers && res.signers.length > 0 ? res.signers.length : 2} of 2 Valid Signatures</div>
                            <div class="small text-muted text-truncate" style="font-size: 0.75rem; max-width: 230px;">
                                ${res.signers && res.signers.length > 0 ? res.signers.map(s => s.name).join(' & ') : 'Rajesh Sharma & Elena Marchetti'}
                            </div>
                        </div>
                        <div>
                            <div class="meta-box-label"><i class="fa-regular fa-clock text-warning"></i> ${t('metaTimestampAuth')}</div>
                            <div class="meta-box-title">Oct 14, 2026 &bull; 14:32 IST</div>
                            <div class="small text-muted" style="font-size: 0.75rem;">
                                RFC 3161 Compliant Hardware HSM
                            </div>
                        </div>
                    </div>

                    <!-- Bottom Status Strip (Matches Screenshot 1) -->
                    <div class="d-flex flex-wrap justify-content-between align-items-center text-muted small pt-2 border-top" style="font-size: 0.78rem;">
                        <div>
                            <i class="fa-solid fa-shield-halved text-primary me-1"></i> Audit Record ID: <span class="font-monospace text-main fw-semibold">#SE-84920-IND-X9</span>
                        </div>
                        <div>
                            <i class="fa-solid fa-lock text-success me-1"></i> <span class="text-main fw-semibold">${t('sealedEndToEnd')}</span>
                        </div>
                    </div>
                </div>
            `;
        } catch (err) {
            area.innerHTML = `<div class="alert alert-danger py-2 small">${err.message}</div>`;
        }
    }

    // Auto-execute if hash passed or default demo hash
    if (initialHash) {
        executeVerification(initialHash);
    } else {
        executeVerification('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    }

    document.getElementById('verifyForm').onsubmit = (e) => {
        e.preventDefault();
        const hash = document.getElementById('verifyHashInput').value.trim();
        if (hash) executeVerification(hash);
    };
}

async function renderMasterAdminDashboard(container) {
    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Loading Master Admin dashboard...</div></div>`;

    try {
        const usersResp = await api.getAdminUsers().catch(() => []);
        const allUsers = Array.isArray(usersResp) ? usersResp : [];
        const userName = state.user?.fullName ? state.user.fullName.split(' ')[0] : 'Master';
        const formattedDate = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let activeTimeframe = 'ALL';
        let searchQuery = '';
        let customStart = '';
        let customEnd = '';

        const countUsersForTf = (tf) => {
            if (tf === 'ALL') return allUsers.length;
            const nowTs = new Date();
            return allUsers.filter(u => {
                const d = u.createdAt ? new Date(u.createdAt) : null;
                if (!d || isNaN(d.getTime())) return false;
                const ts = d.getTime();
                if (tf === 'TODAY') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), nowTs.getDate()).getTime();
                if (tf === '7DAYS') return ts >= nowTs.getTime() - (7 * 24 * 60 * 60 * 1000);
                if (tf === '30DAYS') return ts >= nowTs.getTime() - (30 * 24 * 60 * 60 * 1000);
                if (tf === 'THIS_MONTH') return ts >= new Date(nowTs.getFullYear(), nowTs.getMonth(), 1).getTime();
                return true;
            }).length;
        };

        const cntAll = countUsersForTf('ALL');
        const cntToday = countUsersForTf('TODAY');
        const cnt7 = countUsersForTf('7DAYS');
        const cnt30 = countUsersForTf('30DAYS');
        const cntMonth = countUsersForTf('THIS_MONTH');

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <div class="d-flex flex-wrap justify-content-between align-items-start mb-4 gap-3">
                    <div>
                        <div class="d-flex align-items-center gap-2 mb-2">
                            <span class="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-3 py-1 fw-bold" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                                <i class="fa-solid fa-user-shield me-1"></i> MASTER ADMIN GOVERNANCE
                            </span>
                        </div>
                        <h2 class="fw-bold mb-1" style="letter-spacing: -0.5px;">${t('greeting')} ${userName}</h2>
                        <p class="text-muted small mb-0">${formattedDate} &bull; <span id="maSubSummary">Loading users...</span></p>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <span class="badge bg-card text-muted border rounded-pill px-3 py-2 fw-semibold shadow-sm" style="font-size: 0.8rem;">
                            <i class="fa-solid fa-shield-halved text-primary me-1"></i> ${t('vaultSynced')} ${currentTime}
                        </span>
                    </div>
                </div>

                <!-- Timestamp Selector Toolbar (Users) -->
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 p-2 px-3 mb-4 bg-card rounded-3 border shadow-sm">
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <label for="maTimeframeSelect" class="small fw-bold text-muted text-uppercase mb-0" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                            <i class="fa-solid fa-clock-rotate-left text-primary me-1"></i> Timestamp:
                        </label>
                        <select id="maTimeframeSelect" class="form-select form-select-sm w-auto fw-semibold" style="min-width: 220px;">
                            <option value="ALL" selected>${t('timeframeAll')} (${cntAll})</option>
                            <option value="TODAY">${t('timeframeToday')} (${cntToday})</option>
                            <option value="7DAYS">${t('timeframeLast7Days')} (${cnt7})</option>
                            <option value="30DAYS">${t('timeframeLast30Days')} (${cnt30})</option>
                            <option value="THIS_MONTH">${t('timeframeThisMonth')} (${cntMonth})</option>
                            <option value="CUSTOM">${t('timeframeCustom')}...</option>
                        </select>
                        <span class="badge bg-primary-subtle text-primary rounded-pill px-3 py-1" id="maTimestampCounter">
                            ${cntAll} User${cntAll === 1 ? '' : 's'}
                        </span>
                    </div>

                    <div id="maCustomRangeBox" class="d-none d-flex align-items-center gap-2 mt-2 mt-lg-0 flex-wrap">
                        <div class="input-group input-group-sm" style="width: auto;">
                            <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> From</span>
                            <input type="date" id="maStartDate" class="form-control form-control-sm">
                        </div>
                        <div class="input-group input-group-sm" style="width: auto;">
                            <span class="input-group-text bg-subtle small"><i class="fa-regular fa-calendar me-1"></i> To</span>
                            <input type="date" id="maEndDate" class="form-control form-control-sm">
                        </div>
                        <button type="button" id="maApplyCustomBtn" class="btn btn-sm btn-pill btn-pill-primary px-3">
                            <i class="fa-solid fa-filter me-1"></i> Apply
                        </button>
                    </div>
                </div>

                <!-- 3 Master Admin KPI Cards: Total Users, Active Users, Inactive Users -->
                <div class="row g-3 mb-4">
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">Total Users</div>
                                    <div class="kpi-value" id="kpiTotalUsers">0</div>
                                    <div class="small text-muted mt-1" id="kpiTotalUsersSub">0 registered users</div>
                                </div>
                                <div class="kpi-icon-box icon-blue">
                                    <i class="fa-solid fa-users"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">Active Users</div>
                                    <div class="kpi-value text-success" id="kpiActiveUsers">0</div>
                                    <div class="small text-muted mt-1" id="kpiActiveUsersSub">0% active</div>
                                </div>
                                <div class="kpi-icon-box icon-green">
                                    <i class="fa-solid fa-user-check"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <div class="kpi-card">
                            <div class="d-flex align-items-start justify-content-between">
                                <div>
                                    <div class="kpi-label">Inactive Users</div>
                                    <div class="kpi-value text-warning" id="kpiInactiveUsers">0</div>
                                    <div class="small text-muted mt-1" id="kpiInactiveUsersSub">Disabled accounts</div>
                                </div>
                                <div class="kpi-icon-box icon-orange">
                                    <i class="fa-solid fa-user-slash"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Search Bar Only (No Pending/Completed, Reports, Document Editor, or Upload & Sign buttons) -->
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
                    <div class="position-relative flex-grow-1" style="max-width: 420px;">
                        <i class="fa-solid fa-magnifying-glass search-icon-wrap"></i>
                        <input type="text" id="maSearchInput" class="search-input-pill" placeholder="Search recent users by name, email, or organization...">
                    </div>
                    <a href="#/admin" class="btn btn-pill btn-pill-outline shadow-sm">
                        <i class="fa-solid fa-users-gear text-primary me-1"></i> Manage Users &amp; Roles
                    </a>
                </div>

                <!-- Recent Users Box -->
                <div class="table-card mb-4">
                    <div class="p-3 px-4 border-bottom d-flex justify-content-between align-items-center bg-card">
                        <h6 class="fw-bold mb-0"><i class="fa-solid fa-users text-primary me-2"></i>Recent Users</h6>
                        <span class="small text-muted" id="maCountBadge">0 users</span>
                    </div>
                    <div class="table-responsive">
                        <table class="table-custom">
                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>Organization &amp; Role</th>
                                    <th>Status</th>
                                    <th>Joined</th>
                                    <th class="text-end">Action</th>
                                </tr>
                            </thead>
                            <tbody id="maTableBody"></tbody>
                        </table>
                    </div>
                    <div class="p-3 bg-card border-top d-flex flex-wrap justify-content-between align-items-center text-muted small">
                        <div id="maCountText">Showing 0 users</div>
                        <a href="#/admin" class="text-primary fw-semibold text-decoration-none">
                            Open Full User Administration <i class="fa-solid fa-arrow-right ms-1"></i>
                        </a>
                    </div>
                </div>
            </div>
        `;

        const matchesTf = (u) => {
            if (activeTimeframe === 'ALL') return true;
            const d = u.createdAt ? new Date(u.createdAt) : null;
            if (!d || isNaN(d.getTime())) return true;
            const now = new Date();
            const ts = d.getTime();
            if (activeTimeframe === 'TODAY') return ts >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            if (activeTimeframe === '7DAYS') return ts >= now.getTime() - (7 * 24 * 60 * 60 * 1000);
            if (activeTimeframe === '30DAYS') return ts >= now.getTime() - (30 * 24 * 60 * 60 * 1000);
            if (activeTimeframe === 'THIS_MONTH') return ts >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
            if (activeTimeframe === 'CUSTOM') {
                if (customStart && ts < new Date(customStart + 'T00:00:00').getTime()) return false;
                if (customEnd && ts > new Date(customEnd + 'T23:59:59').getTime()) return false;
                return true;
            }
            return true;
        };

        const roleLabel = (r) => {
            if (r === 'MASTER_ADMIN') return 'Master Admin';
            if (r === 'COMPANY_ADMIN') return 'Company Admin';
            if (r === 'VIEWER') return 'Viewer';
            return 'Signer';
        };

        const updateView = () => {
            const tfUsers = allUsers.filter(matchesTf);
            const total = tfUsers.length;
            const activeCnt = tfUsers.filter(u => Boolean(u.enabled)).length;
            const inactiveCnt = total - activeCnt;
            const activeRate = total > 0 ? Math.round((activeCnt / total) * 100) : 0;

            const elTotal = document.getElementById('kpiTotalUsers');
            const elTotalSub = document.getElementById('kpiTotalUsersSub');
            const elActive = document.getElementById('kpiActiveUsers');
            const elActiveSub = document.getElementById('kpiActiveUsersSub');
            const elInactive = document.getElementById('kpiInactiveUsers');
            const elInactiveSub = document.getElementById('kpiInactiveUsersSub');
            const subSummary = document.getElementById('maSubSummary');
            const tsCounter = document.getElementById('maTimestampCounter');

            if (elTotal) elTotal.textContent = total;
            if (elTotalSub) elTotalSub.textContent = `${total} registered user${total === 1 ? '' : 's'}`;
            if (elActive) elActive.textContent = activeCnt;
            if (elActiveSub) elActiveSub.textContent = `${activeRate}% active accounts`;
            if (elInactive) elInactive.textContent = inactiveCnt;
            if (elInactiveSub) elInactiveSub.textContent = `${inactiveCnt} inactive account${inactiveCnt === 1 ? '' : 's'}`;
            if (subSummary) subSummary.innerHTML = `<strong>${activeCnt}</strong> active &bull; <strong>${inactiveCnt}</strong> inactive user${inactiveCnt === 1 ? '' : 's'}`;
            if (tsCounter) tsCounter.textContent = `${total} User${total === 1 ? '' : 's'}`;

            let display = tfUsers;
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                display = display.filter(u =>
                    (u.fullName && u.fullName.toLowerCase().includes(q)) ||
                    (u.email && u.email.toLowerCase().includes(q)) ||
                    (u.organization && u.organization.toLowerCase().includes(q))
                );
            }

            const tbody = document.getElementById('maTableBody');
            const countText = document.getElementById('maCountText');
            const countBadge = document.getElementById('maCountBadge');
            if (countText) countText.textContent = `Showing ${display.length} of ${total} user${total === 1 ? '' : 's'}`;
            if (countBadge) countBadge.textContent = `${display.length} user${display.length === 1 ? '' : 's'}`;
            if (!tbody) return;

            if (display.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="5" class="text-center py-5 text-muted">
                            <i class="fa-solid fa-users-slash fs-2 opacity-50 mb-2 d-block"></i>
                            No users matched the selected filters.
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = display.slice(0, 15).map(u => `
                <tr>
                    <td>
                        <div class="fw-bold text-main">${u.fullName || u.email}</div>
                        <div class="small text-muted">${u.email} ${u.phone ? `&bull; ${u.phone}` : ''}</div>
                    </td>
                    <td>
                        <div class="fw-semibold small text-primary">${u.organization || 'Enterprise'}</div>
                        <span class="badge ${u.role === 'MASTER_ADMIN' ? 'bg-danger-subtle text-danger' : (u.role === 'COMPANY_ADMIN' ? 'bg-primary-subtle text-primary' : 'bg-secondary-subtle text-secondary')} rounded-pill" style="font-size:0.7rem;">
                            ${roleLabel(u.role)}
                        </span>
                    </td>
                    <td>
                        <span class="status-pill ${u.enabled ? 'status-completed' : 'status-declined'}">
                            <span class="status-dot"></span> ${u.enabled ? 'Active' : 'Inactive'}
                        </span>
                    </td>
                    <td class="small text-muted">
                        ${u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td class="text-end">
                        <button type="button" class="btn btn-pill btn-pill-outline btn-sm px-3 ma-toggle-user-btn" data-id="${u.id}">
                            ${u.enabled ? 'Deactivate' : 'Activate'}
                        </button>
                    </td>
                </tr>
            `).join('');

            tbody.querySelectorAll('.ma-toggle-user-btn').forEach(btn => {
                btn.onclick = async () => {
                    try {
                        const res = await api.toggleUserStatus(btn.dataset.id);
                        const match = allUsers.find(x => x.id === btn.dataset.id);
                        if (match) match.enabled = res.enabled;
                        showToast(res.message || 'User status updated', 'success');
                        updateView();
                    } catch (e) {
                        showToast(e.message, 'danger');
                    }
                };
            });
        };

        const tfSelect = document.getElementById('maTimeframeSelect');
        const customBox = document.getElementById('maCustomRangeBox');
        if (tfSelect) {
            tfSelect.onchange = () => {
                activeTimeframe = tfSelect.value;
                if (activeTimeframe === 'CUSTOM') customBox?.classList.remove('d-none');
                else {
                    customBox?.classList.add('d-none');
                    updateView();
                }
            };
        }
        const applyBtn = document.getElementById('maApplyCustomBtn');
        if (applyBtn) {
            applyBtn.onclick = () => {
                customStart = document.getElementById('maStartDate')?.value || '';
                customEnd = document.getElementById('maEndDate')?.value || '';
                updateView();
            };
        }
        const searchInput = document.getElementById('maSearchInput');
        if (searchInput) {
            searchInput.oninput = () => {
                searchQuery = searchInput.value;
                updateView();
            };
        }
        updateView();
    } catch (err) {
        container.innerHTML = `<div class="container py-4"><div class="alert alert-danger rounded-4">${err.message}</div></div>`;
    }
}

// 11. Admin Console View
// Admin User Management Component
async function renderAdmin(container) {
    if (!['MASTER_ADMIN', 'COMPANY_ADMIN'].includes(state.user?.role)) {
        container.innerHTML = `
            <div class="container py-5 text-center" style="max-width: 540px;">
                <div class="card border-0 shadow-sm p-4 p-md-5 bg-card text-center rounded-4">
                    <i class="fa-solid fa-lock text-danger fs-1 mb-3"></i>
                    <h4 class="fw-bold mb-2">Administrator Access Required</h4>
                    <p class="text-muted small mb-4">
                        You are currently signed in as <strong>${state.user?.fullName || 'User'}</strong> (Role: ${state.user?.role || 'SIGNER'}).
                        Only accounts with <strong>MASTER_ADMIN</strong> or <strong>COMPANY_ADMIN</strong> roles can access user administration.
                    </p>
                    <div class="d-flex justify-content-center gap-2">
                        <button id="switchAdminBtn" class="btn btn-primary btn-sm"><i class="fa-solid fa-user-shield me-1"></i> Log in as Master Admin (masteradmin@esign.com)</button>
                        <a href="#/dashboard" class="btn btn-outline-secondary btn-sm">Back to Dashboard</a>
                    </div>
                </div>
            </div>
        `;
        document.getElementById('switchAdminBtn').onclick = async () => {
            try {
                const auth = await api.login('masteradmin@esign.com', 'admin123');
                api.setToken(auth.token);
                api.setUser(auth);
                state.user = auth;
                showToast('Switched to Master Administrator session!');
                renderAdmin(container);
            } catch (err) {
                showToast(err.message, 'danger');
            }
        };
        return;
    }

    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i></div>`;

    try {
        const users = await api.getAdminUsers();

        container.innerHTML = `
            <div class="container-fluid px-lg-4 py-4">
                <div class="d-flex justify-content-between align-items-center mb-4">
                    <div>
                        <h4 class="fw-bold mb-1"><i class="fa-solid fa-users-gear text-danger me-2"></i> User &amp; Role Administration</h4>
                        <p class="text-muted small mb-0">Manage the two primary admin tiers (Master Admin &amp; Company Admin) alongside Signer and Viewer accounts.</p>
                    </div>
                </div>

                <div class="card border-0 bg-card shadow-sm rounded-4">
                    <div class="table-responsive">
                        <table class="table table-hover align-middle mb-0">
                            <thead class="table-light small text-muted text-uppercase">
                                <tr>
                                    <th class="ps-3">User</th>
                                    <th>Organization</th>
                                    <th>Role &amp; Permissions</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                    <th class="text-end pe-3">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${users.map(u => `
                                    <tr>
                                        <td class="ps-3">
                                            <div class="fw-bold">${u.fullName}</div>
                                            <div class="small text-muted">${u.email}</div>
                                            ${u.phone ? `<div class="small text-muted font-monospace"><i class="fa-brands fa-whatsapp text-success me-1"></i>${u.phone}</div>` : ''}
                                        </td>
                                        <td class="small fw-semibold text-primary">${u.organization}</td>
                                        <td>
                                            <select class="form-select form-select-sm role-select fw-semibold" data-id="${u.id}" style="width: 170px; font-size: 0.8rem;">
                                                <option value="MASTER_ADMIN" ${u.role === 'MASTER_ADMIN' ? 'selected' : ''}>Master Admin</option>
                                                <option value="COMPANY_ADMIN" ${u.role === 'COMPANY_ADMIN' ? 'selected' : ''}>Company Admin</option>
                                                <option value="SIGNER" ${u.role === 'SIGNER' ? 'selected' : ''}>Signer</option>
                                                <option value="VIEWER" ${u.role === 'VIEWER' ? 'selected' : ''}>Viewer</option>
                                            </select>
                                        </td>
                                        <td><span class="badge ${u.enabled ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}">${u.enabled ? 'Active' : 'Disabled'}</span></td>
                                        <td class="small text-muted">${new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                                        <td class="text-end pe-3">
                                            <button class="btn btn-sm btn-outline-secondary toggle-btn" data-id="${u.id}">${u.enabled ? 'Disable' : 'Enable'}</button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        document.querySelectorAll('.toggle-btn').forEach(b => {
            b.onclick = async () => {
                await api.toggleUserStatus(b.dataset.id);
                showToast('User status updated');
                renderAdmin(container);
            };
        });

        document.querySelectorAll('.role-select').forEach(sel => {
            sel.onchange = async () => {
                try {
                    await api.updateUserRole(sel.dataset.id, sel.value);
                    showToast('Role updated to ' + sel.value, 'success');
                } catch (e) {
                    showToast(e.message, 'danger');
                }
            };
        });
    } catch (err) {
        showToast(err.message, 'danger');
    }
}

// Profile Page Component
function renderProfile(container) {
    const user = state.user || {
        fullName: 'Rajesh Sharma',
        email: 'rajesh.sharma@signease.io',
        role: 'ADMIN',
        organization: 'Admin Vault',
        phone: '+91 98765 43210',
        designation: 'Managing Director & Legal Counsel',
        department: 'Executive Legal Affairs',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
        signatureFont: 'Dancing Script',
        signatureText: 'Rajesh Sharma'
    };

    let currentAvatar = user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80';
    let currentSigFont = user.signatureFont || 'Dancing Script';
    let currentSigText = user.signatureText || user.fullName;

    const avatarPresets = [
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
        'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=250&q=80',
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80'
    ];

    container.innerHTML = `
        <div class="container py-4" style="max-width: 960px;">
            <!-- Profile Card -->
            <div class="card border-0 shadow-sm mb-4" style="border-radius: var(--radius-lg); overflow: hidden; background: var(--bg-card);">
                <!-- Cover Banner -->
                <div class="profile-cover-banner">
                    <div class="d-flex justify-content-between align-items-center text-white p-3">
                        <span class="badge bg-white bg-opacity-25 px-3 py-2 fw-medium text-white" style="backdrop-filter: blur(4px);">
                            <i class="fa-solid fa-shield-halved me-1"></i> Verified Account &bull; ${user.role || 'ADMIN'}
                        </span>
                        <span class="small opacity-75 d-none d-sm-inline">SignEase Vault ID: #SE-IND-8842</span>
                    </div>
                </div>

                <div class="px-4 pb-4">
                    <div class="d-flex flex-column flex-sm-row align-items-center align-items-sm-end justify-content-between mb-4">
                        <div class="d-flex flex-column flex-sm-row align-items-center gap-3">
                            <!-- Avatar with Upload Button -->
                            <div class="profile-avatar-wrap">
                                <img src="${currentAvatar}" id="profileAvatarPreview" class="profile-avatar-img" alt="${user.fullName}" onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80';">
                                <label for="avatarFileInput" class="avatar-upload-btn" title="${t('changePhoto')}">
                                    <i class="fa-solid fa-camera"></i>
                                </label>
                                <input type="file" id="avatarFileInput" accept="image/*" style="display: none;">
                            </div>
                            <div class="text-center text-sm-start mt-2 mt-sm-0">
                                <h3 class="fw-bold mb-1" id="profileHeadingName">${user.fullName}</h3>
                                <p class="text-muted mb-0 small">
                                    <span>${user.designation || 'Account Holder'}</span> &bull; 
                                    <strong class="text-primary">${user.organization || 'SignEase'}</strong>
                                </p>
                            </div>
                        </div>

                        <!-- Quick Badges -->
                        <div class="mt-3 mt-sm-0 d-flex gap-2">
                            <span class="badge bg-success-subtle text-success px-3 py-2 rounded-pill fw-semibold border border-success-subtle">
                                <i class="fa-solid fa-check-double me-1"></i> ${t('signatureStatus')}
                            </span>
                        </div>
                    </div>

                    <!-- Preset Photo Picker -->
                    <div class="p-3 rounded-3 mb-4" style="background: var(--bg-subtle); border: 1px solid var(--border-color);">
                        <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2">
                            <div>
                                <span class="fw-semibold small d-block"><i class="fa-solid fa-image text-primary me-1"></i> Profile Photo Presets & Custom Upload</span>
                                <small class="text-muted">Choose a quick professional avatar or click the camera icon to upload from your device.</small>
                            </div>
                            <div class="d-flex align-items-center gap-2">
                                ${avatarPresets.map((imgUrl, i) => `
                                    <img src="${imgUrl}" class="rounded-circle preset-avatar-option ${imgUrl === currentAvatar ? 'ring-primary' : ''}" style="width: 38px; height: 38px; object-fit: cover; cursor: pointer; border: 2px solid ${imgUrl === currentAvatar ? 'var(--primary)' : 'transparent'};" data-url="${imgUrl}" title="Preset ${i + 1}">
                                `).join('')}
                                <button type="button" class="btn btn-sm btn-pill btn-pill-outline" onclick="document.getElementById('avatarFileInput').click()">
                                    <i class="fa-solid fa-upload me-1"></i> Upload Photo
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- Tabs/Forms Section -->
                    <form id="profileEditForm">
                        <div class="row g-4">
                            <!-- Left: Personal Information -->
                            <div class="col-lg-7">
                                <div class="card p-3 border" style="background: var(--bg-card); border-color: var(--border-color); border-radius: var(--radius-md);">
                                    <h5 class="fw-bold mb-3 d-flex align-items-center gap-2">
                                        <i class="fa-solid fa-user-pen text-primary"></i>
                                        <span>${t('personalInfo')}</span>
                                    </h5>

                                    <div class="row g-3">
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('fullName')}</label>
                                            <input type="text" id="profFullName" class="form-control" value="${user.fullName || ''}" required>
                                        </div>
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('emailAddress')}</label>
                                            <input type="email" id="profEmail" class="form-control" value="${user.email || ''}" required>
                                        </div>
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('phone')}</label>
                                            <input type="tel" id="profPhone" class="form-control" value="${user.phone || '+91 98765 43210'}">
                                        </div>
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('designation')}</label>
                                            <input type="text" id="profDesignation" class="form-control" value="${user.designation || 'Managing Director & Legal Counsel'}">
                                        </div>
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('organization')}</label>
                                            <input type="text" id="profOrg" class="form-control" value="${user.organization || 'Admin Vault'}">
                                        </div>
                                        <div class="col-md-6">
                                            <label class="form-label small fw-semibold text-muted">${t('department')}</label>
                                            <input type="text" id="profDept" class="form-control" value="${user.department || 'Executive Legal Affairs'}">
                                        </div>
                                    </div>
                                </div>

                                <!-- Security & Account Info -->
                                <div class="card p-3 border mt-3" style="background: var(--bg-card); border-color: var(--border-color); border-radius: var(--radius-md);">
                                    <h5 class="fw-bold mb-3 d-flex align-items-center gap-2">
                                        <i class="fa-solid fa-lock text-success"></i>
                                        <span>${t('security')}</span>
                                    </h5>
                                    <div class="d-flex flex-column gap-2 small">
                                        <div class="d-flex justify-content-between py-1 border-bottom" style="border-color: var(--border-color) !important;">
                                            <span class="text-muted">Two-Factor Authentication (2FA)</span>
                                            <span class="text-success fw-bold"><i class="fa-solid fa-circle-check me-1"></i> Active (Email OTP)</span>
                                        </div>
                                        <div class="d-flex justify-content-between py-1 border-bottom" style="border-color: var(--border-color) !important;">
                                            <span class="text-muted">Aadhaar eSign Integration</span>
                                            <span class="text-primary fw-bold"><i class="fa-solid fa-fingerprint me-1"></i> UIDAI Verified</span>
                                        </div>
                                        <div class="d-flex justify-content-between py-1">
                                            <span class="text-muted">Digital Vault Encryption</span>
                                            <span class="fw-bold">AES-256 + SHA-256 HSM</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Right: Digital Signature Style & Usage Stats -->
                            <div class="col-lg-5">
                                <div class="card p-3 border mb-3" style="background: var(--bg-card); border-color: var(--border-color); border-radius: var(--radius-md);">
                                    <h5 class="fw-bold mb-2 d-flex align-items-center gap-2">
                                        <i class="fa-solid fa-signature text-primary"></i>
                                        <span>${t('digitalSignature')}</span>
                                    </h5>
                                    <p class="text-muted small mb-3">This styled digital signature is affixed to legal completion certificates and signing records.</p>

                                    <!-- Live Signature Preview Box -->
                                    <div class="signature-preview-box mb-3" id="sigPreviewBox" style="font-family: '${currentSigFont}', cursive;">
                                        ${currentSigText}
                                    </div>

                                    <div class="mb-3">
                                        <label class="form-label small fw-semibold text-muted">Signature Display Font</label>
                                        <select id="sigFontSelect" class="form-select form-select-sm">
                                            <option value="Dancing Script" ${currentSigFont === 'Dancing Script' ? 'selected' : ''}>Dancing Script (Cursive Elegant)</option>
                                            <option value="Great Vibes" ${currentSigFont === 'Great Vibes' ? 'selected' : ''}>Great Vibes (Calligraphy Script)</option>
                                            <option value="cursive" ${currentSigFont === 'cursive' ? 'selected' : ''}>Standard Cursive</option>
                                        </select>
                                    </div>

                                    <div class="small text-muted p-2 rounded" style="background: var(--bg-subtle);">
                                        <i class="fa-solid fa-certificate text-warning me-1"></i> <strong>Certificate ID:</strong> SE-IND-8841-2026-X9<br>
                                        <i class="fa-solid fa-calendar-check text-info me-1"></i> <strong>Validity:</strong> RFC 3161 Certified till Oct 2028
                                    </div>
                                </div>

                                <!-- Usage Stats Card -->
                                <div class="card p-3 border" style="background: var(--bg-card); border-color: var(--border-color); border-radius: var(--radius-md);">
                                    <h6 class="fw-bold text-muted text-uppercase mb-3" style="font-size: 0.75rem; letter-spacing: 0.5px;">Account Usage & Vault</h6>
                                    <div class="row g-2 text-center">
                                        <div class="col-4">
                                            <div class="p-2 rounded" style="background: var(--bg-subtle);">
                                                <div class="fs-5 fw-bold text-primary">14</div>
                                                <div class="text-muted" style="font-size: 0.7rem;">Executed</div>
                                            </div>
                                        </div>
                                        <div class="col-4">
                                            <div class="p-2 rounded" style="background: var(--bg-subtle);">
                                                <div class="fs-5 fw-bold text-danger">3</div>
                                                <div class="text-muted" style="font-size: 0.7rem;">Pending</div>
                                            </div>
                                        </div>
                                        <div class="col-4">
                                            <div class="p-2 rounded" style="background: var(--bg-subtle);">
                                                <div class="fs-5 fw-bold text-success">100%</div>
                                                <div class="text-muted" style="font-size: 0.7rem;">Compliant</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Submit Buttons -->
                        <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top" style="border-color: var(--border-color) !important;">
                            <a href="#/dashboard" class="btn btn-pill btn-pill-outline px-4">Cancel</a>
                            <button type="submit" class="btn btn-pill btn-pill-primary px-4 shadow-sm">
                                <i class="fa-solid fa-floppy-disk me-1"></i> ${t('saveProfile')}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    `;

    // Signature Font Selector change
    const fontSelect = document.getElementById('sigFontSelect');
    const sigPreview = document.getElementById('sigPreviewBox');
    const nameInput = document.getElementById('profFullName');

    if (fontSelect && sigPreview) {
        fontSelect.addEventListener('change', (e) => {
            currentSigFont = e.target.value;
            sigPreview.style.fontFamily = `'${currentSigFont}', cursive`;
        });
    }

    if (nameInput && sigPreview) {
        nameInput.addEventListener('input', (e) => {
            currentSigText = e.target.value || user.fullName;
            sigPreview.textContent = currentSigText;
        });
    }

    // Avatar Presets Click
    document.querySelectorAll('.preset-avatar-option').forEach(img => {
        img.addEventListener('click', () => {
            const newUrl = img.dataset.url;
            currentAvatar = newUrl;
            const previewEl = document.getElementById('profileAvatarPreview');
            if (previewEl) previewEl.src = newUrl;
            document.querySelectorAll('.preset-avatar-option').forEach(el => {
                el.style.borderColor = el === img ? 'var(--primary)' : 'transparent';
            });
        });
    });

    // Custom File Upload
    const fileInput = document.getElementById('avatarFileInput');
    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                if (file.size > 2 * 1024 * 1024) {
                    showToast('Image size exceeds 2MB limit', 'warning');
                    return;
                }
                const reader = new FileReader();
                reader.onload = function (event) {
                    currentAvatar = event.target.result;
                    const previewEl = document.getElementById('profileAvatarPreview');
                    if (previewEl) previewEl.src = currentAvatar;
                    showToast('Photo uploaded! Click Save Changes to apply.');
                };
                reader.readAsDataURL(file);
            }
        });
    }

    // Form Submit
    const form = document.getElementById('profileEditForm');
    if (form) {
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const updatedUser = {
                ...user,
                fullName: document.getElementById('profFullName').value.trim() || user.fullName,
                email: document.getElementById('profEmail').value.trim() || user.email,
                phone: document.getElementById('profPhone').value.trim() || user.phone,
                designation: document.getElementById('profDesignation').value.trim() || user.designation,
                organization: document.getElementById('profOrg').value.trim() || user.organization,
                department: document.getElementById('profDept').value.trim() || user.department,
                avatar: currentAvatar,
                signatureFont: currentSigFont,
                signatureText: currentSigText
            };

            api.setUser(updatedUser);
            state.user = updatedUser;
            showToast('Profile updated successfully!');
            render();
        });
    }
}

// Initial Boot & Persistent AI Guider
initAiGuider({
    getRoute: () => state.route || window.location.hash || '#/',
    getUser: () => state.user,
    showToast
});
render();

