import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { reloadOnceForChunkError } from "@/lib/chunk-reload"

// Vite fires this when a lazy chunk or its CSS fails to load (flaky network, new deploy).
window.addEventListener("vite:preloadError", (e) => {
  if (reloadOnceForChunkError()) e.preventDefault()
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
