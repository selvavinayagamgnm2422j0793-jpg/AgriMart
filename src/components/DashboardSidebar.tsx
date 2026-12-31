import { useEffect, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSidebar } from '../context/SidebarContext';

export interface SidebarLeafItem {
  type?: 'item';
  id: string;
  label: string;
  Icon: LucideIcon;
  badge?: number;
  /** Highlight badge in earthy gold (e.g. unread messages or pending approvals) */
  badgeAlert?: boolean;
  onClick?: () => void;
}

export interface SidebarGroupItem {
  type: 'group';
  id: string;
  label: string;
  Icon: LucideIcon;
  badge?: number;
  badgeAlert?: boolean;
  children: SidebarLeafItem[];
}

export type SidebarEntry = SidebarLeafItem | SidebarGroupItem;

interface DashboardSidebarProps {
  /** Navigation label for screen readers */
  ariaLabel: string;
  /** Portal title shown in the sidebar header when expanded */
  title: string;
  /** Optional subtitle below the title */
  subtitle?: string;
  /** Entries (flat items or expandable submenu groups) */
  items: SidebarEntry[];
  /** Currently selected item ID */
  activeId: string;
  /** Callback when a leaf navigation item is clicked */
  onSelect: (id: string) => void;
  /** Optional custom header content (e.g., Farmer brand/avatar card) */
  headerSlot?: (collapsed: boolean, isMobileDrawer: boolean) => ReactNode;
  /** Optional footer slot (e.g., Logout button) */
  footerSlot?: (collapsed: boolean, isMobileDrawer: boolean) => ReactNode;
  /**
   * 'embedded': rounded card rail inside the Navbar + Footer shell (Admin, Customer).
   * 'portal': full-height sticky edge rail (Farmer dedicated portal).
   */
  variant?: 'embedded' | 'portal';
}

export function DashboardSidebar({
  ariaLabel,
  title,
  subtitle,
  items,
  activeId,
  onSelect,
  headerSlot,
  footerSlot,
  variant = 'embedded',
}: DashboardSidebarProps) {
  const { t } = useTranslation();
  const { collapsed, toggleCollapsed, mobileOpen, closeMobile, viewport } = useSidebar();

  // Initialize expanded groups: auto-open any group containing the active tab, plus default open first group
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const entry of items) {
      if (entry.type === 'group') {
        init[entry.id] = entry.children.some((c) => c.id === activeId);
      }
    }
    return init;
  });

  // Track which collapsed group flyout is currently open via click/hover
  const [flyoutGroupId, setFlyoutGroupId] = useState<string | null>(null);

  // Auto-expand the parent group whenever the active tab changes externally
  useEffect(() => {
    for (const entry of items) {
      if (entry.type === 'group' && entry.children.some((c) => c.id === activeId)) {
        setOpenGroups((prev) => (prev[entry.id] ? prev : { ...prev, [entry.id]: true }));
      }
    }
  }, [activeId, items]);

  // Close flyout when expanding sidebar or switching viewport
  useEffect(() => {
    if (!collapsed || viewport === 'mobile') {
      setFlyoutGroupId(null);
    }
  }, [collapsed, viewport]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleItemClick = (item: SidebarLeafItem, isMobileDrawer: boolean) => {
    if (item.onClick) item.onClick();
    else onSelect(item.id);
    setFlyoutGroupId(null);
    if (isMobileDrawer) closeMobile();
  };

  const renderBadge = (count?: number, alert?: boolean, isActive?: boolean, compact?: boolean) => {
    if (typeof count !== 'number' || count <= 0) return null;
    if (compact) {
      return (
        <span
          aria-hidden="true"
          className={`absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums shadow-sm ${
            alert
              ? 'bg-harvest-500 text-white'
              : 'bg-mint-100 text-forest-950'
          }`}
        >
          {count > 99 ? '99+' : count}
        </span>
      );
    }
    return (
      <span
        className={`ml-auto px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums shrink-0 leading-none ${
          alert
            ? 'bg-harvest-500 text-white'
            : isActive
              ? 'bg-forest-900 text-white'
              : 'bg-white/15 text-mint-100'
        }`}
      >
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  const renderTooltip = (label: string, badge?: number, alert?: boolean) => (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-[60] whitespace-nowrap rounded-xl bg-forest-950 px-3 py-1.5 text-xs font-semibold text-white shadow-xl border border-leaf-500/35 opacity-0 -translate-x-1 transition-all duration-150 group-hover/nav:opacity-100 group-hover/nav:translate-x-0 group-focus-visible/nav:opacity-100 group-focus-visible/nav:translate-x-0 flex items-center gap-2"
    >
      <span
        aria-hidden="true"
        className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-forest-950 border-l border-b border-leaf-500/35"
      />
      <span>{label}</span>
      {typeof badge === 'number' && badge > 0 && (
        <span
          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
            alert ? 'bg-harvest-500 text-white' : 'bg-white/15 text-mint-100'
          }`}
        >
          {badge}
        </span>
      )}
    </span>
  );

  const renderNavBody = (isCollapsedMode: boolean, isMobileDrawer: boolean) => (
    <div
      className={`flex flex-col h-full bg-forest-900 text-white select-none ${
        variant === 'embedded' && !isMobileDrawer
          ? 'rounded-2xl shadow-[0_10px_28px_-10px_rgba(15,52,34,0.38)] border border-forest-800/80'
          : ''
      }`}
    >
      {/* Header */}
      <div
        className={`border-b border-white/12 transition-all duration-300 ${
          isCollapsedMode ? 'px-2 py-3.5' : 'px-4 py-4'
        }`}
      >
        {headerSlot ? (
          headerSlot(isCollapsedMode, isMobileDrawer)
        ) : (
          <div
            className={`flex items-center gap-2.5 ${
              isCollapsedMode ? 'justify-center' : 'justify-between'
            }`}
          >
            {!isCollapsedMode && (
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-white truncate leading-tight">
                  {title}
                </p>
                {subtitle && (
                  <p className="text-[11px] text-mint-100/75 truncate mt-0.5 leading-tight">
                    {subtitle}
                  </p>
                )}
              </div>
            )}

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={closeMobile}
                aria-label={t('closeMenu')}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label={isCollapsedMode ? t('expandSidebar') : t('collapseSidebar')}
                title={isCollapsedMode ? t('expandSidebar') : t('collapseSidebar')}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-leaf-500/25 hover:text-mint-100 text-mint-100 flex items-center justify-center cursor-pointer transition-all duration-200 hover:-translate-y-[1px] shrink-0"
              >
                {isCollapsedMode ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Navigation Items */}
      <nav
        aria-label={ariaLabel}
        className={`flex-1 py-3 space-y-1.5 transition-all duration-300 ${
          isCollapsedMode
            ? 'px-2 overflow-visible'
            : 'px-3 overflow-y-auto no-scrollbar'
        }`}
      >
        {items.map((entry) => {
          if (entry.type === 'group') {
            const hasActiveChild = entry.children.some((c) => c.id === activeId);
            const isOpen = Boolean(openGroups[entry.id]);
            const isFlyoutOpen = flyoutGroupId === entry.id;
            const GroupIcon = entry.Icon;

            if (isCollapsedMode) {
              return (
                <div
                  key={entry.id}
                  className="relative group/nav"
                  onMouseEnter={() => setFlyoutGroupId(entry.id)}
                  onMouseLeave={() =>
                    setFlyoutGroupId((prev) => (prev === entry.id ? null : prev))
                  }
                >
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isFlyoutOpen}
                    aria-label={entry.label}
                    onClick={() =>
                      setFlyoutGroupId((prev) => (prev === entry.id ? null : entry.id))
                    }
                    className={`relative w-full h-11 rounded-xl flex items-center justify-center cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harvest-400 ${
                      hasActiveChild
                        ? 'bg-mint-100 text-forest-950 shadow-[0_3px_10px_rgba(15,52,34,0.28)]'
                        : 'text-white/85 hover:bg-forest-800 hover:text-white hover:-translate-y-[1px] hover:shadow-[0_4px_12px_rgba(15,52,34,0.28)]'
                    }`}
                  >
                    {hasActiveChild && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-harvest-500"
                      />
                    )}
                    <GroupIcon
                      className={`w-5 h-5 shrink-0 ${
                        hasActiveChild ? 'text-forest-900' : 'text-leaf-400'
                      }`}
                    />
                    {renderBadge(entry.badge, entry.badgeAlert, hasActiveChild, true)}
                  </button>

                  {/* Floating Submenu Flyout when collapsed */}
                  {isFlyoutOpen && (
                    <div
                      role="menu"
                      aria-label={entry.label}
                      className="absolute left-full top-0 ml-2.5 w-60 rounded-2xl bg-forest-950 border border-leaf-500/30 shadow-2xl p-2 z-[65] space-y-1"
                    >
                      <p className="px-3 py-1.5 text-[11px] font-bold text-harvest-400 border-b border-white/10">
                        {entry.label}
                      </p>
                      {entry.children.map((child) => {
                        const ChildIcon = child.Icon;
                        const isChildActive = activeId === child.id;
                        return (
                          <button
                            key={child.id}
                            role="menuitem"
                            type="button"
                            aria-current={isChildActive ? 'page' : undefined}
                            onClick={() => handleItemClick(child, isMobileDrawer)}
                            className={`w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-all duration-150 ${
                              isChildActive
                                ? 'bg-mint-100 text-forest-950 shadow-sm'
                                : 'text-white/85 hover:bg-forest-800 hover:text-white'
                            }`}
                          >
                            <ChildIcon
                              className={`w-4 h-4 shrink-0 ${
                                isChildActive ? 'text-forest-900' : 'text-leaf-400'
                              }`}
                            />
                            <span className="truncate">{child.label}</span>
                            {renderBadge(child.badge, child.badgeAlert, isChildActive)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={entry.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(entry.id)}
                  className={`relative w-full h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-semibold cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harvest-400 ${
                    hasActiveChild && !isOpen
                      ? 'bg-forest-800 text-white shadow-sm'
                      : hasActiveChild
                        ? 'text-mint-100 hover:bg-forest-800/80'
                        : 'text-white/85 hover:bg-forest-800 hover:text-white hover:-translate-y-[1px]'
                  }`}
                >
                  {hasActiveChild && !isOpen && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-harvest-400"
                    />
                  )}
                  <GroupIcon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      hasActiveChild ? 'text-harvest-400' : 'text-leaf-400'
                    }`}
                  />
                  <span className="truncate flex-1 text-left">{entry.label}</span>
                  {renderBadge(entry.badge, entry.badgeAlert, false)}
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-mint-100/70 transition-transform duration-300 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Smooth 300ms Expandable Submenu */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pl-3.5 ml-[21px] border-l border-white/15 space-y-1 py-1">
                      {entry.children.map((child) => {
                        const ChildIcon = child.Icon;
                        const isChildActive = activeId === child.id;
                        return (
                          <button
                            key={child.id}
                            type="button"
                            aria-current={isChildActive ? 'page' : undefined}
                            onClick={() => handleItemClick(child, isMobileDrawer)}
                            className={`relative w-full h-10 px-3 rounded-xl flex items-center gap-2.5 text-[13px] cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harvest-400 ${
                              isChildActive
                                ? 'bg-mint-100 text-forest-950 font-bold shadow-[0_3px_10px_rgba(15,52,34,0.24)]'
                                : 'text-white/80 font-medium hover:bg-forest-800 hover:text-white hover:translate-x-[2px]'
                            }`}
                          >
                            {isChildActive && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-harvest-500"
                              />
                            )}
                            <ChildIcon
                              className={`w-4 h-4 shrink-0 ${
                                isChildActive ? 'text-forest-900' : 'text-leaf-400'
                              }`}
                            />
                            <span className="truncate flex-1 text-left">{child.label}</span>
                            {renderBadge(child.badge, child.badgeAlert, isChildActive)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          // Standard leaf navigation item
          const Icon = entry.Icon;
          const isActive = activeId === entry.id;

          return (
            <div key={entry.id} className="relative group/nav">
              <button
                type="button"
                aria-label={isCollapsedMode ? entry.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleItemClick(entry, isMobileDrawer)}
                className={`relative w-full h-11 rounded-xl flex items-center cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harvest-400 ${
                  isCollapsedMode ? 'justify-center px-0' : 'px-3 gap-3'
                } ${
                  isActive
                    ? 'bg-mint-100 text-forest-950 font-bold shadow-[0_3px_12px_rgba(15,52,34,0.28)]'
                    : 'text-white/85 font-medium hover:bg-forest-800 hover:text-white hover:-translate-y-[1px] hover:shadow-[0_4px_12px_rgba(15,52,34,0.28)]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-harvest-500"
                  />
                )}
                <Icon
                  className={`w-[19px] h-[19px] shrink-0 transition-transform duration-200 group-hover/nav:scale-105 ${
                    isActive ? 'text-forest-900' : 'text-leaf-400'
                  }`}
                />
                {!isCollapsedMode && (
                  <>
                    <span className="truncate flex-1 text-left text-sm leading-none">
                      {entry.label}
                    </span>
                    {renderBadge(entry.badge, entry.badgeAlert, isActive)}
                  </>
                )}
                {isCollapsedMode &&
                  renderBadge(entry.badge, entry.badgeAlert, isActive, true)}
              </button>
              {isCollapsedMode && renderTooltip(entry.label, entry.badge, entry.badgeAlert)}
            </div>
          );
        })}
      </nav>

      {/* Footer Slot */}
      {footerSlot && (
        <div
          className={`border-t border-white/12 transition-all duration-300 ${
            isCollapsedMode ? 'p-2' : 'p-3'
          }`}
        >
          {footerSlot(isCollapsedMode, isMobileDrawer)}
        </div>
      )}
    </div>
  );

  const railWidthClass =
    variant === 'portal'
      ? collapsed
        ? 'w-[72px]'
        : 'w-[264px]'
      : collapsed
        ? 'w-[72px]'
        : 'w-[260px]';

  return (
    <>
      {/* Desktop & Tablet Collapsible Sidebar Rail (hidden on mobile <768px) */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${railWidthClass} ${
          variant === 'portal'
            ? 'sticky top-0 h-screen z-30 shadow-lg shadow-[#174D32]/15'
            : 'sticky top-20 z-20 self-start'
        }`}
      >
        {renderNavBody(collapsed, false)}
      </aside>

      {/* Mobile Slide-Out Navigation Drawer (<768px) */}
      <div
        className={`md:hidden fixed inset-0 z-50 transition-opacity duration-300 ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-forest-950/55 backdrop-blur-[2px]"
          onClick={closeMobile}
          aria-hidden="true"
        />
        {/* Slide-Out Panel */}
        <aside
          className={`fixed inset-y-0 left-0 w-[280px] max-w-[85vw] h-full shadow-2xl z-10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderNavBody(false, true)}
        </aside>
      </div>
    </>
  );
}
