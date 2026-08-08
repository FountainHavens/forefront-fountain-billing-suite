import type { ReactNode } from "react";

export default function Masthead({
  title,
  subtitle,
  nav,
}: {
  title: string;
  subtitle?: string;
  nav?: ReactNode;
}) {
  return (
    <div className="masthead">
      <div className="masthead-in">
        <div className="masthead-top">
          <div>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {nav}
        </div>
      </div>
    </div>
  );
}
