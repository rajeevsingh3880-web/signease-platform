package com.esign.platform.service;

import com.esign.platform.model.User;
import com.esign.platform.model.WalletAccount;
import com.esign.platform.model.WalletBalance;
import com.esign.platform.model.WalletTransaction;
import com.esign.platform.repository.UserRepository;
import com.esign.platform.repository.WalletAccountRepository;
import com.esign.platform.repository.WalletBalanceRepository;
import com.esign.platform.repository.WalletTransactionRepository;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class WalletService {

    public static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    public static final DateTimeFormatter IST_DATE_TIME_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm");
    public static final DateTimeFormatter IST_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private final WalletAccountRepository walletAccountRepository;
    private final WalletBalanceRepository walletBalanceRepository;
    private final WalletTransactionRepository walletTransactionRepository;
    private final UserRepository userRepository;

    @Data
    @AllArgsConstructor
    public static class PackageSpec {
        private String id;
        private String name;
        private String channel;     // WHATSAPP, SMS
        private String messageType; // SSIGN, ASIGN, NOTIFICATION
        private long units;
        private int validityDays;
        private long priceInr;
        private String tag;
    }

    @Data
    @Builder
    public static class ChargeResult {
        private boolean success;
        private String referenceId;
        private String channel;
        private String messageType;
        private long unitsCharged;
        private long balanceAfter;
        private String errorCode;   // W-03, W-04, DEACTIVATED, EXPIRED
        private String message;
    }

    private static final List<PackageSpec> PACKAGE_CATALOGUE = List.of(
            new PackageSpec("pkg_wa_ssign_starter", "WhatsApp SSign Starter", "WHATSAPP", "SSIGN", 10000L, 90, 9000L, "Starter"),
            new PackageSpec("pkg_wa_ssign_growth", "WhatsApp SSign Growth", "WHATSAPP", "SSIGN", 50000L, 180, 40000L, "Most Popular"),
            new PackageSpec("pkg_wa_asign_starter", "WhatsApp ASign Starter", "WHATSAPP", "ASIGN", 1000L, 90, 25000L, "Aadhaar Auth"),
            new PackageSpec("pkg_wa_asign_growth", "WhatsApp ASign Growth", "WHATSAPP", "ASIGN", 50000L, 180, 40000L, "Enterprise"),
            new PackageSpec("pkg_wa_notif_pack", "WhatsApp Notification Pack", "WHATSAPP", "NOTIFICATION", 20000L, 90, 16000L, "OTP & Alerts"),
            new PackageSpec("pkg_sms_ssign_bulk", "SMS SSign Bulk", "SMS", "SSIGN", 100000L, 365, 22000L, "High Volume"),
            new PackageSpec("pkg_sms_asign_starter", "SMS ASign Starter", "SMS", "ASIGN", 25000L, 90, 6000L, "Starter"),
            new PackageSpec("pkg_sms_asign_bulk", "SMS ASign Bulk", "SMS", "ASIGN", 100000L, 365, 22000L, "Annual"),
            new PackageSpec("pkg_sms_notif_bulk", "SMS Notification Bulk", "SMS", "NOTIFICATION", 50000L, 180, 12500L, "OTP & Alerts")
    );

    public LocalDate todayIst() {
        return LocalDate.now(IST_ZONE);
    }

    public LocalDateTime nowIst() {
        return LocalDateTime.now(IST_ZONE);
    }

    public List<PackageSpec> getPackageCatalogue() {
        return PACKAGE_CATALOGUE;
    }

    private long defaultThreshold(String channel, String type) {
        if ("WHATSAPP".equals(channel)) {
            return switch (type) {
                case "SSIGN", "ASIGN" -> 1000L;
                case "NOTIFICATION" -> 5000L;
                default -> 1000L;
            };
        }
        return switch (type) {
            case "SSIGN", "ASIGN" -> 2000L;
            case "NOTIFICATION" -> 5000L;
            default -> 2000L;
        };
    }

    private long defaultDailyLimit(String channel, String type) {
        if ("WHATSAPP".equals(channel)) {
            return switch (type) {
                case "SSIGN" -> 15000L;
                case "ASIGN" -> 10000L;
                case "NOTIFICATION" -> 25000L;
                default -> 15000L;
            };
        }
        return switch (type) {
            case "SSIGN" -> 30000L;
            case "ASIGN" -> 20000L;
            case "NOTIFICATION" -> 25000L;
            default -> 20000L;
        };
    }

    private long defaultMonthlyLimit(String channel, String type) {
        if ("WHATSAPP".equals(channel)) {
            return switch (type) {
                case "SSIGN" -> 300000L;
                case "ASIGN" -> 200000L;
                case "NOTIFICATION" -> 500000L;
                default -> 300000L;
            };
        }
        return switch (type) {
            case "SSIGN" -> 600000L;
            case "ASIGN" -> 300000L;
            case "NOTIFICATION" -> 500000L;
            default -> 300000L;
        };
    }

    @Transactional
    public WalletAccount getOrCreateWallet(User user) {
        if (user == null) {
            throw new IllegalArgumentException("User is required for wallet access");
        }
        Optional<WalletAccount> existing = walletAccountRepository.findByUserId(user.getId());
        if (existing.isPresent()) {
            WalletAccount account = existing.get();
            ensureSixBalancesExist(account);
            resetCountersIfNewPeriod(account);
            return account;
        }

        WalletAccount created = walletAccountRepository.save(WalletAccount.builder()
                .user(user)
                .active(true)
                .creditLimit(5000L)
                .emailSentToday(0L)
                .emailSentMonth(0L)
                .lastEmailResetDate(todayIst())
                .bannerDismissed(false)
                .build());
        ensureSixBalancesExist(created);
        return created;
    }

    private void ensureSixBalancesExist(WalletAccount wallet) {
        List<String> channels = List.of("WHATSAPP", "SMS");
        List<String> types = List.of("SSIGN", "ASIGN", "NOTIFICATION");
        LocalDate today = todayIst();

        for (String ch : channels) {
            for (String tp : types) {
                if (walletBalanceRepository.findByWalletIdAndChannelAndMessageType(wallet.getId(), ch, tp).isEmpty()) {
                    walletBalanceRepository.save(WalletBalance.builder()
                            .wallet(wallet)
                            .channel(ch)
                            .messageType(tp)
                            .units(0L)
                            .expiryDate(null)
                            .lowBalanceThreshold(defaultThreshold(ch, tp))
                            .dailyLimit(defaultDailyLimit(ch, tp))
                            .monthlyLimit(defaultMonthlyLimit(ch, tp))
                            .usedToday(0L)
                            .usedThisMonth(0L)
                            .lastUsageResetDate(today)
                            .build());
                }
            }
        }
    }

    private void resetCountersIfNewPeriod(WalletAccount account) {
        LocalDate today = todayIst();
        boolean dirty = false;
        if (account.getLastEmailResetDate() == null || !account.getLastEmailResetDate().equals(today)) {
            if (account.getLastEmailResetDate() == null ||
                    account.getLastEmailResetDate().getMonthValue() != today.getMonthValue() ||
                    account.getLastEmailResetDate().getYear() != today.getYear()) {
                account.setEmailSentMonth(0L);
            }
            account.setEmailSentToday(0L);
            account.setLastEmailResetDate(today);
            dirty = true;
        }
        if (dirty) {
            walletAccountRepository.save(account);
        }

        List<WalletBalance> balances = walletBalanceRepository.findByWalletIdOrderByChannelAscMessageTypeAsc(account.getId());
        for (WalletBalance b : balances) {
            resetBalancePeriod(b, today);
        }
    }

    private void resetBalancePeriod(WalletBalance b, LocalDate today) {
        if (b.getLastUsageResetDate() == null || !b.getLastUsageResetDate().equals(today)) {
            if (b.getLastUsageResetDate() == null ||
                    b.getLastUsageResetDate().getMonthValue() != today.getMonthValue() ||
                    b.getLastUsageResetDate().getYear() != today.getYear()) {
                b.setUsedThisMonth(0L);
            }
            b.setUsedToday(0L);
            b.setLastUsageResetDate(today);
            walletBalanceRepository.save(b);
        }
    }

    private String channelLabel(String channel) {
        return switch (channel) {
            case "WHATSAPP" -> "WhatsApp";
            case "SMS" -> "SMS";
            case "EMAIL" -> "Email";
            default -> channel;
        };
    }

    private String typeLabel(String type) {
        return switch (type) {
            case "SSIGN" -> "SSign";
            case "ASIGN" -> "ASign";
            case "NOTIFICATION" -> "Notification";
            case "FREE" -> "Free";
            default -> type;
        };
    }

    private List<WalletBalance> orderedBalances(UUID walletId) {
        List<WalletBalance> all = walletBalanceRepository.findByWalletIdOrderByChannelAscMessageTypeAsc(walletId);
        List<String> order = List.of(
                "WHATSAPP:SSIGN", "WHATSAPP:ASIGN", "WHATSAPP:NOTIFICATION",
                "SMS:SSIGN", "SMS:ASIGN", "SMS:NOTIFICATION"
        );
        Map<String, WalletBalance> byKey = all.stream()
                .collect(Collectors.toMap(b -> b.getChannel() + ":" + b.getMessageType(), b -> b, (a, c) -> a));
        List<WalletBalance> ordered = new ArrayList<>();
        for (String key : order) {
            if (byKey.containsKey(key)) {
                ordered.add(byKey.get(key));
            }
        }
        return ordered;
    }

    @Transactional
    public Map<String, Object> getOverview(User user) {
        WalletAccount wallet = getOrCreateWallet(user);
        List<WalletBalance> balances = orderedBalances(wallet.getId());
        LocalDate today = todayIst();

        long totalUnits = 0L;
        long whatsappUnits = 0L;
        long smsUnits = 0L;
        long outstandingCreditUsed = 0L;
        LocalDate soonestExpiry = null;

        List<Map<String, Object>> balanceCards = new ArrayList<>();
        List<Map<String, Object>> needsAttention = new ArrayList<>();
        List<Map<String, Object>> alertLimitRows = new ArrayList<>();

        for (WalletBalance b : balances) {
            long u = b.getUnits();
            totalUnits += u;
            if ("WHATSAPP".equals(b.getChannel())) whatsappUnits += u;
            if ("SMS".equals(b.getChannel())) smsUnits += u;
            if (u < 0) outstandingCreditUsed += Math.abs(u);

            boolean isExpired = b.getExpiryDate() != null && b.getExpiryDate().isBefore(today);
            boolean expiringSoon = b.getExpiryDate() != null && !isExpired && !b.getExpiryDate().isAfter(today.plusDays(7));
            boolean isNegative = u < 0;
            boolean isLow = !isNegative && u > 0 && u < b.getLowBalanceThreshold();
            boolean isEmptyWithZero = u == 0;

            if (b.getExpiryDate() != null && !isExpired && (soonestExpiry == null || b.getExpiryDate().isBefore(soonestExpiry))) {
                soonestExpiry = b.getExpiryDate();
            }

            String state;
            if (isNegative) state = "NEGATIVE";
            else if (isExpired) state = "EXPIRED";
            else if (expiringSoon) state = "EXPIRING_SOON";
            else if (isLow) state = "LOW";
            else if (isEmptyWithZero) state = "ZERO";
            else state = "HEALTHY";

            Map<String, Object> card = new LinkedHashMap<>();
            card.put("id", b.getId().toString());
            card.put("channel", b.getChannel());
            card.put("channelLabel", channelLabel(b.getChannel()));
            card.put("messageType", b.getMessageType());
            card.put("messageTypeLabel", typeLabel(b.getMessageType()));
            card.put("units", u);
            card.put("expiryDate", b.getExpiryDate() != null ? b.getExpiryDate().toString() : null);
            card.put("expiryFormatted", b.getExpiryDate() != null ? b.getExpiryDate().format(IST_DATE_FMT) : "No active pack");
            card.put("lowBalanceThreshold", b.getLowBalanceThreshold());
            card.put("dailyLimit", b.getDailyLimit());
            card.put("monthlyLimit", b.getMonthlyLimit());
            card.put("usedToday", b.getUsedToday());
            card.put("usedThisMonth", b.getUsedThisMonth());
            card.put("state", state);
            card.put("isNegative", isNegative);
            card.put("isLow", isLow);
            card.put("isExpired", isExpired);
            card.put("expiringSoon", expiringSoon);
            balanceCards.add(card);

            // Needs attention alerts (FRD W-01, W-02, negative balance, daily limit reached)
            if (isNegative) {
                needsAttention.add(Map.of(
                        "severity", "danger",
                        "code", "NEGATIVE_BALANCE",
                        "channel", b.getChannel(),
                        "messageType", b.getMessageType(),
                        "title", channelLabel(b.getChannel()) + " · " + typeLabel(b.getMessageType()) + " is in negative balance (" + String.format("%,d", u) + " units)",
                        "subtitle", "Drawing on your " + String.format("%,d", wallet.getCreditLimit()) + "-unit credit line. Recharge settles outstanding units first."
                ));
            } else if (isExpired && u > 0) {
                needsAttention.add(Map.of(
                        "severity", "danger",
                        "code", "EXPIRED",
                        "channel", b.getChannel(),
                        "messageType", b.getMessageType(),
                        "title", channelLabel(b.getChannel()) + " · " + typeLabel(b.getMessageType()) + " pack expired on " + b.getExpiryDate().format(IST_DATE_FMT),
                        "subtitle", "Expired credits cannot be consumed. Recharge this balance to restore sending."
                ));
            } else if (expiringSoon) {
                long daysLeft = java.time.temporal.ChronoUnit.DAYS.between(today, b.getExpiryDate());
                needsAttention.add(Map.of(
                        "severity", "warning",
                        "code", "W-02",
                        "channel", b.getChannel(),
                        "messageType", b.getMessageType(),
                        "title", channelLabel(b.getChannel()) + " · " + typeLabel(b.getMessageType()) + " credits expire in " + daysLeft + (daysLeft == 1 ? " day" : " days") + " (" + b.getExpiryDate().format(IST_DATE_FMT) + ")",
                        "subtitle", "Recharge before expiry to extend validity for remaining units."
                ));
            } else if (isLow) {
                needsAttention.add(Map.of(
                        "severity", "warning",
                        "code", "W-01",
                        "channel", b.getChannel(),
                        "messageType", b.getMessageType(),
                        "title", "Low balance alert: " + channelLabel(b.getChannel()) + " · " + typeLabel(b.getMessageType()) + " has dropped below " + String.format("%,d", b.getLowBalanceThreshold()) + " units",
                        "subtitle", String.format("%,d", u) + " units remaining. Recharge recommended to avoid send interruptions."
                ));
            }

            if (b.getDailyLimit() > 0 && b.getUsedToday() >= b.getDailyLimit()) {
                needsAttention.add(Map.of(
                        "severity", "danger",
                        "code", "W-04",
                        "channel", b.getChannel(),
                        "messageType", b.getMessageType(),
                        "title", "Daily limit reached for " + channelLabel(b.getChannel()) + " · " + typeLabel(b.getMessageType()) + ". Sending resumes tomorrow.",
                        "subtitle", String.format("%,d", b.getUsedToday()) + " / " + String.format("%,d", b.getDailyLimit()) + " daily cap used (IST)."
                ));
            }

            Map<String, Object> alRow = new LinkedHashMap<>(card);
            alRow.put("dailyPct", b.getDailyLimit() > 0 ? Math.min(100, Math.round((b.getUsedToday() * 100.0) / b.getDailyLimit())) : 0);
            alRow.put("monthlyPct", b.getMonthlyLimit() > 0 ? Math.min(100, Math.round((b.getUsedThisMonth() * 100.0) / b.getMonthlyLimit())) : 0);
            alertLimitRows.add(alRow);
        }

        List<WalletTransaction> allTx = walletTransactionRepository.findByWalletIdOrderByCreatedAtDesc(wallet.getId());
        long consumed7d = allTx.stream()
                .filter(tx -> "CONSUMPTION".equals(tx.getRecordKind()) && "SUCCESSFUL".equals(tx.getStatus()))
                .filter(tx -> tx.getCreatedAt() != null && !tx.getCreatedAt().isBefore(nowIst().minusDays(7)))
                .mapToLong(WalletTransaction::getUnits)
                .sum();
        long refunded30d = allTx.stream()
                .filter(tx -> "REFUND".equals(tx.getRecordKind()) && "SUCCESSFUL".equals(tx.getStatus()))
                .filter(tx -> tx.getCreatedAt() != null && !tx.getCreatedAt().isBefore(nowIst().minusDays(30)))
                .mapToLong(WalletTransaction::getUnits)
                .sum();

        // 14-day stacked consumption chart (IST)
        List<Map<String, Object>> trend14d = new ArrayList<>();
        for (int i = 13; i >= 0; i--) {
            LocalDate day = today.minusDays(i);
            long wa = 0L;
            long sms = 0L;
            for (WalletTransaction tx : allTx) {
                if ("CONSUMPTION".equals(tx.getRecordKind()) && "SUCCESSFUL".equals(tx.getStatus())
                        && tx.getCreatedAt() != null && tx.getCreatedAt().toLocalDate().equals(day)) {
                    if ("WHATSAPP".equals(tx.getChannel())) wa += tx.getUnits();
                    else if ("SMS".equals(tx.getChannel())) sms += tx.getUnits();
                }
            }
            Map<String, Object> pt = new LinkedHashMap<>();
            pt.put("date", day.toString());
            pt.put("label", day.format(DateTimeFormatter.ofPattern("dd MMM")));
            pt.put("whatsapp", wa);
            pt.put("sms", sms);
            pt.put("total", wa + sms);
            trend14d.add(pt);
        }

        List<Map<String, Object>> recentActivity = allTx.stream()
                .limit(6)
                .map(this::toTransactionDto)
                .toList();

        // Build header breakdown (HB-01 to HB-05)
        Map<String, Object> header = new LinkedHashMap<>();
        header.put("totalUnits", totalUnits);
        header.put("whatsappUnits", whatsappUnits);
        header.put("smsUnits", smsUnits);
        header.put("creditLimit", wallet.getCreditLimit());
        header.put("creditUsed", outstandingCreditUsed);
        header.put("creditAvailable", Math.max(0L, wallet.getCreditLimit() - outstandingCreditUsed));
        header.put("active", wallet.isActive());
        header.put("hasNegative", outstandingCreditUsed > 0);
        header.put("emailFree", true);
        header.put("emailSentToday", wallet.getEmailSentToday());
        header.put("emailSentMonth", wallet.getEmailSentMonth());
        header.put("balances", balanceCards.stream().map(c -> Map.of(
                "channel", c.get("channelLabel"),
                "messageType", c.get("messageTypeLabel"),
                "units", c.get("units"),
                "state", c.get("state")
        )).toList());

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("walletId", wallet.getId().toString());
        resp.put("accountName", user.getOrganization() != null ? user.getOrganization().getName() : user.getFullName());
        resp.put("accountEmail", user.getEmail());
        resp.put("active", wallet.isActive());
        resp.put("bannerDismissed", wallet.isBannerDismissed());
        resp.put("timezone", "IST (UTC+5:30)");
        resp.put("totalUnits", totalUnits);
        resp.put("whatsappUnits", whatsappUnits);
        resp.put("smsUnits", smsUnits);
        resp.put("consumed7d", consumed7d);
        resp.put("refunded30d", refunded30d);
        resp.put("creditLimit", wallet.getCreditLimit());
        resp.put("creditUsed", outstandingCreditUsed);
        resp.put("creditAvailable", Math.max(0L, wallet.getCreditLimit() - outstandingCreditUsed));
        resp.put("soonestExpiryFormatted", soonestExpiry != null ? soonestExpiry.format(IST_DATE_FMT) : "—");
        resp.put("email", Map.of(
                "free", true,
                "label", "Email · Free",
                "sentToday", wallet.getEmailSentToday(),
                "sentMonth", wallet.getEmailSentMonth()
        ));
        resp.put("header", header);
        resp.put("balances", balanceCards);
        resp.put("needsAttention", needsAttention);
        resp.put("trend14d", trend14d);
        resp.put("alertLimitRows", alertLimitRows);
        resp.put("recentActivity", recentActivity);
        resp.put("packages", PACKAGE_CATALOGUE);
        resp.put("counts", Map.of(
                "recharge", allTx.stream().filter(t -> "RECHARGE".equals(t.getRecordKind())).count(),
                "consumption", allTx.stream().filter(t -> "CONSUMPTION".equals(t.getRecordKind())).count(),
                "refund", allTx.stream().filter(t -> "REFUND".equals(t.getRecordKind())).count()
        ));
        return resp;
    }

    @Transactional
    public Map<String, Object> getHistory(User user, String recordKind, String search, String channel,
                                          String messageType, String status, String refundState,
                                          String dateFrom, String dateTo, String sortDir) {
        WalletAccount wallet = getOrCreateWallet(user);
        List<WalletTransaction> kindAll = walletTransactionRepository.findByWalletIdAndRecordKindOrderByCreatedAtDesc(
                wallet.getId(), recordKind.toUpperCase());

        String q = search != null ? search.trim().toLowerCase() : "";
        LocalDate fromDate = (dateFrom != null && !dateFrom.isBlank()) ? LocalDate.parse(dateFrom.trim()) : null;
        LocalDate toDate = (dateTo != null && !dateTo.isBlank()) ? LocalDate.parse(dateTo.trim()) : null;

        List<WalletTransaction> filtered = kindAll.stream().filter(tx -> {
            if (!q.isEmpty()) {
                boolean matches = containsIgnoreCase(tx.getReferenceId(), q)
                        || containsIgnoreCase(tx.getPackageName(), q)
                        || containsIgnoreCase(tx.getPaymentRef(), q)
                        || containsIgnoreCase(tx.getSourceId(), q)
                        || containsIgnoreCase(tx.getOriginalChargeRef(), q)
                        || containsIgnoreCase(tx.getFailureReason(), q)
                        || containsIgnoreCase(tx.getRefundTrigger(), q);
                if (!matches) return false;
            }
            if (channel != null && !channel.isBlank() && !"ALL".equalsIgnoreCase(channel)) {
                if (!channel.equalsIgnoreCase(tx.getChannel())) return false;
            }
            if (messageType != null && !messageType.isBlank() && !"ALL".equalsIgnoreCase(messageType)) {
                if (!messageType.equalsIgnoreCase(tx.getMessageType())) return false;
            }
            if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
                if (!status.equalsIgnoreCase(tx.getStatus())) return false;
            }
            if (refundState != null && !refundState.isBlank() && !"ALL".equalsIgnoreCase(refundState)
                    && "CONSUMPTION".equals(tx.getRecordKind())) {
                String derived = deriveRefundState(tx);
                if (!refundState.equalsIgnoreCase(derived)) return false;
            }
            if (tx.getCreatedAt() != null) {
                LocalDate txDate = tx.getCreatedAt().toLocalDate();
                if (fromDate != null && txDate.isBefore(fromDate)) return false;
                if (toDate != null && txDate.isAfter(toDate)) return false;
            }
            return true;
        }).collect(Collectors.toCollection(ArrayList::new));

        if ("ASC".equalsIgnoreCase(sortDir) || "OLDEST".equalsIgnoreCase(sortDir)) {
            Collections.reverse(filtered);
        }

        List<Map<String, Object>> items = filtered.stream().map(this::toTransactionDto).toList();
        return Map.of(
                "recordKind", recordKind.toUpperCase(),
                "totalCount", kindAll.size(),
                "filteredCount", items.size(),
                "items", items
        );
    }

    private boolean containsIgnoreCase(String field, String needleLower) {
        return field != null && field.toLowerCase().contains(needleLower);
    }

    private String deriveRefundState(WalletTransaction tx) {
        if (!"CONSUMPTION".equals(tx.getRecordKind())) return "NOT_REFUNDED";
        if (tx.getRefundedUnits() <= 0) return "NOT_REFUNDED";
        if (tx.getRefundedUnits() >= tx.getUnits()) return "FULLY_REFUNDED";
        return "PARTIALLY_REFUNDED";
    }

    private Map<String, Object> toTransactionDto(WalletTransaction tx) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", tx.getId().toString());
        m.put("recordKind", tx.getRecordKind());
        m.put("referenceId", tx.getReferenceId());
        m.put("channel", tx.getChannel());
        m.put("channelLabel", channelLabel(tx.getChannel()));
        m.put("messageType", tx.getMessageType());
        m.put("messageTypeLabel", typeLabel(tx.getMessageType()));
        m.put("legacyType", tx.getLegacyType());
        m.put("packageName", tx.getPackageName());
        m.put("units", tx.getUnits());
        m.put("amountInr", tx.getAmountInr());
        m.put("appliedToOutstanding", tx.getAppliedToOutstanding());
        m.put("paymentRef", tx.getPaymentRef());
        m.put("sourceId", tx.getSourceId());
        m.put("sourceKind", tx.getSourceKind());
        m.put("refundedUnits", tx.getRefundedUnits());
        m.put("refundState", deriveRefundState(tx));
        m.put("refundTrigger", tx.getRefundTrigger());
        m.put("originalChargeRef", tx.getOriginalChargeRef());
        m.put("status", tx.getStatus());
        m.put("failureReason", tx.getFailureReason());
        m.put("balanceAfter", tx.getBalanceAfter());
        m.put("createdAt", tx.getCreatedAt() != null ? tx.getCreatedAt().toString() : "");
        m.put("createdAtFormatted", tx.getCreatedAt() != null ? tx.getCreatedAt().format(IST_DATE_TIME_FMT) + " IST" : "");
        return m;
    }

    @Transactional
    public Map<String, Object> rechargePackage(User user, String packageId, String paymentRefInput) {
        PackageSpec spec = PACKAGE_CATALOGUE.stream()
                .filter(p -> p.getId().equalsIgnoreCase(packageId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unknown package selected: " + packageId));

        WalletAccount wallet = getOrCreateWallet(user);
        if (!wallet.isActive()) {
            throw new IllegalStateException("Wallet is currently deactivated. Reactivate the wallet to recharge.");
        }

        WalletBalance balance = walletBalanceRepository
                .findForUpdate(wallet.getId(), spec.getChannel(), spec.getMessageType())
                .orElseThrow(() -> new IllegalStateException("Wallet balance bucket missing"));

        long before = balance.getUnits();
        long appliedOutstanding = 0L;
        if (before < 0) {
            appliedOutstanding = Math.min(Math.abs(before), spec.getUnits());
        }
        long after = before + spec.getUnits();
        balance.setUnits(after);

        LocalDate today = todayIst();
        LocalDate candidateExpiry = today.plusDays(spec.getValidityDays());
        LocalDate existingExpiry = balance.getExpiryDate();
        LocalDate newExpiry = (existingExpiry != null && existingExpiry.isAfter(candidateExpiry))
                ? existingExpiry : candidateExpiry;
        balance.setExpiryDate(newExpiry);
        walletBalanceRepository.save(balance);

        String payRef = (paymentRefInput != null && !paymentRefInput.isBlank())
                ? paymentRefInput.trim()
                : "pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

        String refId = nextRef("RCH");
        WalletTransaction tx = walletTransactionRepository.save(WalletTransaction.builder()
                .wallet(wallet)
                .recordKind("RECHARGE")
                .referenceId(refId)
                .channel(spec.getChannel())
                .messageType(spec.getMessageType())
                .packageName(spec.getName())
                .units(spec.getUnits())
                .amountInr(spec.getPriceInr())
                .appliedToOutstanding(appliedOutstanding)
                .paymentRef(payRef)
                .status("SUCCESSFUL")
                .balanceAfter(after)
                .createdAt(nowIst())
                .build());

        log.info("Wallet recharge {} for {}: +{} units {} {} (after={}, appliedOutstanding={})",
                refId, user.getEmail(), spec.getUnits(), spec.getChannel(), spec.getMessageType(), after, appliedOutstanding);

        String msg = String.format("%s · %s recharged (+%,d units). Valid till %s.",
                channelLabel(spec.getChannel()), typeLabel(spec.getMessageType()),
                spec.getUnits(), newExpiry.format(IST_DATE_FMT));
        if (appliedOutstanding > 0) {
            msg += String.format(" Applied %,d units to settle outstanding negative balance.", appliedOutstanding);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("message", msg);
        result.put("transaction", toTransactionDto(tx));
        result.put("overview", getOverview(user));
        return result;
    }

    @Transactional
    public ChargeResult chargeUnits(User user, String channel, String messageType, long units,
                                    String sourceId, String sourceKind) {
        if (user == null) {
            return ChargeResult.builder().success(false).errorCode("NO_USER").message("Account user required").build();
        }
        String ch = channel.toUpperCase();
        String tp = messageType.toUpperCase();

        if ("EMAIL".equals(ch)) {
            recordEmailSend(user, units);
            return ChargeResult.builder()
                    .success(true).channel("EMAIL").messageType("FREE")
                    .unitsCharged(0L).balanceAfter(0L).message("Email dispatched (Free)").build();
        }

        if (units <= 0) units = 1L;
        WalletAccount wallet = getOrCreateWallet(user);

        if (!wallet.isActive()) {
            String msg = "Wallet is deactivated. Reactivate your wallet to send paid WhatsApp/SMS messages.";
            logFailedConsumption(wallet, ch, tp, units, sourceId, sourceKind, msg);
            return ChargeResult.builder()
                    .success(false).channel(ch).messageType(tp).errorCode("DEACTIVATED").message(msg).build();
        }

        WalletBalance balance = walletBalanceRepository
                .findForUpdate(wallet.getId(), ch, tp)
                .orElseThrow(() -> new IllegalStateException("Balance bucket missing: " + ch + "/" + tp));

        LocalDate today = todayIst();
        resetBalancePeriod(balance, today);

        if (balance.getExpiryDate() != null && balance.getExpiryDate().isBefore(today)) {
            String msg = channelLabel(ch) + " · " + typeLabel(tp) + " balance has expired on "
                    + balance.getExpiryDate().format(IST_DATE_FMT) + ". Recharge to continue.";
            logFailedConsumption(wallet, ch, tp, units, sourceId, sourceKind, msg);
            return ChargeResult.builder()
                    .success(false).channel(ch).messageType(tp).errorCode("EXPIRED").message(msg).build();
        }

        if (balance.getDailyLimit() > 0 && balance.getUsedToday() + units > balance.getDailyLimit()) {
            String msg = "Daily limit reached for " + channelLabel(ch) + " · " + typeLabel(tp) + ". Sending resumes tomorrow.";
            logFailedConsumption(wallet, ch, tp, units, sourceId, sourceKind, msg);
            return ChargeResult.builder()
                    .success(false).channel(ch).messageType(tp).errorCode("W-04").message(msg).build();
        }

        if (balance.getMonthlyLimit() > 0 && balance.getUsedThisMonth() + units > balance.getMonthlyLimit()) {
            String msg = "Monthly spend limit reached for " + channelLabel(ch) + " · " + typeLabel(tp) + ".";
            logFailedConsumption(wallet, ch, tp, units, sourceId, sourceKind, msg);
            return ChargeResult.builder()
                    .success(false).channel(ch).messageType(tp).errorCode("W-04").message(msg).build();
        }

        long projected = balance.getUnits() - units;
        if (projected < -wallet.getCreditLimit()) {
            String msg = "Insufficient balance and credit line floor reached. Recharge to continue.";
            logFailedConsumption(wallet, ch, tp, units, sourceId, sourceKind, msg);
            return ChargeResult.builder()
                    .success(false).channel(ch).messageType(tp).errorCode("W-03").message(msg).build();
        }

        balance.setUnits(projected);
        balance.setUsedToday(balance.getUsedToday() + units);
        balance.setUsedThisMonth(balance.getUsedThisMonth() + units);
        walletBalanceRepository.save(balance);

        String refId = nextRef("CON");
        walletTransactionRepository.save(WalletTransaction.builder()
                .wallet(wallet)
                .recordKind("CONSUMPTION")
                .referenceId(refId)
                .channel(ch)
                .messageType(tp)
                .units(units)
                .amountInr(0L)
                .sourceId(sourceId)
                .sourceKind(sourceKind)
                .refundedUnits(0L)
                .status("SUCCESSFUL")
                .balanceAfter(projected)
                .createdAt(nowIst())
                .build());

        return ChargeResult.builder()
                .success(true)
                .referenceId(refId)
                .channel(ch)
                .messageType(tp)
                .unitsCharged(units)
                .balanceAfter(projected)
                .message("Deducted " + units + " unit(s) from " + channelLabel(ch) + " · " + typeLabel(tp))
                .build();
    }

    private void logFailedConsumption(WalletAccount wallet, String channel, String messageType,
                                      long units, String sourceId, String sourceKind, String reason) {
        walletTransactionRepository.save(WalletTransaction.builder()
                .wallet(wallet)
                .recordKind("CONSUMPTION")
                .referenceId(nextRef("CON"))
                .channel(channel)
                .messageType(messageType)
                .units(units)
                .amountInr(0L)
                .sourceId(sourceId)
                .sourceKind(sourceKind)
                .status("FAILED")
                .failureReason(reason)
                .createdAt(nowIst())
                .build());
    }

    @Transactional
    public void recordEmailSend(User user, long count) {
        if (user == null || count <= 0) return;
        WalletAccount wallet = getOrCreateWallet(user);
        // FRD E-01..E-03: Email is always free & unblocked even when wallet is deactivated.
        wallet.setEmailSentToday(wallet.getEmailSentToday() + count);
        wallet.setEmailSentMonth(wallet.getEmailSentMonth() + count);
        walletAccountRepository.save(wallet);
    }

    @Transactional
    public Map<String, Object> refundUnits(User user, String originalChargeRef, long units, String trigger) {
        WalletAccount wallet = getOrCreateWallet(user);
        WalletTransaction original = walletTransactionRepository
                .findByWalletIdAndReferenceId(wallet.getId(), originalChargeRef)
                .orElseThrow(() -> new IllegalArgumentException("Original consumption reference not found: " + originalChargeRef));

        if (!"CONSUMPTION".equals(original.getRecordKind()) || !"SUCCESSFUL".equals(original.getStatus())) {
            throw new IllegalStateException("Only successful consumption transactions can be refunded");
        }
        long refundableRemaining = original.getUnits() - original.getRefundedUnits();
        if (units <= 0 || units > refundableRemaining) {
            throw new IllegalStateException("Invalid refund units requested. Remaining refundable: " + refundableRemaining);
        }

        // FRD BR-11 & BR-13: Credited back to same Channel+Type (no expiry extension); works even if wallet deactivated
        WalletBalance balance = walletBalanceRepository
                .findForUpdate(wallet.getId(), original.getChannel(), original.getMessageType())
                .orElseThrow(() -> new IllegalStateException("Balance bucket missing"));
        long after = balance.getUnits() + units;
        balance.setUnits(after);
        walletBalanceRepository.save(balance);

        original.setRefundedUnits(original.getRefundedUnits() + units);
        walletTransactionRepository.save(original);

        String rfdRef = nextRef("RFD");
        WalletTransaction refundTx = walletTransactionRepository.save(WalletTransaction.builder()
                .wallet(wallet)
                .recordKind("REFUND")
                .referenceId(rfdRef)
                .channel(original.getChannel())
                .messageType(original.getMessageType())
                .units(units)
                .amountInr(0L)
                .originalChargeRef(originalChargeRef)
                .refundTrigger(trigger != null ? trigger.toUpperCase() : "SEND_FAILURE")
                .sourceId(original.getSourceId())
                .status("SUCCESSFUL")
                .balanceAfter(after)
                .createdAt(nowIst())
                .build());

        return Map.of(
                "success", true,
                "message", String.format("Refunded %,d %s · %s unit(s) under %s",
                        units, channelLabel(original.getChannel()), typeLabel(original.getMessageType()), rfdRef),
                "transaction", toTransactionDto(refundTx)
        );
    }

    @Transactional
    public Map<String, Object> toggleWalletActive(User user) {
        WalletAccount wallet = getOrCreateWallet(user);
        wallet.setActive(!wallet.isActive());
        walletAccountRepository.save(wallet);
        return getOverview(user);
    }

    @Transactional
    public Map<String, Object> dismissBanner(User user) {
        WalletAccount wallet = getOrCreateWallet(user);
        wallet.setBannerDismissed(true);
        walletAccountRepository.save(wallet);
        return Map.of("success", true);
    }

    @Transactional
    public Map<String, Object> updateLimits(UUID targetUserId, String channel, String messageType,
                                            Long lowBalanceThreshold, Long dailyLimit, Long monthlyLimit) {
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + targetUserId));
        WalletAccount wallet = getOrCreateWallet(target);
        WalletBalance bal = walletBalanceRepository
                .findForUpdate(wallet.getId(), channel.toUpperCase(), messageType.toUpperCase())
                .orElseThrow(() -> new IllegalArgumentException("Balance bucket not found"));

        if (lowBalanceThreshold != null && lowBalanceThreshold >= 0) bal.setLowBalanceThreshold(lowBalanceThreshold);
        if (dailyLimit != null && dailyLimit >= 0) bal.setDailyLimit(dailyLimit);
        if (monthlyLimit != null && monthlyLimit >= 0) bal.setMonthlyLimit(monthlyLimit);
        walletBalanceRepository.save(bal);

        return getOverview(target);
    }

    @Transactional
    public Map<String, Object> toggleNegativeDemo(User user) {
        WalletAccount wallet = getOrCreateWallet(user);
        WalletBalance bal = walletBalanceRepository
                .findForUpdate(wallet.getId(), "WHATSAPP", "ASIGN")
                .orElseThrow();
        if (bal.getUnits() >= 0) {
            bal.setUnits(-1200L);
            bal.setExpiryDate(todayIst().plusDays(45));
        } else {
            bal.setUnits(8500L);
        }
        walletBalanceRepository.save(bal);
        return getOverview(user);
    }

    @Transactional
    public Map<String, Object> loadAcmeDemoData(User user) {
        WalletAccount wallet = getOrCreateWallet(user);
        LocalDate today = todayIst();
        LocalDateTime now = nowIst();

        wallet.setActive(true);
        wallet.setCreditLimit(5000L);
        wallet.setEmailSentToday(128L);
        wallet.setEmailSentMonth(3420L);
        wallet.setLastEmailResetDate(today);
        wallet.setBannerDismissed(false);
        walletAccountRepository.save(wallet);

        // Clean existing transactions for this demo reset and populate exact FRD balances (= 42,500 total units)
        walletTransactionRepository.deleteByWalletId(wallet.getId());

        setBal(wallet, "WHATSAPP", "SSIGN", 8500L, today.plusDays(62), 1000L, 15000L, 300000L, 1420L, 42150L, today);
        setBal(wallet, "WHATSAPP", "ASIGN", 6500L, today.plusDays(7), 1000L, 10000L, 200000L, 310L, 8400L, today);
        setBal(wallet, "WHATSAPP", "NOTIFICATION", 9000L, today.plusDays(80), 5000L, 25000L, 500000L, 980L, 26500L, today);
        setBal(wallet, "SMS", "SSIGN", 1500L, today.plusDays(120), 2000L, 30000L, 600000L, 450L, 19800L, today); // Triggers Low Balance W-01 (<2000)
        setBal(wallet, "SMS", "ASIGN", 5000L, today.plusDays(55), 2000L, 20000L, 300000L, 120L, 3900L, today);
        setBal(wallet, "SMS", "NOTIFICATION", 12000L, today.plusDays(140), 5000L, 25000L, 500000L, 620L, 21400L, today);

        List<WalletTransaction> seedTx = List.of(
                // Recharges (including pre-cutover Legacy examples & negative settlement example)
                WalletTransaction.builder().wallet(wallet).recordKind("RECHARGE").referenceId("RCH-2026-8412")
                        .channel("WHATSAPP").messageType("SSIGN").packageName("WhatsApp SSign Starter").units(10000L)
                        .amountInr(9000L).appliedToOutstanding(0L).paymentRef("pay_RZp8921Klm4").status("SUCCESSFUL")
                        .balanceAfter(8500L).createdAt(now.minusDays(1).withHour(14).withMinute(20)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("RECHARGE").referenceId("RCH-2026-8390")
                        .channel("WHATSAPP").messageType("ASIGN").packageName("WhatsApp ASign Starter").units(1000L)
                        .amountInr(25000L).appliedToOutstanding(400L).paymentRef("pay_RZp7740Bvx9").status("SUCCESSFUL")
                        .balanceAfter(6500L).createdAt(now.minusDays(4).withHour(11).withMinute(10)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("RECHARGE").referenceId("RCH-2026-8205")
                        .channel("SMS").messageType("NOTIFICATION").packageName("SMS Notification Bulk").units(50000L)
                        .amountInr(12500L).appliedToOutstanding(0L).paymentRef("pay_RZp5122Mno1").status("SUCCESSFUL")
                        .balanceAfter(12000L).createdAt(now.minusDays(9).withHour(16).withMinute(45)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("RECHARGE").referenceId("RCH-2026-7991")
                        .channel("WHATSAPP").messageType("SSIGN").legacyType("Promotional").packageName("WhatsApp Promotional Pack (Legacy)").units(10000L)
                        .amountInr(9000L).appliedToOutstanding(0L).paymentRef("pay_RZp1044Legacy1").status("SUCCESSFUL")
                        .balanceAfter(10000L).createdAt(now.minusDays(22).withHour(10).withMinute(15)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("RECHARGE").referenceId("RCH-2026-7988")
                        .channel("SMS").messageType("NOTIFICATION").legacyType("OTP").packageName("SMS OTP Pack (Legacy)").units(25000L)
                        .amountInr(6250L).appliedToOutstanding(0L).paymentRef("pay_RZp1002Failed").status("FAILED")
                        .failureReason("Gateway timeout during UPI capture; no amount settled.").createdAt(now.minusDays(24).withHour(9).withMinute(30)).build(),

                // Consumptions across past 14 days
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9831")
                        .channel("WHATSAPP").messageType("SSIGN").units(1420L).sourceId("CMP-7821").sourceKind("CAMPAIGN")
                        .refundedUnits(0L).status("SUCCESSFUL").balanceAfter(8500L).createdAt(now.minusHours(3)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9824")
                        .channel("WHATSAPP").messageType("NOTIFICATION").units(980L).sourceId("DOC-OTP-441").sourceKind("API")
                        .refundedUnits(42L).status("SUCCESSFUL").balanceAfter(9000L).createdAt(now.minusHours(6)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9810")
                        .channel("SMS").messageType("SSIGN").units(1850L).sourceId("CMP-7790").sourceKind("CAMPAIGN")
                        .refundedUnits(1850L).status("SUCCESSFUL").balanceAfter(1500L).createdAt(now.minusDays(2).withHour(15).withMinute(5)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9794")
                        .channel("WHATSAPP").messageType("ASIGN").units(310L).sourceId("AADHAAR-FLOW-92").sourceKind("API")
                        .refundedUnits(0L).status("SUCCESSFUL").balanceAfter(6500L).createdAt(now.minusDays(3).withHour(13).withMinute(40)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9775")
                        .channel("SMS").messageType("NOTIFICATION").units(1240L).sourceId("OTP-BATCH-22").sourceKind("API")
                        .refundedUnits(0L).status("SUCCESSFUL").balanceAfter(12000L).createdAt(now.minusDays(5).withHour(18).withMinute(0)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9750")
                        .channel("SMS").messageType("ASIGN").units(6000L).sourceId("CMP-7710").sourceKind("CAMPAIGN")
                        .refundedUnits(0L).status("FAILED").failureReason("Insufficient balance and credit line floor reached. Recharge to continue.")
                        .createdAt(now.minusDays(7).withHour(12).withMinute(25)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9712")
                        .channel("WHATSAPP").messageType("SSIGN").legacyType("Promotional").units(2100L).sourceId("CMP-7501").sourceKind("CAMPAIGN")
                        .refundedUnits(0L).status("SUCCESSFUL").balanceAfter(9920L).createdAt(now.minusDays(10).withHour(11).withMinute(12)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("CONSUMPTION").referenceId("CON-9690")
                        .channel("SMS").messageType("NOTIFICATION").legacyType("OTP").units(1640L).sourceId("OTP-LEGACY-09").sourceKind("API")
                        .refundedUnits(0L).status("SUCCESSFUL").balanceAfter(13240L).createdAt(now.minusDays(12).withHour(17).withMinute(45)).build(),

                // Refunds
                WalletTransaction.builder().wallet(wallet).recordKind("REFUND").referenceId("RFD-4421")
                        .channel("WHATSAPP").messageType("NOTIFICATION").units(42L).originalChargeRef("CON-9824")
                        .refundTrigger("UNDELIVERABLE").sourceId("DOC-OTP-441").status("SUCCESSFUL")
                        .balanceAfter(9000L).createdAt(now.minusHours(5)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("REFUND").referenceId("RFD-4409")
                        .channel("SMS").messageType("SSIGN").units(1850L).originalChargeRef("CON-9810")
                        .refundTrigger("CANCELLED_CAMPAIGN").sourceId("CMP-7790").status("SUCCESSFUL")
                        .balanceAfter(1500L).createdAt(now.minusDays(2).withHour(15).withMinute(35)).build(),
                WalletTransaction.builder().wallet(wallet).recordKind("REFUND").referenceId("RFD-4382")
                        .channel("SMS").messageType("NOTIFICATION").legacyType("OTP").units(120L).originalChargeRef("CON-9690")
                        .refundTrigger("SEND_FAILURE").sourceId("OTP-LEGACY-09").status("SUCCESSFUL")
                        .balanceAfter(12120L).createdAt(now.minusDays(11).withHour(10).withMinute(0)).build()
        );

        walletTransactionRepository.saveAll(seedTx);
        return getOverview(user);
    }

    private void setBal(WalletAccount wallet, String ch, String tp, long units, LocalDate expiry,
                        long threshold, long dailyLim, long monthlyLim, long usedToday, long usedMonth, LocalDate resetDate) {
        WalletBalance bal = walletBalanceRepository.findByWalletIdAndChannelAndMessageType(wallet.getId(), ch, tp).orElseThrow();
        bal.setUnits(units);
        bal.setExpiryDate(expiry);
        bal.setLowBalanceThreshold(threshold);
        bal.setDailyLimit(dailyLim);
        bal.setMonthlyLimit(monthlyLim);
        bal.setUsedToday(usedToday);
        bal.setUsedThisMonth(usedMonth);
        bal.setLastUsageResetDate(resetDate);
        walletBalanceRepository.save(bal);
    }

    private String nextRef(String prefix) {
        int rand = ThreadLocalRandom.current().nextInt(1000, 9999);
        return prefix + "-2026-" + rand;
    }
}
