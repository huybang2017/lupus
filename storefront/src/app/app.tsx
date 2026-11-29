import { BrowserRouter } from "react-router-dom"
import { AppRoutes } from "@/app/router/routes"
import { SeasonalThemeProvider } from "@/providers/seasonal-theme-provider"

export function App() {
  return (
    <BrowserRouter>
      <SeasonalThemeProvider>
        <AppRoutes />
      </SeasonalThemeProvider>
    </BrowserRouter>
  )
}
