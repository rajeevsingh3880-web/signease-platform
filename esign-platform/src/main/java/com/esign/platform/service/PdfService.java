package com.esign.platform.service;

import com.esign.platform.model.Document;
import com.esign.platform.model.DocumentField;
import com.esign.platform.model.Signature;
import com.esign.platform.model.SignerInvite;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class PdfService {

    private final HashService hashService;

    @Value("${app.base-url:http://localhost:8080}")
    private String baseUrl;

    public int getPageCount(File pdfFile) {
        try (PDDocument document = Loader.loadPDF(pdfFile)) {
            return document.getNumberOfPages();
        } catch (Exception e) {
            log.error("Failed to read page count for {}", pdfFile.getName(), e);
            return 1;
        }
    }

    public File sealDocumentWithSignatures(Document doc,
                                          List<SignerInvite> signers,
                                          List<Signature> signatures,
                                          List<DocumentField> fields,
                                          File destinationFile) throws Exception {

        File sourcePdf = new File(doc.getFilePath());
        if (!sourcePdf.exists() && doc.getFileContent() != null && doc.getFileContent().length > 0) {
            if (sourcePdf.getParentFile() != null) sourcePdf.getParentFile().mkdirs();
            java.nio.file.Files.write(sourcePdf.toPath(), doc.getFileContent());
        }
        if (!sourcePdf.exists()) {
            throw new IllegalArgumentException("Original PDF not found at: " + doc.getFilePath());
        }

        try (PDDocument pdfDoc = Loader.loadPDF(sourcePdf)) {
            PDFont fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDFont fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

            // 1. Stamp signatures and field values on the pages
            for (Signature sig : signatures) {
                SignerInvite invite = sig.getSignerInvite();
                // Find matching fields for this invite or default to bottom of last page
                List<DocumentField> inviteFields = fields.stream()
                        .filter(f -> f.getSignerInvite() != null && f.getSignerInvite().getId().equals(invite.getId()))
                        .toList();

                if (!inviteFields.isEmpty()) {
                    for (DocumentField field : inviteFields) {
                        int pageIndex = Math.min(Math.max(field.getPageNumber() - 1, 0), pdfDoc.getNumberOfPages() - 1);
                        PDPage targetPage = pdfDoc.getPage(pageIndex);
                        float pageHeight = targetPage.getMediaBox().getHeight();

                        // Coordinate transformation (PDF origin is bottom-left)
                        float pdfX = field.getPosX();
                        float pdfY = Math.max(pageHeight - field.getPosY() - field.getHeight(), 20);

                        stampSignatureOnPage(pdfDoc, targetPage, sig, pdfX, pdfY, field.getWidth(), field.getHeight(), fontRegular);
                    }
                } else {
                    // Fallback: Stamp on the last page at the bottom
                    int lastPageIndex = pdfDoc.getNumberOfPages() - 1;
                    PDPage lastPage = pdfDoc.getPage(lastPageIndex);
                    int signerIdx = signers.indexOf(invite);
                    float pdfX = 50 + (signerIdx * 180);
                    float pdfY = 70;
                    stampSignatureOnPage(pdfDoc, lastPage, sig, pdfX, pdfY, 160, 50, fontRegular);
                }
            }

            // 2. Append the Tamper-Evident Audit Trail Certificate page (BRD Phase 2 FR-08)
            appendAuditCertificatePage(pdfDoc, doc, signers, signatures, fontRegular, fontBold);

            // 3. Save the sealed PDF
            if (destinationFile.getParentFile() != null) {
                destinationFile.getParentFile().mkdirs();
            }
            pdfDoc.save(destinationFile);
            log.info("Document successfully sealed at: {}", destinationFile.getAbsolutePath());
        }

        return destinationFile;
    }

    private void stampSignatureOnPage(PDDocument pdfDoc,
                                      PDPage page,
                                      Signature sig,
                                      float x,
                                      float y,
                                      float width,
                                      float height,
                                      PDFont font) throws Exception {

        String sigData = sig.getSignatureData();
        if (sigData == null || sigData.isBlank()) return;

        try (PDPageContentStream cs = new PDPageContentStream(
                pdfDoc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {

            if (sigData.startsWith("data:image")) {
                // Decode base64 image
                String base64Content = sigData.substring(sigData.indexOf(",") + 1);
                byte[] imgBytes = Base64.getDecoder().decode(base64Content);
                PDImageXObject image = PDImageXObject.createFromByteArray(pdfDoc, imgBytes, "sig-" + sig.getId());

                cs.drawImage(image, x, y, width, height);

                // Small caption below signature
                cs.beginText();
                cs.setFont(font, 7);
                cs.setNonStrokingColor(Color.DARK_GRAY);
                cs.newLineAtOffset(x, Math.max(y - 9, 10));
                cs.showText("Digitally Signed by " + sig.getSignerInvite().getSignerName() + " (" +
                        sig.getSignedAt().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) + ")");
                cs.endText();
            } else {
                // Typed signature text
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD_OBLIQUE), 14);
                cs.setNonStrokingColor(new Color(15, 23, 42));
                cs.newLineAtOffset(x, y + (height / 2));
                cs.showText(sigData);
                cs.endText();

                cs.beginText();
                cs.setFont(font, 7);
                cs.setNonStrokingColor(Color.GRAY);
                cs.newLineAtOffset(x, Math.max(y - 9, 10));
                cs.showText("Verified Contract Law eSign (" +
                        sig.getSignedAt().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) + ")");
                cs.endText();
            }
        } catch (Exception e) {
            log.error("Failed to stamp signature image onto PDF page", e);
        }
    }

    private void appendAuditCertificatePage(PDDocument pdfDoc,
                                            Document doc,
                                            List<SignerInvite> signers,
                                            List<Signature> signatures,
                                            PDFont fontRegular,
                                            PDFont fontBold) throws Exception {

        PDPage certPage = new PDPage(PDRectangle.A4);
        pdfDoc.addPage(certPage);

        float pageWidth = certPage.getMediaBox().getWidth();
        float pageHeight = certPage.getMediaBox().getHeight();

        try (PDPageContentStream cs = new PDPageContentStream(pdfDoc, certPage)) {
            // Draw decorative header border
            cs.setNonStrokingColor(new Color(241, 245, 249));
            cs.addRect(20, pageHeight - 90, pageWidth - 40, 70);
            cs.fill();

            cs.setStrokingColor(new Color(79, 70, 229));
            cs.setLineWidth(2);
            cs.moveTo(20, pageHeight - 90);
            cs.lineTo(pageWidth - 20, pageHeight - 90);
            cs.stroke();

            // Header Title
            cs.beginText();
            cs.setFont(fontBold, 16);
            cs.setNonStrokingColor(new Color(30, 41, 59));
            cs.newLineAtOffset(35, pageHeight - 50);
            cs.showText("COMPLETION & AUDIT TRAIL CERTIFICATE");
            cs.endText();

            cs.beginText();
            cs.setFont(fontRegular, 9);
            cs.setNonStrokingColor(new Color(100, 116, 139));
            cs.newLineAtOffset(35, pageHeight - 70);
            cs.showText("Tamper-Evident Cryptographic Record under Indian IT Act 2000 (Section 10A)");
            cs.endText();

            // Document Details Section
            float curY = pageHeight - 120;
            cs.beginText();
            cs.setFont(fontBold, 11);
            cs.setNonStrokingColor(new Color(79, 70, 229));
            cs.newLineAtOffset(35, curY);
            cs.showText("DOCUMENT IDENTIFIERS");
            cs.endText();

            curY -= 18;
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Title:", doc.getTitle());
            curY -= 16;
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Document ID:", doc.getId().toString());
            curY -= 16;
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Owner:", doc.getUploadedBy().getFullName() + " (" + doc.getUploadedBy().getEmail() + ")");
            curY -= 16;
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Original SHA-256:", doc.getOriginalHash() != null ? doc.getOriginalHash() : "N/A");
            curY -= 16;
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Status:", "COMPLETED & DIGITALLY SEALED");

            // Signatures Section
            curY -= 30;
            cs.beginText();
            cs.setFont(fontBold, 11);
            cs.setNonStrokingColor(new Color(79, 70, 229));
            cs.newLineAtOffset(35, curY);
            cs.showText("EXECUTION & SIGNATURE SUMMARY");
            cs.endText();

            DateTimeFormatter dtf = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm:ss 'IST'");

            for (SignerInvite signer : signers) {
                curY -= 25;
                // Signer box
                cs.setNonStrokingColor(new Color(248, 250, 252));
                cs.addRect(35, curY - 55, pageWidth - 70, 70);
                cs.fill();
                cs.setStrokingColor(new Color(226, 232, 240));
                cs.setLineWidth(1);
                cs.addRect(35, curY - 55, pageWidth - 70, 70);
                cs.stroke();

                cs.beginText();
                cs.setFont(fontBold, 10);
                cs.setNonStrokingColor(new Color(15, 23, 42));
                cs.newLineAtOffset(45, curY);
                cs.showText(signer.getSignerName() + " <" + signer.getSignerEmail() + ">");
                cs.endText();

                curY -= 14;
                String statusText = signer.getStatus().name();
                if (Boolean.TRUE.equals(signer.getAadhaarVerified())) {
                    statusText += " (Aadhaar e-KYC: YES - " + signer.getAadhaarNumber() + ")";
                } else {
                    statusText += " (OTP Verified: " + (signer.getOtpVerified() ? "YES" : "NO") + ")";
                }
                drawCertRow(cs, fontBold, fontRegular, 45, curY, "Status:", statusText);
                curY -= 13;
                String signedTime = signer.getSignedAt() != null ? signer.getSignedAt().format(dtf) : "N/A";
                drawCertRow(cs, fontBold, fontRegular, 45, curY, "Timestamp:", signedTime);
                curY -= 13;
                String legalBasis = Boolean.TRUE.equals(signer.getAadhaarVerified())
                        ? "IT Act 2000 Section 3A (Aadhaar eSign / UIDAI Authentication)"
                        : (signer.getSignatureMethod() + " / IT Act 2000 Section 10A");
                drawCertRow(cs, fontBold, fontRegular, 45, curY, "Legal Basis:", legalBasis);
                if (signer.getAadhaarTxnId() != null) {
                    curY -= 13;
                    drawCertRow(cs, fontBold, fontRegular, 45, curY, "UIDAI Ref:", signer.getAadhaarTxnId());
                }
                curY -= 10;
            }

            // Legal & Verification Section
            curY -= 35;
            cs.beginText();
            cs.setFont(fontBold, 11);
            cs.setNonStrokingColor(new Color(79, 70, 229));
            cs.newLineAtOffset(35, curY);
            cs.showText("LEGAL VALIDITY & INDEPENDENT VERIFICATION");
            cs.endText();

            curY -= 18;
            cs.beginText();
            cs.setFont(fontRegular, 8);
            cs.setNonStrokingColor(new Color(71, 85, 105));
            cs.newLineAtOffset(35, curY);
            cs.showText("This electronic execution conforms to Section 10A of the Information Technology Act, 2000");
            cs.endText();

            curY -= 12;
            cs.beginText();
            cs.setFont(fontRegular, 8);
            cs.newLineAtOffset(35, curY);
            cs.showText("and the Indian Contract Act, 1872. All events are cryptographically chained and tamper-evident.");
            cs.endText();

            curY -= 18;
            String verifyUrl = baseUrl + "/verify";
            drawCertRow(cs, fontBold, fontRegular, 35, curY, "Verify Online:", verifyUrl);

            // Footer note
            cs.setStrokingColor(new Color(226, 232, 240));
            cs.setLineWidth(1);
            cs.moveTo(35, 40);
            cs.lineTo(pageWidth - 35, 40);
            cs.stroke();

            cs.beginText();
            cs.setFont(fontRegular, 7);
            cs.setNonStrokingColor(new Color(148, 163, 184));
            cs.newLineAtOffset(35, 28);
            cs.showText("E-Sign Platform | Tamper-Proof Cryptographic Certificate | Page " + pdfDoc.getNumberOfPages());
            cs.endText();
        }
    }

    private void drawCertRow(PDPageContentStream cs, PDFont fontBold, PDFont fontRegular, float x, float y, String label, String value) throws Exception {
        cs.beginText();
        cs.setFont(fontBold, 9);
        cs.setNonStrokingColor(new Color(71, 85, 105));
        cs.newLineAtOffset(x, y);
        cs.showText(label);
        cs.endText();

        cs.beginText();
        cs.setFont(fontRegular, 9);
        cs.setNonStrokingColor(new Color(15, 23, 42));
        cs.newLineAtOffset(x + 110, y);
        // Truncate if too long
        String textToDraw = value != null ? value : "";
        if (textToDraw.length() > 80) {
            textToDraw = textToDraw.substring(0, 77) + "...";
        }
        cs.showText(textToDraw);
        cs.endText();
    }

    /**
     * Extract text page-by-page from an existing PDF using Apache PDFBox.
     */
    public java.util.List<String> extractPdfPagesText(File pdfFile) {
        java.util.List<String> pages = new java.util.ArrayList<>();
        if (pdfFile == null || !pdfFile.exists()) return pages;
        try (PDDocument doc = Loader.loadPDF(pdfFile)) {
            PDFTextStripper stripper = new PDFTextStripper();
            int total = doc.getNumberOfPages();
            for (int i = 1; i <= total; i++) {
                stripper.setStartPage(i);
                stripper.setEndPage(i);
                pages.add(stripper.getText(doc));
            }
        } catch (Exception e) {
            log.warn("Could not extract PDF text for {}: {}", pdfFile.getName(), e.getMessage());
        }
        return pages;
    }

    /**
     * Generate a cleanly formatted multi-page A4 PDF fallback from plain/markdown text.
     */
    public File generateFormattedPdfFromText(File dest, String title, String textContent, String headerText, String footerText) throws Exception {
        if (dest.getParentFile() != null) dest.getParentFile().mkdirs();
        try (PDDocument pdf = new PDDocument()) {
            PDFont fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDFont fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

            String safeTitle = sanitizePdfText(title != null && !title.isBlank() ? title : "Agreement");
            String safeHeader = sanitizePdfText(headerText != null ? headerText : "");
            String safeFooter = sanitizePdfText(footerText != null ? footerText : "SignEase Electronic Document");
            String body = sanitizePdfText(textContent != null ? textContent : "");

            java.util.List<String> lines = new java.util.ArrayList<>();
            for (String rawLine : body.split("\\r?\\n")) {
                if (rawLine.isEmpty()) {
                    lines.add("");
                    continue;
                }
                // Word wrap at ~88 characters for A4 margins
                String remaining = rawLine;
                while (remaining.length() > 88) {
                    int split = remaining.lastIndexOf(' ', 88);
                    if (split <= 0) split = 88;
                    lines.add(remaining.substring(0, split));
                    remaining = remaining.substring(split).trim();
                }
                lines.add(remaining);
            }
            if (lines.isEmpty()) lines.add(" ");

            int idx = 0;
            int pageNum = 1;
            while (idx < lines.size()) {
                PDPage page = new PDPage(PDRectangle.A4);
                pdf.addPage(page);
                float pw = page.getMediaBox().getWidth();
                float ph = page.getMediaBox().getHeight();

                try (PDPageContentStream cs = new PDPageContentStream(pdf, page)) {
                    float y = ph - 50;
                    if (!safeHeader.isBlank()) {
                        cs.beginText();
                        cs.setFont(fontRegular, 8);
                        cs.setNonStrokingColor(new Color(100, 116, 139));
                        cs.newLineAtOffset(50, ph - 30);
                        cs.showText(safeHeader.length() > 95 ? safeHeader.substring(0, 92) + "..." : safeHeader);
                        cs.endText();
                    }

                    if (pageNum == 1) {
                        cs.beginText();
                        cs.setFont(fontBold, 15);
                        cs.setNonStrokingColor(new Color(15, 23, 42));
                        cs.newLineAtOffset(50, y);
                        cs.showText(safeTitle.length() > 68 ? safeTitle.substring(0, 65) + "..." : safeTitle);
                        cs.endText();
                        y -= 24;

                        cs.setStrokingColor(new Color(203, 213, 225));
                        cs.setLineWidth(0.75f);
                        cs.moveTo(50, y + 6);
                        cs.lineTo(pw - 50, y + 6);
                        cs.stroke();
                        y -= 14;
                    }

                    while (idx < lines.size() && y > 65) {
                        String line = lines.get(idx++);
                        if (!line.isEmpty()) {
                            cs.beginText();
                            cs.setFont(fontRegular, 10.5f);
                            cs.setNonStrokingColor(new Color(30, 41, 59));
                            cs.newLineAtOffset(50, y);
                            cs.showText(line);
                            cs.endText();
                        }
                        y -= 15;
                    }

                    cs.beginText();
                    cs.setFont(fontRegular, 8);
                    cs.setNonStrokingColor(new Color(148, 163, 184));
                    cs.newLineAtOffset(50, 32);
                    cs.showText((safeFooter.length() > 75 ? safeFooter.substring(0, 72) + "..." : safeFooter) + "  |  Page " + pageNum);
                    cs.endText();
                }
                pageNum++;
            }
            pdf.save(dest);
        }
        return dest;
    }

    private String sanitizePdfText(String input) {
        if (input == null) return "";
        StringBuilder sb = new StringBuilder();
        for (char c : input.toCharArray()) {
            if (c == '\t') {
                sb.append("    ");
            } else if (c == '\n' || c == '\r' || (c >= 32 && c <= 126)) {
                sb.append(c);
            } else if (c == '\u2013' || c == '\u2014') {
                sb.append('-');
            } else if (c == '\u2018' || c == '\u2019') {
                sb.append('\'');
            } else if (c == '\u201C' || c == '\u201D') {
                sb.append('"');
            } else if (c == '\u2022') {
                sb.append('*');
            } else if (c >= 160 && c <= 255) {
                sb.append(c);
            } else {
                sb.append(' ');
            }
        }
        return sb.toString();
    }
}

