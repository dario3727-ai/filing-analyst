/**
 * The loading animation: a three-dimensional book that rolls to the right
 * and back (decisions 2026-12-27). Six flat faces placed in space with CSS;
 * the motion is lib/web/book-roll.ts. Still for people who ask their device
 * for less motion.
 */
import { BOOK, ROLL_DISTANCE, rollKeyframes } from "@/lib/web/book-roll";

const { width: W, height: H, depth: D } = BOOK;
const KEYFRAMES = `${rollKeyframes("book-roll")}
.rolling-book{animation:book-roll 4.4s linear infinite alternate}
@media (prefers-reduced-motion:reduce){.rolling-book{animation:none}}`;

/** A face of the book: its size, and where it sits around the center. */
function Face({ w, h, place, className, children }: { w: number; h: number; place: string; className: string; children?: React.ReactNode }) {
  return (
    <span
      className={`absolute flex [backface-visibility:hidden] ${className}`}
      style={{ width: w, height: h, left: (W - w) / 2, top: (H - h) / 2, transform: place }}
    >
      {children}
    </span>
  );
}

/** Paper edges: thin grey lines, like stacked pages. */
const PAGES_ACROSS = "border border-gray-400 bg-[repeating-linear-gradient(0deg,#fff_0_2px,#d1d5db_2px_3px)]";
const PAGES_DOWN = "border border-gray-400 bg-[repeating-linear-gradient(90deg,#fff_0_2px,#d1d5db_2px_3px)]";

export function RollingBook() {
  return (
    <div aria-hidden className="w-full max-w-[380px] overflow-hidden pt-8 pb-7 [perspective:900px]">
      <style>{KEYFRAMES}</style>
      <div
        className="relative mx-auto [transform-style:preserve-3d] [transform:rotateX(-12deg)_rotateY(-20deg)]"
        style={{ width: ROLL_DISTANCE + W, height: H }}
      >
        {/* The ground it rolls on. */}
        <span
          className="absolute rounded-full bg-[radial-gradient(closest-side,#e5e7eb,#ffffff)]"
          style={{ width: ROLL_DISTANCE + W + 60, height: 110, left: -30, top: H - 55, transform: "rotateX(90deg)" }}
        />
        <div className="rolling-book relative [transform-style:preserve-3d]" style={{ width: W, height: H }}>
          <Face w={W} h={H} place={`translateZ(${D / 2}px)`} className="flex-col items-center gap-1 rounded-r-sm bg-neutral-900 pt-4 text-white">
            <span className="text-[13px] leading-none font-semibold tracking-tight">10-K</span>
            <span className="h-px w-7 bg-white/60" />
            <span className="h-px w-5 bg-white/40" />
          </Face>
          <Face w={W} h={H} place={`rotateY(180deg) translateZ(${D / 2}px)`} className="rounded-l-sm bg-neutral-900" />
          <Face w={D} h={H} place={`rotateY(-90deg) translateZ(${W / 2}px)`} className="bg-neutral-700" />
          <Face w={D} h={H} place={`rotateY(90deg) translateZ(${W / 2}px)`} className={PAGES_DOWN} />
          <Face w={W} h={D} place={`rotateX(90deg) translateZ(${H / 2}px)`} className={PAGES_ACROSS} />
          <Face w={W} h={D} place={`rotateX(-90deg) translateZ(${H / 2}px)`} className={PAGES_ACROSS} />
        </div>
      </div>
    </div>
  );
}
