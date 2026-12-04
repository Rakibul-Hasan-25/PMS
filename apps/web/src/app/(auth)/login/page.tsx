import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/forms/login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Pharmacy Management System.",
};

function LoginContent() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h2 className="text-xl font-semibold tracking-tight">
          Welcome back
        </h2>

        <p className="text-sm text-muted-foreground">
          Enter your credentials to access your pharmacy.
        </p>
      </div>

      <LoginForm />

      <p className="text-center text-xs text-muted-foreground">
        Secure access for authorized pharmacy personnel only.
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="py-8 text-center text-sm text-muted-foreground">
          Loading login...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}