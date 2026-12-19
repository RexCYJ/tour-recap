import React from 'react'
import ReactDOM from 'react-dom/client'
import 'maplibre-gl/dist/maplibre-gl.css'
import '@assets/themes/fonts/fonts.css'
import './styles/globals.css'
import App from './App'
import { ExportCanvasApp } from './export/ExportCanvasApp'

const isExportRoute = window.location.hash.startsWith('#/export-canvas')

ReactDOM.createRoot(document.getElementById('root')!).render(
  isExportRoute ? (
    <ExportCanvasApp />
  ) : (
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
)
