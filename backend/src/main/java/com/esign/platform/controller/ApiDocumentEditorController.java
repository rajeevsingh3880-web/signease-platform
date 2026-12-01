package com.esign.platform.controller;

import com.esign.platform.model.User;
import com.esign.platform.service.AuthService;
import com.esign.platform.service.DocumentEditorService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/editor")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class ApiDocumentEditorController {

    private final DocumentEditorService editorService;
    private final AuthService authService;

    @GetMapping("/documents/{id}")
    public ResponseEntity<?> openDocumentInEditor(@PathVariable("id") UUID id, HttpServletRequest request) {
        try {
            User user = authService.getCurrentUser()
                    .orElseThrow(() -> new IllegalStateException("Unauthorized"));
            return ResponseEntity.ok(editorService.openInEditor(id, user, request.getRemoteAddr(), request.getHeader("User-Agent")));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping(value = "/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> createDocumentFromEditor(
            @RequestParam("title") String title,
            @RequestParam(value = "sourceFormat", defaultValue = "RICH_TEXT") String sourceFormat,
            @RequestParam(value = "editorContent", required = false) String editorContent,
            @RequestParam(value = "plainTextFallback", required = false) String plainTextFallback,
            @RequestParam(value = "headerText", required = false) String headerText,
            @RequestParam(value = "footerText", required = false) String footerText,
            @RequestParam(value = "changeSummary", required = false) String changeSummary,
            @RequestParam(value = "file", required = false) MultipartFile file,
            HttpServletRequest request) {
        try {
            User user = authService.getCurrentUser()
                    .orElseThrow(() -> new IllegalStateException("Unauthorized"));
            return ResponseEntity.ok(editorService.createFromEditor(
                    title, sourceFormat, editorContent, plainTextFallback, headerText, footerText, changeSummary,
                    file, user, request.getRemoteAddr(), request.getHeader("User-Agent")
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping(value = "/documents/{id}/versions", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> saveDocumentVersion(
            @PathVariable("id") UUID id,
            @RequestParam(value = "title", required = false) String title,
            @RequestParam(value = "sourceFormat", defaultValue = "RICH_TEXT") String sourceFormat,
            @RequestParam(value = "editorContent", required = false) String editorContent,
            @RequestParam(value = "plainTextFallback", required = false) String plainTextFallback,
            @RequestParam(value = "headerText", required = false) String headerText,
            @RequestParam(value = "footerText", required = false) String footerText,
            @RequestParam(value = "changeSummary", required = false) String changeSummary,
            @RequestParam(value = "file", required = false) MultipartFile file,
            HttpServletRequest request) {
        try {
            User user = authService.getCurrentUser()
                    .orElseThrow(() -> new IllegalStateException("Unauthorized"));
            return ResponseEntity.ok(editorService.saveNewVersion(
                    id, title, sourceFormat, editorContent, plainTextFallback, headerText, footerText, changeSummary,
                    file, user, request.getRemoteAddr(), request.getHeader("User-Agent")
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/documents/{id}/submit-for-signing")
    public ResponseEntity<?> submitForSigning(@PathVariable("id") UUID id, HttpServletRequest request) {
        try {
            User user = authService.getCurrentUser()
                    .orElseThrow(() -> new IllegalStateException("Unauthorized"));
            return ResponseEntity.ok(editorService.freezeAndPrepareSigning(id, user, request.getRemoteAddr(), request.getHeader("User-Agent")));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/documents/{id}/clone")
    public ResponseEntity<?> cloneAsNewDraft(@PathVariable("id") UUID id, HttpServletRequest request) {
        try {
            User user = authService.getCurrentUser()
                    .orElseThrow(() -> new IllegalStateException("Unauthorized"));
            return ResponseEntity.ok(editorService.cloneAsNewDraft(id, user, request.getRemoteAddr(), request.getHeader("User-Agent")));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/documents/{id}/file")
    public ResponseEntity<Resource> streamDocumentFile(@PathVariable("id") UUID id) {
        User user = authService.getCurrentUser()
                .orElseThrow(() -> new IllegalStateException("Unauthorized"));
        Resource resource = editorService.getActiveDocumentFile(id, user);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .body(resource);
    }

    @GetMapping("/documents/{id}/versions/{versionId}/download")
    public ResponseEntity<Resource> downloadVersion(@PathVariable("id") UUID id,
                                                    @PathVariable("versionId") UUID versionId) {
        User user = authService.getCurrentUser()
                .orElseThrow(() -> new IllegalStateException("Unauthorized"));
        Resource resource = editorService.getVersionResource(id, versionId, user);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename("version_" + versionId + ".pdf", StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(resource);
    }
}
