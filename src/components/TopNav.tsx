import React from 'react';
import {
  ChevronDown,
  Code2,
  Film,
  LayoutGrid,
  Monitor,
  Moon,
  Pencil,
  Sun,
} from 'lucide-react';
import { DisplayConfig, Language } from '../types/studio';
import { getTranslations } from '../i18n/translations';

export type WorkspaceTab = 'editor' | 'media' | 'export';

interface TopNavProps {
  lang: Language;
  setLang: (l: Language) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  projectName: string;
  setProjectName: (name: string) => void;
  display: DisplayConfig;
  onOpenDisplayModal: () => void;
  onOpenTemplates: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  lang,
  setLang,
  theme,
  setTheme,
  activeTab,
  setActiveTab,
  projectName,
  setProjectName,
  display,
  onOpenDisplayModal,
  onOpenTemplates,
}) => {
  const t = getTranslations(lang);

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'editor', label: t.navEditor, icon: <Pencil className="w-4 h-4 shrink-0" /> },
    { id: 'media', label: t.navMedia, icon: <Film className="w-4 h-4 shrink-0" /> },
    { id: 'export', label: t.navExport, icon: <Code2 className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <header className="h-14 shrink-0 bg-white dark:bg-[#1f2228] border-b border-gray-200 dark:border-[#2f343e] px-3 sm:px-4 flex items-center justify-between gap-3 z-20">
      {/* Left: Simple Brand & Project Name */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <svg viewBox="0 0 16 16" className="w-4 h-4 fill-current" aria-hidden="true">
              <rect x="2" y="2" width="4" height="4" rx="0.8" />
              <rect x="10" y="2" width="4" height="4" rx="0.8" opacity="0.65" />
              <rect x="2" y="10" width="4" height="4" rx="0.8" opacity="0.65" />
              <rect x="7" y="6" width="7" height="8" rx="1" />
            </svg>
          </div>
          <span className="text-[15px] font-bold tracking-tight text-gray-900 dark:text-white hidden sm:inline">
            DispForge
          </span>
        </div>

        <span className="text-gray-300 dark:text-gray-600 hidden md:inline">/</span>

        <input
          type="text"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label={t.projectName}
          className="hidden md:block bg-transparent hover:bg-gray-100 dark:hover:bg-[#2a2e37] focus:bg-white dark:focus:bg-[#17191e] border border-transparent focus:border-blue-500 rounded-md px-2 py-1 text-sm font-medium text-gray-800 dark:text-gray-100 outline-none w-36 lg:w-44 truncate transition-colors"
        />
      </div>

      {/* Center: Clear 3-Step Navigation */}
      <nav className="flex items-center bg-gray-100 dark:bg-[#16181d] p-1 rounded-xl border border-gray-200/80 dark:border-[#2c303a] shrink-0">
        {tabs.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-[#2a2f3a] text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Display Picker, Templates, Theme, Language */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenDisplayModal}
          className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-200 dark:border-[#363c48] text-xs font-medium text-gray-800 dark:text-gray-100 whitespace-nowrap transition-colors cursor-pointer"
          title={t.changeDisplay}
        >
          <Monitor className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="hidden xl:inline max-w-[130px] truncate">{display.controller}</span>
          <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
            {display.width}×{display.height}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
        </button>

        <button
          onClick={onOpenTemplates}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-200 dark:border-[#363c48] text-xs font-medium text-gray-700 dark:text-gray-200 whitespace-nowrap transition-colors cursor-pointer"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400 shrink-0" />
          <span className="hidden lg:inline">{t.templates}</span>
        </button>

        <button
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          title={theme === 'light' ? t.themeDark : t.themeLight}
          className="p-2 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2a2e37] transition-colors cursor-pointer"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        <button
          onClick={() => setLang(lang === 'uk' ? 'en' : 'uk')}
          className="px-2 py-1.5 rounded-lg border border-gray-200 dark:border-[#343945] text-[11px] font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2a2e37] cursor-pointer"
          title="Switch language"
        >
          {lang === 'uk' ? 'UA' : 'EN'}
        </button>
      </div>
    </header>
  );
};
