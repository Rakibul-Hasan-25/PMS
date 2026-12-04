import { ApiError } from "@/lib/api/client";

export function getApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return error.message || "Please check your submitted information.";

      case 401:
        return "Your session is invalid. Please sign in again.";

      case 403:
        return error.message || "You don't have permission to perform this action.";

      case 404:
        return "The requested resource was not found.";

      case 409:
        return error.message || "This information already exists.";

      case 422:
        return error.message || "The submitted information is invalid.";

      case 429:
        return "Too many requests. Please try again later.";

      default:
        return error.message || "A server error occurred.";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred.";
}