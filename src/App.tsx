import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { LandingPage } from "./pages/LandingPage";

const SimulatorPage = lazy(() => import("./pages/SimulatorPage"));

function SimulatorHtmlRedirect() {
  const location = useLocation();
  return <Navigate to={`/simulator${location.search}`} replace />;
}

function SimulatorFallback() {
  return (
    <div className="auth-gate">
      <div className="auth-gate-card">
        <div className="modal-note" style={{ textAlign: "center", padding: "1.5rem 0" }}>
          Memuat papan blueprint simulator...
        </div>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/simulator"
              element={
                <Suspense fallback={<SimulatorFallback />}>
                  <SimulatorPage />
                </Suspense>
              }
            />
            <Route path="/simulator.html" element={<SimulatorHtmlRedirect />} />
            <Route path="/index.html" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
export default App;
