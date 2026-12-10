import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { API_CONFIG_ERROR, api } from '../lib/api';
import { DEFAULT_EVENT_CONFIG } from '../lib/eventDefaults';
import type { EventRecord } from '../types/database';

interface EventContextValue {
  event: EventRecord;
  loading: boolean;
  isLiveBackend: boolean;
  error: string | null;
  refreshEvent: () => Promise<EventRecord | null>;
}

const EventContext = createContext<EventContextValue | undefined>(undefined);

export function EventProvider({ children }: { children: React.ReactNode }) {
  const [event, setEvent] = useState<EventRecord>(DEFAULT_EVENT_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLiveBackend, setIsLiveBackend] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(API_CONFIG_ERROR);

  const refreshEvent = useCallback(async (): Promise<EventRecord | null> => {
    if (API_CONFIG_ERROR) {
      setError(API_CONFIG_ERROR);
      setIsLiveBackend(false);
      setLoading(false);
      return null;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ event: EventRecord }>('/events/public', { auth: false });
      if (res.event) {
        setEvent(res.event);
        setIsLiveBackend(true);
        return res.event;
      }
      return null;
    } catch (err) {
      setError((err as Error).message);
      setIsLiveBackend(false);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshEvent();
  }, [refreshEvent]);

  return (
    <EventContext.Provider value={{ event, loading, isLiveBackend, error, refreshEvent }}>
      {children}
    </EventContext.Provider>
  );
}

export function useEvent(): EventContextValue {
  const ctx = useContext(EventContext);
  if (!ctx) throw new Error('useEvent must be used inside EventProvider');
  return ctx;
}
