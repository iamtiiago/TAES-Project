
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import PwaStatus from "./PwaStatus";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <header className="masthead">
      <div className="masthead-inner">
        <span className="wordmark">
          <img src="/favicon.svg" width="32" height="36" alt="" />
          SmartPantry
        </span>
        <span className="masthead-date">
          {new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
        </span>
      </div>
    </header>
    <PwaStatus />
    <App />
  </StrictMode>
);
