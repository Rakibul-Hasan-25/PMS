import type { PoolClient } from "pg";
import { pool } from "../config/database.js";

// Find a role using its code.
export async function findInvitationRole(roleCode: string) {
  const result = await pool.query(
    `SELECT id, code, name, is_owner
     FROM roles
     WHERE code = $1
     LIMIT 1`,
    [roleCode],
  );

  return result.rows[0] ?? null;
}

// Check whether an account already exists.
export async function findUserByEmail(email: string) {
  const result = await pool.query(
    `SELECT id
     FROM "user"
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email],
  );

  return result.rows[0] ?? null;
}

// Lock and revoke expired, unaccepted invitations.
// Return their previous data so the service can audit each expiry.
export async function revokeExpiredInvitation(
  client: PoolClient,
  email: string,
) {
  const previousResult = await client.query(
    `SELECT
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       expires_at,
       accepted_at,
       revoked_at
     FROM user_invitations
     WHERE LOWER(email) = LOWER($1)
       AND accepted_at IS NULL
       AND revoked_at IS NULL
       AND expires_at <= NOW()
     FOR UPDATE`,
    [email],
  );

  const previousInvitations = previousResult.rows;

  if (previousInvitations.length === 0) {
    return [];
  }

  const ids = previousInvitations.map(
    (invitation: { id: string }) => invitation.id,
  );

  await client.query(
    `UPDATE user_invitations
     SET revoked_at = NOW()
     WHERE id = ANY($1::uuid[])
       AND accepted_at IS NULL
       AND revoked_at IS NULL`,
    [ids],
  );

  return previousInvitations;
}

// Find an active invitation for an email.
export async function findPendingInvitationByEmail(
  client: PoolClient,
  email: string,
) {
  const result = await client.query(
    `SELECT id
     FROM user_invitations
     WHERE LOWER(email) = LOWER($1)
       AND accepted_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > NOW()
     LIMIT 1`,
    [email],
  );

  return result.rows[0] ?? null;
}

// Create an invitation.
export async function insertInvitation(
  client: PoolClient,
  data: {
    invitedName: string;
    email: string;
    roleId: string;
    tokenHash: Buffer;
    invitedBy: string;
    expiresAt: Date;
  },
) {
  const result = await client.query(
    `INSERT INTO user_invitations (
       invited_name,
       email,
       role_id,
       token_hash,
       invited_by,
       expires_at
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       expires_at,
       created_at`,
    [
      data.invitedName,
      data.email,
      data.roleId,
      data.tokenHash,
      data.invitedBy,
      data.expiresAt,
    ],
  );

  return result.rows[0];
}

// List invitations without exposing token hashes.
export async function listInvitations() {
  const result = await pool.query(
    `SELECT
       invitation.id,
       invitation.invited_name,
       invitation.email,
       role.code AS role_code,
       role.name AS role_name,
       invitation.expires_at,
       invitation.accepted_at,
       invitation.revoked_at,
       invitation.created_at,
       CASE
         WHEN invitation.accepted_at IS NOT NULL
           THEN 'ACCEPTED'
         WHEN invitation.expires_at <= NOW()
           THEN 'EXPIRED'
         WHEN invitation.revoked_at IS NOT NULL
           THEN 'REVOKED'
         ELSE 'PENDING'
       END AS status
     FROM user_invitations AS invitation
     INNER JOIN roles AS role
       ON role.id = invitation.role_id
     ORDER BY invitation.created_at DESC`,
  );

  return result.rows;
}

// Lock and revoke one invitation.
// Return both the previous and updated records.
export async function revokeInvitation(
  client: PoolClient,
  invitationId: string,
) {
  const previousResult = await client.query(
    `SELECT
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       expires_at,
       accepted_at,
       revoked_at
     FROM user_invitations
     WHERE id = $1
       AND accepted_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > NOW()
     FOR UPDATE`,
    [invitationId],
  );

  const previous = previousResult.rows[0];

  if (!previous) {
    return null;
  }

  const updatedResult = await client.query(
    `UPDATE user_invitations
     SET revoked_at = NOW()
     WHERE id = $1
     RETURNING
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       expires_at,
       accepted_at,
       revoked_at`,
    [invitationId],
  );

  return {
    previous,
    updated: updatedResult.rows[0],
  };
}

// Find and lock an invitation during acceptance.
export async function findInvitationByTokenHash(
  client: PoolClient,
  tokenHash: Buffer,
) {
  const result = await client.query(
    `SELECT
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       expires_at,
       accepted_at,
       revoked_at
     FROM user_invitations
     WHERE token_hash = $1
     FOR UPDATE`,
    [tokenHash],
  );

  return result.rows[0] ?? null;
}

// Assign the invitation's role to the newly created user.
export async function assignInvitedUserRole(
  client: PoolClient,
  userId: string,
  roleId: string,
  invitedBy: string,
): Promise<void> {
  await client.query(
    `INSERT INTO user_roles (
       user_id,
       role_id,
       assigned_by
     )
     VALUES ($1, $2, $3)`,
    [userId, roleId, invitedBy],
  );
}

// Mark the invitation as accepted and return the updated record.
export async function markInvitationAccepted(
  client: PoolClient,
  invitationId: string,
  userId: string,
) {
  const result = await client.query(
    `UPDATE user_invitations
     SET
       accepted_user_id = $2,
       accepted_at = NOW()
     WHERE id = $1
       AND accepted_at IS NULL
       AND revoked_at IS NULL
     RETURNING
       id,
       invited_name,
       email,
       role_id,
       invited_by,
       accepted_user_id,
       accepted_at,
       revoked_at,
       expires_at`,
    [invitationId, userId],
  );

  return result.rows[0] ?? null;
}