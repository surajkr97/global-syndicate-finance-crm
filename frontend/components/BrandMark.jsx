import brand from '../lib/brand.cjs';

export default function BrandMark({ className = '' }) {
    if (brand.logoSrc) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={brand.logoSrc} alt="" className={`h-7 w-7 shrink-0 rounded object-contain ${className}`} />;
    }
    return <span className={`brand-mark shrink-0 ${className}`} aria-hidden="true">{brand.monogram}</span>;
}
