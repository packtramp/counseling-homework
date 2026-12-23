import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/** Finger / mouse signature box. ref: isEmpty(), toPng(). */
const SignaturePad = forwardRef(function SignaturePad({ caption }, ref) {
  const canvas = useRef(null);
  const drawing = useRef(null);
  const dirty = useRef(false);

  const clear = () => {
    const c = canvas.current;
    const ctx = c.getContext('2d');
    const { width, height } = c.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);   // sharp enough to print, small enough to store
    c.width = Math.round(width * scale); c.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    Object.assign(ctx, { lineWidth: 2.4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#111' });
    dirty.current = false;
  };
  useEffect(clear, []);
  useImperativeHandle(ref, () => ({ isEmpty: () => !dirty.current, toPng: () => canvas.current.toDataURL('image/png') }));

  const at = (e) => { const r = canvas.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const move = (e) => {
    if (!drawing.current) return;
    const p = at(e);
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath(); ctx.moveTo(drawing.current.x, drawing.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    drawing.current = p; dirty.current = true;
  };
  const stop = () => { drawing.current = null; };

  return (
    <div className="sigwrap">
      <canvas ref={canvas} className="sig" aria-label="Signature box"
        onPointerDown={(e) => { drawing.current = at(e); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />
      <div className="sigrow"><span className="sighint">{caption}</span><button type="button" className="link" onClick={clear}>Clear</button></div>
    </div>
  );
});
export default SignaturePad;
