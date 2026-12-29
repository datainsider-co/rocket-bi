import { Link, useLocation } from 'react-router';
import { toLoginHref } from '@/features/auth/redirect.utils';
import { CompanyBrand } from './CompanyBrand';
import { DEFAULT_BRAND_NAME, HEADER_BAR_CLASS } from './header.utils';

/** The organization is only known to its users. */
const BRAND = { name: DEFAULT_BRAND_NAME, logoUrl: '' };

/** The header of a share link opened without a login: the brand, and Sign in, which comes back to the same link. */
export function VisitorHeader() {
  const { pathname, search } = useLocation();
  return (
    <header className={HEADER_BAR_CLASS}>
      <CompanyBrand brand={BRAND} linked={false} />
      <Link
        to={toLoginHref(`${pathname}${search}`)}
        // The login page replaces itself with the link, so Back leaves the link instead of showing it again.
        replace
        className="shrink-0 rounded-lg px-3 py-2 text-sm tracking-[0.2px] text-white no-underline transition-colors hover:bg-header-active hover:text-header-active-text"
      >
        Sign in
      </Link>
    </header>
  );
}
