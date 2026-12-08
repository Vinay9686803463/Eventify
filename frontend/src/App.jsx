import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Container } from './styles';

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  
  // Remove default Vite behavior - no counter, no hero logos
  useEffect(() => {
    // Prevent default Vite HMR from showing the app counter
    const preventCounter = () => false;
    
    // Store original replaceState
    const originalPush = history.pushState;
    history.pushState = function(state) {
      return originalPush.call(this, state);
    };
  }, []);
  
  return (
    <>
      {/* Skip link for accessibility */}
      <a className="skip-link" href="#main-content">Skip to main content</a>
      
      <Routes />
    </>
  );
}

export default App;
