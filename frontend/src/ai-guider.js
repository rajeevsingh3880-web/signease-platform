import { api } from './api.js';

/**
 * Built-in SignEase AI Guider Knowledge & Action Engine.
 * Combines live backend LLM replies (when GEMINI_API_KEY is configured)
 * with a structured instant guidance engine covering all platform workflows
 * and general digital signature queries.
 */

const KNOWLEDGE_BASE = [
    {
        keywords: ['start', 'begin', 'first', 'new user', 'how to use', 'guide', 'workflow', 'tutorial', 'get started', 'open'],
        title: 'Getting Started with SignEase',
        answer:
            'Welcome to **SignEase**! Here is the quick 4-step workflow:\n' +
            '1. **Create an Account / Sign In** via the Register or Sign In page.\n' +
            '2. **Prepare a Document**: Either upload a PDF directly, edit a DOCX/PDF inside our **Document Editor**, or pick a reusable form from **Templates**.\n' +
            '3. **Send for Signature**: Enter receiver details, choose their verification method (**Email OTP**, **WhatsApp OTP**, or **Aadhaar e-Sign**), and restrict allowed signature modes if needed.\n' +
            '4. **Track & Download**: Monitor signing timestamps on Dashboard/Reports and download the SHA-256 sealed PDF + Audit Certificate once completed.',
        actions: [
            { label: 'Register / Get Started', route: '#/register', auth: false },
            { label: 'Upload & Send', route: '#/upload', auth: true },
            { label: 'Open Document Editor', route: '#/editor', auth: true }
        ]
    },
    {
        keywords: ['login', 'sign in', 'register', 'account', 'password', 'signup', 'create account'],
        title: 'Sign In & Account Access',
        answer:
            'You can register a new SignEase account or sign in using your email and password. New registrations create a Customer/Client workspace immediately—no card required.',
        actions: [
            { label: 'Go to Sign In', route: '#/login', auth: false },
            { label: 'Create Free Account', route: '#/register', auth: false }
        ]
    },
    {
        keywords: ['editor', 'docx', 'word', 'edit', 'pdf editor', 'clone', 'version', 'highlight', 'stamp', 'text box', 'modify'],
        title: 'Embedded DOCX & PDF Document Editor',
        answer:
            'The **Document Editor** lets you upload `.docx` or `.pdf` files, insert text blocks, draw freehand annotations, highlight clauses, add signature stamps, delete or reorder pages, and save named document versions before sending for signing.\n' +
            '• **Pending / Draft docs** can be edited in place.\n' +
            '• **Completed / Sealed docs** are cryptographically locked—click **Clone as Draft** inside the editor to create an editable copy without breaking past audit trails.',
        actions: [
            { label: 'Launch Document Editor', route: '#/editor', auth: true }
        ]
    },
    {
        keywords: ['template', 'nda', 'offer letter', 'lease', 'service agreement', 'reusable', 'preset', 'form'],
        title: 'Reusable Legal & Business Templates',
        answer:
            'Inside **Templates**, you can start from ready-made legal agreements (NDAs, Employment Offer Letters, Consulting Agreements, Lease Agreements) or create custom company templates, fill in variables, and either open them in the Document Editor or send directly for signing.',
        actions: [
            { label: 'Browse Templates', route: '#/templates', auth: true }
        ]
    },
    {
        keywords: ['send', 'upload', 'receiver', 'recipient', 'email', 'whatsapp', 'link', 'invite', 'mode', 'restrict'],
        title: 'Sending Documents & Signature Mode Control',
        answer:
            'To send a document:\n' +
            '1. Go to **Upload & Send** (or open a drafted doc from Documents).\n' +
            '2. Provide the receiver\'s Name, Email/Phone, and verification channel (**Email OTP**, **WhatsApp OTP**, or **Aadhaar e-Sign**).\n' +
            '3. Optionally lock the **Allowed Signature Mode** (e.g., force *Draw Only*, *Type Only*, *Upload Image*, or *Aadhaar e-Sign*).\n' +
            'Note: Only the intended receiver can open and execute the secure signing link—senders are prevented from signing on the receiver\'s behalf.',
        actions: [
            { label: 'Upload & Send Document', route: '#/upload', auth: true },
            { label: 'View My Documents', route: '#/documents', auth: true }
        ]
    },
    {
        keywords: ['otp', 'aadhaar', 'uidai', 'ekyc', 'verification', 'verify identity', 'phone', '2fa'],
        title: 'OTP & UIDAI Aadhaar e-Sign Verification',
        answer:
            'Every receiver must verify identity before executing a signature:\n' +
            '• **Email OTP**: Dispatched to the recipient\'s verified email inbox.\n' +
            '• **WhatsApp OTP**: Instant mobile verification via WhatsApp dispatch.\n' +
            '• **Aadhaar e-Sign**: Simulated/UIDAI-aligned e-KYC authentication flow compliant with Section 3A of the IT Act 2000.',
        actions: [
            { label: 'Learn About Compliance', route: '#/terms', auth: false }
        ]
    },
    {
        keywords: ['decline', 'reject', 'refuse', 'cancel', 'reason', 'receiver decline'],
        title: 'Receiver Decline Workflow',
        answer:
            'If a receiver notices an error in an agreement, they can click **Decline Document** on the signing page and submit a structured decline reason. SignEase immediately marks the document `DECLINED`, notifies the sender via Email/WhatsApp, and records the timestamp and reason in the audit log.',
        actions: [
            { label: 'Check Documents Status', route: '#/documents', auth: true }
        ]
    },
    {
        keywords: ['role', 'rbac', 'admin', 'master', 'company', 'customer', 'client', 'tier', 'permission', 'hierarchy'],
        title: '4-Tier Role Hierarchy & Admin Controls',
        answer:
            'SignEase uses a 4-tier Role-Based Access Control (RBAC) architecture:\n' +
            '1. **Master Admin**: Platform-wide governance, role assignment, and security settings.\n' +
            '2. **Company Admin**: Organization-level team and template management.\n' +
            '3. **Customer**: Business sender creating, editing, and dispatching agreements.\n' +
            '4. **Client**: Authorized recipient/signer with scoped document access.',
        actions: [
            { label: 'Open Admin Console', route: '#/admin', auth: true }
        ]
    },
    {
        keywords: ['legal', 'valid', 'it act', 'court', 'hash', 'sha', 'sha-256', 'audit', 'tamper', 'certificate', 'security', 'trust', 'privacy', 'encryption'],
        title: 'Legal Validity, SHA-256 & Trust Security',
        answer:
            'SignEase signatures are designed in alignment with the **Information Technology Act, 2000 (Sections 3A, 5 & 10A)**:\n' +
            '• Every executed PDF is embedded with an **Audit Trail Certificate** and stamped using **Apache PDFBox**.\n' +
            '• Documents receive a cryptographic **SHA-256 seal**—changing even 1 byte breaks verification on the Verify Portal.\n' +
            '• Connections run over **HTTPS / TLS 1.3** backed by encrypted Neon PostgreSQL storage.',
        actions: [
            { label: 'Verify a Document Hash', route: '#/verify', auth: false },
            { label: 'Terms & IT Act Policy', route: '#/terms', auth: false }
        ]
    },
    {
        keywords: ['verify', 'hash check', 'authenticity', 'tampered', 'integrity', 'valid document'],
        title: 'Verify Document Authenticity',
        answer:
            'Anyone can verify whether a signed PDF is genuine and unaltered on the **Verify Portal** by uploading the PDF or pasting its SHA-256 document hash.',
        actions: [
            { label: 'Open Verify Portal', route: '#/verify', auth: false }
        ]
    },
    {
        keywords: ['report', 'analytics', 'csv', 'export', 'timestamp', 'timeframe', 'download report'],
        title: 'Compliance Reports, Timestamps & CSV Export',
        answer:
            'The **Reports** and **Dashboard** sections include an exact **Timestamp** filter (Today, Last 7 Days, Last 30 Days, Last 90 Days, Last 1 Year, or All Time) with live counts per window, status breakdowns, and 1-click **CSV Export** for audit compliance.',
        actions: [
            { label: 'Open Reports', route: '#/reports', auth: true },
            { label: 'Open Dashboard', route: '#/dashboard', auth: true }
        ]
    },
    {
        keywords: ['language', 'hindi', 'marathi', 'tamil', 'telugu', 'gujarati', 'bengali', 'kannada', 'malayalam', 'punjabi', 'translate'],
        title: '10 Indian Languages Supported',
        answer:
            'SignEase supports **English, Hindi, Marathi, Tamil, Telugu, Gujarati, Bengali, Kannada, Malayalam, and Punjabi**. Use the language selector dropdown in the top navigation bar at any time to switch the UI language instantly.',
        actions: []
    },
    {
        keywords: ['price', 'plan', 'free', 'cost', 'enterprise', 'subscription', 'contact', 'sales', 'support', 'help'],
        title: 'Plans, Pricing & Support Contact',
        answer:
            'SignEase offers a **Starter Free Plan** (upload/send agreements, embedded DOCX/PDF editor, templates, Email/WhatsApp OTP — no card required) and an **Enterprise B2B Suite** (₹799/mo or ₹639/mo billed yearly) with 4-tier RBAC, Aadhaar e-Sign, SHA-256 completion seals, and CSV analytics.\n' +
            'Need custom enterprise onboarding? Use our Contact section on the landing page!',
        actions: [
            { label: 'Scroll to Contact Us', scroll: 'landingContact' },
            { label: 'Compare Plans', scroll: 'landingPlans' }
        ]
    }
];

function computeLocalResponse(question, user) {
    const q = (question || '').toLowerCase().trim();
    if (!q) {
        return {
            title: 'How can I help?',
            answer: 'Ask me anything about SignEase — uploading documents, using the DOCX/PDF editor, OTP/Aadhaar verification, SHA-256 legal validity, roles, or troubleshooting!',
            actions: []
        };
    }

    // Score each knowledge topic by keyword matches
    let bestMatch = null;
    let bestScore = 0;

    for (const item of KNOWLEDGE_BASE) {
        let score = 0;
        for (const kw of item.keywords) {
            if (q.includes(kw)) {
                score += kw.includes(' ') ? 3 : 2;
            }
        }
        if (score > bestScore) {
            bestScore = score;
            bestMatch = item;
        }
    }

    if (bestMatch && bestScore > 0) {
        const filteredActions = (bestMatch.actions || []).filter(act => !act.auth || !!user);
        // If user is not signed in and an action required auth, offer Sign In / Register too
        if ((bestMatch.actions || []).some(a => a.auth) && !user && filteredActions.length === 0) {
            filteredActions.push({ label: 'Sign In to Access', route: '#/login' });
            filteredActions.push({ label: 'Create Free Account', route: '#/register' });
        }
        return {
            title: bestMatch.title,
            answer: bestMatch.answer,
            actions: filteredActions
        };
    }

    // Friendly general fallback
    return {
        title: 'SignEase AI Guider',
        answer:
            'I can guide you through any part of **SignEase**:\n' +
            '• **Sending & Signing**: Uploading PDFs, setting Email/WhatsApp OTP or Aadhaar e-Sign, and restricting signature modes.\n' +
            '• **Document Editor & Templates**: Editing DOCX/PDF files, saving versions, cloning completed docs, or using NDA/Offer templates.\n' +
            '• **Security & Compliance**: IT Act 2000 compliance, SHA-256 verification, 4-tier RBAC roles, and CSV Timestamp Reports.\n\n' +
            'Try asking a specific question like *"How do I edit a DOCX file?"*, *"How does OTP signing work?"*, or *"Is SignEase legally valid?"*, or reach out via our Contact form for direct human support.',
        actions: user
            ? [
                { label: 'Go to Dashboard', route: '#/dashboard' },
                { label: 'Open Document Editor', route: '#/editor' },
                { label: 'Verify Document', route: '#/verify' }
            ]
            : [
                { label: 'Try for Free', route: '#/register' },
                { label: 'Sign In', route: '#/login' },
                { label: 'Contact Support', scroll: 'landingContact' }
            ]
    };
}

function formatAnswerHtml(text) {
    // Safe HTML escape + minimal markdown formatting (**bold**, bullets, line breaks)
    const escaped = String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return escaped
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
}

const STARTER_PROMPTS = [
    'How do I get started?',
    'How does DOCX/PDF Editor work?',
    'Is SignEase legally valid?',
    'How to verify a signed PDF?',
    'Explain OTP & Aadhaar e-Sign',
    'How do 4-tier roles work?'
];

export function initAiGuider({ getRoute, getUser, showToast }) {
    if (document.getElementById('seAiGuiderRoot')) return;

    const root = document.createElement('div');
    root.id = 'seAiGuiderRoot';
    root.innerHTML = `
        <button type="button" id="seAiToggleBtn" class="se-ai-fab" aria-label="Open SignEase AI Guider" title="Ask SignEase AI Guider">
            <span class="se-ai-fab-pulse"></span>
            <i class="fa-solid fa-wand-magic-sparkles me-2"></i>
            <span class="se-ai-fab-label">AI Guider</span>
        </button>

        <div id="seAiPanel" class="se-ai-panel d-none" role="dialog" aria-label="SignEase AI Guider">
            <div class="se-ai-header">
                <div class="d-flex align-items-center gap-2">
                    <div class="se-ai-avatar">
                        <i class="fa-solid fa-robot"></i>
                    </div>
                    <div>
                        <div class="fw-bold text-white" style="font-size:0.95rem; line-height:1.15;">SignEase AI Guider</div>
                        <div class="text-white-50" style="font-size:0.72rem;">Instant platform &amp; e-Sign assistant</div>
                    </div>
                </div>
                <div class="d-flex align-items-center gap-1">
                    <button type="button" id="seAiResetBtn" class="btn btn-sm text-white-50 p-1" title="Clear conversation">
                        <i class="fa-solid fa-rotate-right"></i>
                    </button>
                    <button type="button" id="seAiCloseBtn" class="btn btn-sm text-white p-1" title="Close AI Guider">
                        <i class="fa-solid fa-xmark fs-6"></i>
                    </button>
                </div>
            </div>

            <div id="seAiMessages" class="se-ai-messages"></div>

            <div id="seAiStarterBar" class="se-ai-starters">
                ${STARTER_PROMPTS.map(p => `<button type="button" class="se-ai-chip" data-prompt="${p}">${p}</button>`).join('')}
            </div>

            <form id="seAiForm" class="se-ai-input-bar">
                <input type="text" id="seAiInput" class="form-control form-control-sm border-0 bg-transparent shadow-none" placeholder="Ask any question about SignEase or e-Sign..." autocomplete="off" maxlength="600">
                <button type="submit" id="seAiSendBtn" class="btn btn-primary btn-sm rounded-pill px-3 fw-semibold">
                    <i class="fa-solid fa-paper-plane"></i>
                </button>
            </form>
        </div>
    `;
    document.body.appendChild(root);

    const panel = document.getElementById('seAiPanel');
    const toggleBtn = document.getElementById('seAiToggleBtn');
    const closeBtn = document.getElementById('seAiCloseBtn');
    const resetBtn = document.getElementById('seAiResetBtn');
    const messagesEl = document.getElementById('seAiMessages');
    const form = document.getElementById('seAiForm');
    const input = document.getElementById('seAiInput');

    let isTyping = false;

    const addWelcomeMessage = () => {
        messagesEl.innerHTML = '';
        appendBotMessage({
            title: 'Hi! I am your SignEase AI Guider',
            answer:
                'Ask me any question about sending documents, editing DOCX/PDF files, OTP & Aadhaar verification, legal validity, roles, or navigating the platform!',
            actions: []
        });
    };

    const appendUserMessage = (text) => {
        const bubble = document.createElement('div');
        bubble.className = 'se-ai-msg se-ai-msg-user';
        bubble.innerHTML = `<div class="se-ai-bubble se-ai-bubble-user">${formatAnswerHtml(text)}</div>`;
        messagesEl.appendChild(bubble);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    };

    const appendBotMessage = ({ title, answer, actions = [], modeBadge = '' }) => {
        const bubble = document.createElement('div');
        bubble.className = 'se-ai-msg se-ai-msg-bot';

        const actionHtml = actions.length > 0
            ? `<div class="d-flex flex-wrap gap-1 mt-2 pt-2 border-top border-secondary-subtle">
                ${actions.map(act => {
                    if (act.scroll) {
                        return `<button type="button" class="btn btn-xs btn-outline-primary rounded-pill se-ai-action-btn" data-scroll="${act.scroll}">${act.label} →</button>`;
                    }
                    return `<button type="button" class="btn btn-xs btn-outline-primary rounded-pill se-ai-action-btn" data-route="${act.route}">${act.label} →</button>`;
                }).join('')}
               </div>`
            : '';

        bubble.innerHTML = `
            <div class="se-ai-bubble se-ai-bubble-bot">
                ${title ? `<div class="fw-bold text-primary mb-1" style="font-size:0.8rem;">${title}${modeBadge ? ` <span class="badge bg-primary-subtle text-primary ms-1" style="font-size:0.62rem;">${modeBadge}</span>` : ''}</div>` : ''}
                <div style="font-size:0.84rem; line-height:1.5;">${formatAnswerHtml(answer)}</div>
                ${actionHtml}
            </div>
        `;

        bubble.querySelectorAll('.se-ai-action-btn').forEach(btn => {
            btn.onclick = () => {
                const route = btn.dataset.route;
                const scrollId = btn.dataset.scroll;
                if (scrollId) {
                    if (window.location.hash !== '#/' && window.location.hash !== '') {
                        window.location.hash = '#/';
                        setTimeout(() => document.getElementById(scrollId)?.scrollIntoView({ behavior: 'smooth' }), 220);
                    } else {
                        document.getElementById(scrollId)?.scrollIntoView({ behavior: 'smooth' });
                    }
                    return;
                }
                if (route) {
                    window.location.hash = route;
                }
            };
        });

        messagesEl.appendChild(bubble);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    };

    const appendTypingIndicator = () => {
        const el = document.createElement('div');
        el.id = 'seAiTyping';
        el.className = 'se-ai-msg se-ai-msg-bot';
        el.innerHTML = `<div class="se-ai-bubble se-ai-bubble-bot text-muted small"><i class="fa-solid fa-circle-notch fa-spin me-2 text-primary"></i>Thinking...</div>`;
        messagesEl.appendChild(el);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    };

    const removeTypingIndicator = () => {
        document.getElementById('seAiTyping')?.remove();
    };

    const askQuestion = async (questionText) => {
        const q = (questionText || '').trim();
        if (!q || isTyping) return;
        isTyping = true;
        appendUserMessage(q);
        appendTypingIndicator();

        const currentRoute = typeof getRoute === 'function' ? getRoute() : window.location.hash;
        const user = typeof getUser === 'function' ? getUser() : null;

        try {
            const res = await api.askAiGuider(q, currentRoute || '/');
            removeTypingIndicator();

            const local = computeLocalResponse(q, user);
            if (res && res.mode === 'LLM' && res.answer) {
                appendBotMessage({
                    title: 'SignEase AI',
                    answer: res.answer,
                    actions: local.actions || [],
                    modeBadge: 'Live AI'
                });
            } else {
                appendBotMessage({
                    title: local.title,
                    answer: local.answer,
                    actions: local.actions,
                    modeBadge: 'Instant Guide'
                });
            }
        } catch (err) {
            removeTypingIndicator();
            const local = computeLocalResponse(q, user);
            appendBotMessage({
                title: local.title,
                answer: local.answer,
                actions: local.actions,
                modeBadge: 'Instant Guide'
            });
        } finally {
            isTyping = false;
        }
    };

    const openPanel = (prefillQuestion = '') => {
        panel.classList.remove('d-none');
        toggleBtn.classList.add('d-none');
        if (messagesEl.children.length === 0) {
            addWelcomeMessage();
        }
        if (prefillQuestion) {
            askQuestion(prefillQuestion);
        } else {
            setTimeout(() => input.focus(), 60);
        }
    };

    const closePanel = () => {
        panel.classList.add('d-none');
        toggleBtn.classList.remove('d-none');
    };

    toggleBtn.onclick = () => openPanel();
    closeBtn.onclick = closePanel;
    resetBtn.onclick = () => {
        addWelcomeMessage();
        if (typeof showToast === 'function') showToast('AI Guider conversation reset');
    };

    root.querySelectorAll('.se-ai-chip').forEach(chip => {
        chip.onclick = () => askQuestion(chip.dataset.prompt);
    });

    form.onsubmit = (e) => {
        e.preventDefault();
        const val = input.value.trim();
        if (!val) return;
        input.value = '';
        askQuestion(val);
    };

    addWelcomeMessage();

    // Expose global opener so landing sections / buttons can open AI Guider with a question
    window.openSignEaseAiGuider = (question = '') => openPanel(question);
}
