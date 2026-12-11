import { NavigationRefresh } from "../navigation-refresh";
import { followPageChange } from "../choice-focus";
import { ErrorDetails, ErrorNotice } from "./ErrorNotice";
import { collectionChoices, taxonomyChoices } from "../../shared/choices";
import {
  collectionRoot,
  displayTitle,
  isLibraryItem,
  isSection,
  parentSection,
  sectionDirectory,
  sectionTrail,
  sortLibrary,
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
import { initialLibraryState, libraryStateMemory, type LibraryListState } from "../library-state";
import { saveContext } from "../save-preferences";
import { publicationDateLabel } from "../../shared/form-fields";
import { locale, t, translateOptions, type Message } from "../i18n";
import {
  classes,
  component,
  domEvent,
  element,
  Fragment,
  renderList,
  type EventHandler,
  type StudioComponent,
} from "../react-component";
import { batch, computed, onBeforeUnmount, onMounted, ref, useId, watch } from "../reactivity";
import DeleteContentDialog from "./DeleteContentDialog";
import Icon from "./Icon";
import LibraryFilterToggle, { ClearLibraryFilters } from "./LibraryFilterToggle";
import LoadingState from "./LoadingState";
import Modal from "./Modal";
import SelectionField from "./SelectionField";

// Module-lifetime memory only. Logout/account/workspace transitions erase all lists,
// including while no ContentLibrary is mounted. Token renewal for one identity does not.
const listMemory = libraryStateMemory();
const listContext = computed(() => {
  const identity = session.value?.identity;
  const scope = saveContext.value.scope;
  return identity && scope ? JSON.stringify([identity.method, identity.id, scope]) : null;
});
watch(listContext, (context) => { listMemory.activate(context); }, { immediate: true });

type Props = { kind: "article" | "page" | "collection"; folder?: string };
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
    let alive = true, request = 0, restoringList = false;
    let restoredFilters: string | undefined, restoredLanguage = "";
    let initialEdits: Partial<LibraryListState> = {};
    let initialLanguage: string | undefined;
    const listReady = ref(false);
    function editInitialList(edits: Partial<LibraryListState>) {
      if (!listReady.value) initialEdits = { ...initialEdits, ...edits };
    }
    const deleteTarget = ref<ArticleSummary>();
    function deleted(paths: string[]) {
      items.value = items.value.filter((item) => !paths.includes(item.path));
      deleteTarget.value = undefined;
      pageNumber.value = Math.min(pageNumber.value, pages.value);
      emit("deleted", paths);
      void load(true);
    }
    const items = ref<ArticleSummary[]>([]),
      search = ref(""),
      status = ref("all"),
      error = ref<Message>(""),
      loading = ref(true);
    // App's legacy folder prop is not account/workspace stamped. An absent
    // scoped snapshot must start at root, not revive that potentially stale prop.
    const folder = ref(collectionRoot),
      pageNumber = ref(1),
      pageSize = 20;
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
    const filterKey = () => JSON.stringify([search.value, status.value, folder.value]);
    watch([search, status, folder], () => {
      // Effects invoked from another signals effect may flush after the restore
      // batch returns. Match the restored values rather than relying on a flag.
      if (filterKey() === restoredFilters) return;
      restoredFilters = undefined;
      if (!restoringList) pageNumber.value = 1;
    });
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
    const filtered = computed(() =>
      sortLibrary(
        visible.value.filter((item) => {
          const text = [
            displayTitle(item),
            item.description,
            ...item.tags.map((tag) => tagLabels.value.get(tag) || tag),
            ...item.categories.map(
              (category) => categoryLabels.value.get(category) || category,
            ),
            ...sectionTrail(item.path, languageItems.value).map(displayTitle),
          ]
            .join(" ")
            .toLowerCase();
          const matches =
            text.includes(search.value.trim().toLowerCase()) &&
            (status.value === "all" ||
              (status.value === "draft"
                ? item.draft
                : !item.draft && item.render !== false && !item.error));
          return (
            matches &&
            (props.kind !== "collection" ||
              searchable.value ||
              canonical(parentSection(item, languageItems.value)) ===
                canonical(folder.value))
          );
        }),
        props.kind,
      ),
    );
    const pages = computed(() =>
      Math.max(1, Math.ceil(filtered.value.length / pageSize)),
    );
    const rows = computed(() =>
      filtered.value.slice(
        (pageNumber.value - 1) * pageSize,
        pageNumber.value * pageSize,
      ),
    );
    function rememberList(value = language.value) {
      if (!listReady.value || !stateLease.current()) return;
      stateLease.write(value, {
        search: search.value, status: status.value,
        folder: folder.value, page: pageNumber.value,
      });
    }
    function restoreList(value: string, fallbackFolder: string, edits: Partial<LibraryListState> = {}) {
      const config = languages.value;
      if (!config) return;
      const saved = initialLibraryState(stateLease.read(value), {
        search: "", status: "all", folder: fallbackFolder, page: 1,
      }, edits);
      const candidate = saved?.folder || fallbackFolder;
      const rootPath = translationLocation(collectionRoot, value, config).path;
      const translated = /^content\/collections\/.+\.md$/.test(candidate)
        ? translationLocation(candidate, value, config).path
        : rootPath;
      // A removed section falls back to root without erasing the saved filters.
      const validFolder = items.value.some((item) => item.path === translated && isSection(item))
        ? translated : rootPath;
      const savedSearch = saved?.search || "";
      const savedStatus = saved && ["all", "draft", "published"].includes(saved.status) ? saved.status : "all";
      restoredFilters = JSON.stringify([savedSearch, savedStatus, validFolder]);
      restoredLanguage = value;
      restoringList = true;
      try {
        batch(() => {
          language.value = value;
          folder.value = validFolder;
          search.value = savedSearch;
          status.value = savedStatus;
          pageNumber.value = Math.max(1, Math.min(saved?.page || 1, pages.value));
        });
      } finally { restoringList = false; }
      emit("browse", folder.value);
      rememberList();
    }
    watch([search, status, folder, pageNumber], () => {
      if (!restoringList) rememberList();
    });
    function browse(path: string) {
      editInitialList({ folder: path, search: "", status: "all", page: 1 });
      batch(() => {
        folder.value = path;
        search.value = "";
        status.value = "all";
        pageNumber.value = 1;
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
          .join(" ") || t("尚未设置日期与分类")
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
        const preferred = listReady.value ? language.value : initialLanguage ?? stateLease.language();
        const value = preferred && config.languages.includes(preferred) ? preferred : config.defaultLanguage;
        restoreList(value, folder.value, listReady.value ? {} : initialEdits);
        listReady.value = true;
        initialEdits = {};
        initialLanguage = undefined;
        rememberList();
      } catch (e) {
        if (isCurrent()) error.value = errorMessage(e);
      } finally {
        if (isCurrent()) loading.value = false;
      }
      await labels;
    }
    watch(language, (value, previous) => {
      if (restoringList || value === restoredLanguage || !listReady.value || !languages.value?.languages.includes(value)) return;
      rememberList(previous);
      restoreList(value, folder.value);
    });
    watch(listContext, (context) => {
      listMemory.activate(context);
      // Never write the outgoing component's state into a new workspace. Keep
      // creation/editor/mutation ownership untouched; only reset list context.
      request++;
      stateLease = listMemory.capture(props.kind);
      listReady.value = false;
      initialEdits = {};
      initialLanguage = undefined;
      restoringList = true;
      try {
        batch(() => {
          search.value = "";
          status.value = "all";
          folder.value = collectionRoot;
          pageNumber.value = 1;
          language.value = "";
          items.value = [];
          languages.value = undefined;
          tagLabels.value = new Map();
          categoryLabels.value = new Map();
        });
      } finally { restoringList = false; }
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
    return () =>
      element(
        "section",
        { className: classes("content-library") },
        element(
          "div",
          { className: classes("page-heading") },
          element(
            "div",
            null,

            element("h1", null, props.kind === "collection" && !atRoot.value && currentSection.value && !searchable.value
              ? displayTitle(currentSection.value) : t(names[props.kind])),
          ),
          element(
            "div",
            { className: classes("row") },
            <NavigationRefresh label="刷新内容" busy={loading.value} onRefresh={() => load(true)} />,
            element(
              "button",
              {
                disabled: loading.value || !!error.value,
                className: classes("primary"),
                onClick: domEvent(($event: Event) => {
                  startCreate();
                }),
              },
              element(Icon, { name: "plus" }),
              t(createLabel.value),
            ),
          ),
        ),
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
        props.kind === "collection"
          ? element(
              "div",
              { className: classes("collection-navigation") },
              element(
                "nav",
                { "aria-label": t("合集层级") },
                element(
                  "button",
                  {
                    className: classes("text-button"),
                    onClick: domEvent(($event: Event) => {
                      browse(root.value);
                    }),
                  },
                  t("全部合集"),
                ),
                renderList(trail.value).map((section) =>
                  element(
                    Fragment,
                    { key: section.path },
                    element("span", { "aria-hidden": "true" }, "/"),
                    element(
                      "button",
                      {
                        className: classes("text-button"),
                        onClick: domEvent(($event: Event) => {
                          browse(section.path);
                        }),
                      },
                      displayTitle(section),
                    ),
                  ),
                ),
              ),
              currentSection.value
                ? element(
                    "button",
                    {
                      className: classes("secondary"),
                      onClick: domEvent(($event: Event) => {
                        emit("open", currentSection.value!.path);
                      }),
                    },
                    atRoot.value ? t("合集首页设置") : t("当前分组设置"),
                  )
                : null,
            )
          : null,
        element(
          "div",
          { className: classes("card") },
          element(
            "div",
            { className: classes("library-toolbar") },
            element(
              "div",
              { className: classes("search-box") },
              element(Icon, { name: "search" }),
              element("input", {
                value: search.value ?? "",
                id: searchId,
                "aria-label": t("搜索内容"),
                placeholder:
                  props.kind === "collection"
                    ? t("搜索系列、专辑和章节…")
                    : t("搜索标题、标签或分类…"),
                onInput: domEvent(($event: Event) => {
                  const value = ($event.target as HTMLInputElement).value;
                  editInitialList({ search: value });
                  search.value = value;
                }),
              }),
            ),
            <LibraryFilterToggle language={language.value} status={status.value} />,
            languages.value
              ? element(SelectionField, {
                  modelValue: language.value,
                  allowCustomValues: false,
                  name: "library-language",
                  label: t("内容语言"),
                  options: languages.value.languages.map((value) => ({
                    value,
                    label: value,
                  })),
                  onUpdateModelValue: (($event) => {
                    if (!listReady.value) initialLanguage = String($event);
                    language.value = String($event);
                  }) satisfies EventHandler<
                    typeof SelectionField,
                    "onUpdateModelValue"
                  >,
                })
              : null,
            element(SelectionField, {
              modelValue: status.value,
              name: "status",
              label: t("筛选状态"),
              options: [
                { value: "all", label: t("全部状态") },
                { value: "draft", label: t("草稿") },
                { value: "published", label: t("已发布") },
              ],
              onUpdateModelValue: (($event) => {
                editInitialList({ status: String($event) });
                status.value = String($event);
              }) satisfies EventHandler<
                typeof SelectionField,
                "onUpdateModelValue"
              >,
            }),
          ),
          loading.value
            ? element(LoadingState, { label: "正在读取内容…" })
            : !filtered.value.length && !error.value
              ? element(
                  "div",
                  { className: classes("empty-state") },
                  element(Icon, { name: "book", size: 36 }),
                  element(
                    "h2",
                    null,
                    searchable.value
                      ? t("没有找到匹配内容")
                      : t("这里还没有内容"),
                  ),
                  searchable.value
                    ? <ClearLibraryFilters searchId={searchId} onClear={() => batch(() => {
                        editInitialList({ search: "", status: "all" });
                        search.value = "";
                        status.value = "all";
                      })} />
                    : <p className="muted">{t("点击上方按钮，新建内容。")}</p>,
                )
              : null,
          renderList(rows.value).map((item) =>
            element(
              "div",
              { key: item.path, className: classes("library-row") },
              element(
                "button",
                {
                  "data-path": item.path,
                  className: classes("content-row"),
                  onClick: domEvent(($event: Event) => {
                    openItem(item);
                  }),
                },
                element(
                  "span",
                  { className: classes("content-icon") },
                  element(Icon, { name: isSection(item) ? "folder" : "file" }),
                ),
                element(
                  "span",
                  { className: classes("content-info") },
                  element(
                    "span",
                    { className: classes("content-title") },
                    element("strong", null, displayTitle(item)),
                    props.kind === "collection"
                      ? element(
                          "span",
                          { className: classes("content-kind") },
                          t(contentLabel(item)),
                        )
                      : null,
                  ),
                  element(
                    "small",
                    null,
                    item.lang,
                    " ",
                    summary(item),
                    (item.availableLanguages?.length || 0) > 1
                      ? element(
                          Fragment,
                          null,
                          " ",
                          item.availableLanguages?.join(" / "),
                        )
                      : null,
                  ),
                  item.description
                    ? element(
                        "span",
                        { className: classes("content-description") },
                        item.description,
                      )
                    : null,
                  item.tags.length
                    ? element(
                        "span",
                        { className: classes("tags") },
                        renderList(item.tags.slice(0, 5)).map((tag) =>
                          element(
                            "span",
                            { key: tag },
                            "# ",
                            tagLabels.value.get(tag) || tag,
                          ),
                        ),
                        item.tags.length > 5
                          ? element("span", null, "+", item.tags.length - 5)
                          : null,
                      )
                    : null,
                ),
                element(
                  "span",
                  {
                    className: classes([
                      "badge",
                      { draft: item.draft, invalid: item.error },
                    ]),
                  },
                  item.error
                    ? t("需要检查")
                    : item.render === false
                      ? t("仅作分组")
                      : item.draft
                        ? t("草稿")
                        : t("已发布"),
                ),
                element(Icon, { name: "arrow" }),
              ),
              item.error ? element(ErrorDetails, { message: item.error, source: "ContentLibrary" }) : null,
              props.kind === "collection" && isSection(item)
                ? element(
                    "button",
                    {
                      "aria-label": t("编辑{p0}设置", {
                        p0: displayTitle(item),
                      }),
                      className: classes("text-button section-edit"),
                      onClick: domEvent(($event: Event) => {
                        emit("open", item.path);
                      }),
                    },
                    t("设置"),
                  )
                : null,
              props.kind === "article"
                ? element(
                    "button",
                    {
                      "aria-label": t("删除{title}", {
                        title: displayTitle(item),
                      }),
                      className: classes("text-button danger content-delete"),
                      onClick: domEvent(($event: Event) => {
                        deleteTarget.value = item;
                      }),
                    },
                    t("删除"),
                  )
                : null,
            ),
          ),
          !loading.value && !error.value
            ? element(
                "div",
                { className: classes("list-footer library-footer") },
                element(
                  "span",
                  null,
                  t("共 {count} 项", { count: filtered.value.length }),
                  props.kind === "collection" && !searchable.value
                    ? t("（当前层级）")
                    : "",
                ),
                pages.value > 1
                  ? element(
                      "div",
                      { className: classes("row") },
                      element(
                        "button",
                        {
                          disabled: pageNumber.value <= 1,
                          className: classes("text-button"),
                          onClick: domEvent(($event: Event) => {
                            followPageChange($event.currentTarget as HTMLButtonElement);
                            pageNumber.value--;
                          }),
                        },
                        t("上一页"),
                      ),
                      element(
                        "span",
                        null,
                        pageNumber.value,
                        " / ",
                        pages.value,
                      ),
                      element(
                        "button",
                        {
                          disabled: pageNumber.value >= pages.value,
                          className: classes("text-button"),
                          onClick: domEvent(($event: Event) => {
                            followPageChange($event.currentTarget as HTMLButtonElement);
                            pageNumber.value++;
                          }),
                        },
                        t("下一页"),
                      ),
                    )
                  : null,
              )
            : null,
        ),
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
                        label: value,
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
