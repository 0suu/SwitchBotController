import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Provider } from "react-redux";
import { store } from "./store/store"; // Path to the store
import { isMockMode } from "../../appMode";

async function start() {
  if (isMockMode) {
    const { initializeMockMode } = await import("./mock/mockMode");
    initializeMockMode();
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <Provider store={store}>
        <App />
      </Provider>
    </React.StrictMode>
  );
}

void start().catch(error => {
  document.getElementById("root")!.textContent = "Unable to start SwitchBot Controller.";
  console.error(error);
});
