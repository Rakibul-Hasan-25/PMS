export type PermissionEffect = "ALLOW" | "DENY";

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  is_owner: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Permission {
  id: string;
  code: string;
  module: string;
  description: string | null;
  created_at: Date;
}

export interface UserRole {
  user_id: string;
  role_id: string;
  assigned_by: string | null;
  assigned_at: Date;
}

export interface UserPermission {
  user_id: string;
  permission_id: string;
  effect: PermissionEffect;
  assigned_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface RolePermission {
  role_id: string;
  permission_id: string;
  created_at: Date;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
}

export interface PermissionCheckResult {
  allowed: boolean;
  permission: string;
  reason:
    | "OWNER"
    | "USER_OVERRIDE_ALLOW"
    | "USER_OVERRIDE_DENY"
    | "ROLE_PERMISSION"
    | "PERMISSION_NOT_ASSIGNED";
}