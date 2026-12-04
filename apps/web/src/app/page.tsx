"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "@/lib/api/client";
import {
  getCurrentUser,
  getRegistrationStatus,
} from "@/lib/auth/session";

export default function HomePage() {
  const router = useRouter();

  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function checkApplicationState() {
      try {
        setError(null);

        // First: check whether a pharmacy is registered.
        const registration = await getRegistrationStatus();

        if (cancelled) return;

        if (!registration.registered) {
          router.replace("/register");
          return;
        }

        // Second: check whether a user has an active session.
        try {
          await getCurrentUser();

          if (!cancelled) {
            router.replace("/dashboard");
          }
        } catch (authError) {
          if (cancelled) return;

          if (
            authError instanceof ApiError &&
            authError.status === 401
          ) {
            router.replace("/login");
            return;
          }

          throw authError;
        }
      } catch (requestError) {
        if (cancelled) return;

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to connect to the pharmacy server.",
        );
      }
    }

    checkApplicationState();

    return () => {
      cancelled = true;
    };
  }, [router, retry]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md text-center">
        {error ? (
          <>
            <h1 className="text-xl font-semibold text-foreground">
              Unable to connect
            </h1>

            <p className="mt-3 text-sm text-muted-foreground">
              {error}
            </p>

            <button
              onClick={() => setRetry((value) => value + 1)}
              className="mt-6 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-primary" />

            <h1 className="mt-5 text-lg font-semibold">
              Pharmacy Management System
            </h1>

            <p className="mt-2 text-sm text-muted-foreground">
              Checking your pharmacy and authentication status...
            </p>
          </>
        )}
      </div>
    </main>
  );
}