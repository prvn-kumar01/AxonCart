import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { useNotifier } from './NotificationProvider';
import { useAuth } from './AuthContext';

const STORAGE_KEY = 'nexusGearLocker';

const NOOP_LOCKER = {
  gearLocker: [],
  loading: false,
  addGear: async () => {},
  removeGear: async () => {},
  refreshGearLocker: async () => {},
};

const GearLockerContext = createContext(NOOP_LOCKER);

export function GearLockerProvider({ children }) {
  const [gearLocker, setGearLocker] = useState([]);
  const [loading, setLoading] = useState(false);
  const { notify } = useNotifier();
  const { isAuthenticated } = useAuth();

  const readLocalLocker = useCallback(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }, []);

  const refreshGearLocker = useCallback(async () => {
    if (!isAuthenticated) {
      setGearLocker(readLocalLocker());
      return;
    }

    if (typeof apiClient.get !== 'function') {
      return;
    }

    setLoading(true);
    try {
      const { data } = await apiClient.get('auth/gear-locker');
      if (Array.isArray(data?.gearLocker)) {
        setGearLocker(data.gearLocker);
      }
    } catch (_err) {
      setGearLocker(readLocalLocker());
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, readLocalLocker]);

  useEffect(() => {
    refreshGearLocker();
  }, [refreshGearLocker]);

  const addGear = useCallback(
    async item => {
      const label = String(item?.label || '').trim();
      if (!label) return;

      if (isAuthenticated && typeof apiClient.post === 'function') {
        try {
          const { data } = await apiClient.post('auth/gear-locker', item);
          if (Array.isArray(data?.gearLocker)) {
            setGearLocker(data.gearLocker);
            notify({ severity: 'success', message: `${label} saved to your Gear Locker.` });
            return;
          }
        } catch (err) {
          notify({ severity: 'error', message: err?.response?.data?.error || 'Could not save device.' });
          return;
        }
      }

      setGearLocker(prev => {
        const next = [...prev, { ...item, _id: `local-${Date.now()}`, label }];
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch (_err) {
          // Ignore storage error
        }
        return next;
      });
      notify({ severity: 'success', message: `${label} saved to your Gear Locker.` });
    },
    [isAuthenticated, notify]
  );

  const removeGear = useCallback(
    async itemId => {
      if (isAuthenticated && !String(itemId).startsWith('local-') && typeof apiClient.delete === 'function') {
        try {
          const { data } = await apiClient.delete(`auth/gear-locker/${encodeURIComponent(itemId)}`);
          if (Array.isArray(data?.gearLocker)) {
            setGearLocker(data.gearLocker);
            notify({ severity: 'info', message: 'Removed from Gear Locker.' });
            return;
          }
        } catch (_err) {
          // Fall back to local removal
        }
      }

      setGearLocker(prev => {
        const next = prev.filter(g => String(g._id || g.id) !== String(itemId));
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch (_err) {
          // Ignore
        }
        return next;
      });
      notify({ severity: 'info', message: 'Removed from Gear Locker.' });
    },
    [isAuthenticated, notify]
  );

  return (
    <GearLockerContext.Provider value={{ gearLocker, loading, addGear, removeGear, refreshGearLocker }}>
      {children}
    </GearLockerContext.Provider>
  );
}

export function useGearLocker() {
  return useContext(GearLockerContext);
}
