import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { demarrerFichierLie } from './lib/fichierLie'

demarrerFichierLie() // fichier lié : enregistrement automatique, stockage protégé

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
