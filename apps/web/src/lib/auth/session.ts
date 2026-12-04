import { apiRequest } from "@/lib/api/client";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
}

export interface CurrentSession {
  id: string;
  expiresAt: string;
}

export interface CurrentUserResponse {
  success: true;
  user: CurrentUser;
  session: CurrentSession;
}

export interface RegistrationStatusResponse {
  success: true;
  registrationStatus: "NOT_REGISTERED" | "REGISTERED";
  registered: boolean;
}

export function getCurrentUser() {
  return apiRequest<CurrentUserResponse>("/api/me");
}

export function getRegistrationStatus() {
  return apiRequest<RegistrationStatusResponse>(
    "/api/registration/status",
  );
}