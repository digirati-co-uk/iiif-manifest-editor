-- The latest event is the approval state. One conditional insert changes both state and audit history.
CREATE TABLE release_approval_events (
    version TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    profile_revision TEXT NOT NULL,
    revision INTEGER NOT NULL,
    descriptor TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    manifest_verified INTEGER NOT NULL CHECK (manifest_verified = 1),
    exhibition_verified INTEGER NOT NULL CHECK (exhibition_verified = 1),
    approved INTEGER NOT NULL CHECK (approved IN (0, 1)),
    reviewed_at TEXT NOT NULL,
    actor TEXT NOT NULL,
    notes TEXT NOT NULL,
    PRIMARY KEY (profile_id, profile_revision, version, revision)
);

CREATE VIEW release_approvals AS
SELECT event.*
FROM release_approval_events event
WHERE revision = (
    SELECT MAX(revision)
    FROM release_approval_events
    WHERE profile_id = event.profile_id AND profile_revision = event.profile_revision AND version = event.version
);

CREATE TABLE release_approval_login_limit (
    client TEXT PRIMARY KEY,
    window INTEGER NOT NULL,
    attempts INTEGER NOT NULL
);
