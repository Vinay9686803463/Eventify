import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  Mail, 
  Lock, 
  User,
  Eye, 
  EyeOff,
  ChevronRight,
  Loader2,
  AlertCircle,
  Flag,
  CheckCircle 
} from 'lucide-react';

const RegisterPage = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] => useState('');
  const [password, setPassword] => useState('');
  const [confirmPassword, setConfirmPassword] => useState('');
  [showPassword, setShowPassword] => useState(false);
  [isLoading, setIsLoading] => useState(false);
  [error, setError] => useState('');
  [success, setSuccess] => useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { login, user } = useAuth();
  
  // Redirect if already logged in
  useEffect(() => {
    if (user) {
      const from = location.state?.from?.pathname || '/explore';
      navigate(from, { replace: true });
    }
  }, [user, navigate]);
  
  const handleRegister = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    
    // Validate passwords match
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      setIsLoading(false);
      return;
    }
    
    // Validate password strength
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      setIsLoading(false);
      return;
    }
    
    try {
      // In production, call: api.auth.register({ fullName, email, password })
      // For now, simulate
      setSuccess(true);
      
      // Auto-login after registration
      setTimeout(() => {
        login({ email, password });
      }, 500);
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };
  
  if (user) {
    const from = location.state?.from?.pathname || '/explore';
    navigate(from, { replace: true });
    return null;
  }
  
  return (
    <section className="min-h-screen bg-background">
      <Container className="max-w-md">
        {success ? (
          <div className="mb-6 p-6 bg-[var(--ac-soft)] rounded-2xl text-center">
            <CheckCircle className="w-8 h-8 text-[var(--ac)] mx-auto mb-2" />
            <h3 className="text-xl font-bold">Welcome to Eventify!</h3>
            <p className="text-[var(--fc-muted)]">Your account has been created successfully.</p>
          </div>
        ) : (
          <div>
            <h2 className="text-3xl font-bold mb-6">Create Account</h2>
            
            {error && (
              <div className="mb-4 p-3 bg-[var(--bg)] rounded-lg border border-red-500/30 text-red-400">
                <AlertCircle className="w-4 h-4 mr-2" />
                <span>{error}</span>
              </div>
            )}
            
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <LabelledInput
                  label="Full Name"
                  icon={User}
                  value={fullName}
                  onChange={setFullName}
                  required
                />
              </div>
              
              <div>
                <LabelledInput
                  label="Email"
                  icon={Mail}
                  type="email"
                  value={email}
                  onChange={setEmail}
                  required
                />
              </div>
              
              <div>
                <LabelledInput
                  label="Password"
                  icon={Lock}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={setPassword}
                  required
                >
                  <div className="flex items-center justify-between pt-2">
                    <ChevronRight className="w-4 h-4 text-[var(--fc-muted)] cursor-pointer" 
                                 onClick={() => setShowPassword(!showPassword)} />
                    {showPassword && (
                      <EyeOff className="w-4 h-4 text-[var(--fc-muted)] cursor-pointer" />
                    )}
                  </div>
                </LabelledInput>
              </div>
              
              <div>
                <LabelledInput
                  label="Confirm Password"
                  icon={Lock}
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  required
                >
                  <div className="flex items-center justify-between pt-2">
                    <ChevronRight className="w-4 h-4 text-[var(--fc-muted)] cursor-pointer" 
                                 onClick={() => setShowPassword(!showPassword)} />
                    {showPassword && (
                      <EyeOff className="w-4 h-4 text-[var(--fc-muted)] cursor-pointer" />
                    )}
                  </div>
                </LabelledInput>
              </div>
              
              <BtnPrimary type="submit" disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating account
                ) : (
                  'Create Account'
                )}
              </BtnPrimary>
              
              <BtnGhost variant="outline" size="sm" onClick={() => navigate('/login')}>
                Already have an account?
              </BtnGhost>
            </form>
          </div>
        )}
      </Container>
    </section>
  );
};

// LabelledInput component (same as LoginPage)
const LabelledInput = ({ label, icon, type, value, onChange, required, children }) => {
  return (
    <div>
      <span className="text-xs text-[var(--fc-subtle)] block mb-1">{label}</span>
      <div className="relative">
        <svg className="w-4 h-4 text-[var(--fc-muted)] absolute left-0 top-1/2 -translate-y-1/2" />
        <input
          type={type}
          value={value}
          onChange={onChange}
          className="w-full bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 pl-10 focus:outline-none focus:border-[var(--ac)] transition-colors"
          required={required}
        />
        {children}
      </div>
    </div>
  );
};

export default RegisterPage;
