import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { authorize } from "fhirclient/browser";
import { StandaloneLaunch } from "./components/StandaloneLaunch";
import { ehrLaunchContext, ehrLaunchParams } from "./smart/launch";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
const failed = (e: unknown) => root.render(<main className="app"><p role="alert" className="error">Launch failed: {String(e)}</p></main>);

if (ehrLaunchContext(window.location.href)) {
  // EHR launch: straight on to the EHR's authorisation server, no screen of our own.
  root.render(<main className="app"><p className="loading">Connecting to the EHR…</p></main>);
  ehrLaunchParams(window.location.href).then((params) => authorize(params!)).catch(failed);
} else {
  root.render(
    <StrictMode>
      <StandaloneLaunch launchPage={window.location.href} onLaunch={(params) => authorize(params).catch(failed)} />
    </StrictMode>,
  );
}
