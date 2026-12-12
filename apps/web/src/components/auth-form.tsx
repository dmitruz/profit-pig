"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { auth } from "@/lib/api";
import { Button, ErrorText, Field } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const isRegister = mode === "register";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setPending(true);
    setError(null);
    try {
      if (isRegister) {
        await auth.register({ email, password, name: String(form.get("name")) });
      } else {
        await auth.login({ email, password });
      }
      router.replace("/");
    } catch (e) {
      setError(e);
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <p className="mb-1 text-center text-sm font-semibold tracking-wide text-emerald-700">PROFIT Pig</p>
        <h1 className="mb-6 text-center text-2xl font-bold">
          {isRegister ? "Create your account" : "Sign in to your farm"}
        </h1>
        <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
          {isRegister && <Field id="name" label="Your name" required maxLength={150} autoComplete="name" />}
          <Field id="email" label="Email" type="email" required autoComplete="email" />
          <Field
            id="password"
            label="Password"
            type="password"
            required
            minLength={isRegister ? 10 : 1}
            hint={isRegister ? "At least 10 characters." : undefined}
            autoComplete={isRegister ? "new-password" : "current-password"}
          />
          <ErrorText error={error} />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-stone-600">
          {isRegister ? "Already have an account? " : "New here? "}
          <Link href={isRegister ? "/login" : "/register"} className="font-medium text-emerald-700 hover:underline">
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
    </main>
  );
}
