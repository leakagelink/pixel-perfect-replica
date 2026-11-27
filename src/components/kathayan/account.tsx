import { useState, type FormEvent } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { login, register } from "@/lib/backend";

export function AccountPage({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result =
      mode === "login"
        ? await login({ data: { email, password } })
        : await register({ data: { email, password, name } });
    if (!result.ok) {
      setError(result.error ?? "Could not continue.");
      return;
    }
    await router.invalidate();
    await router.navigate({ to: "/" });
  };
  return (
    <section className="max-w-md mx-auto py-10">
      <div className="eyebrow">KATHAYAN</div>
      <h1 className="page-heading">{mode === "login" ? "Sign in" : "Create account"}</h1>
      <p className="page-intro">
        {mode === "login"
          ? "Your watchlist, profiles, and place in a film stay with this account."
          : "A free catalogue profile is created with the account. Premium access is granted only after verification."}
      </p>
      <form className="admin-editor-form mt-6" onSubmit={(event) => void submit(event)}>
        {mode === "register" && (
          <label>
            Name
            <input aria-label="Name" required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
        )}
        <label>
          Email
          <input aria-label="Email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Password
          <input aria-label="Password" type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {error && <p className="meta">{error}</p>}
        <Button variant="cinema" type="submit">
          {mode === "login" ? "Sign in" : "Create account"}
        </Button>
      </form>
      <p className="meta mt-5">
        {mode === "login" ? (
          <Link to="/register">Create an account</Link>
        ) : (
          <Link to="/login">Already have an account</Link>
        )}
      </p>
    </section>
  );
}
