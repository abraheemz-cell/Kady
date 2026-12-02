import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeLocalDatabase } from './localDatabase.js'
import './index.css'
import App from './App.jsx'

const root = createRoot(document.getElementById('root'))

initializeLocalDatabase().then(() => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}).catch((error) => {
  console.error(error)
  root.render(<main className="auth-loading" dir="rtl">تعذر فتح قاعدة البيانات المحلية.</main>)
})
