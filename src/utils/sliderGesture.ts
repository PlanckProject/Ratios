const TAP_WINDOW_MS = 280;
const TAP_SLOP = 6;
const DOUBLE_TAP_SLOP = 24;

interface SliderGestureCallbacks {
  onTap: (x: number) => void;
  onReset: () => void;
  onDragStart: () => void;
  onDrag: (x: number) => void;
  onDragEnd: () => void;
}

let pendingTap: {
  x: number;
  y: number;
  onTap: (x: number) => void;
  timer: ReturnType<typeof setTimeout>;
} | null = null;

function takePendingTap() {
  const tap = pendingTap;
  if (tap) {
    clearTimeout(tap.timer);
    pendingTap = null;
  }
  return tap;
}

export function createSliderGesture({
  onTap, onReset, onDragStart, onDrag, onDragEnd,
}: SliderGestureCallbacks) {
  let startX = 0;
  let startY = 0;
  let startedAt = 0;
  let secondTap = false;
  let dragging = false;

  const move = (dx: number, dy: number) => {
    if (!dragging) {
      if (Math.hypot(dx, dy) <= TAP_SLOP) {
        return;
      }
      dragging = true;
      onDragStart();
    }
    onDrag(startX + dx);
  };

  const finishDrag = () => {
    if (dragging) {
      dragging = false;
      onDragEnd();
    }
  };

  return {
    start(x: number, y: number) {
      const first = takePendingTap();
      secondTap = first?.onTap === onTap && Math.hypot(first.x - x, first.y - y) <= DOUBLE_TAP_SLOP;
      if (first && !secondTap) {
        first.onTap(first.x);
      }
      startX = x;
      startY = y;
      startedAt = Date.now();
    },
    move,
    end(dx: number, dy: number) {
      move(dx, dy);
      if (dragging) {
        finishDrag();
        return;
      }
      const x = startX + dx;
      if (Date.now() - startedAt > TAP_WINDOW_MS) {
        onTap(x);
      } else if (secondTap) {
        onReset();
      } else {
        pendingTap = {
          x, y: startY + dy, onTap,
          timer: setTimeout(() => {
            pendingTap = null;
            onTap(x);
          }, TAP_WINDOW_MS),
        };
      }
    },
    cancel() {
      if (pendingTap?.onTap === onTap) {
        takePendingTap();
      }
      finishDrag();
    },
  };
}
