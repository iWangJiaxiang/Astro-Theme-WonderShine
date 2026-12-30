import { localizeConfig, localizeData, localizeUrl, sitePageUrl, t } from './locale';
import { navigationMenus, type NavigationMenu } from './navigation';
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

export function phoneNavigation(site: Site, lang: string, primary: NavigationMenu[]) {
  const nav = localizeConfig(site, lang).extra.nav;
  const menus = nav.phone_menu === false ? [] : primary;
  const leftGroups: NavigationMenu[] = nav.phone_left_menu !== false
    ? localizeData(site, lang).menu?.nav_left_menu ?? []
    : [];

  // Both desktop menus can contain the same shortcuts. Keep distinct destinations
  // (including target and rel) and prefer the main menu's grouping on mobile.
  const drawerMenus = [...menus];
  function sameDestination(first: NavigationMenu, second: NavigationMenu) {
    return first.name === second.name && first.target === second.target && first.rel === second.rel &&
      localizeUrl(first.href || '', lang, site) === localizeUrl(second.href || '', lang, site);
  }
  for (const group of leftGroups) {
    if (!group.href && !group.menus?.length) continue;
    const index = drawerMenus.findIndex(menu => sameDestination(menu, group));
    if (index === -1) {
      drawerMenus.push(group);
      continue;
    }

    const mainGroup = drawerMenus[index];
    const links = [...(mainGroup.menus ?? [])];
    for (const shortcut of group.menus ?? []) {
      if (!links.some(link => sameDestination(link, shortcut))) links.push(shortcut);
    }
    drawerMenus[index] = { ...mainGroup, menus: links };
  }
  return drawerMenus;
}
