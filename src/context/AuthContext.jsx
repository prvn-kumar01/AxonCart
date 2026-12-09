import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';

const DEFAULT_AUTH = {
  providerActive: false,
  user: null,
  isAuthenticated: false,
  isAdmin: false,
  loading: false,
  refreshUser: async () => null,
  login: async () => null,
  register: async () => null,
  logout: async () => {},
  setUserProfile: () => {},
};

const AuthContext = createContext(DEFAULT_AUTH);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    if (typeof apiClient.get !== 'function') {
      setLoading(false);
      return null;
    }
    try {
      const { data } = await apiClient.get('auth/me');
      if (data && (data._id || data.id || data.email)) {
        setUser(data);
        return data;
      }
      setUser(null);
      return null;
    } catch (_err) {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    const handler = () => refreshUser();
    window.addEventListener('nexus-auth-changed', handler);
    return () => window.removeEventListener('nexus-auth-changed', handler);
  }, [refreshUser]);

  const setUserProfile = useCallback(profile => {
    setUser(profile || null);
    setLoading(false);
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const { data } = await apiClient.post('auth/login', { email, password });
      if (data?.user) {
        setUser(data.user);
      } else {
        await refreshUser();
      }
      window.dispatchEvent(new Event('nexus-auth-changed'));
      return data;
    },
    [refreshUser]
  );

  const register = useCallback(
    async ({ name, email, password }) => {
      const { data } = await apiClient.post('auth/register', { name, email, password });
      if (data?.user) {
        setUser(data.user);
      } else {
        await refreshUser();
      }
      window.dispatchEvent(new Event('nexus-auth-changed'));
      return data;
    },
    [refreshUser]
  );

  const logout = useCallback(async () => {
    try {
      if (typeof apiClient.post === 'function') {
        await apiClient.post('auth/logout');
      }
    } catch (_err) {
      // Clear local session state even if network call fails
    }
    setUser(null);
    window.dispatchEvent(new Event('nexus-auth-changed'));
  }, []);

  const value = {
    providerActive: true,
    user,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'admin',
    loading,
    refreshUser,
    login,
    register,
    logout,
    setUserProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
