import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { FeedbackProvider } from './lib/feedback'
import { StoreProvider } from './lib/store'
import Layout from './components/Layout'
import { LoadingBlock } from './components/ui'

const Home = lazy(() => import('./pages/Home'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Scan = lazy(() => import('./pages/Scan'))
const Stock = lazy(() => import('./pages/Stock'))
const Records = lazy(() => import('./pages/Records'))

export default function App() {
  return (
    <FeedbackProvider>
      <StoreProvider>
        <Suspense fallback={<LoadingBlock />}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="in" element={<Scan key="in" mode="in" />} />
              <Route path="out" element={<Scan key="out" mode="out" />} />
              <Route path="stock" element={<Stock />} />
              <Route path="records" element={<Records />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </Suspense>
      </StoreProvider>
    </FeedbackProvider>
  )
}
