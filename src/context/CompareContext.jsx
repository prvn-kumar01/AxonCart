import React, { createContext, useCallback, useContext, useState } from 'react';
import { useNotifier } from './NotificationProvider';

const NOOP_CONTEXT = {
  compareItems: [],
  modalOpen: false,
  openModal: () => {},
  closeModal: () => {},
  toggleCompare: () => {},
  removeFromCompare: () => {},
  clearCompare: () => {},
  isCompared: () => false,
};

const CompareContext = createContext(NOOP_CONTEXT);

export function CompareProvider({ children }) {
  const [compareItems, setCompareItems] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const { notify } = useNotifier();

  const isCompared = useCallback(
    productId => Boolean(productId && compareItems.some(item => (item._id || item.id) === String(productId))),
    [compareItems]
  );

  const toggleCompare = useCallback(
    product => {
      if (!product) return;
      const pid = String(product._id || product.id || '');
      if (!pid) return;

      setCompareItems(prev => {
        const exists = prev.some(item => String(item._id || item.id) === pid);
        if (exists) {
          return prev.filter(item => String(item._id || item.id) !== pid);
        }
        if (prev.length >= 4) {
          notify({ severity: 'info', message: 'You can compare up to 4 products side by side.' });
          return prev;
        }
        return [...prev, { ...product, id: pid, _id: pid }];
      });
    },
    [notify]
  );

  const removeFromCompare = useCallback(productId => {
    const pid = String(productId || '');
    setCompareItems(prev => prev.filter(item => String(item._id || item.id) !== pid));
  }, []);

  const clearCompare = useCallback(() => {
    setCompareItems([]);
    setModalOpen(false);
  }, []);

  return (
    <CompareContext.Provider
      value={{
        compareItems,
        modalOpen,
        openModal: () => setModalOpen(true),
        closeModal: () => setModalOpen(false),
        toggleCompare,
        removeFromCompare,
        clearCompare,
        isCompared,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  return useContext(CompareContext);
}
