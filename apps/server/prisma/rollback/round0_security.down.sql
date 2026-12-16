-- Rollback an toàn migration round0_security (Vòng 0).
-- Chỉ gỡ bảng audit/idempotency mới; KHÔNG đụng bảng cũ hay dữ liệu nghiệp vụ.

DROP TABLE IF EXISTS "IdempotencyRecord" CASCADE;
DROP TABLE IF EXISTS "AuditLog" CASCADE;
