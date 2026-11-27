import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/kathayan/account";
import { pageHead } from "@/lib/catalogue";

export const Route = createFileRoute("/register")({
  head: () => pageHead("Create account", "Create a KATHAYAN account."),
  component: () => <AccountPage mode="register" />,
});
