import React, { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { ANIMATION_TEMPLATES, AnimationTemplate } from '../data/templates';
import { DisplayConfig, FrameData, Language } from '../types/studio';
import { buildMappedDisplayCanvas } from '../engine/hardwareRenderer';
import { getTranslations } from '../i18n/translations';

interface TemplatesModalProps {
  lang: Language;
  display: DisplayConfig;
  onClose: () => void;
  onSelectTemplate: (frames: FrameData[], fps: number, name: string) => void;
}

const TemplateCard: React.FC<{
  tpl: AnimationTemplate;
  lang: Language;
  display: DisplayConfig;
  onPick: () => void;
}> = ({ tpl, lang, display, onPick }) => {
  const t = getTranslations(lang);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewFrames = useMemo(() => tpl.generate(display), [tpl, display]);

  useEffect(() => {
    let idx = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas || previewFrames.length === 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const f = previewFrames[idx % previewFrames.length];
      const mapped = buildMappedDisplayCanvas(f.pixels, display);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = display.category === 'epaper' ? '#e0dfd6' : '#0b0e14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const scale = Math.min(canvas.width / display.width, canvas.height / display.height);
      const dw = Math.round(display.width * scale);
      const dh = Math.round(display.height * scale);
      const dx = Math.floor((canvas.width - dw) / 2);
      const dy = Math.floor((canvas.height - dh) / 2);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mapped, dx, dy, dw, dh);
      idx++;
    };
    draw();
    const timer = setInterval(draw, Math.max(70, Math.round(1000 / tpl.recommendedFps)));
    return () => clearInterval(timer);
  }, [previewFrames, display, tpl.recommendedFps]);

  return (
    <div className="rounded-xl bg-white dark:bg-[#252932] border border-gray-200 dark:border-[#343945] hover:border-blue-500 transition-all overflow-hidden flex flex-col shadow-sm">
      <div className="relative h-[126px] bg-[#0b0e14] flex items-center justify-center p-2">
        <canvas ref={canvasRef} width={220} height={110} className="max-w-full max-h-full rounded" />
        <span className="absolute bottom-2 left-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/70 text-gray-200">
          {previewFrames.length} {lang === 'uk' ? 'кадр.' : 'frames'} • {tpl.recommendedFps} FPS
        </span>
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-gray-900 dark:text-white">
            {lang === 'uk' ? tpl.nameUk : tpl.nameEn}
          </h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 leading-snug">
            {lang === 'uk' ? tpl.descUk : tpl.descEn}
          </p>
        </div>
        <button
          onClick={onPick}
          className="w-full py-2 rounded-lg bg-gray-100 dark:bg-[#313642] hover:bg-blue-600 hover:text-white text-xs font-semibold text-gray-800 dark:text-gray-100 transition-colors cursor-pointer"
        >
          {t.useTemplate}
        </button>
      </div>
    </div>
  );
};

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  lang,
  display,
  onClose,
  onSelectTemplate,
}) => {
  const t = getTranslations(lang);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl max-h-[88vh] bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#323742] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-[#2e323b] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-gray-900 dark:text-white">{t.templatesTitle}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t.templatesSub}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#2b303a] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-[#f4f5f7] dark:bg-[#181a1f] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {ANIMATION_TEMPLATES.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              tpl={tpl}
              lang={lang}
              display={display}
              onPick={() => {
                const generated = tpl.generate(display);
                onSelectTemplate(
                  generated,
                  tpl.recommendedFps,
                  lang === 'uk' ? tpl.nameUk : tpl.nameEn
                );
                onClose();
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
