import './index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ConfirmHost } from '../../ui/components/confirm'
import { LanguageProvider } from '../../ui/LanguageContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <App />
      <ConfirmHost />
    </LanguageProvider>
  </StrictMode>
)
