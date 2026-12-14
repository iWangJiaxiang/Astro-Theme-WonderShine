import { LibraryHeader, LibraryList, LibraryRow } from "./design/LibraryControls";
import { matchesLibraryItem, orderLibrary } from "../library-query";
import { createListView, listContext, listMemory } from "../library-session";
import { publicationDateLabel } from "../../shared/form-fields";
import { ErrorNotice } from "./ErrorNotice";
import { isLibraryItem } from "../../shared/library";
import type { ArticleSummary, Json } from "../../shared/types";
import { api, errorMessage, session } from "../api";
import {
  newThread,
  newTopic,
  unclassifiedContentErrors,
  type ContentLanguages,
  type LocalizedKind,
} from "../content-model";
import { locale, t, type Message } from "../i18n";
import "../thread-detail.css";
import {
  classes,
  component,
  domEvent,
  domRef,
  element,
  renderList,
  type EditorHandle,
  type EventHandler,
  type StudioComponent,
} from "../react-component";
import { batch, computed, onBeforeUnmount, onMounted, ref, useId, watch } from "../reactivity";
import DeleteContentDialog from "./DeleteContentDialog";


import ThreadComposer from "./ThreadComposer";

type Props = { kind: LocalizedKind };
type Events = {
  open: [path: string];
  create: [path: string, initial: Record<string, Json>];
  dirty: [value: boolean];
  deleted: [paths: string[]];
};
const LocalizedContentLibrary: StudioComponent<Props, Events> = component<
  Props,
  Events
>(
  "LocalizedContentLibrary",
  (props, emit, expose) => {
    const searchId = useId();
    const composer = ref<EditorHandle>();
    const pendingDelete = ref<ArticleSummary>(),
      deleting = ref(false),
      composerDirty = ref(false);
    function openItem(path: string) {
      emit("open", path);
    }
    function changed(value: boolean) {
      composerDirty.value = value;
      emit("dirty", value);
    }
    async function deleted(paths: string[]) {
      pendingDelete.value = undefined;
      for (const path of paths) await composer.value?.forget(path);
      emit("deleted", paths);
      await load();
    }
    expose({
      flush: () => composer.value?.flush(),
      isBusy: () => deleting.value || composer.value?.isBusy() || false,
    });
    const items = ref<ArticleSummary[]>([]),
      languages = ref<ContentLanguages>(),
      language = ref("");
    const loading = ref(true), error = ref<Message>("");
    const view = createListView();
    const { search, status, sort, pageNumber } = view;
    let stateLease = listMemory.capture(props.kind);
    let request = 0;
    const unclassified = computed(() =>
      unclassifiedContentErrors(items.value, props.kind),
    );
    const filtered = computed(() => {
      const query = search.value.trim().toLowerCase();
      const matches = items.value.filter(item =>
        item.lang === language.value && matchesLibraryItem(item, query, status.value)
      );
      return orderLibrary(matches, props.kind, sort.value);
    });
    const { pages, rows } = view.paginate(filtered);
    function rememberList() {
      if (language.value) stateLease.write(language.value, view.snapshot());
    }
    function changeLanguage(value: string) {
      rememberList();
      batch(() => {
        language.value = value;
        view.restore(stateLease.read(value));
        pageNumber.value = Math.min(pageNumber.value, pages.value);
      });
    }
    watch(listContext, context => {
      listMemory.activate(context);
      request++;
      stateLease = listMemory.capture(props.kind);
      batch(() => {
        view.reset();
        language.value = "";
        languages.value = undefined;
        items.value = [];
      });
      if (session.value) void load();
    });
    onBeforeUnmount(() => {
      request++;
      rememberList();
    });
    async function load(refresh = false) {
      const currentRequest = ++request;
      loading.value = true;
      error.value = "";
      try {
        const [content, config] = await Promise.all([
          api<ArticleSummary[]>(`/content${refresh ? "?refresh=1" : ""}`),
          api<ContentLanguages>("/content-languages"),
        ]);
        if (currentRequest !== request) return;
        items.value = content.filter(
          (item) => item.kind === props.kind && isLibraryItem(item),
        );
        languages.value = config;
        if (!config.languages.includes(language.value)) {
          const preferred = stateLease.language();
          changeLanguage(preferred && config.languages.includes(preferred) ? preferred : config.defaultLanguage);
        }
        pageNumber.value = Math.min(pageNumber.value, pages.value);
      } catch (e) {
        if (currentRequest === request) error.value = errorMessage(e);
      } finally {
        if (currentRequest === request) loading.value = false;
      }
    }
    function metadata(item: ArticleSummary) {
      if (item.error) return t("内容格式异常，请打开检查");
      const date = displayDate(item.date);
      const parts = [props.kind === "topic" ? t("创建于") + " " + date : date];
      if (props.kind === "topic" && item.updated && displayDate(item.updated) !== date)
        parts.push(t("资料更新于") + " " + displayDate(item.updated));
      return parts.filter(Boolean).join(" · ");
    }
    function displayDate(value: string) {
      return publicationDateLabel(value, locale.value, languages.value?.timezone);
    }
    function create() {
      if (!languages.value) return;
      const draft = (props.kind === "topic" ? newTopic : newThread)(
        language.value,
        languages.value.defaultLanguage,
      );
      emit("create", draft.path, draft.initial);
    }
    onMounted(() => load());
    return () =>
      element(
        "section",
        {
          className: classes(
            "content-library localized-library",
            `${props.kind}-library`,
          ),
        },
        <LibraryHeader
          title={t(props.kind === "topic" ? "话题管理" : "动态")}
          loading={loading.value}
          failed={!!error.value}
          onRefresh={() => load(true)}
          createLabel={t("新建话题")}
          onCreate={props.kind === "topic" ? create : undefined}
        />,
        props.kind === "thread"
          ? element(ThreadComposer, {
              ref: domRef(composer),
              onDirty: changed satisfies EventHandler<
                typeof ThreadComposer,
                "onDirty"
              >,
              onSaved: (() => {
                load();
              }) satisfies EventHandler<typeof ThreadComposer, "onSaved">,
            })
          : null,
        error.value
          ? element(
              ErrorNotice,
              { source: "LocalizedContentLibrary", message: error.value },
              " ",
              element(
                "button",
                {
                  className: classes("text-button"),
                  onClick: domEvent(($event: Event) => {
                    load(true);
                  }),
                },
                t("重试"),
              ),
            )
          : null,
        !loading.value && unclassified.value.length
          ? element(
              "section",
              {
                "aria-label": t("需要检查"),
                className: classes("card list-card thread-repair-list"),
              },
              element(
                "div",
                { className: classes("card-heading") },
                element(
                  "div",
                  null,
                  element("h2", null, t("需要检查")),
                  element(
                    "p",
                    { className: classes("muted small") },
                    t("以下内容无法识别语言，请检查文件名和内容。"),
                  ),
                ),
              ),
              renderList(unclassified.value).map(item => (
                <LibraryRow key={item.path} item={item} title={item.title || item.path}
                  metadata={item.path} onOpen={() => openItem(item.path)} />
              )),
            )
          : null,
        composerDirty.value && (
          <p role="status" className="list-guard">{t("请先保存当前编辑，再删除列表中的内容。")}</p>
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
              title={item.title || item.description || t("无标题动态")}
              metadata={metadata(item)}
              tags={item.tags}
              onOpen={() => openItem(item.path)}
              onDelete={props.kind === "thread" ? () => { pendingDelete.value = item; } : undefined}
              deleteDisabled={deleting.value || composerDirty.value || composer.value?.isBusy()}
              deleteHint={composerDirty.value ? t("请先保存当前编辑，再删除列表中的内容。") : undefined}
            />
          ))}
        </LibraryList>,
        pendingDelete.value
          ? element(DeleteContentDialog, {
              path: pendingDelete.value.path,
              title: pendingDelete.value.title,
              onClose: (() => {
                pendingDelete.value = undefined;
              }) satisfies EventHandler<typeof DeleteContentDialog, "onClose">,
              onWorking: (($event) => {
                deleting.value = $event;
              }) satisfies EventHandler<
                typeof DeleteContentDialog,
                "onWorking"
              >,
              onDeleted: deleted satisfies EventHandler<
                typeof DeleteContentDialog,
                "onDeleted"
              >,
            })
          : null,
      );
  },
  {},
);
export default LocalizedContentLibrary;
