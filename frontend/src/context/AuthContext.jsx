import { createContext, useContext, useState, useEffect } from 'react';

// Create context with default values
const AuthContext = createContext({
  user: null,
  token: null,
  isLoading: true,
  login: () => {},
  logout: () => {},
  refreshToken: () => {},
});

// Custom hook to use auth context
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Auth provider component
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Check for existing token on mount
  useEffect(() => {
    const loadToken = () => {
      try {
        const stored = localStorage.getItem('token');
        if (stored) {
          setToken(stored);
          // Decode payload to get user info
          const payload = JSON.parse(atob(stored.split('.')[1]));
          setUser({
            id: payload.sub,
            email: payload.email,
            full_name: payload.full_name,
            role: payload.role,
          });
        }
      } catch (e) {
        console.error('Failed to load token', e);
        localStorage.removeItem('token');
      } finally {
        setIsLoading(false);
      }
    };

    loadToken();
  }, []);

  // Login function
  const login = async (credentials) => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
        credentials: 'include',
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || 'Login failed');
      }
      
      const data = await response.json();
      // Store token in localStorage
      if (data.access_token) {
        localStorage.setItem('token', data.access_token);
        setToken(data.access_token);
        // Decode payload
        try {
          const payload = JSON.parse(atob(data.access_token.split('.')[1]));
          setUser({
            id: payload.sub,
            email: payload.email,
            full_name: payload.full_name,
            role: payload.role,
          });
        } catch {}
      }
      return data;
    } catch (error) {
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // Logout function
  const logout = () => {
    try {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
    } catch (e) {}
    setToken(null);
    setUser(null);
  };

  // Refresh token function
  const refreshToken = async () => {
    try {
      const response = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: token }),
        credentials: 'include',
      });
      
      if (!response.ok) {
        logout();
        throw new Error('Session expired');
      }
      
      const data = await response.json();
      if (data.access_token) {
        localStorage.setItem('token', data.access_token);
        setToken(data.access_token);
        try {
          const payload = JSON.parse(atob(data.access_token.split('.')[1]));
          setUser({
            id: payload.sub,
            email: payload.email,
            full_name: payload.full_name,
            role: payload.role,
          });
        } catch {}
      }
      return data;
    } catch (error) {
      logout();
      throw error;
    }
  };

  return (
    <AuthContext
      value={{
        user,
        token,
        isLoading,
        login,
        logout,
        refreshToken,
      }}
    >
      {children}
    </AuthContext>
  );
};

// Check if user is authenticated (for route guarding)
export const useAuthStatus = () => {
  const { user, isLoading, login, logout } = useAuth();
  
  const isAuthenticated = !!user;
  
  const handleUnauthenticated = (navigate) => {
    if (!isLoading && !isAuthenticated) {
      logout();
      navigate('/login', { replace: true });
    }
  };
  
  return { user, isLoading, isAuthenticated, handleUnauthenticated };
};

// Check if user has required role
export const useRole = (allowedRoles) => {
  const { user } = useAuth();
  
  const hasRole = allowedRoles.some((role) => user?.role === role);
  
  return { user, hasRole };
};

// Protected route component
export const ProtectedRoute = ({ children, allowedRoles = ['attendee', 'organizer', 'admin'] }) => {
  const { user, isLoading, isAuthenticated, handleUnauthenticated } = useAuthStatus();
  
  if (isLoading) {
    return null; // or a loading skeleton
  }
  
  if (!isAuthenticated) {
    return null; // Will redirect
  }
  
  // Check role
  const hasAllowedRole = allowedRoles.some((role) => user?.role === role);
  
  if (!hasAllowedRole) {
    // Redirect based on role - attendees go to homepage, etc.
    return null;
  }
  
  return children;
};

// Public route - always visible
export const PublicRoute = ({ children }) => {
  const { user, isLoading } = useAuthStatus();
  
  if (isLoading) {
    return null;
  }
  
  return children;
};
