import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { startEmbedBridge } from "./lib/embed";

startEmbedBridge();

createRoot(document.getElementById("root")!).render(<App />);
