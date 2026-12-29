// Central API Client for SignEase Platform Backend
const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL)
    ? import.meta.env.VITE_API_BASE_URL
    : (isLocalhost && window.location.port === '5173' ? 'http://localhost:8080/api/v1' : '/api/v1');

export const api = {
    getToken() {
        return localStorage.getItem('esign_token');
    },

    setToken(token) {
        localStorage.setItem('esign_token', token);
    },

    clearToken() {
        localStorage.removeItem('esign_token');
        localStorage.removeItem('esign_user');
    },

    getUser() {
        const u = localStorage.getItem('esign_user');
        return u ? JSON.parse(u) : null;
    },

    setUser(user) {
        localStorage.setItem('esign_user', JSON.stringify(user));
    },

    async request(endpoint, options = {}) {
        const url = `${API_BASE_URL}${endpoint}`;
        const headers = options.headers || {};

        const token = this.getToken();
        if (token && !endpoint.startsWith('/auth/')) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        if (!(options.body instanceof FormData) && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }

        const config = {
            ...options,
            headers
        };

        const response = await fetch(url, config);

        if (response.status === 401 && !endpoint.startsWith('/auth/')) {
            this.clearToken();
            window.location.hash = '#/login';
            throw new Error('Session expired. Please log in again.');
        }

        if (response.headers.get('content-type')?.includes('application/pdf')) {
            return response.blob();
        }

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            const errorMsg = data.message || data.error || `Request failed with status ${response.status}`;
            throw new Error(errorMsg);
        }

        return data;
    },

    // Auth Endpoints
    login(email, password) {
        return this.request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
    },

    register(userData) {
        return this.request('/auth/register', {
            method: 'POST',
            body: JSON.stringify(userData)
        });
    },

    sendRegistrationOtp(email) {
        return this.request('/auth/send-registration-otp', {
            method: 'POST',
            body: JSON.stringify({ email })
        });
    },

    verifyRegistrationOtp(email, otpCode) {
        return this.request('/auth/verify-registration-otp', {
            method: 'POST',
            body: JSON.stringify({ email, otpCode })
        });
    },

    sendForgotPasswordOtp(email) {
        return this.request('/auth/forgot-password-otp', {
            method: 'POST',
            body: JSON.stringify({ email })
        });
    },

    resetPassword(email, otpCode, newPassword) {
        return this.request('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ email, otpCode, newPassword })
        });
    },

    getMe() {
        return this.request('/auth/me');
    },

    // Dashboard
    getDashboardStats() {
        return this.request('/dashboard/stats');
    },

    // Documents
    getDocuments(status = 'ALL') {
        const query = status && status !== 'ALL' ? `?status=${status}` : '';
        return this.request(`/documents${query}`);
    },

    getDocument(id) {
        return this.request(`/documents/${id}`);
    },

    uploadDocument(formData) {
        return this.request('/documents', {
            method: 'POST',
            body: formData
        });
    },

    cancelDocument(id) {
        return this.request(`/documents/${id}/cancel`, {
            method: 'POST'
        });
    },

    downloadDocumentUrl(id, sealed = true) {
        const token = this.getToken();
        const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
        return `${API_BASE_URL}/documents/${id}/download?sealed=${sealed}${tokenParam}`;
    },

    async downloadDocument(id, sealed = true, fallbackFilename = 'document.pdf') {
        const token = this.getToken();
        const url = `${API_BASE_URL}/documents/${id}/download?sealed=${sealed}`;
        const headers = {};
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await fetch(url, { headers });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.message || err.error || `Download failed: HTTP ${res.status}`);
        }

        let filename = fallbackFilename;
        const disposition = res.headers.get('Content-Disposition');
        if (disposition) {
            const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
            const matches = filenameRegex.exec(disposition);
            if (matches != null && matches[1]) {
                filename = matches[1].replace(/['"]/g, '').trim();
            }
        }

        const blob = await res.blob();
        const pdfBlob = new Blob([blob], { type: 'application/pdf' });
        const blobUrl = window.URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    },

    // Signing
    createSigningRequest(data) {
        return this.request('/signing/requests', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    resendSigningInvite(inviteId) {
        return this.request(`/signing/invites/${inviteId}/resend`, {
            method: 'POST'
        });
    },

    resendWhatsAppInvite(inviteId) {
        return this.request(`/signing/invites/${inviteId}/whatsapp-invite`, {
            method: 'POST'
        });
    },

    getSigningContext(token) {
        return this.request(`/signing/context/${token}`);
    },

    requestOtp(token) {
        return this.request(`/signing/otp/${token}`, {
            method: 'POST'
        });
    },

    requestWhatsAppOtp(token) {
        return this.request(`/signing/whatsapp-otp/${token}`, {
            method: 'POST'
        });
    },

    verifyOtp(token, otpCode) {
        return this.request(`/signing/verify-otp/${token}`, {
            method: 'POST',
            body: JSON.stringify({ otpCode })
        });
    },

    requestAadhaarOtp(token, aadhaarNumber) {
        return this.request(`/signing/aadhaar-otp/${token}`, {
            method: 'POST',
            body: JSON.stringify({ aadhaarNumber })
        });
    },

    verifyAadhaarOtp(token, aadhaarNumber, otpCode) {
        return this.request(`/signing/verify-aadhaar-otp/${token}`, {
            method: 'POST',
            body: JSON.stringify({ aadhaarNumber, otpCode })
        });
    },

    submitSignature(token, data) {
        return this.request(`/signing/submit/${token}`, {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    declineSignature(token, reason) {
        return this.request(`/signing/decline/${token}`, {
            method: 'POST',
            body: JSON.stringify({ reason })
        });
    },

    getSigningPreviewUrl(token) {
        return `${API_BASE_URL}/signing/preview/${token}`;
    },

    // Verification
    verifyHash(hash) {
        return this.request(`/verify/${encodeURIComponent(hash)}`);
    },

    verifyFile(file) {
        const formData = new FormData();
        formData.append('file', file);
        return this.request('/verify/upload', {
            method: 'POST',
            body: formData
        });
    },

    // Admin
    getAdminUsers() {
        return this.request('/admin/users');
    },

    toggleUserStatus(id) {
        return this.request(`/admin/users/${id}/toggle-status`, {
            method: 'POST'
        });
    },

    updateUserRole(id, role) {
        return this.request(`/admin/users/${id}/role`, {
            method: 'POST',
            body: JSON.stringify({ role })
        });
    },

    getAdminAuditLogs(page = 0, size = 30) {
        return this.request(`/admin/audit-logs?page=${page}&size=${size}`);
    },

    getAdminDocuments(page = 0, size = 20) {
        return this.request(`/admin/documents?page=${page}&size=${size}`);
    },

    getAdminReports() {
        return this.request('/admin/reports');
    },

    // Embedded Document Editor & Versioning
    openDocumentInEditor(id) {
        return this.request(`/editor/documents/${id}`);
    },

    createDocumentFromEditor(formData) {
        return this.request('/editor/documents', {
            method: 'POST',
            body: formData
        });
    },

    saveEditorVersion(id, formData) {
        return this.request(`/editor/documents/${id}/versions`, {
            method: 'POST',
            body: formData
        });
    },

    submitEditorForSigning(id) {
        return this.request(`/editor/documents/${id}/submit-for-signing`, {
            method: 'POST'
        });
    },

    cloneDocumentFromEditor(id) {
        return this.request(`/editor/documents/${id}/clone`, {
            method: 'POST'
        });
    },

    async fetchEditorPdfBytes(id) {
        const token = this.getToken();
        const res = await fetch(`${API_BASE_URL}/editor/documents/${id}/file`, {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (!res.ok) {
            throw new Error(`Unable to load PDF bytes (HTTP ${res.status})`);
        }
        return await res.arrayBuffer();
    },

    async downloadEditorVersion(docId, versionId, filename = 'document_version.pdf') {
        const token = this.getToken();
        const res = await fetch(`${API_BASE_URL}/editor/documents/${docId}/versions/${versionId}/download`, {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (!res.ok) {
            throw new Error(`Version download failed (HTTP ${res.status})`);
        }
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    },

    // Public Contact & AI Guider Endpoints
    submitContactForm(data) {
        return this.request('/public/contact', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    askAiGuider(question, currentRoute = '/') {
        return this.request('/public/ai-guide', {
            method: 'POST',
            body: JSON.stringify({ question, currentRoute })
        });
    },

    // Organisation Prepaid INR Wallet Endpoints (FRD v1.0)
    getWalletOverview(orgId = null) {
        const qs = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
        return this.request(`/wallet/overview${qs}`);
    },

    razorpayRecharge(payload) {
        return this.request('/wallet/recharge', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    submitManualWalletRequest(payload) {
        return this.request('/wallet/manual-requests', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    decideManualWalletRequest(id, payload) {
        return this.request(`/wallet/manual-requests/${id}/decide`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    simulateWalletSign(payload) {
        return this.request('/wallet/simulate-sign', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    resolveWalletHold(id, payload) {
        return this.request(`/wallet/holds/${id}/resolve`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    saveWalletPricing(payload) {
        return this.request('/wallet/pricing', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    postWalletCorrection(payload) {
        return this.request('/wallet/corrections', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    updateWalletThreshold(payload) {
        return this.request('/wallet/threshold', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    runWalletExpirySweep(orgId = null) {
        return this.request('/wallet/expiry-sweep', {
            method: 'POST',
            body: JSON.stringify({ orgId })
        });
    },

    resetWalletDemo(orgId = null) {
        return this.request('/wallet/reset-demo', {
            method: 'POST',
            body: JSON.stringify({ orgId })
        });
    },

    createRazorpayOrder(payload) {
        return this.request('/wallet/razorpay/create-order', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    },

    verifyRazorpayPayment(payload) {
        return this.request('/wallet/razorpay/verify', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
    }
};

