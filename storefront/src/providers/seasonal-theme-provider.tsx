import { createContext, PropsWithChildren, useContext, useEffect } from "react"
import { apiFetch } from "@/shared/api/client"
import { useAsync } from "@/shared/hooks/use-async"

type SeasonalThemeContextValue = {
  christmasEnabled: boolean
  loading: boolean
}

const SeasonalThemeContext = createContext<SeasonalThemeContextValue>({
  christmasEnabled: false,
  loading: true,
})

export function SeasonalThemeProvider({ children }: PropsWithChildren) {
  const { data, loading } = useAsync(
    () =>
      apiFetch<{ theme: { christmas_enabled: boolean } }>("/store/theme", {
        auth: false,
        cacheMs: 15_000,
      }).catch(() => ({ theme: { christmas_enabled: false } })),
    []
  )
  const christmasEnabled = data?.theme.christmas_enabled === true

  useEffect(() => {
    document.documentElement.classList.toggle("theme-christmas", christmasEnabled)
    return () => document.documentElement.classList.remove("theme-christmas")
  }, [christmasEnabled])

  return (
    <SeasonalThemeContext.Provider value={{ christmasEnabled, loading }}>
      {children}
    </SeasonalThemeContext.Provider>
  )
}

export function useSeasonalTheme() {
  return useContext(SeasonalThemeContext)
}
