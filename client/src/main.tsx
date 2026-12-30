import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/app.css";
import "./styles/pages.css";
import "./styles/v5.css";
import "./styles/surface-v2colors.css";
import "./styles/app-extras.css";
import "./styles/depth.css";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
