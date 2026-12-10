import { createContext, useContext, useState, ReactNode, useCallback } from 'react';

export type Screen =
  | { name: 'splash' }
  | { name: 'login' }
  | { name: 'otp' }
  | { name: 'phone-setup' }
  | { name: 'home' }
  | { name: 'friends' }
  | { name: 'search' }
  | { name: 'profile' }
  | { name: 'edit-profile' }
  | { name: 'settings' }
  | { name: 'chat'; friendId: string };

interface NavContextValue {
  screen: Screen;
  navigate: (screen: Screen) => void;
  goBack: () => void;
  history: Screen[];
}

const NavContext = createContext<NavContextValue | undefined>(undefined);

export function NavProvider({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<Screen[]>([{ name: 'splash' }]);

  const navigate = useCallback((screen: Screen) => {
    setHistory((prev) => [...prev, screen]);
  }, []);

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const screen = history[history.length - 1];

  return (
    <NavContext.Provider value={{ screen, navigate, goBack, history }}>
      {children}
    </NavContext.Provider>
  );
}

export function useNav() {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav must be used within NavProvider');
  return ctx;
}
