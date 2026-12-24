import { useEffect, useState } from 'react'

import ChatPage from './ChatPage.tsx'
import LandingPage from './LandingPage.tsx'

function currentPath(): string {
  return window.location.pathname
}

export default function App() {
  const [pathname, setPathname] = useState(currentPath)

  useEffect(() => {
    function onPopState() {
      setPathname(currentPath())
    }

    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(to: string): void {
    if (window.location.pathname === to) return
    window.history.pushState({}, '', to)
    setPathname(to)
  }

  if (pathname === '/chat') {
    return <ChatPage onNavigate={navigate} />
  }

  return <LandingPage onNavigate={navigate} />
}
