import { Suspense } from "react";
import Masthead from "@/components/Masthead";
import { APP_NAME } from "@/lib/billing-format";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <>
      <Masthead title={APP_NAME} subtitle="Staff sign in" />
      <div className="wrap-narrow">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </>
  );
}
