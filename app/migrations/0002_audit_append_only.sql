-- The audit trail is append-only for the application role (requirements §8.1, §11.3).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM app_rw;
