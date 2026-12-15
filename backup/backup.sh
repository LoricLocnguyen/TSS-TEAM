#!/bin/bash
# PostgreSQL Backup Script for CLB AI Agent Office
# Usage: ./backup.sh [--test-restore]

set -euo pipefail

# Load DATABASE_URL from server .env
SERVER_ENV="/c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office/apps/server/.env"
if [[ -f "$SERVER_ENV" ]]; then
    # Read DATABASE_URL properly handling quotes and special chars
    DB_URL_LINE=$(grep -E '^DATABASE_URL=' "$SERVER_ENV" | head -1)
    if [[ -n "$DB_URL_LINE" ]]; then
        DATABASE_URL="${DB_URL_LINE#DATABASE_URL=}"
        # Remove surrounding quotes if present
        DATABASE_URL="${DATABASE_URL%\"}"
        DATABASE_URL="${DATABASE_URL#\"}"
    fi
fi

# Configuration
BACKUP_DIR="${BACKUP_DIR:-/c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office/backups}"
DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/clb_ai_office}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
TEST_RESTORE="${1:-}"

# Timestamp for backup filename
TIMESTAMP=$(date '+%Y%m%d-%H%M%S')
DATE_DIR=$(date '+%Y%m%d')

# Full backup directory path
FULL_BACKUP_DIR="${BACKUP_DIR}/${DATE_DIR}"
mkdir -p "${FULL_BACKUP_DIR}"

# Backup filename
BACKUP_FILE="${FULL_BACKUP_DIR}/clb-backup-${TIMESTAMP}.sql.gz"
TEMP_DUMP="${FULL_BACKUP_DIR}/clb-backup-${TIMESTAMP}.sql"

echo "=== CLB AI Agent Office Backup ==="
echo "Backup directory: ${BACKUP_DIR}"
echo "Database URL: ${DATABASE_URL}"
echo "Timestamp: ${TIMESTAMP}"
echo ""

# Function to get record counts
get_record_counts() {
    local db_url="$1"
    psql "${db_url}" -t -A -F':' -c "
        SELECT
            'Agent' as table_name, count(*) as cnt FROM \"Agent\"
        UNION ALL
        SELECT 'MemberCode', count(*) FROM \"MemberCode\"
        UNION ALL
        SELECT 'TaskPipeline', count(*) FROM \"TaskPipeline\"
        UNION ALL
        SELECT 'TaskStep', count(*) FROM \"TaskStep\"
        UNION ALL
        SELECT 'StepTransitionLog', count(*) FROM \"StepTransitionLog\"
        UNION ALL
        SELECT 'PendingNotification', count(*) FROM \"PendingNotification\"
        UNION ALL
        SELECT 'ChatMessage', count(*) FROM \"ChatMessage\"
        UNION ALL
        SELECT 'GuestInteraction', count(*) FROM \"GuestInteraction\"
    " 2>/dev/null | tr '\n' ',' | sed 's/,$//'
}

# Function to format record counts for filename
format_record_counts() {
    local counts="$1"
    echo "${counts}" | sed 's/,/_/g' | sed 's/:/_/g'
}

# Get record counts before backup
echo "Getting record counts..."
RECORD_COUNTS=$(get_record_counts "${DATABASE_URL}")
FORMATTED_COUNTS=$(format_record_counts "${RECORD_COUNTS}")

# Update backup filename with record counts
BACKUP_FILE_WITH_COUNTS="${FULL_BACKUP_DIR}/clb-backup-${TIMESTAMP}-{${FORMATTED_COUNTS}}.sql.gz"

echo "Record counts: ${RECORD_COUNTS}"
echo "Backup file: ${BACKUP_FILE_WITH_COUNTS}"
echo ""

# Perform backup with pg_dump
echo "Starting backup..."
pg_dump "${DATABASE_URL}" \
    --no-owner \
    --no-privileges \
    --no-comments \
    --no-security-labels \
    > "${TEMP_DUMP}"

# Compress
gzip -c "${TEMP_DUMP}" > "${BACKUP_FILE_WITH_COUNTS}"
rm -f "${TEMP_DUMP}"

# Verify backup
if [[ -f "${BACKUP_FILE_WITH_COUNTS}" ]]; then
    BACKUP_SIZE=$(stat -c%s "${BACKUP_FILE_WITH_COUNTS}")
    echo "Backup completed successfully!"
    echo "File size: ${BACKUP_SIZE} bytes ($(numfmt --to=iec ${BACKUP_SIZE}))"
else
    echo "ERROR: Backup file not created!"
    exit 1
fi

# Cleanup old backups (older than RETENTION_DAYS)
echo ""
echo "Cleaning up backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f -name "clb-backup-*.sql.gz" -mtime +${RETENTION_DAYS} -delete
find "${BACKUP_DIR}" -type d -empty -delete

echo "Cleanup completed."
echo ""

# List current backups
echo "Current backups:"
find "${BACKUP_DIR}" -type f -name "clb-backup-*.sql.gz" | sort | while read -r file; do
    SIZE=$(stat -c%s "${file}")
    MTIME=$(stat -c%y "${file}")
    echo "  ${file} (${SIZE} bytes, ${MTIME})"
done

# Test restore if requested
if [[ "${TEST_RESTORE}" == "--test-restore" ]]; then
    echo ""
    echo "=== TEST RESTORE ==="
    echo "Creating temporary database for restore test..."

    # Create test database name
    TEST_DB="clb_ai_agent_test_${TIMESTAMP}"

    # Extract connection details from DATABASE_URL
    # Format: postgresql://user:pass@host:port/db?schema=public
    PGHOST=$(echo "${DATABASE_URL}" | sed -E 's/.*@([^:]+):.*/\1/')
    PGPORT=$(echo "${DATABASE_URL}" | sed -E 's/.*:([0-9]+)\/.*/\1/')
    PGUSER=$(echo "${DATABASE_URL}" | sed -E 's/.*\/\/([^:]+):.*/\1/')
    PGPASSWORD=$(echo "${DATABASE_URL}" | sed -E 's/.*\/\/[^:]+:([^@]+)@.*/\1/')
    PGDATABASE=$(echo "${DATABASE_URL}" | sed -E 's/.*\/([^?]+).*/\1/')

    export PGHOST PGPORT PGUSER PGPASSWORD

    # Create test database
    echo "Creating test database: ${TEST_DB}"
    createdb -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" "${TEST_DB}" 2>/dev/null || {
        echo "WARNING: Could not create test database (may already exist)"
    }

    # Restore to test database
    echo "Restoring backup to test database..."
    gunzip -c "${BACKUP_FILE_WITH_COUNTS}" | psql -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" -d "${TEST_DB}" -q

    # Verify record counts match
    echo "Verifying record counts..."
    TEST_COUNTS=$(get_record_counts "postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${TEST_DB}")

    if [[ "${RECORD_COUNTS}" == "${TEST_COUNTS}" ]]; then
        echo "✓ RESTORE TEST PASSED: Record counts match!"
        echo "  Original: ${RECORD_COUNTS}"
        echo "  Restored: ${TEST_COUNTS}"
        RESTORE_RESULT="PASSED"
    else
        echo "✗ RESTORE TEST FAILED: Record counts mismatch!"
        echo "  Original: ${RECORD_COUNTS}"
        echo "  Restored: ${TEST_COUNTS}"
        RESTORE_RESULT="FAILED"
    fi

    # Cleanup test database
    echo "Dropping test database..."
    dropdb -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" "${TEST_DB}" 2>/dev/null || true

    echo ""
    echo "=== BACKUP SUMMARY ==="
    echo "Backup file: ${BACKUP_FILE_WITH_COUNTS}"
    echo "Size: ${BACKUP_SIZE} bytes"
    echo "Record counts: ${RECORD_COUNTS}"
    echo "Restore test: ${RESTORE_RESULT}"
fi

echo ""
echo "=== Backup completed at $(date) ==="