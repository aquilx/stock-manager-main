import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Store } from '../../shared/types'
import { api, errorMessage } from './api'
import { pickValidStore } from './storePick'

const KEY = 'clothing.storeId'

interface StoreContextValue {
  store: Store | null
  stores: Store[]
  loading: boolean
  error: string | null
  setStoreId: (id: number) => void
  reloadStores: () => Promise<void>
}

const StoreContext = createContext<StoreContextValue | null>(null)

function readSaved(): number | null {
  const n = Number(localStorage.getItem(KEY))
  return Number.isInteger(n) && n > 0 ? n : null
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [stores, setStores] = useState<Store[]>([])
  const [storeId, setStoreIdState] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reloadStores = useCallback(async () => {
    try {
      const list = await api.stores.list()
      setStores(list)
      const picked = pickValidStore(readSaved(), list)
      if (picked === null) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, String(picked))
      setStoreIdState(picked)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reloadStores() }, [reloadStores])

  const setStoreId = useCallback((id: number) => {
    localStorage.setItem(KEY, String(id))
    setStoreIdState(id)
  }, [])

  const value = useMemo<StoreContextValue>(() => ({
    store: stores.find((s) => s.id === storeId) ?? null,
    stores,
    loading,
    error,
    setStoreId,
    reloadStores,
  }), [stores, storeId, loading, error, setStoreId, reloadStores])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useCurrentStore(): StoreContextValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useCurrentStore must be used inside StoreProvider')
  return ctx
}
