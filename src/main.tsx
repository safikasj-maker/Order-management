import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { installErrorReporting } from './lib/errorReport'
import App from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ErrorBoundary } from './components/ErrorBoundary'
import { OfflineNotice } from './components/OfflineNotice'
import { ToastProvider } from './components/Toast'

installErrorReporting()

// Saves fail straight away when offline, rather than waiting and being sent later without anyone noticing.
const queryClient = new QueryClient({ defaultOptions: { mutations: { networkMode: 'always' } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
        <AuthProvider>
          <OfflineNotice />
          <ErrorBoundary><App /></ErrorBoundary>
        </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
