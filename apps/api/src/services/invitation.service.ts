import {
    createHash,
    randomBytes,
  } from "node:crypto";
  
  import { auth } from "../config/auth.js";
  import { pool } from "../config/database.js";
  import { withTransaction } from "../utils/with-transaction.js";
  
  import {
    findInvitationRole,
    findUserByEmail,
    revokeExpiredInvitation,
    findPendingInvitationByEmail,
    insertInvitation,
    listInvitations,
    revokeInvitation,
    findInvitationByTokenHash,
    assignInvitedUserRole,
    markInvitationAccepted,
  } from "../repositories/invitation.repository.js";
  
  import { insertAuditLog } from "../repositories/audit-write.repository.js";
  
  export class InvitationError extends Error {
    constructor(
      message: string,
      public readonly statusCode: number = 400,
    ) {
      super(message);
      this.name = "InvitationError";
    }
  }
  
  function hashInvitationToken(token: string): Buffer {
    return createHash("sha256")
      .update(token)
      .digest();
  }
  
  // -----------------------------------------------------
  // CREATE INVITATION
  // -----------------------------------------------------
  
  export async function createInvitation(
    data: {
      invitedName: string;
      email: string;
      roleCode: string;
      invitedBy: string;
    },
  ) {
    const email = data.email.trim().toLowerCase();
    const roleCode = data.roleCode.trim().toUpperCase();
  
    if (roleCode === "OWNER") {
      throw new InvitationError(
        "The Owner role cannot be assigned through invitations.",
        403,
      );
    }
  
    const role = await findInvitationRole(roleCode);
  
    if (!role) {
      throw new InvitationError(
        "The selected role does not exist.",
        404,
      );
    }
  
    if (role.is_owner) {
      throw new InvitationError(
        "The Owner role cannot be assigned through invitations.",
        403,
      );
    }
  
    const existingUser = await findUserByEmail(email);
  
    if (existingUser) {
      throw new InvitationError(
        "An account with this email already exists.",
        409,
      );
    }
  
    const token = randomBytes(32).toString("hex");
    const tokenHash = hashInvitationToken(token);
  
    const expiresAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    );
  
    const invitation = await withTransaction(
      async (client) => {
        // Expire previous invitations for this email.
        const expiredInvitations =
          await revokeExpiredInvitation(client, email);
  
        // Audit automatically expired invitations.
        for (const expired of expiredInvitations) {
          await insertAuditLog(client, {
            tableName: "user_invitations",
            recordId: expired.id,
            action: "DEACTIVATE",
            oldValues: {
              invited_name: expired.invited_name,
              email: expired.email,
              role_id: expired.role_id,
              invited_by: expired.invited_by,
              status: "PENDING",
            },
            newValues: {
              invited_name: expired.invited_name,
              email: expired.email,
              role_id: expired.role_id,
              invited_by: expired.invited_by,
              status: "EXPIRED",
            },
            performedRole: "SYSTEM",
            permissionUsed: "invitation.expire",
          });
        }
  
        const pendingInvitation =
          await findPendingInvitationByEmail(client, email);
  
        if (pendingInvitation) {
          throw new InvitationError(
            "A pending invitation already exists for this email.",
            409,
          );
        }
  
        const created = await insertInvitation(client, {
          invitedName: data.invitedName.trim(),
          email,
          roleId: role.id,
          tokenHash,
          invitedBy: data.invitedBy,
          expiresAt,
        });
  
        // Audit invitation creation.
        await insertAuditLog(client, {
          tableName: "user_invitations",
          recordId: created.id,
          action: "CREATE",
          oldValues: null,
          newValues: {
            id: created.id,
            invited_name: created.invited_name,
            email: created.email,
            role_id: created.role_id,
            role_code: role.code,
            role_name: role.name,
            invited_by: created.invited_by,
            expires_at: created.expires_at,
            status: "PENDING",
          },
          performedBy: data.invitedBy,
          performedRole: "OWNER",
          permissionUsed: "invitation.create",
        });
  
        return created;
      },
    );
  
    // Development delivery: return the link to the Owner.
    // Replace this with an email provider before production.
    const frontendOrigin =
      process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
  
    const invitationUrl = new URL(
      "/accept-invitation",
      frontendOrigin,
    );
  
    invitationUrl.searchParams.set("token", token);
  
    return {
      success: true,
      message: "Invitation created successfully.",
      invitation: {
        id: invitation.id,
        invitedName: invitation.invited_name,
        email: invitation.email,
        role: role.name,
        expiresAt: invitation.expires_at,
        invitationUrl: invitationUrl.toString(),
      },
    };
  }
  
  // -----------------------------------------------------
  // LIST INVITATIONS
  // -----------------------------------------------------
  
  export async function getInvitations() {
    const invitations = await listInvitations();
  
    return {
      success: true,
      invitations,
    };
  }
  
  // -----------------------------------------------------
  // REVOKE INVITATION
  // -----------------------------------------------------
  
  export async function cancelInvitation(
    invitationId: string,
    revokedBy: string,
  ) {
    const result = await withTransaction(
      async (client) => {
        const revoked = await revokeInvitation(
          client,
          invitationId,
        );
  
        if (!revoked) {
          return null;
        }
  
        await insertAuditLog(client, {
          tableName: "user_invitations",
          recordId: revoked.updated.id,
          action: "DEACTIVATE",
          oldValues: {
            id: revoked.previous.id,
            invited_name: revoked.previous.invited_name,
            email: revoked.previous.email,
            role_id: revoked.previous.role_id,
            invited_by: revoked.previous.invited_by,
            status: "PENDING",
          },
          newValues: {
            id: revoked.updated.id,
            invited_name: revoked.updated.invited_name,
            email: revoked.updated.email,
            role_id: revoked.updated.role_id,
            invited_by: revoked.updated.invited_by,
            revoked_at: revoked.updated.revoked_at,
            status: "REVOKED",
          },
          performedBy: revokedBy,
          performedRole: "OWNER",
          permissionUsed: "invitation.revoke",
        });
  
        return revoked.updated;
      },
    );
  
    if (!result) {
      throw new InvitationError(
        "Invitation not found or cannot be revoked.",
        404,
      );
    }
  
    return {
      success: true,
      message: "Invitation revoked successfully.",
    };
  }
  
  // -----------------------------------------------------
  // ACCEPT INVITATION
  // -----------------------------------------------------
  
  export async function acceptInvitation(
    data: {
      token: string;
      password: string;
    },
  ) {
    const tokenHash = hashInvitationToken(data.token);
  
    let createdUserId: string | null = null;
  
    try {
      const result = await withTransaction(
        async (client) => {
          const invitation =
            await findInvitationByTokenHash(client, tokenHash);
  
          if (!invitation) {
            throw new InvitationError(
              "Invalid invitation link.",
              404,
            );
          }
  
          if (invitation.accepted_at) {
            throw new InvitationError(
              "This invitation has already been accepted.",
              409,
            );
          }
  
          if (invitation.revoked_at) {
            throw new InvitationError(
              "This invitation has been revoked.",
              410,
            );
          }
  
          if (
            new Date(invitation.expires_at).getTime() <= Date.now()
          ) {
            throw new InvitationError(
              "This invitation has expired.",
              410,
            );
          }
  
          // Create the account using the email stored in the invitation.
          const authResult = await auth.api.signUpEmail({
            body: {
              name: invitation.invited_name,
              email: invitation.email,
              password: data.password,
            },
          });
  
          createdUserId = authResult.user.id;
  
          // Assign the invited role.
          await assignInvitedUserRole(
            client,
            createdUserId,
            invitation.role_id,
            invitation.invited_by,
          );
  
          // Audit role assignment.
          await insertAuditLog(client, {
            tableName: "user_roles",
            recordId: invitation.role_id,
            action: "CREATE",
            oldValues: null,
            newValues: {
              user_id: createdUserId,
              role_id: invitation.role_id,
              assigned_by: invitation.invited_by,
              source: "INVITATION",
              invitation_id: invitation.id,
            },
            performedBy: createdUserId,
            performedRole: "INVITEE",
            permissionUsed: "invitation.accept",
          });
  
          // Mark invitation as accepted.
          const accepted = await markInvitationAccepted(
            client,
            invitation.id,
            createdUserId,
          );
  
          if (!accepted) {
            throw new Error(
              "INVITATION_ACCEPTANCE_UPDATE_FAILED",
            );
          }
  
          // Audit invitation acceptance.
          await insertAuditLog(client, {
            tableName: "user_invitations",
            recordId: accepted.id,
            action: "ACTIVATE",
            oldValues: {
              id: invitation.id,
              email: invitation.email,
              invited_name: invitation.invited_name,
              role_id: invitation.role_id,
              accepted_user_id: null,
              accepted_at: null,
              status: "PENDING",
            },
            newValues: {
              id: accepted.id,
              email: accepted.email,
              invited_name: accepted.invited_name,
              role_id: accepted.role_id,
              accepted_user_id: accepted.accepted_user_id,
              accepted_at: accepted.accepted_at,
              status: "ACCEPTED",
            },
            performedBy: createdUserId,
            performedRole: "INVITEE",
            permissionUsed: "invitation.accept",
          });
  
          return {
            userId: createdUserId,
            name: authResult.user.name,
            email: authResult.user.email,
          };
        },
      );
  
      return {
        success: true,
        message: "Invitation accepted. You can now log in.",
        user: result,
      };
    } catch (error) {
      // Better Auth creates its account using its own database operation.
      // If our business transaction fails, attempt compensating cleanup.
      if (createdUserId) {
        try {
          await pool.query(
            `DELETE FROM "user"
             WHERE id = $1`,
            [createdUserId],
          );
        } catch (cleanupError) {
          console.error(
            "CRITICAL: Failed to clean up incomplete invited account:",
            cleanupError,
          );
        }
      }
  
      if (error instanceof InvitationError) {
        throw error;
      }
  
      console.error("Invitation acceptance failed:", error);
  
      throw new InvitationError(
        "Unable to accept this invitation. Please try again.",
        400,
      );
    }
  }