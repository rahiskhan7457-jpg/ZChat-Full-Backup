import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { NavProvider, useNav } from '@/context/NavContext';
import { CallProvider } from '@/context/CallContext';
import { updateLastSeen, setOffline } from '@/lib/api';
import SplashScreen from '@/screens/SplashScreen';
import WelcomeScreen from '@/screens/WelcomeScreen';
import PhoneSetupScreen from '@/screens/PhoneSetupScreen';
import HomeScreen from '@/screens/HomeScreen';
import FriendsScreen from '@/screens/FriendsScreen';
import SearchScreen from '@/screens/SearchScreen';
import ChatScreen from '@/screens/ChatScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import EditProfileScreen from '@/screens/EditProfileScreen';
import SettingsScreen from '@/screens/SettingsScreen';
import BottomNav, { Tab } from '@/components/BottomNav';

function AppContent() {
  const { user, profile, loading } = useAuth();
  const { screen, navigate } = useNav();

  // Presence heartbeat
  useEffect(() => {
    if (!user) return;
    updateLastSeen();
    const interval = setInterval(() => updateLastSeen(), 60000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') updateLastSeen();
      else setOffline();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', () => setOffline());
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      setOffline();
    };
  }, [user]);

  // Auth state changes -> navigate appropriately.
  // Google-only flow: signed-in users without a phone number go to the phone setup screen.
  useEffect(() => {
    if (loading) return;
    const authScreens = ['splash', 'login', 'otp', 'phone-setup'];
    if (!user && screen.name !== 'splash' && !authScreens.includes(screen.name)) {
      navigate({ name: 'login' });
    }
    if (user && screen.name === 'login') {
      navigate({ name: 'home' });
    }
  }, [user, loading, screen.name, navigate]);

  if (loading && screen.name === 'splash') {
    return <SplashScreen />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-dark-950 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-dark-700 border-t-brand-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <WelcomeScreen />;
  }

  // First Google login (or no number yet) -> phone number setup, unless they're
  // already past it or explicitly skipped via "Skip for now"
  if (!profile?.phone && screen.name !== 'phone-setup' && !sessionStorage.getItem('zchat-phone-skipped')) {
    return <PhoneSetupScreen />;
  }

  const showBottomNav = !['chat', 'edit-profile', 'settings', 'splash', 'login', 'otp', 'phone-setup'].includes(screen.name);

  const tabMap: Record<string, Tab> = { home: 'home', friends: 'friends', search: 'search', profile: 'profile' };
  const activeTab = tabMap[screen.name] ?? 'home';

  const handleTabChange = (tab: Tab) => {
    navigate({ name: tab as any });
  };

  return (
    <div className="flex flex-col h-screen bg-dark-950">
      <div key={screen.name + ('friendId' in screen ? screen.friendId : '')} className="flex-1 flex flex-col overflow-hidden animate-fade-in">
        {screen.name === 'splash' && <SplashScreen />}
        {screen.name === 'home' && <HomeScreen />}
        {screen.name === 'friends' && <FriendsScreen />}
        {screen.name === 'search' && <SearchScreen />}
        {screen.name === 'profile' && <ProfileScreen />}
        {screen.name === 'edit-profile' && <EditProfileScreen />}
        {screen.name === 'settings' && <SettingsScreen />}
        {screen.name === 'chat' && <ChatScreen friendId={screen.friendId} />}
      </div>
      {showBottomNav && <BottomNav active={activeTab} onChange={handleTabChange} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <NavProvider>
        <CallProvider>
          <AppContent />
        </CallProvider>
      </NavProvider>
    </AuthProvider>
  );
}
