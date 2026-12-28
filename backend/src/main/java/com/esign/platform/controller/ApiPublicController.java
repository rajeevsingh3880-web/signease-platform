package com.esign.platform.controller;

import com.esign.platform.service.EmailService;
import com.esign.platform.service.WhatsAppService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/public")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
@Slf4j
public class ApiPublicController {

    private final EmailService emailService;
    private final WhatsAppService whatsAppService;
    private final ObjectMapper objectMapper;

    @Value("${app.support-email:info@aadviktechie.in}")
    private String supportInbox;

    @Value("${app.support-phone:918484956995}")
    private String supportPhone;

    @Value("${GEMINI_API_KEY:}")
    private String geminiApiKey;

    @Value("${app.whatsapp.verify-token:orders24_wa_verify_2026}")
    private String whatsappVerifyToken;

    @PostMapping("/contact")
    public ResponseEntity<?> submitContactForm(@RequestBody Map<String, String> body) {
        String name = body.getOrDefault("name", "").trim();
        String email = body.getOrDefault("email", "").trim();
        String phone = body.getOrDefault("phone", "").trim();
        String org = body.getOrDefault("organization", "").trim();
        String topic = body.getOrDefault("topic", "General Inquiry").trim();
        String message = body.getOrDefault("message", "").trim();

        if (name.isBlank() || email.isBlank() || message.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Name, email, and message are required."));
        }

        String subject = "[SignEase Contact] " + topic + " - " + name;
        String plain = "New Contact Form Submission on SignEase:\n\n"
                + "Name: " + name + "\n"
                + "Email: " + email + "\n"
                + "Phone: " + (phone.isBlank() ? "N/A" : phone) + "\n"
                + "Organization: " + (org.isBlank() ? "N/A" : org) + "\n"
                + "Topic: " + topic + "\n\n"
                + "Message:\n" + message;

        String html = "<div style='font-family:sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:10px;'>"
                + "<h3 style='color:#0d6efd;margin-top:0;'>New SignEase Inquiry (" + escapeHtml(topic) + ")</h3>"
                + "<p><strong>Name:</strong> " + escapeHtml(name) + "<br>"
                + "<strong>Email:</strong> " + escapeHtml(email) + "<br>"
                + "<strong>Phone:</strong> " + escapeHtml(phone.isBlank() ? "N/A" : phone) + "<br>"
                + "<strong>Organization:</strong> " + escapeHtml(org.isBlank() ? "N/A" : org) + "</p>"
                + "<div style='background:#f8fafc;padding:12px;border-left:4px solid #0d6efd;white-space:pre-wrap;'>" + escapeHtml(message) + "</div>"
                + "</div>";

        boolean emailSent = false;
        try {
            emailSent = emailService.dispatchEmail(supportInbox, subject, plain, html);
        } catch (Exception e) {
            log.warn("Contact email dispatch warning: {}", e.getMessage());
        }

        String waText = "📩 *New SignEase Contact Inquiry*\n\n"
                + "*Topic:* " + topic + "\n"
                + "*Name:* " + name + "\n"
                + "*Email:* " + email + "\n"
                + (!phone.isBlank() ? "*Phone:* " + phone + "\n" : "")
                + (!org.isBlank() ? "*Company:* " + org + "\n" : "")
                + "\n*Message:*\n" + message;

        boolean waSent = false;
        try {
            if (supportPhone != null && !supportPhone.isBlank()) {
                waSent = whatsAppService.dispatchViaApi(whatsAppService.normalizePhoneNumber(supportPhone), waText);
            }
        } catch (Exception e) {
            log.warn("Contact WhatsApp dispatch warning: {}", e.getMessage());
        }

        String waUrl = whatsAppService.generateWhatsAppUrl(supportPhone, waText);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "emailSent", emailSent,
                "whatsappSent", waSent,
                "whatsappUrl", waUrl,
                "supportEmail", supportInbox,
                "message", "Thank you, " + name + "! Your inquiry has been forwarded to " + supportInbox + " (+91 84849 56995)."
        ));
    }

    @PostMapping("/ai-guide")
    public ResponseEntity<?> askAiGuider(@RequestBody Map<String, String> body) {
        String question = body.getOrDefault("question", "").trim();
        String currentRoute = body.getOrDefault("currentRoute", "#/").trim();
        if (question.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Question cannot be empty."));
        }

        if (geminiApiKey != null && !geminiApiKey.isBlank()) {
            try {
                String systemPrompt = "You are SignEase AI Guider, an official helpful assistant inside the SignEase e-Signature SaaS platform. "
                        + "Platform features: Account registration with Email OTP & password match check; Login & Email OTP password recovery; "
                        + "Two primary admin roles (MASTER_ADMIN, COMPANY_ADMIN) alongside SIGNER and VIEWER user accounts; "
                        + "Embedded DOCX & PDF Document Editor (#/editor) with Word/PDF import/export, version history, and version freeze on signing; "
                        + "Reusable legal templates (#/templates: MSA, NDA, Offer Letter, Vendor Agreement, Commercial Lease, Founder IP); "
                        + "Upload & Send (#/send) with Delivery Channel auto-syncing to OTP (Email OTP, WhatsApp OTP, Aadhaar e-Sign), and Allowed Signature Mode restrictions (Draw Only, Type Only, Upload Only, Aadhaar Only, or All); "
                        + "Receiver Signing Portal (#/sign/{token}) with OTP, Draw/Type/Upload/Aadhaar e-Sign, and Decline modal with reason; "
                        + "Dashboard (#/dashboard) with countable Timestamp dropdown and Pending/Completed KPIs; Reports (#/reports) with CSV Download; "
                        + "Legal compliance under Indian IT Act 2000 Section 5 & 10A, Section 3A Aadhaar e-Sign, and SHA-256 Completion Certificates. "
                        + "Current user route: " + currentRoute + ". Answer clearly, concisely, and step-by-step for any question.";

                Map<String, Object> payload = Map.of(
                        "contents", List.of(Map.of(
                                "role", "user",
                                "parts", List.of(Map.of("text", systemPrompt + "\n\nUser Question: " + question))
                        ))
                );

                HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + geminiApiKey.trim()))
                        .timeout(Duration.ofSeconds(12))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                        .build();

                HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    JsonNode root = objectMapper.readTree(resp.body());
                    String answer = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
                    if (!answer.isBlank()) {
                        return ResponseEntity.ok(Map.of("mode", "LLM", "answer", answer.trim()));
                    }
                }
            } catch (Exception e) {
                log.debug("LLM fallback to local guider engine: {}", e.getMessage());
            }
        }

        return ResponseEntity.ok(Map.of("mode", "LOCAL_ENGINE"));
    }

    @GetMapping("/whatsapp/webhook")
    public ResponseEntity<String> verifyMetaWebhook(
            @RequestParam(name = "hub.mode", required = false) String mode,
            @RequestParam(name = "hub.verify_token", required = false) String verifyToken,
            @RequestParam(name = "hub.challenge", required = false) String challenge) {
        if ("subscribe".equals(mode) && whatsappVerifyToken != null && whatsappVerifyToken.equals(verifyToken)) {
            return ResponseEntity.ok(challenge != null ? challenge : "");
        }
        return ResponseEntity.status(403).body("Forbidden");
    }

    @PostMapping("/whatsapp/webhook")
    public ResponseEntity<?> receiveMetaWebhook(@RequestBody(required = false) Map<String, Object> payload) {
        log.info("Received Meta WhatsApp webhook callback: {}", payload != null ? payload.keySet() : "empty");
        return ResponseEntity.ok(Map.of("status", "received"));
    }

    private String escapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
