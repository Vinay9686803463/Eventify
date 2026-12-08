import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { useAuth } from './context/AuthContext'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import Routes from './routes'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={createBrowserRouter(({ location }) => ({
      pathname: location.pathname,
      hash: location.hash,
      state: location.state,
    })} />
  </StrictMode>,
)

// Alternative approach - manually handle routing
document.addEventListener('DOMContentLoaded', () => {
  const { user, isLoading } = useAuth();
  const navigate = (url) => {
    history.pushState({}, '', url);
    // Simple client-side routing
    renderRoute();
  };
  
  function renderRoute() {
    const root = document.getElementById('root');
    if (!root) return;
    
    if (isLoading) {
      root.innerHTML = '<div class="min-h-screen flex items-center justify-center">Loading...</div>';
      return;
    }
    
    const { pathname } = window.location;
    
    // Simple routing logic
    if (pathname === '/') {
      root.innerHTML = '<HomePage />';
    } else if (pathname === '/explore') {
      root.innerHTML = '<EventsPage />';
    } else if (pathname === '/login') {
      root.innerHTML = '<LoginPage />';
    } else if (pathname === '/register') {
      root.innerHTML = '<RegisterPage />';
    } else {
      root.innerHTML = '<HomePage />';
    }
  }
  
  renderRoute();
});
