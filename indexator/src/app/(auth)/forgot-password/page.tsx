import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Get a link to choose a new Indexator password.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
