import { createBrowserRouter, createHashRouter, createMemoryRouter } from 'react-router-dom'
import { isOfflineApp } from '@/lib/api/offline'
import { routes } from './routes'

export function createAppRouter() {
  return isOfflineApp() ? createHashRouter(routes) : createBrowserRouter(routes)
}

export function createTestRouter(initialEntries: string[]) {
  return createMemoryRouter(routes, { initialEntries })
}
