import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/kathayan/account";
import { pageHead } from "@/lib/catalogue";

export const Route = createFileRoute("/login")({
  head: () => pageHead("Sign in", "Sign in to KATHAYAN."),
  component: () => <AccountPage mode="login" />,
});
