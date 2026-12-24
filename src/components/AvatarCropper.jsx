import { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { AVATAR_MAX_PX } from '../lib/avatarUpload';
import { clampView, limits, shownSize, sliderToZoom, wholeZoom, zoomAt, zoomToSlider } from '../lib/avatarCrop';
import { cropToJpegFile, imageEdgeColor } from '../lib/imageFile';
import { rubberBand } from '../lib/sheetDrag';
import { BottomSheet } from './BottomSheet';
import '../styles/vindue.css';
import '../styles/avatar-cropper.css';

const FILLED = { zoom: 1, x: 0, y: 0 };
const UNREADABLE = 'Billedet kunne ikke læses. Prøv med et andet.';
/** Et tryk på en piletast flytter billedet så meget af rammen. */
const KEY_STEP = 0.04;
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Trækker man længere, end billedet rækker, giver det efter og går på plads igen, når man slipper. */
function stretched(image, view) {
  const max = limits(image, view.zoom);
  const give = (at, edge) => {
    const over = Math.abs(at) - edge;
    return over > 0 ? Math.sign(at) * (edge + rubberBand(over, 0.3)) : at;
  };
  return { ...view, x: give(view.x, max.x), y: give(view.y, max.y) };
}

/**
 * "Tilpas billedet" (ejeren 24. dec. 2026: appen skar selv noget af). Den runde ramme viser præcis,
 * hvordan billedet bliver. Man flytter det med en finger og zoomer med to, med skyderen eller med
 * musens hjul. "Vis hele billedet" gør det så lille, at intet er skåret af.
 *
 * @param {{ file: File, onDone: (file: File) => void, onClose: () => void }} props
 *   onDone: får det færdige udsnit som en lille, firkantet JPEG.
 */
export function AvatarCropper({ file, onDone, onClose }) {
  const [src, setSrc] = useState('');
  /** @type {[null | { width: number, height: number, background: string }, Function]} */
  const [image, setImage] = useState(null);
  const [view, setView] = useState(FILLED);
  /** Glider på plads, når man slipper eller trykker på en knap. Under fingeren følger det straks med. */
  const [glides, setGlides] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const imgRef = useRef(null);
  const ringRef = useRef(null);
  // Et hurtigt slip kan komme, før skærmen er tegnet om. Så er det her, den nyeste visning står.
  const latest = useRef(FILLED);
  /** Fingrene på billedet, og hvor det var, da den seneste finger blev sat eller løftet. */
  const fingers = useRef(new Map());
  const grab = useRef(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const show = (next, glide = false) => {
    latest.current = next;
    setGlides(glide);
    setView(next);
  };

  const onLoad = (e) => {
    const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
    if (!width || !height) {
      setError(UNREADABLE);
      return;
    }
    setImage({ width, height, background: imageEdgeColor(e.currentTarget) });
    show(FILLED);
  };

  /** Skærmens punkter regnet om til rammens: 0,0 er midten, og 1 er hele bredden. */
  const inRing = (x, y) => {
    const ring = ringRef.current.getBoundingClientRect();
    return { x: (x - ring.left) / ring.width - 0.5, y: (y - ring.top) / ring.height - 0.5 };
  };
  const pinch = () => {
    const all = [...fingers.current.values()];
    const middle = { x: all.reduce((s, p) => s + p.x, 0) / all.length, y: all.reduce((s, p) => s + p.y, 0) / all.length };
    const spread = all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0;
    return { middle, spread };
  };
  const regrip = (from) => {
    grab.current = fingers.current.size ? { ...pinch(), view: from } : null;
  };

  const onPointerDown = (e) => {
    if (!image || saving || fingers.current.size >= 2 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, inRing(e.clientX, e.clientY));
    show(latest.current);
    regrip(latest.current);
  };
  const onPointerMove = (e) => {
    if (!fingers.current.has(e.pointerId) || !grab.current) return;
    fingers.current.set(e.pointerId, inRing(e.clientX, e.clientY));
    const now = pinch();
    const { middle, spread, view: from } = grab.current;
    const zoomed = spread && now.spread ? zoomAt(image, from, from.zoom * (now.spread / spread), middle) : from;
    show(stretched(image, {
      ...zoomed,
      x: zoomed.x + now.middle.x - middle.x,
      y: zoomed.y + now.middle.y - middle.y,
    }));
  };
  const onPointerUp = (e) => {
    if (!fingers.current.delete(e.pointerId)) return;
    if (fingers.current.size === 0) show(clampView(image, latest.current), true);
    regrip(latest.current);
  };

  const zoomTo = (zoom, at) => show(clampView(image, zoomAt(image, latest.current, zoom, at)));

  // React lytter "passivt" efter musens hjul, så siden bag ville rulle med. Derfor lytter vi selv.
  const stageRef = useRef(null);
  const onWheel = useRef(null);
  useEffect(() => {
    onWheel.current = (e) => {
      if (!image || saving) return;
      e.preventDefault();
      zoomTo(latest.current.zoom * Math.exp(-e.deltaY / 400), inRing(e.clientX, e.clientY));
    };
  });
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const listen = (e) => onWheel.current?.(e);
    stage.addEventListener('wheel', listen, { passive: false });
    return () => stage.removeEventListener('wheel', listen);
  }, []);

  const onKeyDown = (e) => {
    const step = KEYS[e.key];
    if (!step || !image) return;
    e.preventDefault();
    const { zoom, x, y } = latest.current;
    show(clampView(image, { zoom, x: x + step[0] * KEY_STEP, y: y + step[1] * KEY_STEP }));
  };

  const use = async () => {
    setSaving(true);
    setError('');
    const cropped = await cropToJpegFile(imgRef.current, clampView(image, latest.current), {
      px: AVATAR_MAX_PX, quality: 0.9, name: 'avatar.jpg', background: image.background,
    }).catch(() => null);
    if (cropped) {
      onDone(cropped);
      return;
    }
    setSaving(false);
    setError(UNREADABLE);
  };

  const base = image ? shownSize(image, 1) : { w: 1, h: 1 };
  const showsAll = image ? view.zoom <= wholeZoom(image) * 1.02 : false;
  const ready = Boolean(image) && !saving;

  return (
    <BottomSheet open title="Tilpas billedet" onClose={saving ? undefined : onClose}>
      <div className="pm-udsnit">
        <div
          ref={stageRef}
          className="pm-udsnit-flade"
          data-no-sheet-drag
          role="group"
          aria-label="Flyt billedet i den runde ramme. Du kan også bruge piletasterne."
          tabIndex={0}
          style={image ? { background: image.background } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {src ? (
            <img
              ref={imgRef}
              src={src}
              alt=""
              draggable={false}
              className={glides ? 'glider' : undefined}
              onLoad={onLoad}
              onError={() => setError(UNREADABLE)}
              style={{
                width: `calc(var(--ramme) * ${base.w})`,
                height: `calc(var(--ramme) * ${base.h})`,
                transform: `translate(-50%, -50%) translate(calc(var(--ramme) * ${view.x}), calc(var(--ramme) * ${view.y})) scale(${view.zoom})`,
                visibility: image ? undefined : 'hidden',
              }}
            />
          ) : null}
          <span ref={ringRef} className="pm-udsnit-ramme" aria-hidden="true" />
        </div>

        <div className="pm-udsnit-bund">
          <div className="pm-udsnit-zoom">
            <ZoomOut size={20} aria-hidden />
            <input
              type="range"
              min="0"
              max="100"
              aria-label="Zoom"
              value={image ? zoomToSlider(image, view.zoom) : 0}
              disabled={!ready}
              onChange={(e) => zoomTo(sliderToZoom(image, e.target.value))}
            />
            <ZoomIn size={20} aria-hidden />
          </div>
          {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
          <div className="pm-udsnit-knapper">
            <button type="button" className="pm-knap pm-knap--kant" disabled={!ready} onClick={() => show(showsAll ? FILLED : { ...FILLED, zoom: wholeZoom(image) }, true)}>
              {showsAll ? 'Fyld cirklen' : 'Vis hele billedet'}
            </button>
            <button type="button" className="pm-knap" disabled={!ready} onClick={use}>{saving ? 'Gemmer…' : 'Brug billedet'}</button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
