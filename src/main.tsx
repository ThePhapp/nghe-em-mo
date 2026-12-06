import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { PhoneSender } from "./components/PhoneSender";
import "./styles.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {new URLSearchParams(window.location.search).get("gui-anh") === "1" ? (
      <PhoneSender />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
