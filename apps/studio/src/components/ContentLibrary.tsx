import { LibraryHeader, LibraryList, LibraryRow } from "./design/LibraryControls";
import { Action } from "./design/Controls";
import { listLanguage } from "./LibraryFilters";
import { matchesLibraryItem, orderLibrary } from "../library-query";
import { createListView, listContext, listMemory } from "../library-session";
import { mediaURL, storedMediaPath } from "../../shared/media";
import { mediaVersion } from "../media-store";
import { ErrorNotice } from "./ErrorNotice";
import { collectionChoices, taxonomyChoices } from "../../shared/choices";
import {
  collectionRoot,
  displayTitle,
  isLibraryItem,
  isSection,
  parentSection,
  sectionDirectory,
  sectionTrail,
} from "../../shared/library";
import { childLayoutChoices, pageProfile } from "../../shared/page-settings";
import { translationLocation } from "../../shared/translation";
import type {
  ArticleSummary,
  ContentLanguages,
  Json,
  Settings,
} from "../../shared/types";
import { api, errorMessage, session } from "../api";
import { publicationDateLabel } from "../../shared/form-fields";
import { languageName, locale, t, translateOptions, type Message } from "../i18n";
import {
  classes,
  component,
  domEvent,
  element,
  Fragment,
  type EventHandler,
  type StudioComponent,
} from "../react-component";
import { batch, computed, onBeforeUnmount, onMounted, ref, useId, watch } from "../reactivity";
import DeleteContentDialog from "./DeleteContentDialog";
import Icon from "./Icon";
import Modal from "./Modal";
import SelectionField from "./SelectionField";

type Props = { kind: "article" | "page" | "collection"; folder?: string; startCreating?: boolean; onStarted?(): void };
type Events = {
  open: [path: string];
  create: [path: string, metadata: Record<string, Json>];
  browse: [path: string];
  deleted: [paths: string[]];
  working: [value: boolean];
};
const ContentLibrary: StudioComponent<Props, Events> = component<Props, Events>(
  "ContentLibrary",
  (props, emit, expose) => {
    let stateLease = listMemory.capture(props.kind);
    let alive = true, request = 0;
    const listReady = ref(false);
    const view = createListView();
    const { search, status, sort, pageNumber } = view;
    const deleteTarget = ref<ArticleSummary>();
    function deleted(paths: string[]) {
      items.value = items.value.filter((item) => !paths.includes(item.path));
      deleteTarget.value = undefined;
      pageNumber.value = Math.min(pageNumber.value, pages.value);
      emit("deleted", paths);
      void load(true);
    }
    const items = ref<ArticleSummary[]>([]),
      error = ref<Message>(""),
      loading = ref(true);
    // App's legacy folder prop is not account/workspace stamped. An absent
    // scoped snapshot must start at root, not revive that potentially stale prop.
    const folder = ref(collectionRoot);
    const tagLabels = ref(new Map<string, string>()),
      categoryLabels = ref(new Map<string, string>());
    const searchId = useId(), creationTitleId = useId(), slugHintId = useId();
    let creationStarted = false;
    const createError = ref<Message>("");
    const creating = ref(false),
      title = ref(""),
      slug = ref(""),
      parent = ref(""),
      subtype = ref("collection"),
      articleCollection = ref(""),
      childLayout = ref("empty");
    const languages = ref<ContentLanguages>(),
      language = ref(""),
      createLanguage = ref("");
    const languageItems = computed(() =>
      items.value.filter((item) => !item.lang || item.lang === language.value),
    );
    const root = computed(() =>
      languages.value
        ? translationLocation(collectionRoot, language.value, languages.value)
            .path
        : collectionRoot,
    );
    const canonical = (path: string) =>
      languages.value
        ? translationLocation(
            path,
            languages.value.defaultLanguage,
            languages.value,
          ).path
        : path;
    const atRoot = computed(() => canonical(folder.value) === collectionRoot);
    const parents = computed(() =>
      collectionChoices(
        items.value,
        subtype.value === "chapter",
        createLanguage.value,
      ),
    );
    const collections = computed(() =>
      collectionChoices(items.value, true, createLanguage.value),
    );
    watch(
      subtype,
      () => {
        parent.value = "";
      },
      { flush: "sync" },
    );
    const creatingAlbum = computed(
      () => parent.value === "album" || parent.value.startsWith("album/"),
    );
    const createLabel = computed(() => props.kind === "article" ? "新建文章" : props.kind === "page" ? "新建页面" : "新建内容");
    function creationHeading() {
      if (props.kind !== "collection") return t(createLabel.value);
      if (subtype.value === "column") return t("新建分组");
      if (subtype.value === "chapter") return t(creatingAlbum.value ? "新建曲目" : "新建章节");
      return t(creatingAlbum.value ? "新建专辑" : "新建系列");
    }
    function contentLabel(item: ArticleSummary) {
      if (!isSection(item))
        return item.path.startsWith("content/collections/album/")
          ? "曲目"
          : "章节";
      if (item.render === false || item.layout === "collection-list")
        return "分组";
      return item.path.startsWith("content/collections/album/")
        ? "专辑"
        : "系列";
    }
    const names = { article: "文章", page: "页面", collection: "合集管理" };
    const currentSection = computed(() =>
      items.value.find((item) => item.path === folder.value),
    );
    const trail = computed(() =>
      sectionTrail(folder.value, languageItems.value),
    );
    const searchable = computed(
      () => !!search.value.trim() || status.value !== "all",
    );
    const visible = computed(() =>
      languageItems.value.filter(
        (item) => item.kind === props.kind && isLibraryItem(item),
      ),
    );
    const filtered = computed(() => {
      const query = search.value.trim().toLowerCase();
      const matches = visible.value.filter(item => {
        if (props.kind === "collection" && !searchable.value)
          return canonical(parentSection(item, languageItems.value)) === canonical(folder.value);
        const labels: string[] = [];
        if (query) {
          labels.push(displayTitle(item));
          for (const tag of item.tags) labels.push(tagLabels.value.get(tag) || tag);
          for (const category of item.categories) labels.push(categoryLabels.value.get(category) || category);
          if (props.kind === "collection")
            labels.push(...sectionTrail(item.path, languageItems.value).map(displayTitle));
        }
        return matchesLibraryItem(item, query, status.value, labels);
      });
      return orderLibrary(matches, props.kind, sort.value);
    });
    const { pages, rows } = view.paginate(filtered);
    function rememberList() {
      if (!listReady.value || !stateLease.current()) return;
      stateLease.write(language.value, view.snapshot(folder.value));
    }
    function restoreList(value: string, fallbackFolder: string) {
      const config = languages.value;
      if (!config) return;
      const candidate = view.restore(stateLease.read(value), fallbackFolder) || fallbackFolder;
      const rootPath = translationLocation(collectionRoot, value, config).path;
      const translated = /^content\/collections\/.+\.md$/.test(candidate)
        ? translationLocation(candidate, value, config).path
        : rootPath;
      // A removed section falls back to root without erasing the saved filters.
      const validFolder = items.value.some((item) => item.path === translated && isSection(item))
        ? translated : rootPath;
      language.value = value;
      folder.value = validFolder;
      pageNumber.value = Math.max(1, Math.min(pageNumber.value, pages.value));
      emit("browse", folder.value);
      rememberList();
    }
    function changeLanguage(value: string) {
      rememberList();
      batch(() => restoreList(value, folder.value));
    }
    function browse(path: string) {
      batch(() => {
        folder.value = path;
        view.edit({ folder: path, search: "", status: "all", page: 1 });
      });
      emit("browse", path);
    }
    expose({
      folderTitle: () => !atRoot.value && currentSection.value ? displayTitle(currentSection.value) : undefined,
      parentFolder: () => {
        if (atRoot.value || !listReady.value) return null;
        const parent = trail.value.at(-2);
        return { label: parent ? displayTitle(parent) : t("合集管理"), onClick: () => browse(parent?.path ?? root.value) };
      },
    });
    function openItem(item: ArticleSummary) {
      if (props.kind === "collection" && isSection(item)) browse(item.path);
      else emit("open", item.path);
    }
    function sectionCount(item: ArticleSummary) {
      const children = visible.value.filter(
        (child) =>
          child.path !== item.path &&
          child.path.startsWith(sectionDirectory(item.path)),
      );
      const sections = children.filter(isSection).length;
      return [
        sections ? t("{count} 个分组", { count: sections }) : "",
        t(
          item.path.startsWith("content/collections/album/")
            ? "{count} 首曲目"
            : "{count} 个章节",
          { count: children.length - sections },
        ),
      ]
        .filter(Boolean)
        .join(" ");
    }
    function summary(item: ArticleSummary) {
      if (item.error) return t("内容格式异常，请打开检查");
      if (props.kind === "collection" && isSection(item))
        return sectionCount(item);
      if (props.kind === "page") return t(pageProfile(item.layout || "").label);
      const labels = item.categories.map(
        (category) => categoryLabels.value.get(category) || category,
      );
      const ancestors =
        props.kind === "collection"
          ? sectionTrail(item.path, languageItems.value).map(displayTitle)
          : [];
      const date = item.date ? publicationDateLabel(item.date, locale.value, languages.value?.timezone, "date") : "";
      return (
        [...ancestors, date, ...labels]
          .filter(Boolean)
          .join(" · ") || t("尚未设置日期与分类")
      );
    }
    function startCreate() {
      // Escape/Cancel pauses this form; reopening resumes all unfinished values.
      if (creationStarted) {
        creating.value = true;
        return;
      }
      creationStarted = true;
      createLanguage.value = language.value;
      title.value = "";
      slug.value = "";
      articleCollection.value = "";
      childLayout.value = "empty";
      subtype.value = atRoot.value
        ? "column"
        : currentSection.value?.layout === "collection-list"
          ? "collection"
          : "chapter";
      parent.value = atRoot.value
        ? ""
        : sectionDirectory(folder.value).slice(
            "content/collections/".length,
            -1,
          );
      creating.value = true;
    }
    async function load(refresh = false) {
      const currentRequest = ++request, context = listContext.value;
      const isCurrent = () => alive && currentRequest === request && context === listContext.value;
      loading.value = true;
      error.value = "";
      const labels = api<Settings>("/settings/taxonomies")
        .then((settings) => {
          if (!isCurrent()) return;
          tagLabels.value = new Map(
            taxonomyChoices(settings.values["post.tags"], []).map((option) => [
              option.value,
              option.label,
            ]),
          );
          categoryLabels.value = new Map(
            taxonomyChoices(settings.values["post.categories"], []).map(
              (option) => [option.value, option.label],
            ),
          );
        })
        .catch(() => {
          /* Keep stored labels visible if the dictionary cannot be read. */
        });
      try {
        const [content, config] = await Promise.all([
          api<ArticleSummary[]>("/content" + (refresh ? "?refresh=1" : "")),
          api<ContentLanguages>("/content-languages"),
        ]);
        if (!isCurrent()) return;
        // Taxonomy labels participate in search; clamp the page only after both
        // fresh content and those labels have settled.
        await labels;
        if (!isCurrent()) return;
        rememberList();
        if (!stateLease.current()) stateLease = listMemory.capture(props.kind);
        items.value = content;
        languages.value = config;
        const preferred = listReady.value ? language.value : stateLease.language();
        const value = preferred && config.languages.includes(preferred) ? preferred : config.defaultLanguage;
        batch(() => restoreList(value, folder.value));
        listReady.value = true;
        if (props.startCreating && props.kind === "article") {
          startCreate();
          props.onStarted?.();
        }
        rememberList();
      } catch (e) {
        if (isCurrent()) error.value = errorMessage(e);
      } finally {
        if (isCurrent()) loading.value = false;
      }
      await labels;
    }
    watch(listContext, (context) => {
      listMemory.activate(context);
      // Never write the outgoing component's state into a new workspace. Keep
      // creation/editor/mutation ownership untouched; only reset list context.
      request++;
      stateLease = listMemory.capture(props.kind);
      listReady.value = false;
      batch(() => {
        view.reset();
        folder.value = collectionRoot;
        language.value = "";
        items.value = [];
        languages.value = undefined;
        tagLabels.value = new Map();
        categoryLabels.value = new Map();
      });
      if (session.value) void load();
    });
    onBeforeUnmount(() => {
      rememberList();
      alive = false;
      request++;
    });
    onMounted(() => load());
    const validCreateLanguage = computed(() => !languages.value || languages.value.languages.includes(createLanguage.value));
    const validLocation = computed(() => {
      if (props.kind === "article" && articleCollection.value)
        return collections.value.some(option => option.value === articleCollection.value);
      if (props.kind === "collection" && subtype.value !== "column")
        return parents.value.some(option => option.value === parent.value);
      return true;
    });
    const validSlug = computed(() => /^[a-z0-9][a-z0-9-]*$/.test(slug.value));
    const canCreate = computed(() => !loading.value && validCreateLanguage.value && validLocation.value
      && !!title.value.trim() && validSlug.value);
    function create() {
      if (!canCreate.value) return;
      const metadata: Record<string, Json> = {
        title: title.value.trim(),
        draft: true,
      };
      let path = "";
      if (props.kind === "article") {
        path = articleCollection.value
          ? `content/collections/${articleCollection.value}/${slug.value}/index.md`
          : `content/articles/${slug.value}/index.md`;
        if (articleCollection.value) metadata.layout = "collection-content";
      }
      if (props.kind === "page") {
        path = `content/pages/${slug.value}.md`;
        metadata.layout = childLayout.value;
      }
      if (props.kind === "collection") {
        if (subtype.value !== "chapter") {
          metadata["extra.cover"] = "/img/default-cover.svg";
          metadata["extra.tags"] = [];
        }
        const directory =
          subtype.value === "column"
            ? slug.value
            : `${parent.value}/${slug.value}`;
        path = `content/collections/${directory}/${subtype.value === "chapter" ? "index" : "_index"}.md`;
        if (subtype.value === "column") metadata.layout = "collection-list";
        else if (subtype.value === "collection") {
          metadata.layout = "collection-detail";
          metadata.child_layout = "collection-content";
          metadata.render = true;
          metadata.insert_anchor_links = "heading";
        } else metadata.layout = "collection-content";
      }
      if (languages.value)
        path = translationLocation(
          path,
          createLanguage.value,
          languages.value,
        ).path;
      if (items.value.some((item) => item.path === path)) {
        createError.value = "此语言版本已存在，请从内容库打开";
        return;
      }
      createError.value = "";
      emit("create", path, metadata);
    }
    function articleCover(item: ArticleSummary) {
      if (!item.cover) return null;
      const path = storedMediaPath(item.cover, "document", item.path);
      let url: string;
      if (path) {
        try { url = mediaURL(path, mediaVersion.value); }
        catch { return null; }
      } else if (/^https?:\/\//i.test(item.cover)) {
        url = item.cover;
      } else {
        return null;
      }
      return <img key={url} className="article-cover" src={url} alt="" loading="lazy" decoding="async"
        referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />;
    }
    function metadata(item: ArticleSummary) {
      const versions = item.availableLanguages?.filter(code => code !== item.lang) || [];
      const languages = versions.length ? [item.lang || language.value, ...versions].map(listLanguage) : [];
      return [summary(item), languages.join(" / ")].filter(Boolean).join(" · ");
    }
    return () =>
      element(
        "section",
        { className: classes("content-library", { "article-library": props.kind === "article" }) },
        <LibraryHeader
          title={props.kind === "collection" && !atRoot.value && currentSection.value && !searchable.value
            ? displayTitle(currentSection.value) : t(names[props.kind])}
          description={props.kind === "collection" && atRoot.value
            ? t("文章按系列整理，音乐按专辑整理，沿用现有分组与地址。") : undefined}
          loading={loading.value}
          failed={!!error.value}
          onRefresh={() => load(true)}
          createLabel={t(createLabel.value)}
          onCreate={startCreate}
        />,
        error.value && !creating.value
          ? element(
              ErrorNotice,
              { source: "ContentLibrary", message: error.value },
              " ",
              element(
                "button",
                {
                  disabled: loading.value,
                  className: classes("text-button"),
                  onClick: domEvent(($event: Event) => {
                    load(true);
                  }),
                },
                t("重试"),
              ),
            )
          : null,
        props.kind === "collection" && (
          <div className="collection-navigation">
            <nav aria-label={t("合集层级")}>
              <Action tone="quiet" className="text-button" onClick={() => browse(root.value)}>
                {t("全部合集")}
              </Action>
              {trail.value.map(section => (
                <Fragment key={section.path}>
                  <span aria-hidden="true">/</span>
                  <Action tone="quiet" className="text-button" onClick={() => browse(section.path)}>
                    {displayTitle(section)}
                  </Action>
                </Fragment>
              ))}
            </nav>
            {currentSection.value && (
              <Action className="secondary" icon="sliders" onClick={() => emit("open", currentSection.value!.path)}>
                {atRoot.value ? t("合集首页设置") : t("当前分组设置")}
              </Action>
            )}
          </div>
        ),
        <LibraryList
          {...view.controls()}
          kind={props.kind}
          searchId={searchId}
          languages={languages.value?.languages}
          language={language.value}
          onLanguage={changeLanguage}
          total={filtered.value.length}
          loading={loading.value}
          failed={!!error.value}
        >
          {rows.value.map(item => (
            <LibraryRow
              key={item.path}
              item={item}
              title={displayTitle(item)}
              metadata={metadata(item)}
              cover={props.kind === "article" ? articleCover(item) : null}
              category={props.kind === "collection" ? t(contentLabel(item)) : undefined}
              tags={item.tags.map(tag => tagLabels.value.get(tag) || tag)}
              onOpen={() => openItem(item)}
              onSettings={props.kind === "collection" && isSection(item) ? () => emit("open", item.path) : undefined}
              onDelete={props.kind === "article" ? () => { deleteTarget.value = item; } : undefined}
            />
          ))}
        </LibraryList>,
        creating.value
          ? element(
              Modal,
              {
                className: "creation-modal creation-dialog",
                labelledBy: creationTitleId,
                initialFocus: 'input[name="creation-title"]',
                onCancel: () => { creating.value = false; },
              },
              element(
                "form",
                {
                  className: classes("card modal"),
                  onSubmit: domEvent(($event: Event) => {
                    $event.preventDefault();
                    create();
                  }),
                },
                element(
                  "div",
                  { className: classes("card-heading") },
                  element("h2", { id: creationTitleId }, creationHeading()),
                  element(
                    "button",
                    {
                      type: "button",
                      className: classes("text-button"),
                      onClick: domEvent(($event: Event) => {
                        creating.value = false;
                      }),
                    },
                    t("取消"),
                  ),
                ),
                createError.value
                  ? element(
                      ErrorNotice,
                      { source: "ContentLibrary", message: createError.value },
                    )
                  : null,
                props.kind === "collection"
                  ? element(SelectionField, {
                      modelValue: subtype.value,
                      name: "content-type",
                      label: t("内容类型"),
                      options: [
                        { value: "column", label: t("分组（一级目录）") },
                        {
                          value: "collection",
                          label: t(
                            creatingAlbum.value
                              ? "专辑（曲目集合）"
                              : "系列（文章集合）",
                          ),
                        },
                        {
                          value: "chapter",
                          label: t(
                            creatingAlbum.value
                              ? "曲目（正文）"
                              : "章节（正文）",
                          ),
                        },
                      ],
                      onUpdateModelValue: (($event) => {
                        subtype.value = String($event);
                      }) satisfies EventHandler<
                        typeof SelectionField,
                        "onUpdateModelValue"
                      >,
                    })
                  : null,
                languages.value
                  ? element(SelectionField, {
                      modelValue: createLanguage.value,
                      allowCustomValues: false,
                      name: "create-language",
                      hint: validCreateLanguage.value ? undefined : t("目标语言未在站点中配置"),
                      label: t("内容语言"),
                      options: languages.value.languages.map((value) => ({
                        value,
                        label: languageName(value),
                      })),
                      onUpdateModelValue: (($event) => {
                        createLanguage.value = String($event);
                      }) satisfies EventHandler<
                        typeof SelectionField,
                        "onUpdateModelValue"
                      >,
                    })
                  : null,
                element(
                  "label",
                  { className: classes("field field-inline") },
                  element("span", null, t("标题")),
                  element("input", {
                    value: title.value ?? "",
                    name: "creation-title",
                    required: true,
                    placeholder: t("给它取个名字"),
                    onInput: domEvent(($event: Event) => {
                      title.value = ($event.target as HTMLInputElement).value;
                    }),
                  }),
                ),
                element(
                  "label",
                  { className: classes("field field-inline") },
                  element("span", null, t("网址标识")),
                  element("input", {
                    value: slug.value ?? "",
                    required: true,
                    pattern: "[a-z0-9][a-z0-9\\-]*",
                    "aria-invalid": slug.value && !validSlug.value ? true : undefined,
                    "aria-describedby": slugHintId,
                    placeholder: "my-first-story",
                    onInput: domEvent(($event: Event) => {
                      slug.value = ($event.target as HTMLInputElement).value;
                    }),
                  }),
                  element(
                    "small",
                    { id: slugHintId, className: classes("muted") },
                    t("以小写字母或数字开头，可用连字符。创建后无法在 Studio 更改此标识。"),
                  ),
                ),
                props.kind === "page"
                  ? element(SelectionField, {
                      modelValue: childLayout.value,
                      name: "page-template",
                      label: t("页面类型"),
                      options: translateOptions(childLayoutChoices),
                      onUpdateModelValue: (($event) => {
                        childLayout.value = String($event);
                      }) satisfies EventHandler<
                        typeof SelectionField,
                        "onUpdateModelValue"
                      >,
                    })
                  : null,
                props.kind === "article"
                  ? element(SelectionField, {
                      modelValue: articleCollection.value,
                      allowCustomValues: false,
                      anchored: true,
                      searchPlaceholder: t("搜索系列"),
                      name: "article-collection",
                      label: t("所属系列"),
                      options: [
                        { value: "", label: t("独立文章（不加入系列）") },
                        ...collections.value,
                      ],
                      disabled: loading.value,
                      hint: validLocation.value
                        ? t("加入系列后会作为章节显示。新系列请在「合集管理」中创建。")
                        : t("请选择已有系列。"),
                      onUpdateModelValue: (($event) => {
                        articleCollection.value = String($event);
                      }) satisfies EventHandler<
                        typeof SelectionField,
                        "onUpdateModelValue"
                      >,
                    })
                  : null,
                props.kind === "collection" && subtype.value !== "column"
                  ? element(SelectionField, {
                      modelValue: parent.value,
                      allowCustomValues: false,
                      name: "collection-parent",
                      label:
                        subtype.value === "chapter"
                          ? t(creatingAlbum.value ? "所属专辑" : "所属系列")
                          : t("所属分组 / 系列 / 专辑"),
                      options: parents.value,
                      disabled: loading.value || !parents.value.length,
                      hint: t("先创建对应分组、系列或专辑，再添加子内容。"),
                      onUpdateModelValue: (($event) => {
                        parent.value = String($event);
                      }) satisfies EventHandler<
                        typeof SelectionField,
                        "onUpdateModelValue"
                      >,
                    })
                  : null,
                element(
                  "button",
                  {
                    disabled: !canCreate.value,
                    className: classes("primary wide"),
                  },
                  t("进入编辑器"),
                  element(Icon, { name: "arrow" }),
                ),
              ),
            )
          : null,
        deleteTarget.value
          ? element(DeleteContentDialog, {
              key: deleteTarget.value.path,
              path: deleteTarget.value.path,
              title: displayTitle(deleteTarget.value),
              onDeleted: deleted satisfies EventHandler<
                typeof DeleteContentDialog,
                "onDeleted"
              >,
              onClose: (() => {
                deleteTarget.value = undefined;
              }) satisfies EventHandler<typeof DeleteContentDialog, "onClose">,
              onWorking: (($event) => {
                emit("working", $event);
              }) satisfies EventHandler<
                typeof DeleteContentDialog,
                "onWorking"
              >,
            })
          : null,
      );
  },
  {},
);
export default ContentLibrary;
