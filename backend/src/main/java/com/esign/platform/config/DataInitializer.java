package com.esign.platform.config;

import com.esign.platform.model.Document;
import com.esign.platform.model.Organization;
import com.esign.platform.model.User;
import com.esign.platform.repository.DocumentRepository;
import com.esign.platform.repository.OrganizationRepository;
import com.esign.platform.repository.UserRepository;
import com.esign.platform.service.DocumentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;

@Component
@RequiredArgsConstructor
@Slf4j
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final DocumentRepository documentRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(String... args) {
        log.info("Checking and initializing default E-Sign Platform seed data...");

        // Migrate legacy role names (ADMIN -> MASTER_ADMIN, CUSTOMER_ADMIN -> COMPANY_ADMIN, CLIENT -> SIGNER)
        // and enforce two-admin role constraint: MASTER_ADMIN, COMPANY_ADMIN, SIGNER, VIEWER
        try {
            jdbcTemplate.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check");
            jdbcTemplate.execute("UPDATE users SET role = 'MASTER_ADMIN' WHERE role = 'ADMIN'");
            jdbcTemplate.execute("UPDATE users SET role = 'COMPANY_ADMIN' WHERE role = 'CUSTOMER_ADMIN'");
            jdbcTemplate.execute("UPDATE users SET role = 'SIGNER' WHERE role = 'CLIENT'");
            jdbcTemplate.execute("ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('MASTER_ADMIN', 'COMPANY_ADMIN', 'SIGNER', 'VIEWER'))");
            log.info("Updated PostgreSQL check constraint 'users_role_check' to MASTER_ADMIN, COMPANY_ADMIN, SIGNER, VIEWER.");
        } catch (Exception e) {
            log.warn("Could not alter users_role_check constraint: {}", e.getMessage());
        }

        // 1. Ensure default Organization exists
        Organization org = null;
        try {
            org = organizationRepository.findAll().stream().findFirst().orElseGet(() -> {
                Organization newOrg = Organization.builder()
                        .name("SignEase Digital Solutions")
                        .plan("ENTERPRISE")
                        .build();
                return organizationRepository.save(newOrg);
            });
        } catch (Exception e) {
            log.error("Failed to ensure default organization: {}", e.getMessage());
        }

        // 2a. Master Admin (Primary System & User Administrator)
        try {
            if (!userRepository.existsByEmail("masteradmin@esign.com")) {
                User master = User.builder()
                        .organization(org)
                        .firstName("Master")
                        .lastName("Administrator")
                        .email("masteradmin@esign.com")
                        .password(passwordEncoder.encode("admin123"))
                        .phone("+91 99000 11111")
                        .role(User.Role.MASTER_ADMIN)
                        .enabled(true)
                        .build();
                userRepository.save(master);
                log.info("Created Master Admin user: masteradmin@esign.com / admin123");
            }
        } catch (Exception e) {
            log.error("Failed to seed masteradmin@esign.com: {}", e.getMessage());
        }

        // 2b. Company Admin (Enterprise Tenant Administrator e.g. Aadvik FinTech)
        try {
            if (!userRepository.existsByEmail("companyadmin@esign.com")) {
                User compAdmin = User.builder()
                        .organization(org)
                        .firstName("Company")
                        .lastName("Admin")
                        .email("companyadmin@esign.com")
                        .password(passwordEncoder.encode("admin123"))
                        .phone("+91 99000 22222")
                        .role(User.Role.COMPANY_ADMIN)
                        .enabled(true)
                        .build();
                userRepository.save(compAdmin);
                log.info("Created Company Admin user: companyadmin@esign.com / admin123");
            }
        } catch (Exception e) {
            log.error("Failed to seed companyadmin@esign.com: {}", e.getMessage());
        }

        // 3. Ensure demo sender user exists
        try {
            if (!userRepository.existsByEmail("demo@esign.com")) {
                User demo = User.builder()
                        .organization(org)
                        .firstName("Rajesh")
                        .lastName("Sharma")
                        .email("demo@esign.com")
                        .password(passwordEncoder.encode("password123"))
                        .phone("+91 98234 56789")
                        .role(User.Role.SIGNER)
                        .enabled(true)
                        .build();
                userRepository.save(demo);
                log.info("Created default Demo user: demo@esign.com / password123");
            }
        } catch (Exception e) {
            log.error("Failed to seed demo@esign.com: {}", e.getMessage());
        }

        log.info("E-Sign Platform initialization complete. Ready for requests!");
    }
}
