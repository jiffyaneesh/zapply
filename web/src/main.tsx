import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import App from './App.tsx'
import { AuthScreen } from './auth/AuthScreen'
import { RequireAuth, SessionProvider } from './auth/session'
import './auth/auth.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<AuthScreen mode="login" />} />
          <Route path="/signup" element={<AuthScreen mode="signup" />} />
          <Route path="/forgot" element={<AuthScreen mode="forgot" />} />
          <Route path="/reset" element={<AuthScreen mode="reset" />} />
          <Route path="/verify" element={<AuthScreen mode="verify" />} />
          <Route
            path="/*"
            element={
              <RequireAuth>
                <App />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
