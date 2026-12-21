import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button } from './ui';

export function PWAInstallButton() {
  const { canInstall, isInstalled, isIOS, hasNativePrompt, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--success)]">
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Installed on device</span>
      </span>
    );
  }

  if (!canInstall) return null;

  const handleClick = () => {
    if (hasNativePrompt) {
      void promptInstall();
    } else if (isIOS) {
      setShowIosGuide((prev) => !prev);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        size="sm"
        iconLeft={<Download className="w-3.5 h-3.5" />}
        onClick={handleClick}
      >
        Install NOVA App
      </Button>

      <AnimatePresence>
        {showIosGuide && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-xs p-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)] shadow-lg"
          >
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <strong className="text-[var(--text-primary)] font-semibold">
                Install on iPhone / iPad
              </strong>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Dismiss iOS install instructions"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="leading-relaxed">
              Tap the Safari <Share className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent)]" aria-hidden="true" /> Share icon below, then choose{' '}
              <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
