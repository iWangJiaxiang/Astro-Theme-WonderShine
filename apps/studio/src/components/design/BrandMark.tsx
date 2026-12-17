export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg width="100%" height="100%" viewBox="0 0 100 100" fill="currentColor">
        <path d="M 13 29 Q 26 29 30 38 L 40 61 L 50 43 L 60 61 L 70 38 Q 74 29 87 29 L 70 79 Q 60 79 50 66 Q 40 79 30 79 Z" />
        <path className="brand-fold" d="M 30 79 L 50 43 L 70 79 Q 60 79 50 66 Q 40 79 30 79 Z" />
        <path d="M 50 13 C 53 21 54 22 63 25 C 54 28 53 29 50 37 C 47 29 46 28 37 25 C 46 22 47 21 50 13 Z" />
      </svg>
    </span>
  );
}
