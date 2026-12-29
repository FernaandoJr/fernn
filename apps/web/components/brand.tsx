export const brandIcon = "/fernn.webp";

export function BrandIcon({ className = "size-8" }: { className?: string }) {
  return <img src={brandIcon} width={370} height={370} alt="" className={className} />;
}
