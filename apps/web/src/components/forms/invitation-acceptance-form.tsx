
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { toast } from "sonner";

import { apiRequest } from "@/lib/api/client";
import { getApiErrorMessage } from "@/lib/api/handle-api-error";
import {
  invitationAcceptanceSchema,
  type InvitationAcceptanceFormValues,
} from "@/lib/validations/auth";

interface InvitationAcceptanceFormProps {
  token: string;
}

interface AcceptanceResponse {
  success: true;
  message: string;
  user: {
    userId: string;
    name: string;
    email: string;
  };
}

export function InvitationAcceptanceForm({
  token,
}: InvitationAcceptanceFormProps) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InvitationAcceptanceFormValues>({
    resolver: zodResolver(invitationAcceptanceSchema),
    mode: "onTouched",
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (values: InvitationAcceptanceFormValues) => {
    setSubmitting(true);

    try {
      const response = await apiRequest<AcceptanceResponse>(
        "/api/invitations/accept",
        {
          method: "POST",
          body: {
            token,
            password: values.password,
          },
        },
      );

      if (!response.success) {
        throw new Error("Invitation acceptance failed.");
      }

      toast.success("Invitation accepted", {
        description: "Your account is ready. You can now sign in.",
      });

      router.replace("/login");
    } catch (error) {
      toast.error("Unable to accept invitation", {
        description: getApiErrorMessage(error),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <div className="space-y-1.5">
        <label
          htmlFor="password"
          className="block text-sm font-medium text-slate-700"
        >
          Create password
        </label>

        <div className="relative">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 10 characters"
            disabled={submitting}
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
            className={`h-11 w-full rounded-lg border bg-white px-3 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 disabled:bg-slate-100 ${
              errors.password
                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-100"
            }`}
          />

          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>

        {errors.password && (
          <p className="text-xs text-red-600">{errors.password.message}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="confirmPassword"
          className="block text-sm font-medium text-slate-700"
        >
          Confirm password
        </label>

        <div className="relative">
          <input
            id="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Enter your password again"
            disabled={submitting}
            aria-invalid={Boolean(errors.confirmPassword)}
            {...register("confirmPassword")}
            className={`h-11 w-full rounded-lg border bg-white px-3 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 disabled:bg-slate-100 ${
              errors.confirmPassword
                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-100"
            }`}
          />

          <button
            type="button"
            onClick={() =>
              setShowConfirmPassword((current) => !current)
            }
            aria-label={
              showConfirmPassword ? "Hide password" : "Show password"
            }
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
          >
            {showConfirmPassword ? (
              <EyeOff size={18} />
            ) : (
              <Eye size={18} />
            )}
          </button>
        </div>

        {errors.confirmPassword && (
          <p className="text-xs text-red-600">
            {errors.confirmPassword.message}
          </p>
        )}
      </div>

      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
        Choose a password with at least 10 characters. You will use this
        password to sign in to the pharmacy system.
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (
          <>
            <LoaderCircle size={17} className="animate-spin" />
            Accepting invitation...
          </>
        ) : (
          <>
            <LockKeyhole size={17} />
            Accept invitation
          </>
        )}
      </button>
    </form>
  );
}
