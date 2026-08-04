import { Suspense } from "react";
import Masthead from "@/components/Masthead";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <>
      <Masthead title="Gambit Billing Suite" subtitle="Staff sign in" />
      <div className="wrap-narrow">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </>
  );
}
