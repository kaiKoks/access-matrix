import type { ReactNode } from 'react';
import { CatalogContext, useCatalogView } from './catalogView';

export function CatalogProvider({ children }: { children: ReactNode }) {
  const view = useCatalogView();
  return <CatalogContext.Provider value={view}>{children}</CatalogContext.Provider>;
}
