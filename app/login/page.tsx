import { Suspense } from "react";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <div className="login-shell">
      <div className="login-visual">
        <div className="login-visual-top">
          <span className="login-wordmark">Billing Suite</span>
        </div>
        <div className="login-visual-mid">
          <h1>
            The billing and collections record for Forefront Development, Fountain Havens, and Mayvees Facility
            Management.
          </h1>
          <div className="login-company-row">
            <span>Forefront Development</span>
            <span>Fountain Havens</span>
            <span>Mayvees Facility Management</span>
          </div>
        </div>
        <div className="login-visual-bottom">
          <p>Lagos, Nigeria</p>
        </div>
      </div>
      <div className="login-form-side">
        <div className="login-form-inner">
          <h2>Staff sign in</h2>
          <p className="hint" style={{ marginBottom: 26 }}>
            Enter the email and password your administrator gave you.
          </p>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="login-security-note">
            Staff and administrator access only. Every sign-in and every generated document is recorded in the audit
            log.
          </p>
        </div>
      </div>
    </div>
  );
}
