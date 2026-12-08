import brand from '../lib/brand.cjs';

export default function BrandMark({ className = '' }) {
    if (brand.logoSrc) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={brand.logoSrc} alt="" width={32} height={32} className={`h-8 w-8 shrink-0 object-contain ${className}`} />;
    }
    return <span className={`brand-mark shrink-0 ${className}`} aria-hidden="true">{brand.monogram}</span>;
}
