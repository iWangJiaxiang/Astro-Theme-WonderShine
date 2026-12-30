import { friendsFile } from '../../lib/friends';
import { localeHome, localizeConfig, localizeData, localizeUrl, sitePageUrl, t } from '../../lib/locale';
import type { FriendGroup } from '../special/types';
import type { DataRecord, Document, Site } from '../../lib/types';
import type { SearchConfig } from '../search/provider';

export function abstractMode(value: unknown): string {
  return typeof value === 'string' && /^[a-z0-9-]+$/i.test(value) ? value : 'local';
}

export function showArticleSummary(settings: DataRecord, article?: Document) {
  if (!settings?.enable) return false;
  if (!article || abstractMode(settings.mode) !== 'local') return true;
  return Boolean(String(article.extra.abstract || '').trim() || article.description?.trim());
}

export function searchConfig(extra: DataRecord): SearchConfig {
  const { algolia, meilisearch } = extra.search || {};
  return {
    engine: extra.nav?.right?.search_engine || 'meilisearch',
    algolia: {
      appId: algolia?.app_id,
      apiKey: algolia?.app_key,
      indexName: algolia?.index_name,
    },
    meilisearch: {
      host: meilisearch?.host,
      apiKey: meilisearch?.key,
      indexName: meilisearch?.index_name,
    },
  };
}

/** Serialized into public HTML. Never use server credentials here. */
export function browserConfig(
  site: Site,
  lang: string,
  pageType: string,
  title: string,
  fancyboxCss = '/dist/css/fancybox.css',
  config = localizeConfig(site, lang),
  document?: Document,
) {
  const e = config.extra;
  const tr = (key: string) => t(key, lang, site);
  const comments=e.comments || {}, code=e.code || {};
  // Collection chapters use the same TOC and reading controls as standalone articles.
  const isPost=['post','collection-content','collection-detail'].includes(pageType);
  // Only ArticlePage renders the summary controls. Other reading pages share the TOC.
  const abstract = e.post?.abstract;
  const showAbstract = pageType === 'post' && showArticleSummary(abstract, document);
  const modeName = abstractMode(abstract?.mode);
  const summaryScript = modeName === 'tianli' ? 'local' : modeName;
  const data = localizeData(site, lang);
  const footerFriends = Boolean(e.footer?.footer_group?.enable && Array.isArray(data.menu?.footer_menu));
  const friendsPage = sitePageUrl(site, lang, 'friends');
  const dataUrl = footerFriends && e.friend?.dynamic_render
    ? (site.publication ? site.publication.friends[lang] : friendsFile(site.root, lang))?.path
    : undefined;
  const staticGroups: FriendGroup[] = data.friend?.groups || [];
  const items = footerFriends && !dataUrl
    ? staticGroups.flatMap(group => group.display_style === 'deprecated' ? [] : group.items || [])
        .map(({ display_name, url }) => ({ display_name, url }))
    : undefined;
  return {
    htmlType:isPost?'post':'page',postTitle:title,language:lang,timeZone:site.config.timezone,isPost,isHome:pageType==='index',isMusic:pageType==='music',
    i18n:Object.fromEntries(['back_top','today','old_browser','close','ui_exit_reading_mode','outdated','download_failed','paste_failed'].map(key=>[key,tr(key)])),
    copy:{success:tr('copied'),failed:tr('copy_failed')},passageTip:e.post?.passage_tip||{enable:false,day:365},
    copyright:{enable:Boolean(e.post?.copyrights?.copy_info),limitCount:10,languages:{author:tr('copyright_author')+config.author,link:tr('copyright_link'),source:tr('copyright_source')+config.title,info:tr('copyright_info')}},
    lightbox:'fancybox',rightMenuEnable:Boolean(e.tool?.right_menu?.enable),
    lazyload:{enable:Boolean(e.other?.lazyload?.enable),error:e.other?.lazyload?.error_img||'/img/404.svg'},
    isFriendLinksInFooter: footerFriends && Boolean(dataUrl || items?.length),
    shortcuts: {
      h: localeHome(lang, site),
      l: sitePageUrl(site, lang, 'link') || friendsPage,
      p: sitePageUrl(site, lang, 'about'),
      t: sitePageUrl(site, lang, 'tlink'),
    },
    loadingBox:Boolean(e.other?.loading_box?.enable),loadProgressBar:Boolean(e.other?.loading_box?.progress_bar),progress_bar:Boolean(e.other?.loading_box?.progress_bar),
    navMusicEnable:Boolean(e.tool?.nav_music?.enable),helloText:[...(e.about?.author_info_left_tags||[]),...(e.about?.author_info_right_tags||[])],profileStyle:e.sidebar?.profile?.profile_style||'default',
    enable:Boolean(e.tool?.right_menu?.enable),keyboard:Boolean(e.tool?.keyboard),
    date_suffix:{just:tr('just'),min:tr('min_ago'),hour:tr('hour_ago'),day:tr('days_ago'),month:tr('month_ago')},
    Snackbar:{chs_to_cht:tr('traditional_enabled'),cht_to_chs:tr('simplified_enabled'),day_to_night:tr('dark_enabled'),night_to_day:tr('light_enabled'),bgLight:e.style?.theme_light_skin,bgDark:e.style?.theme_dark_skin,position:'top-center'},
    translate:{defaultEncoding:e.style?.translate?.default_encoding||2,translateDelay:0,msgToTraditionalChinese:'繁',msgToSimplifiedChinese:'简',rightMenuMsgToTraditionalChinese:'轉為繁體',rightMenuMsgToSimplifiedChinese:'转为简体'},
    prism:{
      enable: Boolean(code.enable),
      enable_title: Boolean(code.enable_title),
      enable_hr: Boolean(code.enable_hr),
      enable_line: Boolean(code.enable_line),
      enable_copy: Boolean(code.enable_copy),
      enable_expander: Boolean(code.enable_expander),
      prism_limit: Number(code.height_limit) || 300,
      enable_height_limit: Boolean(code.enable_height_limit),
    },
    search: {
      ...searchConfig(e),
      hits: { per_page: 6 },
      languages: {
        input_placeholder: tr('search_input'),
        hits_empty: tr('search_empty'),
        hits_stats: tr('search_stats'),
      },
    },
    source:{
      power:e.sidebar?.power||{},
      links: {
        linksUrl: e.friend?.links_url ? localizeUrl(e.friend.links_url, lang, site) : friendsPage,
        dataUrl, items, linksNum: e.footer?.footer_group?.num || 3,
      },
      jQuery:'/libs/jquery/jquery-3.7.1.min.js',
      justifiedGallery:{js:'/libs/justified-gallery/fjGallery.min.js',css:'/libs/justified-gallery/fjGallery.css'},fancybox:{js:'/libs/fancybox/jquery.fancybox.min.js',css:fancyboxCss},
      comments: {
        maxBarrage: comments.barrage?.max_barrage, barrageTime: comments.barrage?.barrage_time,
        mailMd5: comments.barrage?.mail_md5, lazyload: comments.lazy_load, textarea: 'el-textarea__inner',
      },
      post:{dynamicBackground:Boolean(e.post?.dynamicBackground)},tool:{switch:Boolean(e.tool?.snackbar?.switch)},
      postAi: {
        enabled: showAbstract,
        gptName: abstract?.gpt_name,
        modeName,
        script: showAbstract ? `/js/abstract/${summaryScript}.js` : undefined,
        switchBtn: abstract?.switch_btn,
        keys: showAbstract && modeName !== 'local' ? abstract.key : undefined,
        btnLink: abstract?.btn_link,
        Referers: abstract?.referers,
        basicWordCount: abstract?.basic_word_count,
        randomNum: abstract?.random_num,
      },
      twikoo:{js:comments.twikoo?.js||comments.twikoo?.js_url||'/libs/twikoo/twikoo.all.min.js',twikooUrl:comments.twikoo?.env_id},
      footer:{default_enable:Boolean(e.footer?.enable)},about:{rewardList:[],rewardAmount:e.about_reward?.reward_number||0}
    }
  };
}
