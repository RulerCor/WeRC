ALTER TABLE receive_author_pending ADD COLUMN historical INTEGER NOT NULL DEFAULT 0;
DROP INDEX receive_author_due;
CREATE INDEX receive_author_due ON receive_author_pending(account_id,historical,retry_at,position);
CREATE TABLE receive_author_history (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    through_position INTEGER NOT NULL
);
INSERT INTO receive_author_history(account_id,through_position)
    SELECT id,coalesce((SELECT max(position) FROM received_texts),0) FROM accounts;
PRAGMA user_version=26;
