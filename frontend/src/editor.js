import { api } from './api.js';
import { t } from './i18n.js';
import mammoth from 'mammoth';
import {
    Document as DocxDocument,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table as DocxTable,
    TableRow as DocxTableRow,
    TableCell as DocxTableCell,
    WidthType,
    AlignmentType,
    BorderStyle,
    Header as DocxHeader,
    Footer as DocxFooter
} from 'docx';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Pre-populated rich legal templates ready for in-browser editing
const TEMPLATE_LIBRARY = {
    msa: {
        title: 'Master Service Agreement (MSA)',
        header: 'CONFIDENTIAL COMMERCIAL AGREEMENT • MASTER SERVICE AGREEMENT',
        footer: 'SignEase Enterprise Legal Suite • Governed by Indian Contract Act, 1872',
        html: `
            <h1>MASTER SERVICE AGREEMENT</h1>
            <p><strong>Effective Date:</strong> ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
            <p>This Master Service Agreement ("<strong>Agreement</strong>") is entered into by and between <strong>Service Provider</strong> ("Provider") and <strong>Enterprise Client</strong> ("Client"), collectively referred to as the "Parties".</p>
            <h2>1. Scope of Services</h2>
            <p>Provider agrees to perform professional consulting, software engineering, and implementation services ("Services") as detailed in mutually executed Statements of Work (SOW). Each SOW shall incorporate the terms of this Agreement by reference.</p>
            <h2>2. Commercial Schedule &amp; Milestones</h2>
            <table>
                <thead>
                    <tr><th>Deliverable Phase</th><th>Timeline</th><th>Fee (INR / USD)</th></tr>
                </thead>
                <tbody>
                    <tr><td>Phase 1: Architecture &amp; Discovery</td><td>Weeks 1 - 2</td><td>25% Upon Kickoff</td></tr>
                    <tr><td>Phase 2: Core Platform Implementation</td><td>Weeks 3 - 6</td><td>50% Upon UAT Sign-off</td></tr>
                    <tr><td>Phase 3: Production Deployment &amp; Handover</td><td>Weeks 7 - 8</td><td>25% Upon Go-Live</td></tr>
                </tbody>
            </table>
            <h2>3. Confidentiality &amp; Intellectual Property</h2>
            <p>All deliverables conceived and reduced to practice exclusively for Client under a paid SOW shall vest in Client upon receipt of full payment, excluding Provider's pre-existing background tools and frameworks.</p>
            <h2>4. Electronic Execution</h2>
            <p>Pursuant to Section 10A of the Information Technology Act, 2000, this Agreement may be executed electronically and shall carry full legal force and effect.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[AUTHORIZED SIGNATORY BLOCK]</strong><br>
                Provider Authorized Signatory: _______________________ &nbsp;&nbsp; Date: ______________<br><br>
                Client Authorized Signatory: &nbsp;&nbsp;&nbsp;_______________________ &nbsp;&nbsp; Date: ______________
            </div>
        `
    },
    nda: {
        title: 'Mutual Non-Disclosure Agreement (NDA)',
        header: 'MUTUAL NON-DISCLOSURE & CONFIDENTIALITY AGREEMENT',
        footer: 'SignEase Legal Vault • Protected under IT Act 2000',
        html: `
            <h1>MUTUAL NON-DISCLOSURE AGREEMENT</h1>
            <p><strong>Date of Execution:</strong> ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
            <p>This Mutual Non-Disclosure Agreement ("<strong>NDA</strong>") is entered into between <strong>Disclosing Party</strong> and <strong>Receiving Party</strong> in connection with evaluating a potential commercial partnership.</p>
            <h2>1. Definition of Confidential Information</h2>
            <p>"Confidential Information" means all non-public technical, financial, product roadmap, source code, customer lists, pricing structures, and strategic business data disclosed orally, electronically, or in writing.</p>
            <h2>2. Non-Disclosure Obligations</h2>
            <ul>
                <li>Maintain strict confidentiality using at least the same degree of care used to protect its own proprietary data.</li>
                <li>Restrict internal access solely to employees and advisors with a strict need-to-know who are bound by written confidentiality duties.</li>
                <li>Never reverse-engineer, copy, or commercially exploit Confidential Information outside the permitted evaluation purpose.</li>
            </ul>
            <h2>3. Term &amp; Return of Materials</h2>
            <p>Confidentiality obligations shall survive for a period of <strong>three (3) years</strong> from the date of disclosure. Upon written request, all copies shall be promptly returned or certified destroyed.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[SIGNATORY EXECUTION BLOCK]</strong><br>
                Party A Signature: _______________________ &nbsp;&nbsp; Party B Signature: _______________________
            </div>
        `
    },
    offer_letter: {
        title: 'Employment Offer Letter & Agreement',
        header: 'PRIVATE & CONFIDENTIAL • HUMAN RESOURCES',
        footer: 'SignEase HR Onboarding Suite',
        html: `
            <h1>EMPLOYMENT OFFER LETTER</h1>
            <p><strong>Date:</strong> ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
            <p>Dear <strong>[Candidate Full Name]</strong>,</p>
            <p>We are delighted to extend this formal offer of employment for the position of <strong>[Designation / Role]</strong> with our organization, effective <strong>[Joining Date]</strong>.</p>
            <h2>1. Compensation Summary</h2>
            <table>
                <thead>
                    <tr><th>Compensation Component</th><th>Annual Amount</th><th>Pay Frequency</th></tr>
                </thead>
                <tbody>
                    <tr><td>Base Fixed Salary</td><td>INR [Amount]</td><td>Monthly</td></tr>
                    <tr><td>Performance Variable Bonus</td><td>INR [Amount]</td><td>Annual</td></tr>
                    <tr><td>Health &amp; Statutory Benefits</td><td>As per Policy</td><td>Continuous</td></tr>
                </tbody>
            </table>
            <h2>2. Probation &amp; Confidentiality</h2>
            <p>Your initial probation period shall be six (6) months. During and after employment, you agree to safeguard company intellectual property and adhere to the Employee Code of Conduct.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[CANDIDATE ACCEPTANCE]</strong><br>
                Employer Signatory: _______________________ &nbsp;&nbsp; Candidate Acceptance: _______________________
            </div>
        `
    },
    vendor_agreement: {
        title: 'Vendor Procurement Agreement (Q4)',
        header: 'PROCUREMENT & SUPPLY CHAIN CONTRACT',
        footer: 'SignEase Commercial Operations',
        html: `
            <h1>VENDOR PROCUREMENT AGREEMENT</h1>
            <p>This Vendor Procurement Agreement governs the supply of hardware, software, or commercial services by <strong>Approved Vendor</strong> to <strong>Enterprise Purchaser</strong>.</p>
            <h2>1. Service Level Agreement (SLA) &amp; Delivery</h2>
            <ul>
                <li>Vendor warrants 99.9% service uptime / timely milestone fulfillment as specified in Purchase Orders.</li>
                <li>Invoices shall be settled within <strong>Net 30 days</strong> of verified acceptance and GST-compliant billing.</li>
                <li>Defective deliverables shall be remediated within 7 business days at Vendor's sole cost.</li>
            </ul>
            <h2>2. Compliance &amp; Indemnity</h2>
            <p>Vendor represents compliance with all applicable labor, tax, and cybersecurity laws, and indemnifies Purchaser against third-party IP infringement claims.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[PROCUREMENT APPROVAL]</strong><br>
                Purchaser Signatory: _______________________ &nbsp;&nbsp; Vendor Signatory: _______________________
            </div>
        `
    },
    commercial_lease: {
        title: 'Commercial Office Space Lease',
        header: 'COMMERCIAL REAL ESTATE LEASE DEED',
        footer: 'SignEase Property Contracts',
        html: `
            <h1>COMMERCIAL LEASE AGREEMENT</h1>
            <p>This Commercial Lease Agreement is made between <strong>Lessor (Landlord)</strong> and <strong>Lessee (Tenant)</strong> for the commercial premises situated at <strong>[Office Address / Suite No.]</strong>.</p>
            <h2>1. Lease Term &amp; Rental Covenants</h2>
            <table>
                <thead>
                    <tr><th>Lease Parameter</th><th>Agreed Term</th></tr>
                </thead>
                <tbody>
                    <tr><td>Monthly Base Rent</td><td>INR [Amount] payable by the 5th of each month</td></tr>
                    <tr><td>Security Deposit</td><td>[Months] months refundable deposit</td></tr>
                    <tr><td>Lock-in &amp; Tenure</td><td>36 Months (12 Months Lock-in)</td></tr>
                </tbody>
            </table>
            <h2>2. Maintenance &amp; Permitted Use</h2>
            <p>The premises shall be used strictly for lawful corporate office operations. Structural repairs remain Lessor's duty; interior upkeep remains Lessee's responsibility.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[EXECUTION]</strong><br>
                Lessor Signature: _______________________ &nbsp;&nbsp; Lessee Signature: _______________________
            </div>
        `
    },
    founder_ip: {
        title: 'Founder IP & Inventions Assignment',
        header: 'CORPORATE GOVERNANCE • INTELLECTUAL PROPERTY ASSIGNMENT',
        footer: 'SignEase Startup Governance Kit',
        html: `
            <h1>FOUNDER INTELLECTUAL PROPERTY ASSIGNMENT</h1>
            <p>This Assignment Agreement confirms the irrevocable transfer of all pre-incorporation source code, trademarks, patents, architectural designs, and proprietary workflows created by <strong>Assignor (Founder)</strong> to <strong>Company Entity</strong>.</p>
            <h2>1. Absolute Assignment</h2>
            <p>Assignor hereby irrevocably assigns, transfers, and conveys all worldwide right, title, and interest in and to all Assigned Intellectual Property, including moral rights waiver to the fullest extent permitted by law.</p>
            <h2>2. Further Assurances</h2>
            <p>Assignor agrees to execute any patent/trademark filings or statutory instruments reasonably requested by the Company to perfect title.</p>
            <div class="editor-sig-block" style="margin-top:24px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;">
                <strong>[FOUNDER &amp; COMPANY WITNESS]</strong><br>
                Founder Signature: _______________________ &nbsp;&nbsp; Authorized Director: _______________________
            </div>
        `
    },
    blank: {
        title: 'Untitled Legal Document',
        header: 'ENTERPRISE DOCUMENT DRAFT',
        footer: 'Created with SignEase Embedded Document Editor',
        html: `
            <h1>UNTITLED AGREEMENT</h1>
            <p>Start typing your agreement text here, or import an existing <strong>.docx</strong> or <strong>.pdf</strong> file from your computer using the toolbar above.</p>
            <p>You can format headings, insert tables, add headers &amp; footers, save versioned drafts, and submit directly for electronic signature.</p>
        `
    }
};

// Sanitize text for pdf-lib WinAnsi encoding so special Unicode never crashes PDF export
function sanitizeWinAnsi(text) {
    if (!text) return '';
    return String(text)
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/\u2022/g, '*')
        .replace(/\u00A0/g, ' ')
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function hexToRgbValues(hex) {
    const clean = (hex || '#0f172a').replace('#', '');
    if (clean.length !== 6) return { r: 0.06, g: 0.09, b: 0.16 };
    return {
        r: parseInt(clean.substring(0, 2), 16) / 255,
        g: parseInt(clean.substring(2, 4), 16) / 255,
        b: parseInt(clean.substring(4, 6), 16) / 255
    };
}

// Word-wrap helper using pdf-lib font measurement
function wrapTextForPdf(text, font, fontSize, maxWidth) {
    const words = sanitizeWinAnsi(text).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [''];
    const lines = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
        }
    }
    if (current) lines.push(current);
    return lines;
}

// Convert Rich HTML content (from DOCX / Template Editor) into a crisp A4 multi-page PDF using pdf-lib
async function buildPdfFromRichHtml(htmlContent, title, headerText, footerText) {
    const pdfDoc = await PDFDocument.create();
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

    const PAGE_W = 595.28; // A4 width in pt
    const PAGE_H = 841.89; // A4 height in pt
    const MARGIN = 52;
    const CONTENT_W = PAGE_W - MARGIN * 2;
    const BOTTOM_LIMIT = 58;

    let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    let y = PAGE_H - 56;
    let pageNum = 1;

    const drawHeaderFooter = (p, num) => {
        if (headerText && headerText.trim()) {
            p.drawText(sanitizeWinAnsi(headerText).slice(0, 90), {
                x: MARGIN,
                y: PAGE_H - 28,
                size: 8,
                font: fontRegular,
                color: rgb(0.45, 0.5, 0.58)
            });
        }
        const fLabel = sanitizeWinAnsi(footerText || title || 'SignEase Document').slice(0, 75);
        p.drawText(`${fLabel}   |   Page ${num}`, {
            x: MARGIN,
            y: 28,
            size: 8,
            font: fontRegular,
            color: rgb(0.55, 0.6, 0.68)
        });
    };
    drawHeaderFooter(page, pageNum);

    const ensureSpace = (needed) => {
        if (y - needed < BOTTOM_LIMIT) {
            page = pdfDoc.addPage([PAGE_W, PAGE_H]);
            pageNum++;
            drawHeaderFooter(page, pageNum);
            y = PAGE_H - 56;
        }
    };

    const temp = document.createElement('div');
    temp.innerHTML = htmlContent || '<p></p>';

    const drawParagraphLines = (text, font, size, colorRgb, lineHeight, indent = 0) => {
        const paragraphs = String(text || '').split(/\r?\n/);
        for (const para of paragraphs) {
            const trimmed = para.trim();
            if (!trimmed) {
                y -= lineHeight * 0.6;
                continue;
            }
            const lines = wrapTextForPdf(trimmed, font, size, CONTENT_W - indent);
            for (const line of lines) {
                ensureSpace(lineHeight + 4);
                page.drawText(line, { x: MARGIN + indent, y, size, font, color: colorRgb });
                y -= lineHeight;
            }
        }
    };

    const processNode = async (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            const txt = node.textContent.trim();
            if (txt) {
                drawParagraphLines(txt, fontRegular, 10.5, rgb(0.12, 0.16, 0.23), 15);
                y -= 4;
            }
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const tag = node.tagName.toUpperCase();
        if (node.classList && node.classList.contains('editor-page-break')) {
            page = pdfDoc.addPage([PAGE_W, PAGE_H]);
            pageNum++;
            drawHeaderFooter(page, pageNum);
            y = PAGE_H - 56;
            return;
        }

        if (tag === 'H1') {
            y -= 4;
            drawParagraphLines(node.innerText, fontBold, 17, rgb(0.06, 0.09, 0.16), 22);
            ensureSpace(10);
            page.drawLine({
                start: { x: MARGIN, y: y + 4 },
                end: { x: PAGE_W - MARGIN, y: y + 4 },
                thickness: 0.8,
                color: rgb(0.8, 0.84, 0.9)
            });
            y -= 8;
        } else if (tag === 'H2') {
            y -= 6;
            drawParagraphLines(node.innerText, fontBold, 13, rgb(0.11, 0.3, 0.72), 18);
            y -= 4;
        } else if (tag === 'H3') {
            y -= 4;
            drawParagraphLines(node.innerText, fontBold, 11.5, rgb(0.12, 0.16, 0.23), 16);
            y -= 3;
        } else if (tag === 'UL' || tag === 'OL') {
            const items = Array.from(node.querySelectorAll(':scope > li'));
            items.forEach((li, idx) => {
                const prefix = tag === 'OL' ? `${idx + 1}. ` : '* ';
                drawParagraphLines(prefix + li.innerText, fontRegular, 10.5, rgb(0.12, 0.16, 0.23), 15, 14);
                y -= 2;
            });
            y -= 4;
        } else if (tag === 'TABLE') {
            const rows = Array.from(node.querySelectorAll('tr'));
            y -= 4;
            for (let rIdx = 0; rIdx < rows.length; rIdx++) {
                const cells = Array.from(rows[rIdx].querySelectorAll('th, td'));
                if (cells.length === 0) continue;
                const colW = CONTENT_W / cells.length;
                const isHeader = rows[rIdx].querySelector('th') !== null;
                const rowH = 22;
                ensureSpace(rowH + 4);

                if (isHeader) {
                    page.drawRectangle({
                        x: MARGIN,
                        y: y - rowH + 6,
                        width: CONTENT_W,
                        height: rowH,
                        color: rgb(0.94, 0.96, 0.99)
                    });
                }

                cells.forEach((cell, cIdx) => {
                    const cx = MARGIN + cIdx * colW;
                    page.drawRectangle({
                        x: cx,
                        y: y - rowH + 6,
                        width: colW,
                        height: rowH,
                        borderWidth: 0.6,
                        borderColor: rgb(0.8, 0.84, 0.88)
                    });
                    const cellTxt = sanitizeWinAnsi(cell.innerText.replace(/\s+/g, ' ').trim());
                    const maxChars = Math.max(8, Math.floor((colW - 10) / 5.2));
                    const clipped = cellTxt.length > maxChars ? cellTxt.slice(0, maxChars - 2) + '..' : cellTxt;
                    page.drawText(clipped, {
                        x: cx + 6,
                        y: y - 10,
                        size: 9,
                        font: isHeader ? fontBold : fontRegular,
                        color: rgb(0.12, 0.16, 0.23)
                    });
                });
                y -= rowH;
            }
            y -= 8;
        } else if (tag === 'IMG') {
            const src = node.getAttribute('src') || '';
            if (src.startsWith('data:image/')) {
                try {
                    const bytes = Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0));
                    const embedded = src.includes('image/png')
                        ? await pdfDoc.embedPng(bytes)
                        : await pdfDoc.embedJpg(bytes);
                    const scale = Math.min(1, 240 / embedded.width, 160 / embedded.height);
                    const w = embedded.width * scale;
                    const h = embedded.height * scale;
                    ensureSpace(h + 12);
                    page.drawImage(embedded, { x: MARGIN, y: y - h, width: w, height: h });
                    y -= (h + 10);
                } catch (_) {}
            }
        } else if (tag === 'BLOCKQUOTE') {
            drawParagraphLines(node.innerText, fontItalic, 10.5, rgb(0.3, 0.35, 0.45), 15, 16);
            y -= 4;
        } else if (tag === 'DIV' && node.classList.contains('editor-sig-block')) {
            ensureSpace(70);
            page.drawRectangle({
                x: MARGIN,
                y: y - 58,
                width: CONTENT_W,
                height: 64,
                color: rgb(0.97, 0.98, 1),
                borderWidth: 0.8,
                borderColor: rgb(0.65, 0.72, 0.82)
            });
            y -= 8;
            drawParagraphLines(node.innerText, fontRegular, 9.5, rgb(0.15, 0.2, 0.3), 14, 10);
            y -= 14;
        } else if (['P', 'DIV', 'SECTION', 'ARTICLE'].includes(tag)) {
            const imgs = node.querySelectorAll(':scope > img');
            if (imgs.length > 0 && node.innerText.trim() === '') {
                for (const img of imgs) await processNode(img);
            } else {
                const isAllBold = node.querySelector('strong, b') && node.innerText.trim() === node.querySelector('strong, b').innerText.trim();
                drawParagraphLines(node.innerText, isAllBold ? fontBold : fontRegular, 10.5, rgb(0.12, 0.16, 0.23), 15);
                y -= 5;
            }
        } else {
            for (const child of Array.from(node.childNodes)) {
                await processNode(child);
            }
        }
    };

    for (const child of Array.from(temp.childNodes)) {
        await processNode(child);
    }

    return await pdfDoc.save();
}

// Convert Rich HTML content into a genuine .docx Word file using the `docx` library
async function buildDocxFromRichHtml(htmlContent, title, headerText, footerText) {
    const temp = document.createElement('div');
    temp.innerHTML = htmlContent || '<p></p>';
    const children = [];

    const extractInlineRuns = (el, inherited = {}) => {
        const runs = [];
        for (const child of Array.from(el.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) {
                const txt = child.textContent;
                if (txt) {
                    runs.push(new TextRun({
                        text: txt,
                        bold: !!inherited.bold,
                        italics: !!inherited.italics,
                        underline: inherited.underline ? {} : undefined,
                        strike: !!inherited.strike
                    }));
                }
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                const tName = child.tagName.toUpperCase();
                if (tName === 'BR') {
                    runs.push(new TextRun({ text: '', break: 1 }));
                } else {
                    const nextStyle = {
                        bold: inherited.bold || tName === 'STRONG' || tName === 'B',
                        italics: inherited.italics || tName === 'EM' || tName === 'I',
                        underline: inherited.underline || tName === 'U',
                        strike: inherited.strike || tName === 'S' || tName === 'STRIKE'
                    };
                    runs.push(...extractInlineRuns(child, nextStyle));
                }
            }
        }
        return runs;
    };

    for (const node of Array.from(temp.children)) {
        const tag = node.tagName.toUpperCase();
        if (tag === 'H1') {
            children.push(new Paragraph({
                heading: HeadingLevel.HEADING_1,
                children: extractInlineRuns(node, { bold: true }),
                spacing: { before: 200, after: 120 }
            }));
        } else if (tag === 'H2') {
            children.push(new Paragraph({
                heading: HeadingLevel.HEADING_2,
                children: extractInlineRuns(node, { bold: true }),
                spacing: { before: 180, after: 80 }
            }));
        } else if (tag === 'H3') {
            children.push(new Paragraph({
                heading: HeadingLevel.HEADING_3,
                children: extractInlineRuns(node, { bold: true }),
                spacing: { before: 140, after: 60 }
            }));
        } else if (tag === 'UL' || tag === 'OL') {
            Array.from(node.querySelectorAll('li')).forEach((li, idx) => {
                const runs = extractInlineRuns(li);
                if (tag === 'OL') runs.unshift(new TextRun({ text: `${idx + 1}. `, bold: true }));
                children.push(new Paragraph({
                    bullet: tag === 'UL' ? { level: 0 } : undefined,
                    children: runs,
                    spacing: { after: 60 }
                }));
            });
        } else if (tag === 'TABLE') {
            const rows = Array.from(node.querySelectorAll('tr')).map(tr => {
                const cells = Array.from(tr.querySelectorAll('th, td')).map(td => {
                    const isTh = td.tagName.toUpperCase() === 'TH';
                    return new DocxTableCell({
                        children: [new Paragraph({ children: extractInlineRuns(td, { bold: isTh }) })],
                        shading: isTh ? { fill: 'F1F5F9' } : undefined
                    });
                });
                return new DocxTableRow({ children: cells });
            });
            if (rows.length > 0) {
                children.push(new DocxTable({
                    rows,
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    borders: {
                        top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                        bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                        left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                        right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                        insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
                        insideVertical: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' }
                    }
                }));
            }
        } else {
            const runs = extractInlineRuns(node);
            if (runs.length > 0) {
                const alignMap = {
                    center: AlignmentType.CENTER,
                    right: AlignmentType.RIGHT,
                    justify: AlignmentType.JUSTIFIED
                };
                children.push(new Paragraph({
                    alignment: alignMap[node.style?.textAlign] || AlignmentType.LEFT,
                    children: runs,
                    spacing: { after: 120 }
                }));
            }
        }
    }

    if (children.length === 0) {
        children.push(new Paragraph({ children: [new TextRun(title || 'Document')] }));
    }

    const doc = new DocxDocument({
        sections: [{
            headers: headerText ? {
                default: new DocxHeader({
                    children: [new Paragraph({ children: [new TextRun({ text: headerText, size: 16, color: '64748B' })] })]
                })
            } : undefined,
            footers: footerText ? {
                default: new DocxFooter({
                    children: [new Paragraph({ children: [new TextRun({ text: footerText, size: 16, color: '64748B' })] })]
                })
            } : undefined,
            children
        }]
    });

    return await Packer.toBlob(doc);
}

// Embedded Document Editor Page
export async function renderDocumentEditor(container, docId, showToast) {
    const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
    const params = new URLSearchParams(hashQuery);
    const templateKey = params.get('template') || '';
    const requestedTitle = params.get('title') || '';

    container.innerHTML = `<div class="p-5 text-center"><i class="fa-solid fa-spinner fa-spin fs-2 text-primary"></i><div class="mt-2 text-muted">Initializing Embedded Document Studio...</div></div>`;

    const editorState = {
        docId: docId || null,
        title: requestedTitle || 'Untitled Legal Document',
        headerText: 'CONFIDENTIAL DOCUMENT',
        footerText: 'SignEase Enterprise Platform • Electronic Execution Ready',
        mode: 'RICH_TEXT', // 'RICH_TEXT' (DOCX/Template) or 'PDF' (Visual PDF Canvas Editor)
        status: 'DRAFT',
        editable: true,
        frozen: false,
        versions: [],
        richHtml: TEMPLATE_LIBRARY.blank.html,
        // PDF Mode state
        pdfBytes: null, // Uint8Array
        pdfPagesMeta: [], // { pageIndex, rotation, deleted, blankAdded }
        pdfOverlays: [], // { id, pageNum (1-based rendered slot), type: 'TEXT'|'WHITEOUT'|'HIGHLIGHT'|'IMAGE', xPct, yPct, wPct, hPct, text, fontSize, color, bold, imgDataUrl }
        pdfTool: 'SELECT', // 'SELECT' | 'TEXT' | 'WHITEOUT' | 'HIGHLIGHT' | 'IMAGE'
        pdfScale: 1.25,
        dirty: false,
        selectedOverlayId: null
    };

    try {
        if (docId) {
            const data = await api.openDocumentInEditor(docId);
            editorState.docId = data.id;
            editorState.title = data.title || 'Untitled Document';
            editorState.status = data.status || 'DRAFT';
            editorState.editable = Boolean(data.editable);
            editorState.frozen = Boolean(data.frozen);
            editorState.versions = Array.isArray(data.versions) ? data.versions : [];
            editorState.headerText = data.headerText || editorState.headerText;
            editorState.footerText = data.footerText || editorState.footerText;

            const latest = editorState.versions[0];
            if (data.sourceFormat === 'RICH_TEXT' || data.sourceFormat === 'DOCX') {
                if (latest && latest.editorContent && latest.editorContent.trim().startsWith('<')) {
                    editorState.mode = 'RICH_TEXT';
                    editorState.richHtml = latest.editorContent;
                } else {
                    editorState.mode = 'PDF';
                }
            } else {
                // PDF file -> Load binary for visual PDF canvas editing!
                editorState.mode = 'PDF';
                const buf = await api.fetchEditorPdfBytes(docId);
                editorState.pdfBytes = new Uint8Array(buf);
                // Also inspect if overlays metadata was saved
                if (latest && latest.editorContent) {
                    try {
                        const parsed = JSON.parse(latest.editorContent);
                        if (parsed && parsed.kind === 'PDF_TEXT_FALLBACK' && parsed.text) {
                            editorState.extractedPdfText = parsed.text;
                        }
                    } catch (_) {
                        editorState.extractedPdfText = latest.editorContent;
                    }
                }
            }
        } else if (templateKey && TEMPLATE_LIBRARY[templateKey]) {
            const tmpl = TEMPLATE_LIBRARY[templateKey];
            editorState.title = requestedTitle || tmpl.title;
            editorState.headerText = tmpl.header;
            editorState.footerText = tmpl.footer;
            editorState.richHtml = tmpl.html;
            editorState.mode = 'RICH_TEXT';
            editorState.dirty = true;
        }
    } catch (err) {
        container.innerHTML = `
            <div class="container py-5 text-center" style="max-width: 560px;">
                <div class="card p-5 border-0 shadow-sm bg-card rounded-4">
                    <i class="fa-solid fa-triangle-exclamation text-danger fs-1 mb-3"></i>
                    <h4 class="fw-bold mb-2">Unable to Edit Document</h4>
                    <p class="text-muted small mb-4">${err.message}</p>
                    <div class="d-flex justify-content-center gap-2">
                        <a href="#/editor" class="btn btn-pill btn-pill-primary px-4"><i class="fa-solid fa-plus me-1"></i> Create New Document</a>
                        <a href="#/documents" class="btn btn-pill btn-pill-outline px-4">Back to Documents</a>
                    </div>
                </div>
            </div>
        `;
        return;
    }

    const renderShell = () => {
        container.innerHTML = `
            <div class="doc-editor-workspace">
                <!-- Studio Top Bar -->
                <div class="editor-top-bar border-bottom bg-card px-3 px-lg-4 py-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div class="d-flex align-items-center gap-2 flex-grow-1" style="min-width: 240px;">
                        <a href="${editorState.docId ? `#/documents/${editorState.docId}` : '#/templates'}" class="btn btn-sm btn-pill btn-pill-outline px-2" title="Back">
                            <i class="fa-solid fa-arrow-left"></i>
                        </a>
                        <div class="d-flex align-items-center gap-2 flex-grow-1" style="max-width: 420px;">
                            <input type="text" id="editorTitleInput" class="form-control form-control-sm fw-bold border-0 bg-subtle px-2" value="${editorState.title.replace(/"/g, '&quot;')}" ${!editorState.editable ? 'readonly' : ''} placeholder="Document Title">
                        </div>
                        <span class="badge ${editorState.editable ? 'bg-warning-subtle text-warning' : 'bg-info-subtle text-info'} rounded-pill small">
                            ${editorState.editable ? 'DRAFT • EDITABLE' : `${editorState.status} • FROZEN`}
                        </span>
                        <span class="badge bg-primary-subtle text-primary rounded-pill small" id="editorModeBadge">
                            ${editorState.mode === 'PDF' ? 'PDF Editor' : 'DOCX / Document Studio'}
                        </span>
                    </div>

                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        ${editorState.editable ? `
                            <label class="btn btn-sm btn-pill btn-pill-outline mb-0" title="Import Word (.docx) or PDF (.pdf) directly into editor">
                                <i class="fa-solid fa-file-import text-primary me-1"></i> Import DOCX / PDF
                                <input type="file" id="editorImportInput" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" class="d-none">
                            </label>
                        ` : ''}

                        <div class="dropdown">
                            <button class="btn btn-sm btn-pill btn-pill-outline dropdown-toggle" type="button" data-bs-toggle="dropdown">
                                <i class="fa-solid fa-download me-1"></i> Export
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow border-0" style="border-radius: 12px;">
                                <li><button class="dropdown-item py-2 small" id="exportPdfLocalBtn"><i class="fa-regular fa-file-pdf text-danger me-2"></i> Export as PDF (.pdf)</button></li>
                                ${editorState.mode === 'RICH_TEXT' ? `
                                    <li><button class="dropdown-item py-2 small" id="exportDocxLocalBtn"><i class="fa-regular fa-file-word text-primary me-2"></i> Export as Word (.docx)</button></li>
                                ` : ''}
                            </ul>
                        </div>

                        <button type="button" class="btn btn-sm btn-pill btn-pill-outline" id="toggleVersionsDrawerBtn">
                            <i class="fa-solid fa-clock-rotate-left text-primary me-1"></i> Versions (<span id="versionCountBadge">${editorState.versions.length}</span>)
                        </button>

                        ${editorState.editable ? `
                            <button type="button" class="btn btn-sm btn-pill btn-pill-outline fw-semibold" id="saveDraftBtn">
                                <i class="fa-solid fa-floppy-disk text-success me-1"></i> Save Draft
                            </button>
                            <button type="button" class="btn btn-sm btn-pill btn-pill-primary fw-semibold shadow-sm px-3" id="submitForSigningBtn">
                                <i class="fa-solid fa-paper-plane me-1"></i> Submit for Signing
                            </button>
                        ` : (editorState.status === 'COMPLETED' ? `
                            <a href="#/editor" class="btn btn-sm btn-pill btn-pill-primary fw-semibold px-3">
                                <i class="fa-solid fa-plus me-1"></i> New Document
                            </a>
                        ` : `
                            <button type="button" class="btn btn-sm btn-pill btn-pill-primary fw-semibold px-3" id="cloneEditableBtn">
                                <i class="fa-solid fa-code-branch me-1"></i> Create Editable Copy
                            </button>
                        `)}
                    </div>
                </div>

                ${!editorState.editable ? `
                    <div class="alert alert-info border-0 rounded-0 mb-0 py-2 px-4 d-flex justify-content-between align-items-center small">
                        <div>
                            <i class="fa-solid fa-lock me-1"></i>
                            <strong>Read-Only Mode:</strong> This version has entered the signing workflow (Status: <strong>${editorState.status}</strong>) and is cryptographically frozen. Click <strong>Create Editable Copy</strong> to start a new draft revision.
                        </div>
                    </div>
                ` : ''}

                <!-- Main Editor Layout: Canvas + Version Sidebar -->
                <div class="d-flex flex-grow-1 position-relative" style="min-height: calc(100vh - 180px);">
                    <div class="flex-grow-1 d-flex flex-column" style="min-width: 0;">
                        <!-- Mode-Specific Toolbar -->
                        <div id="modeToolbarWrap" class="bg-card border-bottom px-3 py-2"></div>

                        <!-- Scrollable Canvas Area -->
                        <div id="editorCanvasScroll" class="flex-grow-1 p-3 p-md-4 overflow-auto" style="background: var(--bg-subtle); max-height: calc(100vh - 235px);"></div>

                        <!-- Bottom Status Strip -->
                        <div class="bg-card border-top px-3 py-1 d-flex justify-content-between align-items-center small text-muted" style="font-size: 0.76rem;">
                            <div id="editorStatsText">Ready</div>
                            <div>SHA-256 Protected Versioning &bull; Private Storage</div>
                        </div>
                    </div>

                    <!-- Right Drawer: Version History -->
                    <aside id="versionHistoryPanel" class="border-start bg-card p-3 overflow-auto" style="width: 310px; max-height: calc(100vh - 180px); display: none;">
                        <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
                            <h6 class="fw-bold mb-0"><i class="fa-solid fa-code-branch text-primary me-1"></i> Document Versions</h6>
                            <button type="button" class="btn-close btn-sm" id="closeVersionsBtn"></button>
                        </div>
                        <div id="versionHistoryList"></div>
                    </aside>
                </div>
            </div>
        `;
    };

    const renderModeContent = async () => {
        const toolbarWrap = document.getElementById('modeToolbarWrap');
        const canvasScroll = document.getElementById('editorCanvasScroll');
        const modeBadge = document.getElementById('editorModeBadge');
        if (modeBadge) modeBadge.textContent = editorState.mode === 'PDF' ? 'PDF Editor' : 'DOCX / Document Studio';

        if (editorState.mode === 'RICH_TEXT') {
            renderRichTextEditor(toolbarWrap, canvasScroll);
        } else {
            await renderPdfEditor(toolbarWrap, canvasScroll);
        }
        renderVersionHistoryList();
    };

    const renderVersionHistoryList = () => {
        const listEl = document.getElementById('versionHistoryList');
        const countBadge = document.getElementById('versionCountBadge');
        if (countBadge) countBadge.textContent = editorState.versions.length;
        if (!listEl) return;

        if (!editorState.versions || editorState.versions.length === 0) {
            listEl.innerHTML = `<div class="text-center py-4 text-muted small">No saved versions yet.<br>Click <strong>Save Draft</strong> to create v1.</div>`;
            return;
        }

        listEl.innerHTML = editorState.versions.map((v, idx) => `
            <div class="p-2 mb-2 rounded-3 border ${idx === 0 ? 'border-primary bg-primary-subtle' : 'bg-subtle'}">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    <span class="fw-bold small">v${v.versionNumber} ${idx === 0 ? '(Latest)' : ''}</span>
                    ${v.frozen ? '<span class="badge bg-info text-dark" style="font-size:0.65rem;"><i class="fa-solid fa-lock me-1"></i>Frozen</span>' : '<span class="badge bg-success-subtle text-success" style="font-size:0.65rem;">Draft</span>'}
                </div>
                <div class="small text-muted mb-1" style="font-size:0.74rem;">${v.changeSummary || 'Saved draft'}</div>
                <div class="small text-muted" style="font-size:0.7rem;">
                    By ${v.createdBy || 'User'} &bull; ${v.createdAt ? new Date(v.createdAt).toLocaleString('en-IN') : ''}
                </div>
                <div class="font-monospace text-primary mt-1" style="font-size:0.68rem;" title="${v.sha256Hash || ''}">
                    SHA-256: ${(v.sha256Hash || 'Pending').substring(0, 14)}...
                </div>
                <div class="d-flex gap-1 mt-2">
                    ${editorState.editable && v.editorContent && v.editorContent.trim().startsWith('<') ? `
                        <button type="button" class="btn btn-xs btn-outline-primary py-0 px-2 small restore-ver-btn" data-ver-id="${v.id}" style="font-size:0.72rem;">
                            <i class="fa-solid fa-rotate-left me-1"></i> Restore
                        </button>
                    ` : ''}
                    <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2 small download-ver-btn" data-ver-id="${v.id}" data-ver-num="${v.versionNumber}" style="font-size:0.72rem;">
                        <i class="fa-solid fa-download me-1"></i> PDF
                    </button>
                </div>
            </div>
        `).join('');

        listEl.querySelectorAll('.restore-ver-btn').forEach(btn => {
            btn.onclick = () => {
                const ver = editorState.versions.find(x => x.id === btn.dataset.verId);
                if (ver && ver.editorContent) {
                    editorState.mode = 'RICH_TEXT';
                    editorState.richHtml = ver.editorContent;
                    editorState.headerText = ver.headerText || editorState.headerText;
                    editorState.footerText = ver.footerText || editorState.footerText;
                    editorState.dirty = true;
                    renderModeContent();
                    showToast(`Loaded v${ver.versionNumber} into editor. Save Draft to record as new version.`, 'info');
                }
            };
        });

        listEl.querySelectorAll('.download-ver-btn').forEach(btn => {
            btn.onclick = async () => {
                try {
                    await api.downloadEditorVersion(editorState.docId, btn.dataset.verId, `${editorState.title}_v${btn.dataset.verNum}.pdf`);
                } catch (e) {
                    showToast(e.message, 'danger');
                }
            };
        });
    };

    const renderRichTextEditor = (toolbarWrap, canvasScroll) => {
        toolbarWrap.innerHTML = `
            <div class="d-flex flex-wrap align-items-center gap-1">
                <div class="btn-group btn-group-sm me-1">
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="undo" title="Undo"><i class="fa-solid fa-rotate-left"></i></button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="redo" title="Redo"><i class="fa-solid fa-rotate-right"></i></button>
                </div>

                <select class="form-select form-select-sm w-auto me-1" id="rtBlockSelect" ${!editorState.editable ? 'disabled' : ''}>
                    <option value="P">Normal Text</option>
                    <option value="H1">Heading 1</option>
                    <option value="H2">Heading 2</option>
                    <option value="H3">Heading 3</option>
                    <option value="BLOCKQUOTE">Quote / Clause</option>
                </select>

                <select class="form-select form-select-sm w-auto me-1" id="rtFontSelect" ${!editorState.editable ? 'disabled' : ''}>
                    <option value="Plus Jakarta Sans, sans-serif">Plus Jakarta Sans</option>
                    <option value="Georgia, serif">Georgia Serif</option>
                    <option value="Times New Roman, serif">Times New Roman</option>
                    <option value="Arial, sans-serif">Arial</option>
                    <option value="Courier New, monospace">Courier Monospace</option>
                </select>

                <div class="btn-group btn-group-sm me-1">
                    <button type="button" class="btn btn-outline-secondary rt-cmd fw-bold" data-cmd="bold" title="Bold">B</button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd fst-italic" data-cmd="italic" title="Italic">I</button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd text-decoration-underline" data-cmd="underline" title="Underline">U</button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd text-decoration-line-through" data-cmd="strikeThrough" title="Strikethrough">S</button>
                </div>

                <div class="btn-group btn-group-sm me-1">
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="justifyLeft" title="Align Left"><i class="fa-solid fa-align-left"></i></button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="justifyCenter" title="Center"><i class="fa-solid fa-align-center"></i></button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="justifyRight" title="Align Right"><i class="fa-solid fa-align-right"></i></button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="justifyFull" title="Justify"><i class="fa-solid fa-align-justify"></i></button>
                </div>

                <div class="btn-group btn-group-sm me-1">
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="insertUnorderedList" title="Bulleted List"><i class="fa-solid fa-list-ul"></i></button>
                    <button type="button" class="btn btn-outline-secondary rt-cmd" data-cmd="insertOrderedList" title="Numbered List"><i class="fa-solid fa-list-ol"></i></button>
                </div>

                <input type="color" id="rtTextColor" class="form-control form-control-color form-control-sm" value="#0f172a" title="Text Color" style="width:32px;height:30px;">

                <button type="button" class="btn btn-sm btn-outline-primary" id="rtInsertTableBtn" title="Insert Table"><i class="fa-solid fa-table me-1"></i> Table</button>
                <label class="btn btn-sm btn-outline-primary mb-0" title="Insert Image">
                    <i class="fa-regular fa-image me-1"></i> Image
                    <input type="file" id="rtInsertImageInput" accept="image/*" class="d-none">
                </label>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="rtPageBreakBtn" title="Insert Page Break"><i class="fa-solid fa-scissors me-1"></i> Page Break</button>
                <button type="button" class="btn btn-sm btn-outline-success" id="rtInsertSigTagBtn" title="Insert Signature Placeholder"><i class="fa-solid fa-signature me-1"></i> Sig Block</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" id="rtToggleHeaderFooterBtn" title="Edit Header & Footer"><i class="fa-solid fa-heading me-1"></i> Header/Footer</button>
            </div>
        `;

        canvasScroll.innerHTML = `
            <div class="mx-auto" style="max-width: 820px;">
                <div id="rtHeaderFooterBox" class="card p-3 mb-3 border shadow-xs" style="display: none;">
                    <div class="row g-2">
                        <div class="col-md-6">
                            <label class="form-label small fw-bold text-muted mb-1">Running Page Header</label>
                            <input type="text" id="rtHeaderInput" class="form-control form-control-sm" value="${(editorState.headerText || '').replace(/"/g, '&quot;')}" ${!editorState.editable ? 'readonly' : ''}>
                        </div>
                        <div class="col-md-6">
                            <label class="form-label small fw-bold text-muted mb-1">Running Page Footer</label>
                            <input type="text" id="rtFooterInput" class="form-control form-control-sm" value="${(editorState.footerText || '').replace(/"/g, '&quot;')}" ${!editorState.editable ? 'readonly' : ''}>
                        </div>
                    </div>
                </div>

                <!-- A4 Paper Sheet -->
                <div class="bg-white text-dark shadow-sm border mx-auto" style="width: 100%; max-width: 794px; min-height: 980px; padding: 56px 60px; border-radius: 6px; position: relative;">
                    <div class="text-muted small border-bottom pb-2 mb-4 d-flex justify-content-between" style="font-size: 0.72rem; letter-spacing: 0.5px;">
                        <span id="paperHeaderPreview">${editorState.headerText || ''}</span>
                        <span>A4 DOCUMENT DRAFT</span>
                    </div>

                    <div id="richEditorCanvas" class="rich-editor-surface" contenteditable="${editorState.editable ? 'true' : 'false'}" style="outline: none; min-height: 780px; line-height: 1.65; font-size: 14px;">
                        ${editorState.richHtml}
                    </div>

                    <div class="text-muted small border-top pt-2 mt-5 d-flex justify-content-between" style="font-size: 0.72rem;">
                        <span id="paperFooterPreview">${editorState.footerText || ''}</span>
                        <span>SignEase Embedded Editor</span>
                    </div>
                </div>
            </div>
        `;

        const surface = document.getElementById('richEditorCanvas');
        const updateStats = () => {
            const text = (surface.innerText || '').trim();
            const words = text ? text.split(/\s+/).length : 0;
            const chars = text.length;
            const pages = Math.max(1, Math.ceil(words / 420));
            const statsEl = document.getElementById('editorStatsText');
            if (statsEl) statsEl.textContent = `${words} words • ${chars} characters • ~${pages} A4 page(s)`;
        };
        updateStats();

        surface.addEventListener('input', () => {
            editorState.richHtml = surface.innerHTML;
            editorState.dirty = true;
            updateStats();
        });

        document.querySelectorAll('.rt-cmd').forEach(btn => {
            btn.onclick = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand(btn.dataset.cmd, false, null);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        });

        const blockSel = document.getElementById('rtBlockSelect');
        if (blockSel) {
            blockSel.onchange = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand('formatBlock', false, blockSel.value);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        }

        const fontSel = document.getElementById('rtFontSelect');
        if (fontSel) {
            fontSel.onchange = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand('fontName', false, fontSel.value);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        }

        const colorPicker = document.getElementById('rtTextColor');
        if (colorPicker) {
            colorPicker.oninput = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand('foreColor', false, colorPicker.value);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        }

        const tblBtn = document.getElementById('rtInsertTableBtn');
        if (tblBtn) {
            tblBtn.onclick = () => {
                if (!editorState.editable) return;
                const rowsStr = prompt('Number of table rows (1-15):', '3');
                const colsStr = prompt('Number of columns (1-6):', '3');
                const r = Math.min(15, Math.max(1, parseInt(rowsStr || '3', 10) || 3));
                const c = Math.min(6, Math.max(1, parseInt(colsStr || '3', 10) || 3));
                let tblHtml = '<table style="width:100%;border-collapse:collapse;margin:12px 0;"><thead><tr>';
                for (let j = 0; j < c; j++) tblHtml += `<th style="border:1px solid #cbd5e1;padding:8px;background:#f1f5f9;">Column ${j + 1}</th>`;
                tblHtml += '</tr></thead><tbody>';
                for (let i = 1; i < r; i++) {
                    tblHtml += '<tr>';
                    for (let j = 0; j < c; j++) tblHtml += '<td style="border:1px solid #cbd5e1;padding:8px;">Value</td>';
                    tblHtml += '</tr>';
                }
                tblHtml += '</tbody></table><p><br></p>';
                surface.focus();
                document.execCommand('insertHTML', false, tblHtml);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
                updateStats();
            };
        }

        const imgInput = document.getElementById('rtInsertImageInput');
        if (imgInput) {
            imgInput.onchange = function () {
                if (!editorState.editable || !this.files[0]) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                    surface.focus();
                    document.execCommand('insertHTML', false, `<p><img src="${ev.target.result}" style="max-width:260px;height:auto;border-radius:4px;"></p>`);
                    editorState.richHtml = surface.innerHTML;
                    editorState.dirty = true;
                };
                reader.readAsDataURL(this.files[0]);
            };
        }

        const pbBtn = document.getElementById('rtPageBreakBtn');
        if (pbBtn) {
            pbBtn.onclick = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand('insertHTML', false, `<div class="editor-page-break" contenteditable="false" style="margin:20px 0;border-top:2px dashed #94a3b8;text-align:center;color:#64748b;font-size:11px;padding-top:4px;">— PAGE BREAK —</div><p><br></p>`);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        }

        const sigBtn = document.getElementById('rtInsertSigTagBtn');
        if (sigBtn) {
            sigBtn.onclick = () => {
                if (!editorState.editable) return;
                surface.focus();
                document.execCommand('insertHTML', false, `<div class="editor-sig-block" style="margin-top:18px;padding:14px;border:1px dashed #64748b;border-radius:8px;background:#f8fafc;"><strong>[SIGNATORY EXECUTION BLOCK]</strong><br>Authorized Signature: _______________________ &nbsp;&nbsp; Date: ______________</div><p><br></p>`);
                editorState.richHtml = surface.innerHTML;
                editorState.dirty = true;
            };
        }

        const hfBtn = document.getElementById('rtToggleHeaderFooterBtn');
        if (hfBtn) {
            hfBtn.onclick = () => {
                const box = document.getElementById('rtHeaderFooterBox');
                box.style.display = box.style.display === 'none' ? 'block' : 'none';
            };
        }

        const hInp = document.getElementById('rtHeaderInput');
        const fInp = document.getElementById('rtFooterInput');
        if (hInp) hInp.oninput = () => {
            editorState.headerText = hInp.value;
            editorState.dirty = true;
            document.getElementById('paperHeaderPreview').textContent = hInp.value;
        };
        if (fInp) fInp.oninput = () => {
            editorState.footerText = fInp.value;
            editorState.dirty = true;
            document.getElementById('paperFooterPreview').textContent = fInp.value;
        };
    };

    const renderPdfEditor = async (toolbarWrap, canvasScroll) => {
        toolbarWrap.innerHTML = `
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div class="d-flex flex-wrap align-items-center gap-1">
                    <button type="button" class="btn btn-sm ${editorState.pdfTool === 'SELECT' ? 'btn-primary' : 'btn-outline-secondary'} pdf-tool-btn" data-tool="SELECT"><i class="fa-solid fa-arrow-pointer me-1"></i> Select</button>
                    <button type="button" class="btn btn-sm ${editorState.pdfTool === 'TEXT' ? 'btn-primary' : 'btn-outline-primary'} pdf-tool-btn" data-tool="TEXT" ${!editorState.editable ? 'disabled' : ''}><i class="fa-solid fa-font me-1"></i> Add Text</button>
                    <button type="button" class="btn btn-sm ${editorState.pdfTool === 'WHITEOUT' ? 'btn-primary' : 'btn-outline-warning'} pdf-tool-btn" data-tool="WHITEOUT" ${!editorState.editable ? 'disabled' : ''}><i class="fa-solid fa-eraser me-1"></i> Edit / Whiteout Text</button>
                    <button type="button" class="btn btn-sm ${editorState.pdfTool === 'HIGHLIGHT' ? 'btn-primary' : 'btn-outline-secondary'} pdf-tool-btn" data-tool="HIGHLIGHT" ${!editorState.editable ? 'disabled' : ''}><i class="fa-solid fa-highlighter me-1"></i> Highlight</button>
                    <label class="btn btn-sm btn-outline-success mb-0 ${!editorState.editable ? 'disabled' : ''}">
                        <i class="fa-regular fa-image me-1"></i> Add Image/Stamp
                        <input type="file" id="pdfAddImgInput" accept="image/*" class="d-none">
                    </label>
                    <button type="button" class="btn btn-sm btn-outline-secondary" id="pdfAddBlankPageBtn" ${!editorState.editable ? 'disabled' : ''}><i class="fa-solid fa-file-circle-plus me-1"></i> + Blank Page</button>
                </div>

                <div class="d-flex align-items-center gap-2">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary" id="pdfZoomOutBtn">-</button>
                        <span class="btn btn-outline-secondary disabled">${Math.round(editorState.pdfScale * 100)}%</span>
                        <button type="button" class="btn btn-outline-secondary" id="pdfZoomInBtn">+</button>
                    </div>
                    ${editorState.editable ? `
                        <button type="button" class="btn btn-sm btn-outline-primary" id="convertPdfToRichBtn" title="Convert PDF text into full DOCX/Rich Text Editor">
                            <i class="fa-solid fa-file-word me-1"></i> Convert to Rich Text
                        </button>
                    ` : ''}
                </div>
            </div>
        `;

        if (!editorState.pdfBytes) {
            canvasScroll.innerHTML = `<div class="p-5 text-center text-muted">No PDF loaded. Use <strong>Import DOCX / PDF</strong> above.</div>`;
            return;
        }

        const loadingTask = pdfjsLib.getDocument({ data: editorState.pdfBytes.slice() });
        const pdf = await loadingTask.promise;

        if (editorState.pdfPagesMeta.length === 0) {
            editorState.pdfPagesMeta = [];
            for (let i = 1; i <= pdf.numPages; i++) {
                editorState.pdfPagesMeta.push({ sourcePageNum: i, rotation: 0, deleted: false, blank: false });
            }
        }

        const activeSlots = editorState.pdfPagesMeta.filter(p => !p.deleted);
        const statsEl = document.getElementById('editorStatsText');
        if (statsEl) statsEl.textContent = `PDF Visual Editor • ${activeSlots.length} Page(s) • Tool: ${editorState.pdfTool}`;

        canvasScroll.innerHTML = `
            <div class="mx-auto d-flex flex-column align-items-center gap-4" id="pdfPagesStack">
                <div class="small text-muted bg-card border rounded-pill px-3 py-1">
                    ${editorState.pdfTool === 'SELECT'
                        ? 'Tip: Choose <strong>Add Text</strong> or <strong>Edit / Whiteout Text</strong> above, then click anywhere on a page.'
                        : `Active Tool: <strong>${editorState.pdfTool}</strong> — Click anywhere on a PDF page below to place/edit.`
                    }
                </div>
            </div>
        `;
        const stack = document.getElementById('pdfPagesStack');

        for (let slotIdx = 0; slotIdx < activeSlots.length; slotIdx++) {
            const slot = activeSlots[slotIdx];
            const slotNum = slotIdx + 1;

            const wrapper = document.createElement('div');
            wrapper.className = 'bg-white shadow-sm border position-relative';
            wrapper.style.borderRadius = '6px';
            wrapper.style.overflow = 'hidden';

            const pageBar = document.createElement('div');
            pageBar.className = 'bg-light border-bottom px-3 py-1 d-flex justify-content-between align-items-center small text-muted';
            pageBar.innerHTML = `
                <span>Page ${slotNum} of ${activeSlots.length}</span>
                ${editorState.editable ? `
                    <div class="d-flex gap-1">
                        <button type="button" class="btn btn-xs btn-outline-secondary py-0 px-2 rotate-page-btn"><i class="fa-solid fa-rotate-right"></i></button>
                        ${activeSlots.length > 1 ? `<button type="button" class="btn btn-xs btn-outline-danger py-0 px-2 del-page-btn"><i class="fa-regular fa-trash-can"></i></button>` : ''}
                    </div>
                ` : ''}
            `;
            wrapper.appendChild(pageBar);

            const stage = document.createElement('div');
            stage.className = 'position-relative';
            stage.style.cursor = editorState.pdfTool !== 'SELECT' ? 'crosshair' : 'default';

            const canvas = document.createElement('canvas');
            canvas.style.display = 'block';
            stage.appendChild(canvas);

            let viewportWidth = 595 * editorState.pdfScale;
            let viewportHeight = 842 * editorState.pdfScale;

            if (!slot.blank) {
                const page = await pdf.getPage(slot.sourcePageNum);
                const viewport = page.getViewport({ scale: editorState.pdfScale, rotation: (page.rotate + slot.rotation) % 360 });
                viewportWidth = viewport.width;
                viewportHeight = viewport.height;
                canvas.width = viewportWidth;
                canvas.height = viewportHeight;
                await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            } else {
                canvas.width = viewportWidth;
                canvas.height = viewportHeight;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            // Render Overlays for this page slot
            const slotOverlays = editorState.pdfOverlays.filter(o => o.pageSlot === slotNum);
            slotOverlays.forEach(ov => {
                const el = document.createElement('div');
                el.style.position = 'absolute';
                el.style.left = `${ov.xPct}%`;
                el.style.top = `${ov.yPct}%`;
                el.style.minWidth = '60px';
                el.style.cursor = editorState.editable ? 'move' : 'default';
                el.style.zIndex = '5';

                if (ov.type === 'HIGHLIGHT') {
                    el.style.width = `${ov.wPct || 28}%`;
                    el.style.height = `${ov.hPct || 3.5}%`;
                    el.style.background = 'rgba(253, 224, 71, 0.45)';
                    el.style.border = '1px dashed rgba(202, 138, 4, 0.7)';
                } else if (ov.type === 'IMAGE') {
                    el.style.width = `${ov.wPct || 22}%`;
                    el.innerHTML = `<img src="${ov.imgDataUrl}" style="width:100%;height:auto;pointer-events:none;">`;
                } else {
                    // TEXT or WHITEOUT replacement
                    el.style.width = ov.type === 'WHITEOUT' ? `${ov.wPct || 30}%` : 'auto';
                    el.style.background = ov.type === 'WHITEOUT' ? '#ffffff' : 'rgba(255,255,255,0.85)';
                    el.style.border = editorState.selectedOverlayId === ov.id ? '1.5px solid #2563eb' : '1px dashed #94a3b8';
                    el.style.padding = '2px 5px';
                    el.style.color = ov.color || '#0f172a';
                    el.style.fontSize = `${ov.fontSize || 13}px`;
                    el.style.fontWeight = ov.bold ? '700' : '400';
                    el.style.whiteSpace = 'pre-wrap';

                    const span = document.createElement('div');
                    span.contentEditable = editorState.editable ? 'true' : 'false';
                    span.style.outline = 'none';
                    span.textContent = ov.text || 'Type text...';
                    span.oninput = () => {
                        ov.text = span.textContent;
                        editorState.dirty = true;
                    };
                    el.appendChild(span);
                }

                if (editorState.editable) {
                    const delBtn = document.createElement('button');
                    delBtn.type = 'button';
                    delBtn.className = 'btn btn-danger btn-xs p-0 px-1 position-absolute';
                    delBtn.style.top = '-10px';
                    delBtn.style.right = '-10px';
                    delBtn.style.fontSize = '10px';
                    delBtn.innerHTML = '&times;';
                    delBtn.onclick = (e) => {
                        e.stopPropagation();
                        editorState.pdfOverlays = editorState.pdfOverlays.filter(x => x.id !== ov.id);
                        editorState.dirty = true;
                        renderPdfEditor(toolbarWrap, canvasScroll);
                    };
                    el.appendChild(delBtn);

                    // Drag support
                    el.onmousedown = (e) => {
                        if (e.target.isContentEditable && document.activeElement === e.target) return;
                        const rect = stage.getBoundingClientRect();
                        const startX = e.clientX;
                        const startY = e.clientY;
                        const origXPct = ov.xPct;
                        const origYPct = ov.yPct;

                        const onMove = (me) => {
                            const dxPct = ((me.clientX - startX) / rect.width) * 100;
                            const dyPct = ((me.clientY - startY) / rect.height) * 100;
                            ov.xPct = Math.min(92, Math.max(0, origXPct + dxPct));
                            ov.yPct = Math.min(95, Math.max(0, origYPct + dyPct));
                            el.style.left = `${ov.xPct}%`;
                            el.style.top = `${ov.yPct}%`;
                            editorState.dirty = true;
                        };
                        const onUp = () => {
                            window.removeEventListener('mousemove', onMove);
                            window.removeEventListener('mouseup', onUp);
                        };
                        window.addEventListener('mousemove', onMove);
                        window.addEventListener('mouseup', onUp);
                    };
                }

                stage.appendChild(el);
            });

            stage.onclick = (e) => {
                if (!editorState.editable || editorState.pdfTool === 'SELECT') return;
                if (e.target !== canvas && e.target !== stage) return;
                const rect = stage.getBoundingClientRect();
                const xPct = Math.max(2, Math.min(82, ((e.clientX - rect.left) / rect.width) * 100));
                const yPct = Math.max(2, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));

                const id = 'ov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
                if (editorState.pdfTool === 'TEXT') {
                    const txt = prompt('Enter text to insert on PDF:', 'Approved Addendum');
                    if (txt !== null) {
                        editorState.pdfOverlays.push({ id, pageSlot: slotNum, type: 'TEXT', xPct, yPct, text: txt || 'Text', fontSize: 13, color: '#0f172a', bold: false });
                        editorState.pdfTool = 'SELECT';
                        editorState.dirty = true;
                        renderPdfEditor(toolbarWrap, canvasScroll);
                    }
                } else if (editorState.pdfTool === 'WHITEOUT') {
                    const txt = prompt('Enter replacement text (whiteout replaces underlying PDF area):', 'Revised Value');
                    if (txt !== null) {
                        editorState.pdfOverlays.push({ id, pageSlot: slotNum, type: 'WHITEOUT', xPct, yPct, wPct: 26, text: txt || '', fontSize: 13, color: '#0f172a', bold: false });
                        editorState.pdfTool = 'SELECT';
                        editorState.dirty = true;
                        renderPdfEditor(toolbarWrap, canvasScroll);
                    }
                } else if (editorState.pdfTool === 'HIGHLIGHT') {
                    editorState.pdfOverlays.push({ id, pageSlot: slotNum, type: 'HIGHLIGHT', xPct, yPct, wPct: 28, hPct: 3.5 });
                    editorState.pdfTool = 'SELECT';
                    editorState.dirty = true;
                    renderPdfEditor(toolbarWrap, canvasScroll);
                }
            };

            wrapper.appendChild(stage);
            stack.appendChild(wrapper);

            const rotBtn = pageBar.querySelector('.rotate-page-btn');
            if (rotBtn) {
                rotBtn.onclick = () => {
                    slot.rotation = (slot.rotation + 90) % 360;
                    editorState.dirty = true;
                    renderPdfEditor(toolbarWrap, canvasScroll);
                };
            }
            const delPageBtn = pageBar.querySelector('.del-page-btn');
            if (delPageBtn) {
                delPageBtn.onclick = () => {
                    slot.deleted = true;
                    editorState.dirty = true;
                    renderPdfEditor(toolbarWrap, canvasScroll);
                };
            }
        }

        document.querySelectorAll('.pdf-tool-btn').forEach(btn => {
            btn.onclick = () => {
                editorState.pdfTool = btn.dataset.tool;
                renderPdfEditor(toolbarWrap, canvasScroll);
            };
        });

        const addBlankBtn = document.getElementById('pdfAddBlankPageBtn');
        if (addBlankBtn) {
            addBlankBtn.onclick = () => {
                editorState.pdfPagesMeta.push({ sourcePageNum: null, rotation: 0, deleted: false, blank: true });
                editorState.dirty = true;
                renderPdfEditor(toolbarWrap, canvasScroll);
            };
        }

        const addImgInp = document.getElementById('pdfAddImgInput');
        if (addImgInp) {
            addImgInp.onchange = function () {
                if (!this.files[0]) return;
                const r = new FileReader();
                r.onload = (ev) => {
                    editorState.pdfOverlays.push({
                        id: 'img_' + Date.now(),
                        pageSlot: 1,
                        type: 'IMAGE',
                        xPct: 60,
                        yPct: 72,
                        wPct: 24,
                        imgDataUrl: ev.target.result
                    });
                    editorState.dirty = true;
                    renderPdfEditor(toolbarWrap, canvasScroll);
                };
                r.readAsDataURL(this.files[0]);
            };
        }

        document.getElementById('pdfZoomOutBtn').onclick = () => {
            editorState.pdfScale = Math.max(0.75, editorState.pdfScale - 0.15);
            renderPdfEditor(toolbarWrap, canvasScroll);
        };
        document.getElementById('pdfZoomInBtn').onclick = () => {
            editorState.pdfScale = Math.min(2.0, editorState.pdfScale + 0.15);
            renderPdfEditor(toolbarWrap, canvasScroll);
        };

        const convertBtn = document.getElementById('convertPdfToRichBtn');
        if (convertBtn) {
            convertBtn.onclick = async () => {
                try {
                    let html = `<h1>${editorState.title}</h1>`;
                    for (let i = 1; i <= pdf.numPages; i++) {
                        const page = await pdf.getPage(i);
                        const tc = await page.getTextContent();
                        const pageStr = tc.items.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
                        html += `<p>${pageStr || '&nbsp;'}</p>`;
                        if (i < pdf.numPages) {
                            html += `<div class="editor-page-break" contenteditable="false" style="margin:20px 0;border-top:2px dashed #94a3b8;text-align:center;color:#64748b;font-size:11px;padding-top:4px;">— PAGE BREAK —</div>`;
                        }
                    }
                    editorState.richHtml = html;
                    editorState.mode = 'RICH_TEXT';
                    editorState.dirty = true;
                    renderModeContent();
                    showToast('PDF extracted into Rich Word/Document Editor! Edits will export as clean PDF.', 'success');
                } catch (e) {
                    showToast('Could not convert PDF text: ' + e.message, 'danger');
                }
            };
        }
    };

    // Flatten visual PDF edits into real PDF bytes using pdf-lib
    const buildEditedPdfBytes = async () => {
        if (editorState.mode === 'RICH_TEXT') {
            return await buildPdfFromRichHtml(
                editorState.richHtml,
                editorState.title,
                editorState.headerText,
                editorState.footerText
            );
        }

        const srcDoc = await PDFDocument.load(editorState.pdfBytes);
        const outDoc = await PDFDocument.create();
        const fontReg = await outDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

        const activeSlots = editorState.pdfPagesMeta.filter(p => !p.deleted);
        for (let i = 0; i < activeSlots.length; i++) {
            const slot = activeSlots[i];
            const slotNum = i + 1;
            let page;
            if (slot.blank) {
                page = outDoc.addPage([595.28, 841.89]);
            } else {
                const [copied] = await outDoc.copyPages(srcDoc, [slot.sourcePageNum - 1]);
                if (slot.rotation) {
                    const existingRot = copied.getRotation().angle || 0;
                    copied.setRotation(degrees((existingRot + slot.rotation) % 360));
                }
                page = outDoc.addPage(copied);
            }

            const { width, height } = page.getSize();
            const slotOverlays = editorState.pdfOverlays.filter(o => o.pageSlot === slotNum);
            for (const ov of slotOverlays) {
                const x = (ov.xPct / 100) * width;
                const yFromTop = (ov.yPct / 100) * height;

                if (ov.type === 'HIGHLIGHT') {
                    const w = ((ov.wPct || 28) / 100) * width;
                    const h = ((ov.hPct || 3.5) / 100) * height;
                    page.drawRectangle({
                        x,
                        y: Math.max(10, height - yFromTop - h),
                        width: w,
                        height: h,
                        color: rgb(0.99, 0.88, 0.28),
                        opacity: 0.45
                    });
                } else if (ov.type === 'IMAGE' && ov.imgDataUrl) {
                    try {
                        const bytes = Uint8Array.from(atob(ov.imgDataUrl.split(',')[1]), c => c.charCodeAt(0));
                        const img = ov.imgDataUrl.includes('image/png')
                            ? await outDoc.embedPng(bytes)
                            : await outDoc.embedJpg(bytes);
                        const targetW = ((ov.wPct || 22) / 100) * width;
                        const targetH = (img.height / img.width) * targetW;
                        page.drawImage(img, { x, y: Math.max(10, height - yFromTop - targetH), width: targetW, height: targetH });
                    } catch (_) {}
                } else {
                    const size = ov.fontSize || 12;
                    const textStr = sanitizeWinAnsi(ov.text || '');
                    if (ov.type === 'WHITEOUT') {
                        const w = ((ov.wPct || 26) / 100) * width;
                        page.drawRectangle({
                            x: x - 2,
                            y: Math.max(10, height - yFromTop - size - 6),
                            width: Math.max(w, 80),
                            height: size + 10,
                            color: rgb(1, 1, 1)
                        });
                    }
                    const c = hexToRgbValues(ov.color);
                    page.drawText(textStr, {
                        x,
                        y: Math.max(12, height - yFromTop - size),
                        size,
                        font: ov.bold ? fontBold : fontReg,
                        color: rgb(c.r, c.g, c.b)
                    });
                }
            }
        }

        return await outDoc.save();
    };

    const persistDraftToBackend = async (changeSummary = '') => {
        const titleInput = document.getElementById('editorTitleInput');
        editorState.title = (titleInput?.value || editorState.title || 'Untitled Document').trim();

        const pdfBytes = await buildEditedPdfBytes();
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const safeName = editorState.title.replace(/[^a-zA-Z0-9._-]/g, '_') + '.pdf';

        const fd = new FormData();
        fd.append('title', editorState.title);
        fd.append('sourceFormat', editorState.mode);
        fd.append('headerText', editorState.headerText || '');
        fd.append('footerText', editorState.footerText || '');
        fd.append('changeSummary', changeSummary || (editorState.docId ? 'Updated draft in Document Studio' : 'Created in Document Studio'));
        if (editorState.mode === 'RICH_TEXT') {
            fd.append('editorContent', editorState.richHtml || '');
            const tmp = document.createElement('div');
            tmp.innerHTML = editorState.richHtml || '';
            fd.append('plainTextFallback', tmp.innerText || '');
        } else {
            fd.append('editorContent', JSON.stringify({ kind: 'PDF_EDITED', overlaysCount: editorState.pdfOverlays.length }));
            fd.append('plainTextFallback', editorState.title);
        }
        fd.append('file', blob, safeName);

        let res;
        if (editorState.docId) {
            res = await api.saveEditorVersion(editorState.docId, fd);
        } else {
            res = await api.createDocumentFromEditor(fd);
            editorState.docId = res.id;
            window.history.replaceState(null, '', `#/editor/${res.id}`);
        }

        editorState.versions = Array.isArray(res.versions) ? res.versions : editorState.versions;
        editorState.dirty = false;

        if (editorState.mode === 'PDF') {
            editorState.pdfBytes = new Uint8Array(pdfBytes);
            editorState.pdfOverlays = [];
            editorState.pdfPagesMeta = [];
        }

        renderVersionHistoryList();
        return res;
    };

    // Mount Shell & Initial Mode
    renderShell();
    await renderModeContent();

    // Global Editor Controls
    document.getElementById('toggleVersionsDrawerBtn').onclick = () => {
        const panel = document.getElementById('versionHistoryPanel');
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    };
    document.getElementById('closeVersionsBtn').onclick = () => {
        document.getElementById('versionHistoryPanel').style.display = 'none';
    };

    const importInp = document.getElementById('editorImportInput');
    if (importInp) {
        importInp.onchange = async function () {
            const file = this.files[0];
            if (!file) return;
            try {
                const lower = file.name.toLowerCase();
                const baseTitle = file.name.replace(/\.(docx|pdf)$/i, '');
                if (lower.endsWith('.docx')) {
                    const buf = await file.arrayBuffer();
                    const result = await mammoth.convertToHtml({ arrayBuffer: buf });
                    editorState.richHtml = result.value || '<p>Imported Word document</p>';
                    editorState.title = baseTitle;
                    editorState.mode = 'RICH_TEXT';
                    editorState.dirty = true;
                    document.getElementById('editorTitleInput').value = baseTitle;
                    await renderModeContent();
                    showToast(`Imported Word DOCX "${file.name}" into editor!`, 'success');
                } else if (lower.endsWith('.pdf')) {
                    const buf = await file.arrayBuffer();
                    editorState.pdfBytes = new Uint8Array(buf);
                    editorState.pdfPagesMeta = [];
                    editorState.pdfOverlays = [];
                    editorState.title = baseTitle;
                    editorState.mode = 'PDF';
                    editorState.dirty = true;
                    document.getElementById('editorTitleInput').value = baseTitle;
                    await renderModeContent();
                    showToast(`Loaded PDF "${file.name}" into Visual PDF Editor!`, 'success');
                } else {
                    showToast('Please select a .docx or .pdf file.', 'warning');
                }
            } catch (err) {
                showToast('Failed to import file: ' + err.message, 'danger');
            }
        };
    }

    const exportPdfLocalBtn = document.getElementById('exportPdfLocalBtn');
    if (exportPdfLocalBtn) {
        exportPdfLocalBtn.onclick = async () => {
            try {
                showToast('Generating PDF...', 'info');
                const bytes = await buildEditedPdfBytes();
                const url = window.URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(document.getElementById('editorTitleInput')?.value || editorState.title).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => window.URL.revokeObjectURL(url), 8000);
            } catch (err) {
                showToast('PDF export error: ' + err.message, 'danger');
            }
        };
    }

    const exportDocxLocalBtn = document.getElementById('exportDocxLocalBtn');
    if (exportDocxLocalBtn) {
        exportDocxLocalBtn.onclick = async () => {
            try {
                showToast('Building Word (.docx) document...', 'info');
                const titleVal = document.getElementById('editorTitleInput')?.value || editorState.title;
                const blob = await buildDocxFromRichHtml(editorState.richHtml, titleVal, editorState.headerText, editorState.footerText);
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${titleVal.replace(/[^a-zA-Z0-9_-]/g, '_')}.docx`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => window.URL.revokeObjectURL(url), 8000);
            } catch (err) {
                showToast('DOCX export error: ' + err.message, 'danger');
            }
        };
    }

    const saveDraftBtn = document.getElementById('saveDraftBtn');
    if (saveDraftBtn) {
        saveDraftBtn.onclick = async () => {
            const old = saveDraftBtn.innerHTML;
            saveDraftBtn.disabled = true;
            saveDraftBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Saving...';
            try {
                const res = await persistDraftToBackend(`Saved revision v${(editorState.versions.length || 0) + 1}`);
                showToast(`Draft saved as v${res.latestVersionNumber} (SHA-256 hashed)!`, 'success');
                if (editorState.mode === 'PDF') await renderModeContent();
            } catch (err) {
                showToast('Failed to save draft: ' + err.message, 'danger');
            } finally {
                saveDraftBtn.disabled = false;
                saveDraftBtn.innerHTML = old;
            }
        };
    }

    const submitForSigningBtn = document.getElementById('submitForSigningBtn');
    if (submitForSigningBtn) {
        submitForSigningBtn.onclick = async () => {
            const old = submitForSigningBtn.innerHTML;
            submitForSigningBtn.disabled = true;
            submitForSigningBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Finalizing...';
            try {
                if (!editorState.docId || editorState.dirty) {
                    await persistDraftToBackend('Finalized draft prior to signing submission');
                }
                await api.submitEditorForSigning(editorState.docId);
                showToast('Version locked and passed to signing workflow!', 'success');
                window.location.hash = `#/send?documentId=${editorState.docId}`;
            } catch (err) {
                showToast('Submit failed: ' + err.message, 'danger');
                submitForSigningBtn.disabled = false;
                submitForSigningBtn.innerHTML = old;
            }
        };
    }

    const cloneBtn = document.getElementById('cloneEditableBtn');
    if (cloneBtn) {
        cloneBtn.onclick = async () => {
            cloneBtn.disabled = true;
            try {
                const res = await api.cloneDocumentFromEditor(editorState.docId);
                showToast('Editable revision copy created!', 'success');
                window.location.hash = `#/editor/${res.id}`;
            } catch (err) {
                showToast('Clone failed: ' + err.message, 'danger');
                cloneBtn.disabled = false;
            }
        };
    }
}
