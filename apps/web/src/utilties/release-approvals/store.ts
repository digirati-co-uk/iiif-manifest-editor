import type { RemoteRelease } from "../../../../../packages/manifest-editor/src/remote/releases";
import { operator, profile } from "./descriptor";

interface Decision {
  version: string;
  revision: number;
  descriptor: string;
  fingerprint: string;
  approved: number;
  reviewed_at: string;
  actor: string;
  notes: string;
}

const profileFilter = "profile_id = ? AND profile_revision = ?";
const eventColumns = `(version, profile_id, profile_revision, revision, descriptor, fingerprint,
                       manifest_verified, exhibition_verified, approved, reviewed_at, actor, notes)`;

export async function decisions(db: D1Database, activeOnly = false) {
  const result = await db
    .prepare(
      `SELECT * FROM release_approvals WHERE ${profileFilter}${activeOnly ? " AND approved = 1" : ""} ORDER BY version`
    )
    .bind(profile.id, profile.revision)
    .all<Decision>();
  return result.results;
}

export function decision(db: D1Database, version: string) {
  return db
    .prepare(`SELECT * FROM release_approvals WHERE ${profileFilter} AND version = ?`)
    .bind(profile.id, profile.revision, version)
    .first<Decision>();
}

export async function approve(
  db: D1Database,
  release: RemoteRelease,
  fingerprint: string,
  expected: number,
  reviewer: string,
  notes: string
) {
  const result = await db
    .prepare(`
    INSERT INTO release_approval_events ${eventColumns}
    SELECT ?1, ?2, ?3, ?4 + 1, ?5, ?6, 1, 1, 1, ?7, ?8, ?9
    WHERE (?4 = 0 AND NOT EXISTS (
      SELECT 1 FROM release_approvals WHERE version = ?1 AND profile_id = ?2 AND profile_revision = ?3
    )) OR EXISTS (
      SELECT 1 FROM release_approvals WHERE version = ?1 AND profile_id = ?2 AND profile_revision = ?3
        AND revision = ?4 AND approved = 0 AND fingerprint = ?6 AND descriptor = ?5
    )
  `)
    .bind(
      release.version,
      profile.id,
      profile.revision,
      expected,
      JSON.stringify(release),
      fingerprint,
      new Date().toISOString(),
      reviewer,
      notes
    )
    .run();
  return result.meta.changes === 1;
}

export async function revoke(db: D1Database, version: string, expected: number) {
  const result = await db
    .prepare(`
    INSERT INTO release_approval_events ${eventColumns}
    SELECT version, profile_id, profile_revision, revision + 1, descriptor, fingerprint,
           manifest_verified, exhibition_verified, 0, ?, ?, ''
    FROM release_approvals WHERE ${profileFilter} AND version = ? AND revision = ? AND approved = 1
  `)
    .bind(new Date().toISOString(), operator, profile.id, profile.revision, version, expected)
    .run();
  return result.meta.changes === 1;
}
