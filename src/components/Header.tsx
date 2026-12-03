import { Download } from 'lucide-react';
import { StepId } from '../types/studio';

interface HeaderProps {
  activeStep: StepId;
  onSelectStep: (step: StepId) => void;
  onExportZip: () => void;
  isExporting: boolean;
  shotCount: number;
}

const STEPS: Array<{ id: StepId; index: string; label: string; mobileLabel: string }> = [
  { id: 'analyze', index: '01', label: 'Analyze', mobileLabel: 'Analyze' },
  { id: 'camera', index: '02', label: 'Camera Lab', mobileLabel: 'Camera' },
  { id: 'pack', index: '03', label: 'Export Pack', mobileLabel: 'Export' },
  { id: 'story', index: '04', label: 'Story Factory', mobileLabel: 'Story' },
];

export function Header({
  activeStep,
  onSelectStep,
  onExportZip,
  isExporting,
  shotCount,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#0e1320]/95">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-6 sm:px-6 sm:py-3">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectStep('analyze')}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-left sm:gap-2.5"
          aria-label="AvEsLuTion REA Studio home"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="26"
            height="26"
            viewBox="0 0 28 28"
            fill="none"
            className="shrink-0 rounded-md sm:h-7 sm:w-7"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="7" fill="#0f172a" />
            <path
              d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z"
              fill="#ffffff"
            />
            <path
              d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z"
              fill="#60a5fa"
            />
          </svg>
          <span className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-[15px] dark:text-slate-100">
            <span className="hidden md:inline">AvEsLuTion </span>
            <span className="font-bold text-blue-600 dark:text-blue-400">REA Studio</span>
          </span>
        </button>

        {/* Zone 2: Clean single-line workspace step links */}
        <nav aria-label="Studio workflow steps" className="flex items-center gap-1.5 sm:gap-5">
          {STEPS.map((s) => {
            const active = activeStep === s.id;
            const mobileLabel = s.mobileLabel;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectStep(s.id)}
                aria-current={active ? 'step' : undefined}
                className={`relative shrink-0 whitespace-nowrap px-1.5 py-1.5 text-xs font-semibold transition-colors sm:px-1 sm:py-2 sm:text-sm ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span className="mr-1.5 hidden font-mono text-[11px] opacity-70 sm:inline">
                  {s.index}.
                </span>
                <span className="sm:hidden">{mobileLabel}</span>
                <span className="hidden sm:inline">{s.label}</span>
                {active && (
                  <span
                    className="absolute inset-x-0 -bottom-[11px] h-[2px] bg-blue-600 sm:-bottom-[13px] dark:bg-blue-400"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onExportZip}
            disabled={isExporting || shotCount === 0}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 sm:px-4 sm:py-2 sm:text-sm dark:bg-blue-500 dark:hover:bg-blue-400 dark:text-slate-950"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sm:hidden">{isExporting ? '...' : 'ZIP'}</span>
            <span className="hidden sm:inline">{isExporting ? 'Packing...' : 'Export Pack'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
