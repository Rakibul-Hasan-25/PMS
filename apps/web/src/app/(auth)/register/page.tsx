
import type { Metadata } from "next";
import Link from "next/link";
import { Pill } from "lucide-react";

import { PharmacyRegistrationForm } from "@/components/forms/pharmacy-registration-form";

export const metadata: Metadata = {
  title: "Register Pharmacy | Pharmacy Management System",
  description: "Register your pharmacy and create its owner account.",
};

export default function RegisterPage() {
  return (
    <main className="w-full max-w-4xl">
      <div className="mb-7 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
          <Pill size={29} />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Register your pharmacy
        </h1>

        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">
          Set up your pharmacy management system by providing the owner,
          pharmacy and pharmacist-in-charge information.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <PharmacyRegistrationForm />
      </div>

      <p className="mt-6 text-center text-sm text-slate-600">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
        >
          Sign in
        </Link>
      </p>

      <p className="mt-3 text-center text-xs text-slate-500">
        Your pharmacy registration creates the initial owner account.
        Employees can be added later by the owner through invitations.
      </p>
    </main>
  );
}
