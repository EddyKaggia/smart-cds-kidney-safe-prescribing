import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ReviewList } from "./components/ReviewList";
import { POPULATION_API_URL } from "./config";
import { populationApi } from "./population/api";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ReviewList api={populationApi(POPULATION_API_URL)} />
  </StrictMode>,
);
