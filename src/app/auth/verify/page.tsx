"use client";

import { buttonVariants } from "@/components/ui/button";
import { HeartPulse } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function VerifyContent() {
  const searchParams = useSearchParams();
  const email = searchParams.get("email") || "";

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="w-full max-w-sm px-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent-light">
          <HeartPulse className="h-6 w-6 text-accent" />
        </div>
        <h2 className="text-xl font-semibold text-primary">You&apos;re all set</h2>
        <p className="mt-2 text-sm text-secondary">
          {email ? `${email} can now sign in.` : "Your account is ready."}
        </p>
        <Link href="/auth/login" className={buttonVariants({ className: "mt-6 w-full" })}>
          Go to sign in
        </Link>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <div className="animate-pulse text-secondary">Loading...</div>
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
