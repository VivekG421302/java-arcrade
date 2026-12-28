import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider } from './hooks/useAuth'
import { ProgressProvider } from './hooks/useProgress'
import { IdeProvider } from './hooks/useIde'
import { CourseProvider } from './hooks/useCourse'
import { DisplayProvider } from './hooks/useDisplay'
import { applyDisplay, loadDisplay } from './lib/display'
import './index.css'

if (localStorage.getItem('theme') === 'light') document.documentElement.classList.remove('dark')
applyDisplay(loadDisplay())   // text size, diagram size and reading mode are in place before the first paint

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => undefined))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* last resort: anything not caught closer to the page lands here instead of on a blank screen */}
    <ErrorBoundary>
    <BrowserRouter>
      <DisplayProvider>
      <CourseProvider>
        <AuthProvider>
          <ProgressProvider>
            <IdeProvider>
              <App />
            </IdeProvider>
          </ProgressProvider>
        </AuthProvider>
      </CourseProvider>
      </DisplayProvider>
    </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
)
