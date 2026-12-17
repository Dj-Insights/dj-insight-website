import React from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

function App() {
  return (
    <iframe
      className="site-frame"
      src={`${import.meta.env.BASE_URL}legacy.html`}
      title="DJ Insight"
    />
  )
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
