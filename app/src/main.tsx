import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ready } from "fhirclient/browser";
import { App } from "./App";
import { fromSmartClient } from "./fhir/source";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

// The authorisation server redirects back here. fhirclient exchanges the code for a token
// (checking state and the PKCE verifier) and keeps it in sessionStorage: per tab, cleared when
// the tab closes, never in localStorage.
ready()
  .then((client) => {
    const source = fromSmartClient(client);
    root.render(<StrictMode><App source={source} /></StrictMode>);
  })
  .catch((e: unknown) => {
    root.render(
      <main className="app">
        <p role="alert" className="error">
          {e instanceof Error ? e.message : "Not launched."} <a href="./launch.html">Launch the app</a>
        </p>
      </main>,
    );
  });
