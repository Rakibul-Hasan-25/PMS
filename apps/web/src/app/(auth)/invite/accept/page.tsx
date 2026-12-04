
"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, LoaderCircle, MailCheck } from "lucide-react";

import { InvitationAcceptanceForm } from "@/components/forms/invitation-acceptance-form";

function InvitationAcceptanceContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  if (!token) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
          <AlertCircle size={28} />
        </div>

        <h1 className="text-xl font-bold text-slate-900">
          Invalid invitation link
        </h1>

        <p className="mt-2 text-sm leading-6 text-slate-600">
          This invitation link is missing its token. Please contact your
          pharmacy owner and request a valid invitation.
        </p>

        <Link
          href="/login"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="mb-6 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
          <MailCheck size={29} />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Accept your invitation
        </h1>

        <p className="mt-2 text-sm leading-6 text-slate-600">
          You have been invited to join a pharmacy management system.
          Create your password to activate your account.
        </p>
      </div>

      <InvitationAcceptanceForm token={token} />
    </>
  );
}

export default function AcceptInvitationPage() {
  return (
    <main className="w-full max-w-md">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <Suspense
          fallback={
            <div className="flex min-h-48 items-center justify-center">
              <LoaderCircle
                size={28}
                className="animate-spin text-emerald-600"
              />
            </div>
          }
        >
          <InvitationAcceptanceContent />
        </Suspense>
      </div>

      <p className="mt-5 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </main>
  );
}
