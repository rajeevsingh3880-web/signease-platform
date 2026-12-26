package com.esign.platform.service;

import com.esign.platform.exception.ResourceNotFoundException;
import com.esign.platform.model.Document;
import com.esign.platform.model.DocumentVersion;
import com.esign.platform.model.User;
import com.esign.platform.repository.DocumentRepository;
import com.esign.platform.repository.DocumentVersionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class DocumentEditorService {

    private final DocumentRepository documentRepository;
    private final DocumentVersionRepository versionRepository;
    private final HashService hashService;
    private final PdfService pdfService;
    private final AuditService auditService;

    @Value("${app.upload.dir:./uploads}")
    private String uploadDir;

    /**
     * Enforce strict tenant & owner isolation for every editor operation.
     */
    public void verifyAccess(Document doc, User user) {
        if (user == null) {
            throw new IllegalStateException("Unauthorized access.");
        }
        boolean isOwner = doc.getUploadedBy() != null && doc.getUploadedBy().getId().equals(user.getId());
        boolean isSuperAdmin = user.getRole() == User.Role.MASTER_ADMIN;
        boolean isSameOrgAdmin = user.getRole() == User.Role.COMPANY_ADMIN
                && doc.getOrganization() != null && user.getOrganization() != null
                && doc.getOrganization().getId().equals(user.getOrganization().getId());

        if (!isOwner && !isSuperAdmin && !isSameOrgAdmin) {
            throw new IllegalArgumentException("Access denied: you do not have permission to edit or view this document.");
        }
    }

    @Transactional
    public Map<String, Object> openInEditor(UUID docId, User user, String ipAddress, String userAgent) throws Exception {
        Document doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(doc, user);

        if (doc.getStatus() == Document.Status.COMPLETED) {
            throw new IllegalStateException("Completed and sealed documents cannot be edited. Only Draft or New documents can be edited.");
        }

        List<DocumentVersion> versions = versionRepository.findByDocumentOrderByVersionNumberDesc(doc);

        // If document was uploaded via regular upload without an initial DocumentVersion yet, create immutable v1 snapshot
        if (versions.isEmpty()) {
            File currentFile = new File(doc.getFilePath());
            File versionDir = new File(uploadDir, "versions");
            if (!versionDir.exists()) versionDir.mkdirs();

            String vFileName = doc.getId() + "_v1_" + sanitizeFileName(doc.getFileName());
            File vFile = new File(versionDir, vFileName);
            if (currentFile.exists()) {
                Files.copy(currentFile.toPath(), vFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }

            List<String> pdfTextPages = currentFile.exists() ? pdfService.extractPdfPagesText(currentFile) : List.of();
            String initialText = String.join("\n\n--- Page Break ---\n\n", pdfTextPages);

            DocumentVersion v1 = DocumentVersion.builder()
                    .document(doc)
                    .versionNumber(1)
                    .title(doc.getTitle())
                    .fileName(doc.getFileName())
                    .filePath(vFile.exists() ? vFile.getAbsolutePath() : doc.getFilePath())
                    .sourceFormat("PDF")
                    .editorContent(initialText)
                    .fileSize(doc.getFileSize())
                    .sha256Hash(doc.getOriginalHash())
                    .changeSummary("Initial uploaded file")
                    .frozen(!doc.isEditable())
                    .createdBy(doc.getUploadedBy())
                    .build();
            versionRepository.save(v1);
            versions = versionRepository.findByDocumentOrderByVersionNumberDesc(doc);
        }

        auditService.logAction(
                doc,
                null,
                user,
                "document.opened_in_editor",
                "DOCUMENT",
                doc.getId().toString(),
                "Opened document in embedded editor (Status: " + doc.getStatus() + ")",
                ipAddress,
                userAgent
        );

        return buildEditorPayload(doc, versions);
    }

    @Transactional
    public Map<String, Object> createFromEditor(String title,
                                                String sourceFormat,
                                                String editorContent,
                                                String plainTextFallback,
                                                String headerText,
                                                String footerText,
                                                String changeSummary,
                                                MultipartFile pdfFile,
                                                User user,
                                                String ipAddress,
                                                String userAgent) throws Exception {

        String cleanTitle = (title != null && !title.isBlank()) ? title.trim() : "Untitled Agreement";
        String format = (sourceFormat != null && !sourceFormat.isBlank()) ? sourceFormat.trim().toUpperCase() : "RICH_TEXT";

        File docsDir = new File(uploadDir, "documents");
        File versionsDir = new File(uploadDir, "versions");
        if (!docsDir.exists()) docsDir.mkdirs();
        if (!versionsDir.exists()) versionsDir.mkdirs();

        String baseName = sanitizeFileName(cleanTitle.replaceAll("\\s+", "_"));
        if (!baseName.toLowerCase().endsWith(".pdf")) baseName += ".pdf";

        File activeDocFile = new File(docsDir, UUID.randomUUID() + "_" + baseName);
        if (pdfFile != null && !pdfFile.isEmpty()) {
            try (InputStream is = pdfFile.getInputStream(); OutputStream os = new FileOutputStream(activeDocFile)) {
                is.transferTo(os);
            }
        } else {
            pdfService.generateFormattedPdfFromText(activeDocFile, cleanTitle, plainTextFallback, headerText, footerText);
        }

        String hash = hashService.computeFileSha256(activeDocFile);
        int pageCount = pdfService.getPageCount(activeDocFile);
        long fileSize = activeDocFile.length();
        byte[] pdfBytes = Files.readAllBytes(activeDocFile.toPath());

        Document doc = Document.builder()
                .organization(user.getOrganization())
                .title(cleanTitle)
                .description("Created in Embedded Document Editor (" + format + ")")
                .fileName(baseName)
                .filePath(activeDocFile.getAbsolutePath())
                .fileContent(pdfBytes)
                .fileSize(fileSize)
                .mimeType("application/pdf")
                .pageCount(pageCount)
                .status(Document.Status.DRAFT)
                .originalHash(hash)
                .sequentialSigning(false)
                .uploadedBy(user)
                .expiryDate(LocalDateTime.now().plusDays(30))
                .build();

        Document savedDoc = documentRepository.save(doc);

        File versionFile = new File(versionsDir, savedDoc.getId() + "_v1_" + baseName);
        Files.copy(activeDocFile.toPath(), versionFile.toPath(), StandardCopyOption.REPLACE_EXISTING);

        DocumentVersion v1 = DocumentVersion.builder()
                .document(savedDoc)
                .versionNumber(1)
                .title(cleanTitle)
                .fileName(baseName)
                .filePath(versionFile.getAbsolutePath())
                .sourceFormat(format)
                .editorContent(editorContent)
                .headerText(headerText)
                .footerText(footerText)
                .fileSize(fileSize)
                .sha256Hash(hash)
                .changeSummary(changeSummary != null && !changeSummary.isBlank() ? changeSummary : "Initial draft v1")
                .frozen(false)
                .createdBy(user)
                .build();
        versionRepository.save(v1);

        auditService.logAction(
                savedDoc,
                null,
                user,
                "document.created",
                "DOCUMENT",
                savedDoc.getId().toString(),
                "Created draft in Document Editor (Format: " + format + ", SHA-256: " + hash + ")",
                ipAddress,
                userAgent
        );
        auditService.logAction(
                savedDoc,
                null,
                user,
                "document.version_created",
                "DOCUMENT_VERSION",
                v1.getId().toString(),
                "Version v1 created (" + v1.getChangeSummary() + ")",
                ipAddress,
                userAgent
        );

        return buildEditorPayload(savedDoc, List.of(v1));
    }

    @Transactional
    public Map<String, Object> saveNewVersion(UUID docId,
                                              String title,
                                              String sourceFormat,
                                              String editorContent,
                                              String plainTextFallback,
                                              String headerText,
                                              String footerText,
                                              String changeSummary,
                                              MultipartFile pdfFile,
                                              User user,
                                              String ipAddress,
                                              String userAgent) throws Exception {
        Document doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(doc, user);

        if (!doc.isEditable()) {
            throw new IllegalStateException("This document is frozen in status " + doc.getStatus() + " and cannot be modified. Save as a new copy to create a new revision.");
        }

        String cleanTitle = (title != null && !title.isBlank()) ? title.trim() : doc.getTitle();
        String format = (sourceFormat != null && !sourceFormat.isBlank()) ? sourceFormat.trim().toUpperCase() : "RICH_TEXT";

        Optional<DocumentVersion> latestOpt = versionRepository.findTopByDocumentOrderByVersionNumberDesc(doc);
        int nextVersion = latestOpt.map(v -> v.getVersionNumber() + 1).orElse(1);

        File versionsDir = new File(uploadDir, "versions");
        File docsDir = new File(uploadDir, "documents");
        if (!versionsDir.exists()) versionsDir.mkdirs();
        if (!docsDir.exists()) docsDir.mkdirs();

        String baseName = sanitizeFileName(cleanTitle.replaceAll("\\s+", "_"));
        if (!baseName.toLowerCase().endsWith(".pdf")) baseName += ".pdf";

        // Store immutable version file (never overwrites previous versions or original template)
        File versionFile = new File(versionsDir, doc.getId() + "_v" + nextVersion + "_" + baseName);
        if (pdfFile != null && !pdfFile.isEmpty()) {
            try (InputStream is = pdfFile.getInputStream(); OutputStream os = new FileOutputStream(versionFile)) {
                is.transferTo(os);
            }
        } else {
            pdfService.generateFormattedPdfFromText(versionFile, cleanTitle, plainTextFallback, headerText, footerText);
        }

        // Also write a separate working draft file path so active signing uses the latest revision
        File activeDraftFile = new File(docsDir, UUID.randomUUID() + "_" + baseName);
        Files.copy(versionFile.toPath(), activeDraftFile.toPath(), StandardCopyOption.REPLACE_EXISTING);

        String hash = hashService.computeFileSha256(versionFile);
        int pageCount = pdfService.getPageCount(versionFile);
        long fileSize = versionFile.length();
        byte[] pdfBytes = Files.readAllBytes(activeDraftFile.toPath());

        doc.setTitle(cleanTitle);
        doc.setFileName(baseName);
        doc.setFilePath(activeDraftFile.getAbsolutePath());
        doc.setFileContent(pdfBytes);
        doc.setFileSize(fileSize);
        doc.setPageCount(pageCount);
        doc.setOriginalHash(hash);
        documentRepository.save(doc);

        DocumentVersion savedVersion = DocumentVersion.builder()
                .document(doc)
                .versionNumber(nextVersion)
                .title(cleanTitle)
                .fileName(baseName)
                .filePath(versionFile.getAbsolutePath())
                .sourceFormat(format)
                .editorContent(editorContent)
                .headerText(headerText)
                .footerText(footerText)
                .fileSize(fileSize)
                .sha256Hash(hash)
                .changeSummary(changeSummary != null && !changeSummary.isBlank() ? changeSummary : ("Saved revision v" + nextVersion))
                .frozen(false)
                .createdBy(user)
                .build();
        versionRepository.save(savedVersion);

        auditService.logAction(
                doc,
                null,
                user,
                "document.draft_saved",
                "DOCUMENT",
                doc.getId().toString(),
                "Saved draft v" + nextVersion + " (SHA-256: " + hash + ")",
                ipAddress,
                userAgent
        );
        auditService.logAction(
                doc,
                null,
                user,
                "document.version_created",
                "DOCUMENT_VERSION",
                savedVersion.getId().toString(),
                "Version v" + nextVersion + ": " + savedVersion.getChangeSummary(),
                ipAddress,
                userAgent
        );

        List<DocumentVersion> versions = versionRepository.findByDocumentOrderByVersionNumberDesc(doc);
        return buildEditorPayload(doc, versions);
    }

    @Transactional
    public Map<String, Object> freezeAndPrepareSigning(UUID docId, User user, String ipAddress, String userAgent) {
        Document doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(doc, user);

        Optional<DocumentVersion> latestOpt = versionRepository.findTopByDocumentOrderByVersionNumberDesc(doc);
        if (latestOpt.isPresent()) {
            DocumentVersion latest = latestOpt.get();
            latest.setFrozen(true);
            versionRepository.save(latest);
        }

        auditService.logAction(
                doc,
                null,
                user,
                "document.submitted_from_editor",
                "DOCUMENT",
                doc.getId().toString(),
                "Finalized version locked for signing workflow (SHA-256: " + doc.getOriginalHash() + ")",
                ipAddress,
                userAgent
        );

        return Map.of(
                "success", true,
                "documentId", doc.getId(),
                "title", doc.getTitle(),
                "originalHash", doc.getOriginalHash() != null ? doc.getOriginalHash() : "",
                "message", "Document version finalized and ready for signatory assignment."
        );
    }

    @Transactional
    public Map<String, Object> cloneAsNewDraft(UUID sourceDocId, User user, String ipAddress, String userAgent) throws Exception {
        Document source = documentRepository.findById(sourceDocId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(source, user);

        if (source.getStatus() == Document.Status.COMPLETED) {
            throw new IllegalStateException("Completed and sealed documents cannot be edited. Only Draft or New documents can be edited.");
        }

        Optional<DocumentVersion> latestOpt = versionRepository.findTopByDocumentOrderByVersionNumberDesc(source);
        File sourceFile = new File(latestOpt.map(DocumentVersion::getFilePath).orElse(source.getFilePath()));

        File docsDir = new File(uploadDir, "documents");
        File versionsDir = new File(uploadDir, "versions");
        if (!docsDir.exists()) docsDir.mkdirs();
        if (!versionsDir.exists()) versionsDir.mkdirs();

        String newTitle = source.getTitle() + " (Revised Copy)";
        String baseName = sanitizeFileName(newTitle.replaceAll("\\s+", "_")) + ".pdf";
        File newDocFile = new File(docsDir, UUID.randomUUID() + "_" + baseName);

        if (sourceFile.exists()) {
            Files.copy(sourceFile.toPath(), newDocFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } else {
            pdfService.generateFormattedPdfFromText(newDocFile, newTitle, latestOpt.map(DocumentVersion::getEditorContent).orElse(""), null, null);
        }

        String hash = hashService.computeFileSha256(newDocFile);
        byte[] pdfBytes = Files.readAllBytes(newDocFile.toPath());
        Document clone = Document.builder()
                .organization(user.getOrganization())
                .title(newTitle)
                .description("Cloned revision from " + source.getTitle())
                .fileName(baseName)
                .filePath(newDocFile.getAbsolutePath())
                .fileContent(pdfBytes)
                .fileSize(newDocFile.length())
                .mimeType("application/pdf")
                .pageCount(pdfService.getPageCount(newDocFile))
                .status(Document.Status.DRAFT)
                .originalHash(hash)
                .sequentialSigning(false)
                .uploadedBy(user)
                .expiryDate(LocalDateTime.now().plusDays(30))
                .build();
        Document savedClone = documentRepository.save(clone);

        File vFile = new File(versionsDir, savedClone.getId() + "_v1_" + baseName);
        Files.copy(newDocFile.toPath(), vFile.toPath(), StandardCopyOption.REPLACE_EXISTING);

        DocumentVersion v1 = DocumentVersion.builder()
                .document(savedClone)
                .versionNumber(1)
                .title(newTitle)
                .fileName(baseName)
                .filePath(vFile.getAbsolutePath())
                .sourceFormat(latestOpt.map(DocumentVersion::getSourceFormat).orElse("PDF"))
                .editorContent(latestOpt.map(DocumentVersion::getEditorContent).orElse(""))
                .headerText(latestOpt.map(DocumentVersion::getHeaderText).orElse(""))
                .footerText(latestOpt.map(DocumentVersion::getFooterText).orElse(""))
                .fileSize(newDocFile.length())
                .sha256Hash(hash)
                .changeSummary("Cloned editable copy from frozen document")
                .frozen(false)
                .createdBy(user)
                .build();
        versionRepository.save(v1);

        auditService.logAction(
                savedClone,
                null,
                user,
                "document.cloned_for_revision",
                "DOCUMENT",
                savedClone.getId().toString(),
                "Created editable copy from document " + source.getId(),
                ipAddress,
                userAgent
        );

        return buildEditorPayload(savedClone, List.of(v1));
    }

    public Resource getVersionResource(UUID docId, UUID versionId, User user) {
        Document doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(doc, user);

        DocumentVersion version = versionRepository.findByIdAndDocumentId(versionId, docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document version not found"));

        File file = new File(version.getFilePath());
        if (!file.exists()) {
            throw new ResourceNotFoundException("Version file not found on storage");
        }
        return new FileSystemResource(file);
    }

    public Resource getActiveDocumentFile(UUID docId, User user) {
        Document doc = documentRepository.findById(docId)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));
        verifyAccess(doc, user);

        File file = new File(doc.getFilePath());
        if (!file.exists()) {
            if (doc.getFileContent() != null && doc.getFileContent().length > 0) {
                return new ByteArrayResource(doc.getFileContent());
            }
            throw new ResourceNotFoundException("Document file not found on storage");
        }
        return new FileSystemResource(file);
    }

    private Map<String, Object> buildEditorPayload(Document doc, List<DocumentVersion> versions) {
        DocumentVersion latest = versions.isEmpty() ? null : versions.get(0);

        Map<String, Object> resp = new HashMap<>();
        resp.put("id", doc.getId());
        resp.put("title", doc.getTitle());
        resp.put("fileName", doc.getFileName());
        resp.put("status", doc.getStatus().name());
        resp.put("editable", doc.isEditable());
        resp.put("frozen", !doc.isEditable() || (latest != null && Boolean.TRUE.equals(latest.getFrozen())));
        resp.put("pageCount", doc.getPageCount());
        resp.put("originalHash", doc.getOriginalHash());
        resp.put("finalHash", doc.getFinalHash());
        resp.put("sourceFormat", latest != null ? latest.getSourceFormat() : "PDF");
        resp.put("editorContent", latest != null && latest.getEditorContent() != null ? latest.getEditorContent() : "");
        resp.put("headerText", latest != null && latest.getHeaderText() != null ? latest.getHeaderText() : "");
        resp.put("footerText", latest != null && latest.getFooterText() != null ? latest.getFooterText() : "");
        resp.put("latestVersionNumber", latest != null ? latest.getVersionNumber() : 1);

        resp.put("versions", versions.stream().map(v -> {
            Map<String, Object> vm = new HashMap<>();
            vm.put("id", v.getId());
            vm.put("versionNumber", v.getVersionNumber());
            vm.put("title", v.getTitle());
            vm.put("fileName", v.getFileName());
            vm.put("sourceFormat", v.getSourceFormat());
            vm.put("editorContent", v.getEditorContent() != null ? v.getEditorContent() : "");
            vm.put("headerText", v.getHeaderText() != null ? v.getHeaderText() : "");
            vm.put("footerText", v.getFooterText() != null ? v.getFooterText() : "");
            vm.put("fileSize", v.getFileSize());
            vm.put("sha256Hash", v.getSha256Hash());
            vm.put("changeSummary", v.getChangeSummary());
            vm.put("frozen", v.getFrozen());
            vm.put("createdBy", v.getCreatedBy() != null ? v.getCreatedBy().getFullName() : "System");
            vm.put("createdAt", v.getCreatedAt());
            return vm;
        }).toList());

        return resp;
    }

    private String sanitizeFileName(String name) {
        if (name == null || name.isBlank()) return "document.pdf";
        return name.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
