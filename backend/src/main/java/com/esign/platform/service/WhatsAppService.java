package com.esign.platform.service;

import com.esign.platform.model.SignerInvite;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class WhatsAppService {

    private final ObjectMapper objectMapper;

    @Value("${app.whatsapp.enabled:true}")
    private boolean enabled;

    @Value("${app.whatsapp.api-url:https://graph.facebook.com/v25.0}")
    private String apiUrl;

    @Value("${app.whatsapp.api-token:}")
    private String apiToken;

    @Value("${app.whatsapp.phone-number-id:}")
    private String phoneNumberId;

    @Value("${app.whatsapp.template-invite:}")
    private String templateInvite;

    @Value("${app.whatsapp.template-otp:}")
    private String templateOtp;

    @Value("${app.whatsapp.template-completed:}")
    private String templateCompleted;

    @Value("${app.whatsapp.template-lang:en_US}")
    private String templateLang;

    @Value("${app.whatsapp.template-otp-button:false}")
    private boolean templateOtpButton;

    @Value("${app.whatsapp.bridge-url:}")
    private String bridgeUrl;

    @Value("${app.whatsapp.bridge-secret:}")
    private String bridgeSecret;

    @Value("${app.base-url:http://localhost:8080}")
    private String baseUrl;

    private record DispatchResult(boolean dispatched, String channel, String error) {}

    private boolean hasMetaCredentials() {
        return apiToken != null && !apiToken.isBlank()
                && phoneNumberId != null && !phoneNumberId.isBlank();
    }

    /**
     * Clean and format phone number for international WhatsApp delivery (E.164 digits without + or spaces).
     * Defaults to India (91) prefix if 10 digits provided.
     */
    public String normalizePhoneNumber(String rawPhone) {
        if (rawPhone == null || rawPhone.isBlank()) {
            return "";
        }
        String digits = rawPhone.replaceAll("[^0-9]", "");
        if (digits.length() == 10) {
            digits = "91" + digits;
        }
        return digits;
    }

    /**
     * Generate universal WhatsApp Click-to-Chat URL (works on WhatsApp Web, Android, iOS, and Desktop)
     */
    public String generateWhatsAppUrl(String phone, String message) {
        String cleanPhone = normalizePhoneNumber(phone);
        String encodedMsg = URLEncoder.encode(message, StandardCharsets.UTF_8);
        if (cleanPhone.isBlank()) {
            return "https://api.whatsapp.com/send?text=" + encodedMsg;
        }
        return "https://api.whatsapp.com/send?phone=" + cleanPhone + "&text=" + encodedMsg;
    }

    /**
     * Dispatch plain text message via Meta Cloud API (primary) or optional bridge fallback.
     */
    public boolean dispatchViaApi(String cleanPhone, String message) {
        return dispatchWithOptionalTemplate(cleanPhone, null, List.of(), false, message).dispatched();
    }

    private DispatchResult dispatchWithOptionalTemplate(String cleanPhone,
                                                        String templateName,
                                                        List<String> templateParams,
                                                        boolean includeAuthButton,
                                                        String fallbackPlainMessage) {
        if (!enabled || cleanPhone.isBlank()) {
            return new DispatchResult(false, "disabled", "WhatsApp delivery is disabled or phone number is blank.");
        }

        // 1. Prioritize Live Meta WhatsApp Cloud API (v25.0)
        if (hasMetaCredentials()) {
            if (templateName != null && !templateName.isBlank()) {
                DispatchResult tplResult = sendMetaTemplate(cleanPhone, templateName.trim(), templateParams, includeAuthButton);
                if (tplResult.dispatched()) {
                    return tplResult;
                }
                log.warn("Meta template '{}' failed for {}: {}. Checking plain text fallback...", templateName, cleanPhone, tplResult.error());
            }

            if (fallbackPlainMessage != null && !fallbackPlainMessage.isBlank()) {
                return sendMetaText(cleanPhone, fallbackPlainMessage);
            }
            return new DispatchResult(false, "meta", "No message payload available.");
        }

        // 2. Optional self-hosted bridge if Meta credentials are not provided
        if (bridgeUrl != null && !bridgeUrl.isBlank() && fallbackPlainMessage != null && !fallbackPlainMessage.isBlank()) {
            return dispatchViaBridge(cleanPhone, fallbackPlainMessage);
        }

        log.info("Meta WhatsApp Cloud API credentials not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).");
        return new DispatchResult(false, "unconfigured", "Meta WhatsApp credentials are not configured.");
    }

    private DispatchResult sendMetaTemplate(String cleanPhone,
                                            String templateName,
                                            List<String> params,
                                            boolean includeAuthButton) {
        String primaryLang = (templateLang != null && !templateLang.isBlank()) ? templateLang.trim() : "en_US";
        String altLang = "en_US".equalsIgnoreCase(primaryLang) ? "en" : "en_US";

        DispatchResult result = sendMetaTemplateWithLang(cleanPhone, templateName, params, includeAuthButton, primaryLang);
        if (result.dispatched()) {
            return result;
        }

        if (result.error() != null && result.error().contains("(132001)")) {
            log.info("Retrying Meta template '{}' with alternate English locale '{}' for {}", templateName, altLang, cleanPhone);
            DispatchResult retry = sendMetaTemplateWithLang(cleanPhone, templateName, params, includeAuthButton, altLang);
            if (retry.dispatched()) {
                return retry;
            }

            // Also handle accidental trailing underscore mismatch (e.g. esign_document_sent vs esign_document_sent_)
            String altTemplateName = templateName.endsWith("_")
                    ? templateName.substring(0, templateName.length() - 1)
                    : templateName + "_";
            if (!altTemplateName.isBlank()) {
                log.info("Retrying alternate Meta template name '{}' ({}) for {}", altTemplateName, primaryLang, cleanPhone);
                DispatchResult altNameRes = sendMetaTemplateWithLang(cleanPhone, altTemplateName, params, includeAuthButton, primaryLang);
                if (altNameRes.dispatched()) {
                    return altNameRes;
                }
            }
        }
        return result;
    }

    private DispatchResult sendMetaTemplateWithLang(String cleanPhone,
                                                    String templateName,
                                                    List<String> params,
                                                    boolean includeAuthButton,
                                                    String lang) {
        Map<String, Object> templateObj = new HashMap<>();
        templateObj.put("name", templateName);
        templateObj.put("language", Map.of("code", lang));

        // hello_world has 0 parameters; custom Utility/Authentication templates map {{1}}, {{2}}, ...
        if (!"hello_world".equalsIgnoreCase(templateName) && params != null && !params.isEmpty()) {
            List<Map<String, Object>> components = new ArrayList<>();

            List<Map<String, Object>> bodyParams = new ArrayList<>();
            for (String p : params) {
                bodyParams.add(Map.of("type", "text", "text", sanitizeTemplateParam(p)));
            }
            components.add(Map.of("type", "body", "parameters", bodyParams));

            if (includeAuthButton) {
                components.add(Map.of(
                        "type", "button",
                        "sub_type", "url",
                        "index", "0",
                        "parameters", List.of(Map.of("type", "text", "text", sanitizeTemplateParam(params.get(0))))
                ));
            }
            templateObj.put("components", components);
        }

        Map<String, Object> payload = new HashMap<>();
        payload.put("messaging_product", "whatsapp");
        payload.put("recipient_type", "individual");
        payload.put("to", cleanPhone);
        payload.put("type", "template");
        payload.put("template", templateObj);

        return postToMetaGraphApi(cleanPhone, payload, "template:" + templateName);
    }

    private String sanitizeTemplateParam(String raw) {
        if (raw == null) return "-";
        String cleaned = raw.replaceAll("[\\r\\n\\t]+", " ").replaceAll(" {2,}", " ").trim();
        return cleaned.isBlank() ? "-" : cleaned;
    }

    private DispatchResult sendMetaText(String cleanPhone, String message) {
        Map<String, Object> textObj = new HashMap<>();
        textObj.put("preview_url", true);
        textObj.put("body", message);

        Map<String, Object> payload = new HashMap<>();
        payload.put("messaging_product", "whatsapp");
        payload.put("recipient_type", "individual");
        payload.put("to", cleanPhone);
        payload.put("type", "text");
        payload.put("text", textObj);

        return postToMetaGraphApi(cleanPhone, payload, "text");
    }

    private DispatchResult postToMetaGraphApi(String cleanPhone, Map<String, Object> payload, String kind) {
        try {
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(10))
                    .build();

            String baseGraphUrl = (apiUrl != null && !apiUrl.isBlank())
                    ? apiUrl.trim().replaceAll("/+$", "")
                    : "https://graph.facebook.com/v25.0";
            String endpoint = baseGraphUrl + "/" + phoneNumberId.trim() + "/messages";
            String jsonPayload = objectMapper.writeValueAsString(payload);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + apiToken.trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonPayload, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                log.info("WhatsApp [{}] successfully dispatched via Meta Cloud API to {}", kind, cleanPhone);
                return new DispatchResult(true, "meta", null);
            }

            String errDetail = extractMetaError(response.body(), response.statusCode());
            log.warn("Meta Cloud API rejected [{}] to {}: HTTP {} - {}", kind, cleanPhone, response.statusCode(), response.body());
            return new DispatchResult(false, "meta", errDetail);
        } catch (Exception e) {
            log.warn("Error calling Meta Cloud API [{}] for {}: {}", kind, cleanPhone, e.getMessage());
            return new DispatchResult(false, "meta", e.getMessage());
        }
    }

    private String extractMetaError(String body, int statusCode) {
        try {
            JsonNode err = objectMapper.readTree(body).path("error");
            int code = err.path("code").asInt(0);
            String msg = err.path("message").asText("");
            if (code == 131047) {
                return "Meta blocked plain text outside 24h window. Set an approved template (e.g. WHATSAPP_TEMPLATE_INVITE / WHATSAPP_TEMPLATE_OTP).";
            }
            if (code == 132001) {
                return "Meta API (132001): Template not found on Phone ID " + phoneNumberId + ". Verify the template is Approved inside the exact WhatsApp Business Account owning " + phoneNumberId + ".";
            }
            if (!msg.isBlank()) {
                return "Meta API (" + code + "): " + msg;
            }
        } catch (Exception ignored) {
        }
        return "Meta API returned HTTP " + statusCode;
    }

    private DispatchResult dispatchViaBridge(String cleanPhone, String message) {
        try {
            String baseBridgeUrl = bridgeUrl.trim().replaceAll("/+$", "");
            String endpoint = baseBridgeUrl + "/send";

            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(15))
                    .build();

            Map<String, Object> payload = new HashMap<>();
            payload.put("phone", cleanPhone);
            payload.put("message", message);

            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(35))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8));

            if (bridgeSecret != null && !bridgeSecret.isBlank()) {
                reqBuilder.header("x-bridge-secret", bridgeSecret.trim());
            }

            HttpResponse<String> response = client.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                log.info("WhatsApp message dispatched via Bridge to {}", cleanPhone);
                return new DispatchResult(true, "bridge", null);
            }
            log.warn("WhatsApp Bridge rejected message to {}: HTTP {} - {}", cleanPhone, response.statusCode(), response.body());
            return new DispatchResult(false, "bridge", "Bridge HTTP " + response.statusCode());
        } catch (Exception e) {
            log.warn("Error calling WhatsApp Bridge for {}: {}", cleanPhone, e.getMessage());
            return new DispatchResult(false, "bridge", e.getMessage());
        }
    }

    /**
     * Send Signing Invitation via WhatsApp (Meta Template if configured, else text).
     * Template parameters expected: {{1}} = Signer Name, {{2}} = Document Title, {{3}} = Signing Link
     */
    public Map<String, Object> sendSigningInviteWhatsApp(SignerInvite invite, String documentTitle, String appBaseUrl) {
        String phone = invite.getPhone();
        String cleanPhone = normalizePhoneNumber(phone);
        String rootUrl = (appBaseUrl != null && !appBaseUrl.isBlank()) ? appBaseUrl : baseUrl;
        String signingUrl = rootUrl + "/#/sign/" + invite.getSigningToken();

        String message = "📄 *SignEase Electronic Signature Request*\n\n" +
                "Hello *" + invite.getSignerName() + "*,\n\n" +
                "You have been requested to review and electronically sign:\n" +
                "📑 *" + documentTitle + "*\n\n" +
                "✍️ *Click here to sign directly on your phone:*\n" +
                signingUrl + "\n\n" +
                "⏱️ *Expires in 7 days*\n" +
                "🔒 *Legally Valid & Tamper-Evident* under Section 10A of the Information Technology Act (IT Act 2000).\n\n" +
                "— SignEase Secure Document Platform";

        String waUrl = generateWhatsAppUrl(cleanPhone, message);

        log.info("==================================================");
        log.info(">>> WHATSAPP SIGNING INVITATION DISPATCH:");
        log.info(">>> Recipient: {} ({})", invite.getSignerName(), cleanPhone);
        log.info(">>> Document: {}", documentTitle);
        log.info(">>> Signing Link: {}", signingUrl);
        log.info("==================================================");

        DispatchResult res = dispatchWithOptionalTemplate(
                cleanPhone,
                templateInvite,
                List.of(
                        invite.getSignerName() != null ? invite.getSignerName() : "Signer",
                        documentTitle != null ? documentTitle : "Document",
                        signingUrl
                ),
                false,
                message
        );

        Map<String, Object> result = new HashMap<>();
        result.put("success", true);
        result.put("apiDispatched", res.dispatched());
        result.put("channel", res.channel());
        result.put("phone", cleanPhone);
        if (!res.dispatched() && res.error() != null) {
            result.put("apiError", res.error());
        }
        if (!res.dispatched()) {
            result.put("whatsappUrl", waUrl);
        }
        result.put("message", res.dispatched()
                ? "WhatsApp signing invitation sent directly via Meta Cloud API!"
                : "WhatsApp invitation generated (Meta API did not confirm delivery: " + (res.error() != null ? res.error() : "check template/credentials") + ").");
        return result;
    }

    /**
     * Send Signer Identity Verification OTP via WhatsApp (Meta OTP/Auth Template if configured, else text).
     * Template parameters expected: {{1}} = 6-digit OTP code
     */
    public Map<String, Object> sendVerificationOtpWhatsApp(SignerInvite invite, String otpCode) {
        String phone = invite.getPhone();
        String cleanPhone = normalizePhoneNumber(phone);

        String message = "🔐 *SignEase Identity Verification Code*\n\n" +
                "Hello *" + invite.getSignerName() + "*,\n\n" +
                "Your 6-digit WhatsApp verification OTP for electronic signing is:\n\n" +
                "👉 *" + otpCode + "* 👈\n\n" +
                "⏱️ This code is valid for *10 minutes*.\n" +
                "⚠️ Do not share this code with anyone. SignEase representatives will never ask for your code.\n\n" +
                "— SignEase Security";

        String waUrl = generateWhatsAppUrl(cleanPhone, message);

        log.info("==================================================");
        log.info(">>> WHATSAPP IDENTITY VERIFICATION OTP: [{}] for {} ({})", otpCode, invite.getSignerName(), cleanPhone);
        log.info("==================================================");

        DispatchResult res = dispatchWithOptionalTemplate(
                cleanPhone,
                templateOtp,
                List.of(otpCode),
                templateOtpButton,
                message
        );

        Map<String, Object> result = new HashMap<>();
        result.put("success", true);
        result.put("apiDispatched", res.dispatched());
        result.put("channel", res.channel());
        result.put("phone", cleanPhone);
        if (!res.dispatched()) {
            if (res.error() != null) {
                result.put("apiError", res.error());
            }
            if (!hasMetaCredentials()) {
                result.put("whatsappUrl", waUrl);
            }
        }
        result.put("message", res.dispatched()
                ? "A 6-digit verification code has been sent to your WhatsApp (" + (phone != null ? phone : cleanPhone) + ")."
                : "OTP generated, but Meta WhatsApp delivery needs attention: " + (res.error() != null ? res.error() : "check Meta template setup."));
        return result;
    }

    /**
     * Send Document Completion Notification via WhatsApp
     */
    @Async
    public void sendDocumentCompletedWhatsApp(SignerInvite invite, String documentTitle, String verifyUrl) {
        String phone = invite.getPhone();
        String cleanPhone = normalizePhoneNumber(phone);
        if (cleanPhone.isBlank()) return;

        String message = "✅ *SignEase Document Completed & Sealed*\n\n" +
                "Hello *" + invite.getSignerName() + "*,\n\n" +
                "The document *" + documentTitle + "* has been completed, digitally signed, and sealed.\n\n" +
                "🔍 *Verify Audit Certificate & Integrity:*\n" +
                verifyUrl + "\n\n" +
                "A copy has also been archived in your secure dashboard.\n\n" +
                "— SignEase Document Platform";

        log.info(">>> WhatsApp Document Completion dispatched to {}: {}", cleanPhone, documentTitle);
        dispatchWithOptionalTemplate(
                cleanPhone,
                templateCompleted,
                List.of(
                        invite.getSignerName() != null ? invite.getSignerName() : "Signer",
                        documentTitle != null ? documentTitle : "Document",
                        verifyUrl != null ? verifyUrl : ""
                ),
                false,
                message
        );
    }
}
