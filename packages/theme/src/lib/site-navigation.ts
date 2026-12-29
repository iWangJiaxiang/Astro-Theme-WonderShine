import { localizeConfig, localizeData, localizeUrl, sitePageUrl, t } from './locale';
import { navigationMenus } from './navigation';
import type { Site } from './types';

export function siteNavigation(site: Site, lang: string) {
  const config = localizeConfig(site, lang);
  const data = localizeData(site, lang);
  const defaults = config.extra.activity?.enable ? ['threads', 'timeline'].flatMap(key => {
    const href = sitePageUrl(site, lang, key);
    return href ? [{ name: t(key, lang, site, 'activity'), href }] : [];
  }) : [];
  return navigationMenus(data.menu?.nav_menu || [], defaults, site.languages, href => localizeUrl(href, lang, site));
}
