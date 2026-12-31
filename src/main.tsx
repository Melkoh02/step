import '@fontsource-variable/hanken-grotesk'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startOffline } from './install'
import { startKeeping } from './keep'
import './styles.css'
import { startAccount } from './sync/account'
import { startBack } from './ui/back'

startOffline()
startBack()
void startKeeping().then(startAccount)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
