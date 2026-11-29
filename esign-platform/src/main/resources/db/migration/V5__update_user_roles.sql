-- Migration V5: Update check constraint on users.role to include B2B enterprise roles
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('MASTER_ADMIN', 'COMPANY_ADMIN', 'CUSTOMER_ADMIN', 'CLIENT', 'ADMIN', 'SIGNER', 'VIEWER'));
