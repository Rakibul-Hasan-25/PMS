import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(255, "Email must not exceed 255 characters.");

export const passwordSchema = z
  .string()
  .min(10, "Password must contain at least 10 characters.")
  .max(128, "Password must not exceed 128 characters.");

export const phoneSchema = z
  .string()
  .trim()
  .min(7, "Enter a valid phone number.")
  .max(20, "Phone number is too long.");