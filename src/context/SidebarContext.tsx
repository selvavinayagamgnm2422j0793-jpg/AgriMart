import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const SIDEBAR_STORAGE_KEY = 'agrimart_sidebar_collapsed';

export type ViewportTier = 'mobile' | 'tablet' | 'desktop';

function getViewportTier(): ViewportTier {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function readStoredCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface SidebarContextValue {
  viewport: ViewportTier;
  /** True when the desktop/tablet sidebar rail is collapsed to icon-only mode. */
  collapsed: boolean;
  setCollapsed: (next: boolean) => void;
  toggleCollapsed: () => void;
  /** True when the mobile slide-out navigation drawer is open. */
  mobileOpen: boolean;
  setMobileOpen: (next: boolean) => void;
  toggleMobile: () => void;
  /** Smart header hamburger handler: toggles mobile drawer on <768px, rail collapse on >=768px. */
  handleHeaderToggle: () => void;
  closeMobile: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [viewport, setViewport] = useState<ViewportTier>(() => getViewportTier());
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => readStoredCollapsed());
  const [tabletExpanded, setTabletExpanded] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  // Track responsive breakpoint cleanly (mobile <768, tablet 768-1023, desktop >=1024)
  useEffect(() => {
    const onResize = () => {
      const next = getViewportTier();
      setViewport((prev) => {
        if (prev !== next) {
          if (next !== 'mobile') setMobileOpen(false);
          if (next === 'tablet') setTabletExpanded(false);
        }
        return next;
      });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Close mobile drawer on Escape key and lock background scrolling while open
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const collapsed = viewport === 'tablet' ? !tabletExpanded : desktopCollapsed;

  const setCollapsed = useCallback(
    (next: boolean) => {
      if (viewport === 'tablet') {
        setTabletExpanded(!next);
        return;
      }
      setDesktopCollapsed(next);
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    },
    [viewport]
  );

  const toggleCollapsed = useCallback(() => {
    setCollapsed(!collapsed);
  }, [collapsed, setCollapsed]);

  const toggleMobile = useCallback(() => {
    setMobileOpen((prev) => !prev);
  }, []);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleHeaderToggle = useCallback(() => {
    if (viewport === 'mobile') {
      setMobileOpen((prev) => !prev);
    } else {
      toggleCollapsed();
    }
  }, [viewport, toggleCollapsed]);

  const value = useMemo<SidebarContextValue>(
    () => ({
      viewport,
      collapsed,
      setCollapsed,
      toggleCollapsed,
      mobileOpen,
      setMobileOpen,
      toggleMobile,
      handleHeaderToggle,
      closeMobile,
    }),
    [
      viewport,
      collapsed,
      setCollapsed,
      toggleCollapsed,
      mobileOpen,
      toggleMobile,
      handleHeaderToggle,
      closeMobile,
    ]
  );

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error('useSidebar must be used inside SidebarProvider');
  }
  return ctx;
}
