import React, { createContext, useCallback, useContext, useMemo } from 'react';
import hotToast, { Toaster } from 'react-hot-toast';
import type { NoticeTone } from './StateNotice';

export interface ToastApi {
  notify: (message: string, tone?: NoticeTone) => void;
  success: (message: string) => void;
  error: (message: string) => void;
}

// Components rendered without the provider (unit tests mount views directly)
// fall back to a no-op instead of throwing.
const NOOP: ToastApi = {
  notify: () => {},
  success: () => {},
  error: () => {},
};

const ToastContext = createContext<ToastApi>(NOOP);

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const notify = useCallback((message: string, tone: NoticeTone = 'info') => {
    switch (tone) {
      case 'success':
        hotToast.success(message);
        break;
      case 'error':
        hotToast.error(message);
        break;
      case 'warning':
        hotToast(message, { icon: '⚠️' });
        break;
      default:
        hotToast(message);
        break;
    }
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      notify,
      success: (message: string) => hotToast.success(message),
      error: (message: string) => hotToast.error(message),
    }),
    [notify],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster
        position="top-center"
        gutter={8}
        toastOptions={{
          duration: 4000,
          style: {
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 500,
            padding: '10px 16px',
            maxWidth: '380px',
          },
        }}
      />
    </ToastContext.Provider>
  );
};
