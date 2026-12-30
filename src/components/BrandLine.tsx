import css from "./BrandLine.module.css";

const pieces = [0, 1, 2, 3].map((i) => <span key={i} className={css.piece} />);

/**
 * The brand line: a thin gradient of the brand colors across the top of every
 * page, with a soft glow that pulses under it. Pure CSS, all of it in
 * BrandLine.module.css.
 */
export function BrandLine() {
  return (
    <div className={css.line} aria-hidden="true">
      <span className={css.glow}>{pieces}</span>
      <span className={css.bar}>{pieces}</span>
    </div>
  );
}
