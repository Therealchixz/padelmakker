import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { theme } from '../lib/platformTheme';
import '../styles/vindue.css';

const OVERLAY_Z_INDEX = 10040;
const TARGET_PADDING = 8;
const TOOLTIP_WIDTH = 330;
const MOBILE_BOTTOM_NAV_RESERVE = 72;
const TOOLTIP_RESERVE = 226;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function tourBottomReserve() {
  if (window.innerWidth > 768) return 24;
  return MOBILE_BOTTOM_NAV_RESERVE + 12;
}

function mergeHighlightRects(rects) {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.left + r.width));
  const bottom = Math.max(...rects.map((r) => r.top + r.height));
  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}
function clampHighlightRect(rect, step) {
  if (!step?.clampHighlight) return rect;
  const top = Math.max(0, rect.top);
  const reserve = tourBottomReserve() + TOOLTIP_RESERVE;
  const maxHeight = window.innerHeight - top - reserve;
  const height = Math.min(rect.height, Math.max(160, maxHeight));
  return { ...rect, top, height };
}

function tourTargetSelectors(step) {
  if (Array.isArray(step?.selectors) && step.selectors.length) return step.selectors;
  if (step?.selector) return [step.selector];
  return [];
}

export function GuidedTourOverlay({
  open,
  steps = [],
  stepIndex = 0,
  onBack,
  onNext,
  onSkip,
  onFinish,
  zIndex = OVERLAY_Z_INDEX,
}) {
  const step = steps[stepIndex] || null;
  const [targetRect, setTargetRect] = useState(null);

  useEffect(() => {
    const selectors = tourTargetSelectors(step);
    if (!open || !selectors.length) {
      setTargetRect(null);
      return undefined;
    }

    let rafId = null;
    const updateRect = () => {
      const elements = selectors
        .map((selector) => document.querySelector(selector))
        .filter(Boolean);
      if (!elements.length) {
        setTargetRect(null);
        return;
      }
      const rects = elements.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          left: Math.max(0, rect.left),
          top: Math.max(0, rect.top),
          width: Math.max(0, rect.width),
          height: Math.max(0, rect.height),
        };
      });
      const merged = mergeHighlightRects(rects);
      if (!merged) {
        setTargetRect(null);
        return;
      }
      if (step.waitForMount && merged.height < 48) {
        setTargetRect(null);
        return;
      }
      setTargetRect(clampHighlightRect(merged, step));
    };

    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateRect);
    };

    schedule();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const intervalId = window.setInterval(schedule, 400);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearInterval(intervalId);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [open, step, stepIndex]);

  const tooltipPos = useMemo(() => {
    if (!targetRect) {
      const centerLeft = Math.max(12, (window.innerWidth - TOOLTIP_WIDTH) / 2);
      const centerTop = Math.max(24, (window.innerHeight - 220) / 2);
      return { left: centerLeft, top: centerTop };
    }

    const left = clamp(
      targetRect.left + targetRect.width / 2 - TOOLTIP_WIDTH / 2,
      12,
      Math.max(12, window.innerWidth - TOOLTIP_WIDTH - 12)
    );

    const placeBelow = step.tooltipPlacement === 'below'
      ? true
      : step.tooltipPlacement === 'above'
        ? false
        : targetRect.top < window.innerHeight * 0.55;
    const top = placeBelow
      ? Math.min(window.innerHeight - 226, targetRect.top + targetRect.height + 14)
      : Math.max(14, targetRect.top - 222);

    return { left, top };
  }, [targetRect, step?.tooltipPlacement]);

  if (!open || !step) return null;

  const isLast = stepIndex >= steps.length - 1;
  const passThroughTarget = Boolean(step.interactive && targetRect);

  return createPortal(
    <div
      aria-live="polite"
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex,
        pointerEvents: passThroughTarget ? 'none' : 'auto',
      }}
    >
      {!targetRect && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.58)',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
          }}
        />
      )}

      {targetRect && (
        <div
          aria-hidden
          style={{
            position: 'fixed',
            left: targetRect.left - TARGET_PADDING,
            top: targetRect.top - TARGET_PADDING,
            width: targetRect.width + TARGET_PADDING * 2,
            height: targetRect.height + TARGET_PADDING * 2,
            borderRadius: 'var(--pm-radius-sm)',
            boxShadow: '0 0 0 2px rgba(255,255,255,0.96), 0 0 0 9999px rgba(15, 23, 42, 0.58)',
            pointerEvents: 'none',
          }}
        />
      )}

      <div
        style={{
          position: 'fixed',
          left: tooltipPos.left,
          top: tooltipPos.top,
          width: `min(${TOOLTIP_WIDTH}px, calc(100vw - 24px))`,
          pointerEvents: 'auto',
          background: theme.surface,
          borderRadius: 'var(--pm-radius-lg)',
          boxShadow: '0 18px 40px rgba(2, 6, 23, 0.32)',
        }}
        className="pm-guide"
      >
        <div className="pm-guide-top">
          <h2>{step.title}</h2>
          <span>{stepIndex + 1} af {steps.length}</span>
        </div>
        <p>{step.description}</p>
        <div className="pm-guide-actions">
          <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={onSkip}>Spring over</button>
          {stepIndex > 0 ? (
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={onBack}>Tilbage</button>
          ) : null}
          <button type="button" className="pm-knap pm-knap--lille" onClick={isLast ? onFinish : onNext}>{isLast ? 'Færdig' : 'Næste'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
