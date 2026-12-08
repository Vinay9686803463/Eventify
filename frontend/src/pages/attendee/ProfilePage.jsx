import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Container } from '../../styles';
import { 
  User, 
  Mail,
  Shield,
  Settings,
  Logout,
  Loader2 
} from 'lucide-react';

const ProfilePage = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  
  if (!user) {
    navigate('/login');
    return null;
  }
  
  useEffect(() => {
    // In production, fetch user profile from API
    const interval = setInterval(() => {
      // Refresh token check
    }, 300000); // 5 minutes
    return () => clearInterval(interval);
  }, []);
  
  return (
    <section className="min-h-screen bg-background">
      <Container max-w-md>
        <div className="p-6 bg-[var(--bg-card)] rounded-2xl mb-8">
          <div className="text-center mb-6">
            <div className="w-16 h-16 rounded-lg bg-[var(--ac-soft)] flex items-center justify-center mx-auto mb-4">
              <User className="w-8 h-8 text-[var(--ac)]" />
            </div>
            <h2 className="text-2xl font-bold">Profile</h2>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-[var(--fc-muted)] mb-1">Full Name</p>
              <p className="font-medium">{user.full_name || 'Not provided'}</p>
            </div>
            <div>
              <p className="text-sm text-[var(--fc-muted)] mb-1">Email</p>
              <p className="font-medium">{user.email}</p>
            </div>
            <div>
              <p className="text-sm text-[var(--fc-muted)] mb-1">Role</p>
              <p className="font-medium">{user.role || 'attendee'}</p>
            </div>
          </div>
          
          <BtnSecondary 
            width="100%"
            onClick={() => logout()}
            className="mt-6"
          >
            <Logout className="w-4 h-4 mr-2" />Logout
          </BtnSecondary>
        </div>
      </Container>
    </section>
  );
};

export default ProfilePage;
