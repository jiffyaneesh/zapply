import { useEffect } from 'react'

/** Unlock document scroll on public pages. The workbench locks overflow once its CSS loads. */
export function useDocumentScroll() {
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('zapply-scroll')
    return () => root.classList.remove('zapply-scroll')
  }, [])
}
