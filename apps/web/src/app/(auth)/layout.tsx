import type { ReactNode } from "react";

interface AuthLayoutProps {
  children: ReactNode;
}

export default function AuthLayout({
  children,
}: AuthLayoutProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <span className="text-xl font-bold">P</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight">
            Pharmacy Management System
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Secure pharmacy operations management
          </p>
        </div>

        {children}
      </div>
    </main>
  );
}