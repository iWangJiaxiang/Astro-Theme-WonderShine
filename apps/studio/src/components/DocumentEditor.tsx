import { Toast } from "./Toast";
import { defaultSiteTimeZone } from "../../shared/form-fields";
import { ContentGroupSummary, ContentGroupToggle } from "./ContentGroup";
import { ErrorNotice } from "./ErrorNotice";
import { WorkspacePanel } from "../../platform/WorkspacePanel";
import SaveButton from "./SaveButton";
import { isArticlePath } from "../../shared/library";
import { createDraftBackup } from "../draft-backup";
import { createRichEditorSync } from "../rich-editor-sync";
import { nonDraftStatusLabel, saveContext } from "../save-preferences";
import type { SaveMode } from "../../shared/save";
import {
  activateEditorLanguage,
  prepareEditorIcons,
  prepareEditorLanguage,
  prepareEditorLute,
} from "../editor-assets";
import { documentChoices } from "../document-choices";
import { markdownPreview } from "../markdown-preview";
import type Vditor from "vditor";
import {
  stringValues,
  taxonomyChoices,
  type Choice,
} from "../../shared/choices";
import {
  markdownImage,
  type MediaItem,
} from "../../shared/media";
import { childLayoutChoices, pageProfile } from "../../shared/page-settings";
import { documentFields } from "../../shared/settings";
import { translationLocation } from "../../shared/translation";
import type {
  Article,
  ArticleSummary,
  Json,
  SaveResult,
  Settings,
} from "../../shared/types";
import { api, errorMessage, session, reauthentication } from "../api";
import {
  canAutosave,
  readAutosavePreference,
  writeAutosavePreference,
} from "../autosave";
import {
  contentLabel,
  topicOptions,
  type ContentLanguages,
} from "../content-model";
import { languageName, locale, t, translateOptions, type Message } from "../i18n";
import { richEditorBody, unsavedThreadChanged } from "../thread-session";
import {
  classes,
  component,
  domEvent,
  domRef,
  element,
  Fragment,
  modelValue,
  renderList,
  type EventHandler,
  type StudioComponent,
} from "../react-component";
import {
  batch,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "../reactivity";
import { createOrFindTopic } from "../topic-selection";
import AiAssistant from "./AiAssistant";
import ArticleReferences from "./ArticleReferences";
import ChoiceSelect from "./ChoiceSelect";
import DeleteContentDialog from "./DeleteContentDialog";
import FormField from "./FormField";
import Icon from "./Icon";
import LoadingState from "./LoadingState";
import LocalizedContentContext from "./LocalizedContentContext";
import MediaPicker from "./MediaPicker";
import PageSettings from "./PageSettings";
import PublicationDateField from "./PublicationDateField";
import SelectionField from "./SelectionField";

function afterEditorPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0)),
  );
}

const richEditorError = "可视化编辑器加载失败，请重试。";

function isDraftRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type Props = {
  path: string;
  initial?: Record<string, Json>;
  initialBody?: string;
  embedded?: boolean;
};
type Events = {
  dirty: [value: boolean];
  working: [value: boolean];
  exit: [];
  deleted: [paths: string[]];
  saved: [path: string];
  published: [path: string];
  open: [path: string, initial?: Record<string, Json>, initialBody?: string];
};
const DocumentEditor: StudioComponent<Props, Events> = component<Props, Events>(
  "DocumentEditor",
  (props, emit, expose) => {
    const body = ref(""),
      values = ref<Record<string, Json>>({}),
      baseline = ref<Record<string, Json>>({}),
      originalBody = ref("");
    const revision = ref<string | null>(null),
      loading = ref(true),
      busy = ref(false),
      error = ref<Message>(""),
      message = ref<Message>("");
    const mode = ref<"source" | "rich" | "preview">("source"),
      editorElement = ref<HTMLDivElement>(),
      richLoading = ref(false),
      recovery = ref(false),
      ready = ref(false);
    const imagePicker = ref(false),
      sourceElement = ref<HTMLTextAreaElement>();
    const deleteDialog = ref(false);
    const aiDialog = ref<"summary" | "cover">(),
      aiWorking = ref(false),
      aiSource = ref("");
    const autosaving = ref(false);
    const autosaveSeconds = ref(readAutosavePreference()),
      autosavePaused = ref(false),
      autosaveLast = ref("");
    const siteTimeZone = ref(defaultSiteTimeZone);
    let autosaveTimer: ReturnType<typeof setInterval> | undefined;
    const owner = session.value?.identity.id;
    const saveMode = ref<SaveMode>(saveContext.value.defaultMode);
    const branchPending = ref(false), savedBranch = ref("");
    const publishing = ref(false);
    const saveAction = () => element(SaveButton, {
      mode: saveMode.value,
      onModeChange: (value: SaveMode) => { saveMode.value = value; },
      showModes: !isThread || threadAdvanced.value,
      busy: busy.value,
      dirty: dirty.value || branchPending.value,
      disabled: emptyThread.value || (!dirty.value && !branchPending.value && saveMode.value !== "branch"),
      label: isThread && saveMode.value === "local" ? t("保存更改") : undefined,
      onSave: () => { void save(); },
    });
    const canPublishThread = computed(() => saveMode.value === "remote" ||
      (saveMode.value === "local" && saveContext.value.workspaceCanSync));
    async function publishThread() {
      if (!canPublishThread.value || busy.value || publishing.value || emptyThread.value) return;
      flush();
      if ((!revision.value || dirty.value || values.value.draft) && !await save({ draft: false })) return;
      if (!alive || branchPending.value || dirty.value || session.value?.identity.id !== owner) return;
      if (saveMode.value === "local") publishing.value = true;
      else if (saveMode.value === "remote") emit("published", props.path);
    }
    watch(reauthentication, required => { if (required) publishing.value = false; });
    function openAi(kind: "summary" | "cover") {
      flush();
      aiSource.value =
        kind === "summary"
          ? body.value
          : String(values.value.description || "");
      aiDialog.value = kind;
    }
    function applyAiCover(field: string, value: string) {
      values.value[field] = value;
      if (field === "extra.global_cover") values.value["extra.cover"] = "";
    }
    async function autosave() {
      flush();
      if (
        !canAutosave({
          ready: ready.value,
          dirty: dirty.value,
          busy:
            busy.value ||
            translating.value ||
            creatingTopic.value ||
            aiWorking.value,
          blocked:
            forgotten ||
            autosavePaused.value ||
            recovery.value ||
            emptyThread.value ||
            !!aiDialog.value ||
            imagePicker.value ||
            deleteDialog.value ||
            settingsDirty.value ||
            aiEditPrompt.value,
          authenticated: !!session.value && session.value.identity.id === owner,
        })
      )
        return;
      autosaving.value = true;
      try {
        const saved = await save(revision.value ? {} : { draft: true });
        if (saved && !branchPending.value)
          autosaveLast.value = new Date().toLocaleTimeString(locale.value, {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
            timeZone: siteTimeZone.value,
          });
        else {
          autosavePaused.value = true;
        }
      } finally {
        autosaving.value = false;
      }
    }
    function scheduleAutosave() {
      if (autosaveTimer) clearInterval(autosaveTimer);
      autosaveTimer = autosaveSeconds.value
        ? setInterval(() => {
            void autosave();
          }, autosaveSeconds.value * 1000)
        : undefined;
    }
    watch(autosaveSeconds, (value) => {
      writeAutosavePreference(value);
      autosavePaused.value = false;
      scheduleAutosave();
    });
    onMounted(scheduleAutosave);
    onBeforeUnmount(() => {
      if (autosaveTimer) clearInterval(autosaveTimer);
    });
    let forgotten = false;
    let imageCursor = { start: 0, end: 0 };
    function chooseImage() {
      flush();
      imageCursor = {
        start: sourceElement.value?.selectionStart ?? body.value.length,
        end: sourceElement.value?.selectionEnd ?? body.value.length,
      };
      imagePicker.value = true;
    }
    async function insertImage(item: MediaItem, value: string) {
      const snippet = "\n" + markdownImage(item, value) + "\n";
      body.value =
        body.value.slice(0, imageCursor.start) +
        snippet +
        body.value.slice(imageCursor.end);
      imagePicker.value = false;
      await nextTick();
      sourceElement.value?.focus();
      sourceElement.value?.setSelectionRange(
        imageCursor.start + snippet.length,
        imageCursor.start + snippet.length,
      );
    }
    const choices = ref<Record<string, Choice[]>>({}),
      choicesLoading = ref(true),
      choicesError = ref<Message>("");
    const article = isArticlePath(props.path);
    const dateEdits = ref(0);
    const isThread = props.path.startsWith("content/threads/");
    const emptyThread = computed(() => {
      const refs = values.value["extra.references"];
      return isThread && !body.value.trim() && !String(values.value.title || "").trim()
        && !(Array.isArray(refs) && refs.length);
    });
    const isTopic = props.path.startsWith("content/topics/");
    const isLocalized = isThread || isTopic;
    const supportsTranslation =
      /^content\/(articles|pages|collections|threads|topics)\//.test(props.path);
    const propertiesOpen = ref(true), threadTab = ref<"body" | "properties">("body");
    const threadAdvanced = ref(false),
      translating = ref(false),
      creatingTopic = ref(false);
    watch(
      [busy, translating, creatingTopic, aiWorking],
      ([saving, generating, creating, assisting]) =>
        emit("working", saving || generating || creating || assisting),
      { flush: "sync" },
    );
    const isCollection = props.path.startsWith("content/collections/");
    const isSection = /\/_index(?:\.[^.]+)?\.md$/.test(props.path);
    const articleTabs = !props.embedded && (article || (isCollection && !isSection));
    const articleTab = ref<"body" | "properties">("body");
    const supportsTopics =
      isThread ||
      props.path.startsWith("content/articles/") ||
      (isCollection && !isSection);
    const topicItems = ref<ArticleSummary[]>([]),
      documentLanguage = ref("");
    function topicChoice(item: ArticleSummary): Choice {
      return {
        value: item.id!,
        label: [
          item.title || item.id,
          languageName(item.lang),
          item.lang !== documentLanguage.value
            ? t("缺少 {language} 译文", { language: languageName(documentLanguage.value) })
            : "",
          item.draft ? t("草稿") : "",
        ]
          .filter(Boolean)
          .join(" "),
        searchTerms: topicItems.value
          .filter(
            (topic) =>
              topic.kind === "topic" && topic.id === item.id && !topic.error,
          )
          .map((topic) => topic.title),
      };
    }
    const topicChoices = computed(() =>
      topicOptions(topicItems.value, documentLanguage.value).map(topicChoice),
    );
    async function createTopic(title: string): Promise<Choice> {
      creatingTopic.value = true;
      try {
        const result = await createOrFindTopic(title, documentLanguage.value, {
          list: () => api<ArticleSummary[]>("/content?refresh=1"),
          languages: () => api<ContentLanguages>("/content-languages"),
          save: (input) => api<SaveResult>("/document", "PUT", input),
        });
        if (alive) topicItems.value = result.items;
        return topicChoice(result.item);
      } finally {
        creatingTopic.value = false;
      }
    }
    const topicSelection = computed(() => ({
      createOption: createTopic,
      createLabel: "创建并选中「{title}」",
      createHint: t(
        "新话题以 {language} 保存为草稿，确认选择后关联到当前内容。",
        { language: languageName(documentLanguage.value) },
      ),
      createdHint: t(
        "话题已选中，请确认关联。已保存的话题草稿不会因取消而删除。",
      ),
      searchPlaceholder: t("搜索话题，或输入新话题名称…"),
    }));
    const isPage = props.path.startsWith("content/pages/") && !isSection;
    const pageTab = ref<"content" | "settings">("content"),
      settingsOpened = ref(false),
      settingsDirty = ref(false);
    const savedTemplate = computed(() =>
      String(baseline.value.layout || "empty"),
    );
    const templateChanged = computed(
      () =>
        !!revision.value &&
        String(values.value.layout || "empty") !== savedTemplate.value,
    );
    function showPageSettings() {
      if (busy.value) return;
      flush();
      pageTab.value = "settings";
      settingsOpened.value = true;
    }
    const visibleFields = computed(() =>
      documentFields.filter(
        (field) =>
          !["title", "description", "draft"].includes(field.path) &&
          ![
            "extra.kind",
            "extra.id",
            "extra.topics",
            "extra.ai_translation",
            "extra.translation_reviewed",
            "extra.translation_source",
            "extra.references",
          ].includes(field.path) &&
          (!isTopic || field.path === "extra.cover") &&
          (!isThread ||
            ["date", "taxonomies.tags", "extra.disable_comment", "extra.in_feed"].includes(
              field.path,
            )) &&
          (isPage || field.path !== "extra.allow_crawling") &&
          (!isPage ||
            ["path", "layout", "date", "extra.disable_comment", "extra.in_feed", "extra.allow_crawling"].includes(field.path)) &&
          (field.path !== "slug" || (isCollection && !!revision.value)) &&
          (field.path !== "generate_feeds" || (isSection && isCollection)) &&
          (!isSection || field.path !== "extra.in_feed") &&
          (isCollection || field.path !== "extra.tags") &&
          (isSection ||
            !["child_layout", "render", "insert_anchor_links"].includes(
              field.path,
            )),
      ),
    );
    function selectOptions(path: string): Choice[] {
      return translateOptions(isPage && path === "layout" ? childLayoutChoices : documentChoices[path]);
    }
    const newTerms = ref<Record<string, string[]>>({});
    function termCreation(path: string) {
      if (path !== "taxonomies.tags" && path !== "taxonomies.categories") return {};
      const kind = path.slice("taxonomies.".length);
      return {
        createHint: t("保存文章时，选中的新词条会一并写入当前语言的索引。"),
        createOption: async (id: string) => {
          const ids = newTerms.value[kind] ?? [];
          if (!ids.includes(id)) newTerms.value = { ...newTerms.value, [kind]: [...ids, id] };
          return { value: id, label: id };
        },
      };
    }
    async function loadChoices(refresh = false) {
      choicesLoading.value = true;
      choicesError.value = "";
      try {
        const [items, languages] = await Promise.all([
          api<ArticleSummary[]>("/content" + (refresh ? "?refresh=1" : "")),
          api<ContentLanguages>("/content-languages"),
        ]);
        siteTimeZone.value = languages.timezone ?? defaultSiteTimeZone;
        topicItems.value = items;
        documentLanguage.value = translationLocation(
          props.path,
          languages.defaultLanguage,
          languages,
        ).sourceLanguage;
        const settings = await api<Settings>(
          `/settings/taxonomies?language=${encodeURIComponent(documentLanguage.value)}`,
        );
        const tags = taxonomyChoices(
          settings.values["post.tags"],
          [],
        );
        choices.value = {
          "taxonomies.tags": tags,
          "taxonomies.categories": taxonomyChoices(
            settings.values["post.categories"],
            [],
          ),
          // Display tags are literal labels in collection templates, unlike taxonomy IDs.
          "extra.tags": taxonomyChoices(undefined, [
            ...tags.map((tag) => tag.label),
            ...items.flatMap((item) => stringValues(item.displayTags)),
          ]),
        };
      } catch (e) {
        choicesError.value = errorMessage(e);
      } finally {
        choicesLoading.value = false;
      }
    }
    let editor: Vditor | undefined,
      alive = true,
      generation = 0,
      richReady = false;
    let richBaseline: { source: string; serialized: string } | undefined;
    const storageKey = `studio-draft:${session.value?.identity.method}:${session.value?.identity.id}:${props.path}`;
    const shortcode = computed(() => /\{%|\{\{/.test(body.value));
    const changes = computed(() =>
      Object.fromEntries(
        Object.entries(values.value).filter(
          ([key, value]) =>
            documentFields.some((field) => field.path === key) &&
            !(isTopic && ["date", "updated"].includes(key)) &&
            ((article && key === "date" && dateEdits.value > 0) ||
              JSON.stringify(value) !== JSON.stringify(baseline.value[key])),
        ),
      ),
    );
    const pristineValues = ref("");
    const dirty = computed(() =>
      !revision.value && props.embedded
        ? unsavedThreadChanged(
            props.initialBody,
            body.value,
            values.value,
            pristineValues.value,
          )
        : body.value !== originalBody.value ||
          Object.keys(changes.value).length > 0,
    );
    const aiEditPrompt = ref(false),
      aiChoiceMade = ref(false);
    const trackedTranslation = computed(
      () =>
        !!values.value["extra.translation_source"] ||
        values.value["extra.ai_translation"] === true ||
        values.value["extra.translation_reviewed"] === false,
    );
    watch(
      [body, () => values.value.title, () => values.value.description],
      () => {
        if (!ready.value || !trackedTranslation.value) return;
        values.value["extra.translation_reviewed"] = false;
        if (
          values.value["extra.ai_translation"] === true &&
          !aiChoiceMade.value
        )
          aiEditPrompt.value = true;
      },
      { flush: "sync" },
    );
    watch(
      () => values.value["extra.ai_translation"],
      (value, old) => {
        if (ready.value && value === true && old !== true)
          values.value["extra.translation_reviewed"] = false;
      },
      { flush: "sync" },
    );
    function chooseAiLabel(keep: boolean) {
      values.value["extra.ai_translation"] = keep;
      aiEditPrompt.value = false;
      aiChoiceMade.value = true;
    }
    function reviewTranslation() {
      flush();
      values.value["extra.translation_reviewed"] = true;
    }
    const preview = computed(() => markdownPreview(body.value, props.path).body.innerHTML);
    const wordCount = computed(() => body.value.replace(/\s/g, "").length);
    const get = (data: Record<string, Json>, path: string): Json | undefined =>
      path
        .split(".")
        .reduce<any>(
          (value, key) =>
            value && typeof value === "object" ? value[key] : undefined,
          data,
        );
    function snapshot() {
      return JSON.stringify({
        body: body.value,
        values: values.value,
        revision: revision.value,
        baseline: baseline.value,
        originalBody: originalBody.value,
        dateEdited: dateEdits.value > 0,
        newTerms: newTerms.value,
        aiChoiceMade: aiChoiceMade.value,
        aiEditPrompt: aiEditPrompt.value,
      });
    }
    watch(
      [dirty, settingsDirty, branchPending],
      ([documentDirty, configurationDirty, pendingBranch]) =>
        emit("dirty", documentDirty || configurationDirty || pendingBranch),
      { flush: "sync" },
    );
    const backup = createDraftBackup(() => {
      if (forgotten || !ready.value || recovery.value || !dirty.value) return;
      try {
        localStorage.setItem(storageKey, snapshot());
      } catch {
        message.value = "浏览器草稿备份不可用，请及时保存或下载。";
      }
    });
    // Track nested metadata separately: deep watching body serializes the entire
    // document synchronously on every keystroke before scheduling its backup.
    const scheduleBackup = () => {
      if (!forgotten && ready.value && !recovery.value && dirty.value) backup.schedule();
    };
    watch(body, scheduleBackup);
    watch(values, scheduleBackup, { deep: true });
    onMounted(() => {
      const hidden = () => {
        if (document.visibilityState === "hidden") flush();
      };
      document.addEventListener("visibilitychange", hidden);
      window.addEventListener("pagehide", flush);
      removeBackupListeners = () => {
        document.removeEventListener("visibilitychange", hidden);
        window.removeEventListener("pagehide", flush);
      };
    });
    let removeBackupListeners = () => {};
    async function loadDocument(refresh = false) {
      loading.value = true;
      error.value = "";
      ready.value = false;
      if (refresh) await loadChoices(true);
      else void loadChoices();
      if (!alive) return;
      try {
        dateEdits.value = 0;
        if (props.initial) {
          body.value = props.initialBody || "";
          baseline.value = Object.fromEntries(
            documentFields
              .filter((field) => field.path !== "date")
              .map((field) => [field.path, structuredClone(field.default)]),
          );
          // Show a preview immediately. Only an explicit selection is submitted as the date.
          if (article && !props.initial.date) baseline.value.date = new Date().toISOString();
          values.value = {
            ...JSON.parse(JSON.stringify(baseline.value)),
            ...(!article && !isSection && !isTopic && !isThread ? { date: new Date().toISOString() } : {}),
            ...props.initial,
          };
        } else {
          const doc = await api<Article>(
            `/document?path=${encodeURIComponent(props.path)}`,
          );
          body.value = doc.body;
          originalBody.value = doc.body;
          revision.value = doc.revision;
          values.value = Object.fromEntries(
            documentFields.map((field) => [
              field.path,
              get(doc.metadata, field.path) ??
                (field.path === "draft" ? false : field.default),
            ]),
          );
          if (trackedTranslation.value && get(doc.metadata, "extra.translation_reviewed") === undefined) {
            values.value["extra.translation_reviewed"] = false;
          }
          baseline.value = JSON.parse(JSON.stringify(values.value));
        }
        pristineValues.value = JSON.stringify(values.value);
        try {
          recovery.value = !!localStorage.getItem(storageKey);
        } catch {
          /* Storage can be disabled. */
        }
      } catch (e) {
        error.value = errorMessage(e);
      } finally {
        loading.value = false;
        await nextTick();
        ready.value = !error.value;
      }
    }
    onMounted(loadDocument);
    function restore() {
      if (settingsDirty.value) {
        error.value =
          "页面设置还有未保存的更改，请先保存或放弃这些设置，再恢复正文草稿";
        return;
      }
      try {
        const draft = JSON.parse(localStorage.getItem(storageKey) || "null");
        const terms = draft?.newTerms ?? {};
        if (
          typeof draft?.body !== "string" ||
          typeof draft.originalBody !== "string" ||
          !isDraftRecord(draft.values) ||
          !isDraftRecord(draft.baseline) ||
          (draft.revision !== null && (typeof draft.revision !== "string" || !draft.revision)) ||
          !isDraftRecord(terms) ||
          !Object.values(terms).every(ids => Array.isArray(ids) && ids.every(id => typeof id === "string"))
        ) {
          throw new Error("本地草稿格式不正确");
        }
        destroyEditor(false);
        mode.value = "source";
        // Restore the whole snapshot before edit watchers resume. Loading a translation is not an edit.
        ready.value = false;
        try {
          batch(() => {
            aiChoiceMade.value = draft.aiChoiceMade === true;
            aiEditPrompt.value = draft.aiEditPrompt === true;
            body.value = draft.body;
            values.value = draft.values;
            newTerms.value = draft.newTerms ?? {};
            // A stale recovered draft must still conflict with a newer file.
            revision.value = draft.revision;
            baseline.value = draft.baseline;
            dateEdits.value = draft.dateEdited ? 1 : 0;
            originalBody.value = draft.originalBody;
            recovery.value = false;
          });
        } finally {
          ready.value = true;
        }
        message.value = "已恢复本地草稿；保存时仍会检查仓库版本。";
      } catch (e) {
        error.value = errorMessage(e);
      }
    }
    function discardBackup() {
      backup.cancel();
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* Optional local storage. */
      }
      recovery.value = false;
    }
    const richSync = createRichEditorSync(
      () =>
        !forgotten && alive && editor && richReady
          ? editor.getValue()
          : undefined,
      (value) => {
        body.value = richBaseline?.serialized === value
          ? richBaseline.source
          : richEditorBody(body.value, value);
      },
    );
    function flush() {
      richSync.flush();
      backup.flush();
    }
    function destroyEditor(sync = true) {
      if (sync) flush();
      richSync.cancel();
      generation++;
      richBaseline = undefined;
      richReady = false;
      richLoading.value = false;
      const old = editor;
      editor = undefined;
      old?.destroy();
    }
    function readRichSoon() {
      richSync.schedule();
    }
    function forget() {
      forgotten = true;
      destroyEditor(false);
      discardBackup();
      emit("dirty", false);
    }
    expose({
      refresh: async () => {
        if (!alive || loading.value || choicesLoading.value) return;
        flush();
        if (props.initial || dirty.value || branchPending.value || settingsDirty.value) {
          await loadChoices(true);
          return;
        }
        const restoreRich = mode.value === "rich";
        if (restoreRich) destroyEditor(false);
        await loadDocument(true);
        if (alive && ready.value && restoreRich) await changeMode("rich");
      },
      refreshing: () => choicesLoading.value || loading.value,
      flush,
      forget,
      hasUnsavedSettings: () => settingsDirty.value,
      save,
      isBusy: () =>
        busy.value ||
        translating.value ||
        creatingTopic.value ||
        aiWorking.value,
      draft: () => {
        flush();
        return {
          initial: JSON.parse(JSON.stringify(values.value)) as Record<
            string,
            Json
          >,
          initialBody: body.value,
        };
      },
    });
    let previewSelection: Pick<HTMLTextAreaElement, "selectionStart" | "selectionEnd" | "selectionDirection" | "scrollTop"> | undefined;
    function attachSource(field: HTMLTextAreaElement | null) {
      sourceElement.value = field ?? undefined;
      if (field && previewSelection) {
        const { selectionStart, selectionEnd, selectionDirection, scrollTop } = previewSelection;
        field.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
        field.scrollTop = scrollTop;
        previewSelection = undefined;
      }
    }
    async function changeMode(next: typeof mode.value) {
      if (next === "preview" && mode.value === "source" && sourceElement.value) {
        const { selectionStart, selectionEnd, selectionDirection, scrollTop } = sourceElement.value;
        previewSelection = { selectionStart, selectionEnd, selectionDirection, scrollTop };
      }
      if (next === "rich") previewSelection = undefined;
      destroyEditor();
      mode.value = next;
      const instance = generation;
      if (next !== "rich") return;
      if (shortcode.value) {
        mode.value = "source";
        return;
      }
      if (error.value === richEditorError) error.value = "";
      richLoading.value = true;
      const lang = locale.value === "zh-CN" ? "zh_CN" : "en_US";
      try {
        await afterEditorPaint();
        if (!alive || instance !== generation) return;
        const [{ default: Vditor }, messages] = await Promise.all([
          import("vditor"),
          prepareEditorLanguage(lang),
          prepareEditorLute(),
          prepareEditorIcons(),
        ]);
        await afterEditorPaint();
        if (
          !alive ||
          instance !== generation ||
          mode.value !== "rich" ||
          !editorElement.value
        )
          return;
        const source = body.value;
        editor = new Vditor(editorElement.value, {
          cdn: `${location.origin}/vendor/vditor`,
          mode: "ir",
          value: source,
          height: richEditorHeight,
          lang,
          i18n: activateEditorLanguage(messages),
          cache: { enable: false },
          counter: { enable: false },
          theme:
            window.document.documentElement.dataset.theme === "dark"
              ? "dark"
              : "classic",
          preview: {
            markdown: { toc: false, sanitize: true },
            hljs: { enable: false },
            math: { engine: "KaTeX" },
          },
          toolbar: [
            "headings",
            "bold",
            "italic",
            "strike",
            "|",
            "list",
            "ordered-list",
            "check",
            "|",
            "quote",
            "code",
            "inline-code",
            "link",
            "table",
            "|",
            "undo",
            "redo",
          ],
          input: (value) => {
            if (alive && generation === instance && richReady)
              richSync.accept(value);
          },
          after: () => {
            queueMicrotask(() => {
              if (!alive || generation !== instance || !editor) return;
              // Vditor can normalize Markdown even before the first edit.
              richBaseline = { source, serialized: editor.getValue() };
              richReady = true;
              richLoading.value = false;
            });
          },
        });
      } catch {
        if (!alive || instance !== generation) return;
        destroyEditor(false);
        error.value = richEditorError;
        mode.value = "source";
      }
    }
    async function save(options: { draft?: boolean } = {}): Promise<boolean> {
      if (
        !alive ||
        !ready.value ||
        forgotten ||
        busy.value ||
        translating.value ||
        creatingTopic.value ||
        aiWorking.value
      )
        return false;
      flush();
      if (emptyThread.value) {
        error.value = "请填写动态正文、标题或引用文章";
        return false;
      }
      if (aiEditPrompt.value) {
        error.value = "请先选择是否保留 AI 翻译标识";
        return false;
      }
      if (
        trackedTranslation.value &&
        (options.draft ?? values.value.draft) === false &&
        values.value["extra.translation_reviewed"] !== true
      ) {
        error.value = "请先审核译文，再发布内容";
        return false;
      }
      if (settingsDirty.value) {
        const groups = (layout: string, content: string) =>
          pageProfile(layout, content)
            .groups.map((group) => group.id)
            .join(",");
        if (
          groups(String(values.value.layout || "empty"), body.value) !==
          groups(savedTemplate.value, originalBody.value)
        ) {
          error.value =
            "这次正文修改会改变页面配置入口，请先保存或放弃页面设置，再保存正文";
          return false;
        }
      }
      error.value = "";
      message.value = "";
      const submittedBody = body.value;
      const submittedValues = JSON.parse(JSON.stringify(values.value));
      // Keep the previous publication state in recovery backups until the write succeeds.
      if (options.draft !== undefined) submittedValues.draft = options.draft;
      const submittedTerms: Record<string, string[]> = {};
      for (const [kind, ids] of Object.entries(newTerms.value)) {
        const selected = stringValues(submittedValues["taxonomies." + kind]);
        const additions = ids.filter(id => selected.includes(id));
        if (additions.length) submittedTerms[kind] = additions;
      }
      const submittedDateEdits = dateEdits.value;
      const submittedSaveMode = saveMode.value;
      const submissionDate = isThread && !submittedValues.date ? new Date().toISOString() : undefined;
      if (submissionDate) submittedValues.date = submissionDate;
      busy.value = true;
      try {
        const result = await api<SaveResult & { articleDate?: string; articlePath?: string }>("/document", "PUT", {
          path: props.path,
          body: submittedBody,
          ...(Object.keys(submittedTerms).length && { newTerms: submittedTerms }),
          changes: {
            ...changes.value,
            ...(options.draft !== undefined && { draft: options.draft }),
            ...(submissionDate && { date: submissionDate }),
            ...(trackedTranslation.value
              ? {
                  "extra.translation_reviewed":
                    values.value["extra.translation_reviewed"] === true,
                }
              : {}),
          },
          revision: revision.value,
          saveMode: submittedSaveMode,
        });
        for (const [kind, registered] of Object.entries(submittedTerms)) {
          const path = "taxonomies." + kind;
          const options = choices.value[path] ?? [];
          const missing = registered.filter(id => !options.some(option => option.value === id));
          choices.value[path] = [...options, ...missing.map(id => ({ value: id, label: id }))];
          newTerms.value[kind] = newTerms.value[kind].filter(id => !registered.includes(id));
        }
        autosavePaused.value = false;
        revision.value = result.revision;
        if (options.draft !== undefined) values.value.draft = options.draft;
        if (submissionDate && !values.value.date) values.value.date = submissionDate;
        if (result.articlePath) {
          // Keep any manual path entered while the save was in flight.
          if (values.value.path === submittedValues.path) values.value.path = result.articlePath;
          submittedValues.path = result.articlePath;
        }
        if (result.articleDate) {
          submittedValues.date = result.articleDate;
          if (dateEdits.value === submittedDateEdits) {
            values.value.date = result.articleDate;
            dateEdits.value = 0;
          }
        }
        baseline.value = submittedValues;
        originalBody.value = submittedBody;
        branchPending.value = result.branchPending === true;
        savedBranch.value = result.branch || "";
        message.value = result.message;
        if (isThread && submittedSaveMode === "local" && !result.branchPending) {
          message.value = submittedValues.draft ? "草稿已保存" : "已保存到本地工作区，站点构建并部署后可见。";
        }
        if (result.branchPending) {
          message.value = "";
          error.value = result.message;
          autosavePaused.value = true;
        }
        if (isTopic) {
          try {
            const saved = await api<Article>(
              `/document?path=${encodeURIComponent(props.path)}`,
            );
            for (const key of ["date", "updated"]) {
              values.value[key] = saved.metadata[key] || "";
              baseline.value[key] = values.value[key];
            }
          } catch {
            message.value = "内容已保存，但时间信息刷新失败。重新打开可查看。";
          }
        }
        if (!dirty.value) {
          if (!recovery.value) discardBackup();
          aiChoiceMade.value = false;
        } else backup.flush();
        if (!result.branchPending) emit("saved", props.path);
        return true;
      } catch (e) {
        error.value = errorMessage(e);
        return false;
      } finally {
        busy.value = false;
      }
    }
    function remove() {
      if (
        !revision.value ||
        busy.value ||
        translating.value ||
        settingsDirty.value
      )
        return;
      flush();
      deleteDialog.value = true;
    }
    function deleted(paths: string[]) {
      forget();
      deleteDialog.value = false;
      busy.value = false;
      emit("deleted", paths);
    }
    function download() {
      flush();
      const blob = new Blob(
        [
          JSON.stringify(
            { path: props.path, metadata: values.value, body: body.value },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = "studio-draft.json";
      link.click();
      URL.revokeObjectURL(url);
    }
    watch(locale, () => {
      if (mode.value === "rich") void changeMode("rich");
    });
    function fileActions() {
      return <details className="editor-file-location" hidden={pageTab.value === "settings" || (isThread && !threadAdvanced.value)}>
        <ContentGroupSummary>{t("文件操作")}</ContentGroupSummary>
        <p className="muted path-label">{props.path}</p>
        <div className="row editor-file-actions">
          <button type="button" className="text-button" onClick={() => download()}>{t("下载备份")}</button>
          {revision.value && <button type="button" className="text-button danger"
            disabled={busy.value || translating.value || settingsDirty.value} onClick={() => remove()}>{t("删除内容")}</button>}
        </div>
      </details>;
    }
    function autosaveControl() {
      return element(
        "label",
        { className: classes("autosave-control"), hidden: isThread && !threadAdvanced.value },
        element("span", null, t("自动保存")),
        element(
          "select",
          {
            value: autosaveSeconds.value ?? "",
            "aria-label": t("自动保存间隔"),
            onChange: domEvent(($event: Event) => {
              autosaveSeconds.value = modelValue(
                $event.target as HTMLSelectElement,
                autosaveSeconds.value,
              );
            }),
          },
          element("option", { value: 0 }, t("已关闭")),
          element("option", { value: 30 }, t("每 30 秒")),
          element("option", { value: 300 }, t("每 5 分钟")),
          element("option", { value: 1800 }, t("每 30 分钟")),
        ),
      );
    }
    const richEditorHeight = props.embedded ? 180 : isThread ? 360 : 560;
    onBeforeUnmount(() => {
      removeBackupListeners();
      flush();
      backup.cancel();
      alive = false;
      destroyEditor(false);
      emit("dirty", false);
    });
    return () =>
      loading.value
        ? element(LoadingState, { label: "正在载入文稿…" })
        : !ready.value
          ? element(
              ErrorNotice,
              { source: "DocumentEditor", message: error.value },
              " ",
              element(
                "button",
                {
                  className: classes("text-button"),
                  onClick: domEvent(($event: Event) => {
                    loadDocument();
                  }),
                },
                t("重试"),
              ),
            )
          : element(
              "section",
              {
                "data-article-tab": articleTabs ? articleTab.value : undefined,
                className: classes("editor-page", {
                  "thread-editor": isThread,
                  "article-editor": articleTabs,
                  "editing-page-settings": isPage && pageTab.value === "settings",
                  "embedded-editor": props.embedded,
                }),
              },
              !props.embedded
                ? element(
                    "div",
                    { className: classes("page-heading") },
                    element(
                      "div",
                      null,
                      element(
                        "h1",
                        null,
                        isThread
                          ? String(values.value.title || "").trim() || t(revision.value ? "编辑动态" : "新动态")
                          : isTopic
                            ? String(values.value.title || "").trim() || t(revision.value ? "编辑话题" : "新建话题")
                            : values.value.title || t("未命名内容"),
                      ),
                      isThread && <span className={classes("badge thread-title-state", { draft: values.value.draft })}>
                        {t(values.value.draft ? "草稿" : "可发布")}
                      </span>,
                      !articleTabs && fileActions(),
                    ),
                    pageTab.value === "content" && element(
                      "div",
                      { className: classes("row editor-save-actions") },
                      !articleTabs && autosaveControl(),
                      saveAction(),
                    ),
                  )
                : null,
              autosaveSeconds.value && (pageTab.value === "content" || autosavePaused.value) && (!isThread || threadAdvanced.value || autosavePaused.value)
                ? element(
                    "p",
                    { role: "status", className: classes("autosave-status") },
                    autosavePaused.value
                      ? t(
                          "自动保存已暂停，请检查错误后手动保存或重新选择间隔。",
                        )
                      : autosaveLast.value
                        ? t("自动保存于 {time}", { time: autosaveLast.value })
                        : t("自动保存已开启；新内容首次保存为草稿。"),
                  )
                : null,
              savedBranch.value ? element("code", { className: "saved-branch" }, savedBranch.value) : null,
              error.value
                ? element(
                    ErrorNotice,
                    { source: "DocumentEditor", message: error.value },
                    " ",
                    t(
                      "编辑内容已保留。如有版本冲突，请先下载备份，再重新打开文件合并。",
                    ),
                  )
                : null,
              message.value && !publishing.value
                ? message.value === "浏览器草稿备份不可用，请及时保存或下载。" || message.value === "内容已保存，但时间信息刷新失败。重新打开可查看。"
                  ? element(ErrorNotice, { source: "DocumentEditor", message: message.value })
                  : element(
                      Toast,
                      { key: t(message.value) },
                      t(message.value),
                    )
                : null,
              recovery.value
                ? element(
                    "div",
                    {
                      role: "status",
                      className: classes("notice row", {
                        "composer-recovery": props.embedded,
                      }),
                    },
                    element("span", null, t("发现本地草稿备份。"), " ", t("恢复或丢弃备份前，新的修改不会自动备份。")),
                    element(
                      "button",
                      {
                        className: classes("text-button"),
                        disabled: busy.value,
                        onClick: domEvent(($event: Event) => {
                          restore();
                        }),
                      },
                      t("恢复草稿"),
                    ),
                    element(
                      "button",
                      {
                        className: classes("text-button"),
                        disabled: busy.value,
                        onClick: domEvent(($event: Event) => {
                          discardBackup();
                          scheduleBackup();
                        }),
                      },
                      t("丢弃备份"),
                    ),
                  )
                : null,
              articleTabs && <div className="article-editor-tabs" role="group" aria-label={t("编辑内容")}>
                <button type="button" aria-pressed={articleTab.value === "body"}
                  onClick={() => { articleTab.value = "body"; }}>{t("正文编辑")}</button>
                <button type="button" aria-pressed={articleTab.value === "properties"}
                  onClick={() => { articleTab.value = "properties"; }}>{t("属性")}</button>
              </div>,
              supportsTranslation && (!props.embedded || revision.value) && (!isThread || threadAdvanced.value || translating.value)
                ? element(LocalizedContentContext, {
                    kind: isTopic
                      ? "topic"
                      : isThread
                        ? "thread"
                        : isCollection
                          ? "collection"
                          : isPage
                            ? "page"
                            : "article",
                    path: props.path,
                    revision: revision.value,
                    switchMenu: articleTabs,
                    dirty: dirty.value,
                    busy: busy.value,
                    onWorking: (($event) => {
                      translating.value = $event;
                    }) satisfies EventHandler<
                      typeof LocalizedContentContext,
                      "onWorking"
                    >,
                    onOpen: ((path, initial, initialBody) =>
                      emit(
                        "open",
                        path,
                        initial,
                        initialBody,
                      )) satisfies EventHandler<
                      typeof LocalizedContentContext,
                      "onOpen"
                    >,
                  })
                : null,
              isPage
                ? element(
                    "div",
                    { className: classes("page-editor-tabs") },
                    element(
                      "button",
                      {
                        "aria-pressed": pageTab.value === "content",
                        className: classes({
                          active: pageTab.value === "content",
                        }),
                        onClick: domEvent(($event: Event) => {
                          pageTab.value = "content";
                        }),
                      },
                      t("正文与属性"),
                    ),
                    element(
                      "button",
                      {
                        disabled: busy.value,
                        "aria-pressed": pageTab.value === "settings",
                        className: classes({
                          active: pageTab.value === "settings",
                        }),
                        onClick: domEvent(($event: Event) => {
                          showPageSettings();
                        }),
                      },
                      t("页面设置"),
                      settingsDirty.value
                        ? ` ${t("未保存")}`
                        : null,
                    ),
                  )
                : null,
              isPage && settingsOpened.value
                ? element(
                    "div",
                    {
                      inert: busy.value,
                      className: classes("page-settings-pane"),
                      style: Object.assign(
                        {},
                        {
                          display:
                            pageTab.value === "settings" ? undefined : "none",
                        },
                      ),
                    },
                    !revision.value || templateChanged.value
                      ? element(
                          "p",
                          { className: classes("notice") },
                          t("请先保存页面内容与模板，再编辑对应的页面设置。"),
                        )
                      : documentLanguage.value
                        ? element(PageSettings, {
                            key: savedTemplate.value,
                            layout: savedTemplate.value,
                            body: originalBody.value,
                            language: documentLanguage.value,
                            onExit: (() => emit("exit")) satisfies EventHandler<typeof PageSettings, "onExit">,
                            onDirty: (($event) => {
                              settingsDirty.value = $event;
                            }) satisfies EventHandler<
                              typeof PageSettings,
                              "onDirty"
                            >,
                          })
                        : element(
                            "p",
                            { className: classes("notice") },
                            t("正在确认内容语言，确认后可编辑页面设置。"),
                            " ",
                            element(
                              "button",
                              {
                                className: classes("text-button"),
                                onClick: domEvent(($event: Event) => {
                                  loadChoices(true);
                                }),
                              },
                              t("重试"),
                            ),
                          ),
                  )
                : null,
              isPage && pageTab.value === "content"
                ? element(
                    "p",
                    { className: classes("editor-hint") },
                    t(
                      pageProfile(String(values.value.layout || ""), body.value)
                        .description,
                    ),
                  )
                : null,
              isLocalized && !props.embedded
                ? element(
                    "p",
                    { className: classes("editor-hint") },
                    t("保存写入仓库，完成网站构建与部署后才会上线。"),
                  )
                : null,
              isLocalized && props.initialBody !== undefined && !revision.value
                ? element(
                    "p",
                    { className: classes("notice") },
                    t("这是译文草稿，已复制原文。请完成翻译后再发布。"),
                  )
                : null,
              isThread && !props.embedded && <div className="thread-view-controls">
                <div className="thread-tabs" role="group" aria-label={t("编辑动态")}>
                  <button type="button" aria-pressed={threadTab.value === "body"} onClick={() => { threadTab.value = "body"; }}>{t("正文")}</button>
                  <button type="button" aria-pressed={threadTab.value === "properties"} onClick={() => { threadTab.value = "properties"; }}>{t("属性")}</button>
                </div>
                <button type="button" className="thread-drawer-toggle" aria-expanded={propertiesOpen.value}
                  onClick={() => { propertiesOpen.value = !propertiesOpen.value; }}>
                  <Icon name="sliders" size={16} />{t("内容属性")}
                </button>
              </div>,
              element(
                "div",
                {
                  inert: busy.value && !autosaving.value,
                  className: classes("editor-layout"),
                  "data-thread-tab": isThread && !props.embedded ? threadTab.value : undefined,
                  "data-properties-closed": isThread && !props.embedded && !propertiesOpen.value ? "" : undefined,
                  style: Object.assign(
                    {},
                    {
                      display:
                        !isPage || pageTab.value === "content"
                          ? undefined
                          : "none",
                    },
                  ),
                },
                element(
                  "div",
                  { className: classes("card writing-card") },
                  !isThread
                    ? element(
                        "label",
                        {
                          className: classes("field field-inline title-field"),
                        },
                        element("span", null, t("标题")),
                        element("input", {
                          value: values.value.title ?? "",
                          required: isTopic,
                          placeholder: t("为这篇内容写一个标题…"),
                          onInput: domEvent(($event: Event) => {
                            values.value.title = (
                              $event.target as HTMLInputElement
                            ).value;
                          }),
                        }),
                      )
                    : null,
                  !isThread
                    ? element(
                        "div",
                        { className: classes("field summary-field") },
                        element(
                          "div",
                          { className: classes("summary-heading") },
                          element(
                            "label",
                            { htmlFor: "article-description" },
                            t("摘要"),
                          ),
                          element(
                            "button",
                            {
                              type: "button",
                              disabled:
                                busy.value ||
                                !body.value.trim() ||
                                !documentLanguage.value,
                              className: classes("text-button ai-action"),
                              onClick: domEvent(($event: Event) => {
                                openAi("summary");
                              }),
                            },
                            "✦ ",
                            t("AI 摘要"),
                          ),
                        ),
                        element("textarea", {
                          id: "article-description",
                          value: String(values.value.description ?? ""),
                          rows: "3",
                          placeholder: t("用一两句话介绍这篇内容"),
                          onInput: domEvent(($event: Event) => {
                            values.value.description = (
                              $event.target as HTMLTextAreaElement
                            ).value;
                          }),
                        }),
                      )
                    : null,
                  element(
                    "div",
                    {
                      hidden: isThread && !threadAdvanced.value && mode.value === "source",
                      className: classes("editor-tabs", {
                        "composer-mode-tabs": props.embedded,
                      }),
                    },
                    element(
                      "button",
                      {
                        "aria-pressed": mode.value === "source",
                        className: classes({ active: mode.value === "source" }),
                        onClick: domEvent(($event: Event) => {
                          changeMode("source");
                        }),
                      },
                      "markdown",
                    ),
                    element(
                      "button",
                      {
                        disabled: shortcode.value,
                        "aria-pressed": mode.value === "rich",
                        className: classes({ active: mode.value === "rich" }),
                        onClick: domEvent(($event: Event) => {
                          changeMode("rich");
                        }),
                      },
                      t("可视化编辑"),
                    ),
                    element(
                      "button",
                      {
                        "aria-pressed": mode.value === "preview",
                        className: classes({
                          active: mode.value === "preview",
                        }),
                        onClick: domEvent(($event: Event) => {
                          changeMode("preview");
                        }),
                      },
                      t("预览"),
                    ),
                    !props.embedded
                      ? element(
                          "button",
                          {
                            disabled: busy.value || mode.value !== "source",
                            title:
                              mode.value !== "source"
                                ? t("切换到 Markdown 源码后插入图片")
                                : t("从仓库选择图片插入正文"),
                            onClick: domEvent(($event: Event) => {
                              chooseImage();
                            }),
                          },
                          t("图片"),
                        )
                      : null,
                    element(
                      "span",
                      { className: classes("muted small") },
                      t("{count} 字符", { count: wordCount.value }),
                    ),
                  ),
                  shortcode.value
                    ? element(
                        "p",
                        { className: classes("editor-hint") },
                        t("包含 shortcode，使用源码编辑以保留原始结构。"),
                      )
                    : null,
                  mode.value === "source"
                    ? element("textarea", {
                        ref: attachSource,
                        value: body.value ?? "",
                        "aria-label": t(isThread ? "动态正文" : "Markdown 正文"),
                        placeholder: t(
                          props.embedded
                            ? "此刻，有什么想分享？"
                            : "从这里开始书写…",
                        ),
                        spellCheck: "false",
                        className: classes("markdown-source"),
                        onInput: domEvent(($event: Event) => {
                          body.value = (
                            $event.target as HTMLInputElement
                          ).value;
                        }),
                      })
                    : mode.value === "rich"
                      ? element(
                          "div",
                          null,
                          richLoading.value
                            ? element("div", {
                                className: "rich-editor-loading",
                                style: { height: richEditorHeight },
                              }, element(LoadingState, { label: "正在加载可视化编辑器…" }))
                            : null,
                          element("div", {
                            ref: domRef(editorElement),
                            "aria-busy": richLoading.value,
                            onInput: domEvent(($event: Event) => {
                              readRichSoon();
                            }),
                            onClick: domEvent(($event: Event) => {
                              readRichSoon();
                            }),
                          }),
                        )
                      : element(
                          "div",
                          null,
                          element(
                            "p",
                            { className: classes("editor-hint") },
                            t(
                              "这里只预览 Markdown；shortcode 和主题页面请在 Astro 网站预览中查看。",
                            ),
                          ),
                          element("article", {
                            dangerouslySetInnerHTML: { __html: preview.value },
                            className: classes("markdown-preview"),
                          }),
                        ),
                  element(
                    "div",
                    { className: classes("list-footer") },
                    dirty.value
                      ? t("有未保存的更改，已在此浏览器备份")
                      : t(revision.value ? "已保存" : "尚未保存"),
                  ),
                ),
                props.embedded ? element(
                  "div",
                  {
                    "aria-label": t("动态设置"),
                    className: classes("composer-tools"),
                  },
                  element(
                    "button",
                    {
                      disabled: busy.value || mode.value !== "source",
                      title:
                        mode.value !== "source"
                          ? t("切换到 Markdown 源码后插入图片")
                          : t("从仓库选择图片插入正文"),
                      className: classes("composer-tool"),
                      onClick: domEvent(($event: Event) => {
                        chooseImage();
                      }),
                    },
                    element(Icon, { name: "image", size: 17 }),
                    t("图片"),
                  ),
                  element(ChoiceSelect, {
                    compact: true,
                    icon: "tag",
                    ...termCreation("taxonomies.tags"),
                    modelValue: values.value["taxonomies.tags"] || [],
                    options: choices.value["taxonomies.tags"] || [],
                    disabled: busy.value || choicesLoading.value,
                    name: "taxonomies.tags",
                    label: t("标签"),
                    onUpdateModelValue: (($event) => {
                      values.value["taxonomies.tags"] = $event;
                    }) satisfies EventHandler<
                      typeof ChoiceSelect,
                      "onUpdateModelValue"
                    >,
                  }),
                  element(SelectionField, {
                    ...topicSelection.value,
                    multiple: true,
                    compact: true,
                    icon: "hash",
                    modelValue: values.value["extra.topics"] || [],
                    options: topicChoices.value,
                    disabled:
                      busy.value ||
                      choicesLoading.value ||
                      !!choicesError.value,
                    name: "extra.topics",
                    label: t("话题"),
                    onUpdateModelValue: (($event) => {
                      values.value["extra.topics"] = $event;
                    }) satisfies EventHandler<
                      typeof SelectionField,
                      "onUpdateModelValue"
                    >,
                  }),
                  <ContentGroupToggle className="composer-tool composer-more" expanded={threadAdvanced.value}
                    onClick={() => { threadAdvanced.value = !threadAdvanced.value; }}>
                    {t("更多选项")}
                  </ContentGroupToggle>,
                  <button type="button" className="primary composer-send"
                    disabled={emptyThread.value || busy.value || translating.value || creatingTopic.value || aiWorking.value || saveMode.value === "branch"}
                    title={t(canPublishThread.value ? "发布动态" : "设为可发布")}
                    onClick={() => {
                      if (canPublishThread.value) void publishThread();
                      else void save({ draft: false });
                    }}>
                    {t(canPublishThread.value ? "发布" : "设为可发布")}
                  </button>,
                ) : null,
                element(
                  "aside",
                  {
                    className: classes("editor-aside"),
                    style: Object.assign(
                      {},
                      {
                        display:
                          !props.embedded ||
                          threadAdvanced.value ||
                          trackedTranslation.value
                            ? undefined
                            : "none",
                      },
                    ),
                  },
                  element(
                    "div",
                    {
                      className: classes("card metadata-card", {
                        "thread-properties-panel": props.embedded,
                      }),
                    },
                    !props.embedded ? element("h2", null, t("内容属性")) : null,
                    articleTabs && fileActions(),
                    articleTabs && autosaveControl(),
                    isLocalized && <div className="row thread-status-actions">
                      <button type="button" className="text-button" disabled={busy.value || emptyThread.value}
                        onClick={() => void save({ draft: values.value.draft === false })}>
                        {t(values.value.draft === false ? "转为草稿" : "设为可发布")}
                      </button>
                      {isThread && !props.embedded && canPublishThread.value &&
                        <button type="button" className="text-button" disabled={busy.value || emptyThread.value}
                          onClick={() => void publishThread()}>{t("发布动态")}</button>}
                    </div>,
                    !isLocalized
                      ? element(
                          "label",
                          {
                            className: classes(
                              "field checkbox-field form-switch",
                            ),
                          },
                          element("input", {
                            checked: !!values.value.draft,
                            type: "checkbox",
                            role: "switch",
                            disabled: busy.value,
                            onChange: domEvent(($event: Event) => {
                              values.value.draft = (
                                $event.target as HTMLInputElement
                              ).checked;
                            }),
                          }),
                          element("span", null, t("保留为草稿")),
                        )
                      : null,
                    isLocalized && !props.embedded
                      ? element(
                          Fragment,
                          null,
                          !isThread && element(
                            "span",
                            {
                              className: classes("badge", {
                                draft: values.value.draft,
                              }),
                            },
                            t(values.value.draft ? "草稿" : nonDraftStatusLabel(isThread)),
                          ),
                          isThread && !props.embedded
                            ? <ContentGroupToggle className="text-button thread-advanced" expanded={threadAdvanced.value}
                                onClick={() => { threadAdvanced.value = !threadAdvanced.value; }}>
                                {t("更多选项")}
                              </ContentGroupToggle>
                            : null,
                          isThread && threadAdvanced.value
                            ? element(
                                "label",
                                { className: classes("field field-inline") },
                                element("span", null, t("标题（可选）")),
                                element("input", {
                                  value: values.value.title ?? "",
                                  onInput: domEvent(($event: Event) => {
                                    values.value.title = (
                                      $event.target as HTMLInputElement
                                    ).value;
                                  }),
                                }),
                              )
                            : null,
                        )
                      : null,
                    props.embedded
                      ? element(
                          Fragment,
                          null,
                          element(
                            "div",
                            { className: classes("thread-properties-heading") },
                            element("h3", null, t("发布设置")),
                            element(
                              "span",
                              {
                                className: classes("thread-properties-state", {
                                  draft: values.value.draft,
                                }),
                              },
                              element("i", { "aria-hidden": "true" }),
                              t(values.value.draft ? "草稿" : nonDraftStatusLabel(isThread)),
                            ),
                          ),
                          element(
                            "div",
                            {
                              className: classes("thread-properties-fields"),
                              style: Object.assign(
                                {},
                                {
                                  display: threadAdvanced.value
                                    ? undefined
                                    : "none",
                                },
                              ),
                            },
                            element(
                              "label",
                              {
                                className: classes(
                                  "field field-inline thread-title-field",
                                ),
                              },
                              element("span", null, t("标题")),
                              element("input", {
                                value: values.value.title ?? "",
                                placeholder: t("可选，给这条动态起个标题"),
                                onInput: domEvent(($event: Event) => {
                                  values.value.title = (
                                    $event.target as HTMLInputElement
                                  ).value;
                                }),
                              }),
                            ),
                            element(PublicationDateField, {
                              modelValue: values.value.date,
                              disabled: busy.value,
                              onUpdateModelValue: (($event) => {
                                values.value.date = $event;
                              }) satisfies EventHandler<
                                typeof PublicationDateField,
                                "onUpdateModelValue"
                              >,
                            }),
                          ),
                          element(
                            "div",
                            {
                              className: classes("thread-properties-switches"),
                              style: Object.assign(
                                {},
                                {
                                  display: threadAdvanced.value
                                    ? undefined
                                    : "none",
                                },
                              ),
                            },
                            element(
                              "label",
                              {
                                className: classes(
                                  "field checkbox-field form-switch thread-property-toggle",
                                ),
                              },
                              element("input", {
                                type: "checkbox",
                                role: "switch",
                                "aria-label": t("允许评论"),
                                checked: !values.value["extra.disable_comment"],
                                onChange: domEvent(($event: Event) => {
                                  values.value["extra.disable_comment"] = !(
                                    $event.target as HTMLInputElement
                                  ).checked;
                                }),
                              }),
                              element("span", null, t("允许评论")),
                            ),
                            element(
                              "label",
                              {
                                className: classes(
                                  "field checkbox-field form-switch thread-property-toggle",
                                ),
                              },
                              element("input", {
                                checked: !!values.value["extra.ai_translation"],
                                type: "checkbox",
                                role: "switch",
                                "aria-label": t("AI 翻译"),
                                onChange: domEvent(($event: Event) => {
                                  values.value["extra.ai_translation"] = (
                                    $event.target as HTMLInputElement
                                  ).checked;
                                }),
                              }),
                              element("span", null, t("AI 翻译")),
                            ),
                          ),
                        )
                      : null,
                    supportsTranslation
                      ? element(
                          Fragment,
                          null,
                          !props.embedded
                            ? element(
                                "label",
                                {
                                  className: classes(
                                    "field checkbox-field form-switch",
                                  ),
                                },
                                element("input", {
                                  checked:
                                    !!values.value["extra.ai_translation"],
                                  type: "checkbox",
                                  role: "switch",
                                  onChange: domEvent(($event: Event) => {
                                    values.value["extra.ai_translation"] = (
                                      $event.target as HTMLInputElement
                                    ).checked;
                                  }),
                                }),
                                element("span", null, t("AI 翻译")),
                              )
                            : null,

                          aiEditPrompt.value
                            ? element(
                                "div",
                                {
                                  role: "status",
                                  className: classes("notice ai-review"),
                                },
                                element(
                                  "p",
                                  null,
                                  t("你已修改 AI 译文，是否保留 AI 翻译标识？"),
                                ),
                                element(
                                  "div",
                                  { className: classes("row") },
                                  element(
                                    "button",
                                    {
                                      className: classes("text-button"),
                                      onClick: domEvent(($event: Event) => {
                                        chooseAiLabel(true);
                                      }),
                                    },
                                    t("保留 AI 标识"),
                                  ),
                                  element(
                                    "button",
                                    {
                                      className: classes("text-button"),
                                      onClick: domEvent(($event: Event) => {
                                        chooseAiLabel(false);
                                      }),
                                    },
                                    t("取消 AI 标识"),
                                  ),
                                ),
                              )
                            : null,
                          trackedTranslation.value
                            ? element(
                                "div",
                                { className: classes("ai-review") },
                                element(
                                  "span",
                                  {
                                    className: classes("badge", {
                                      draft:
                                        !values.value[
                                          "extra.translation_reviewed"
                                        ],
                                    }),
                                  },
                                  t(
                                    values.value["extra.translation_reviewed"]
                                      ? "译文已审核"
                                      : "译文待审核",
                                  ),
                                ),
                                !values.value["extra.translation_reviewed"]
                                  ? element(
                                      "button",
                                      {
                                        disabled:
                                          aiEditPrompt.value || busy.value,
                                        className: classes("text-button"),
                                        onClick: domEvent(($event: Event) => {
                                          reviewTranslation();
                                        }),
                                      },
                                      t("确认已审核译文"),
                                    )
                                  : null,
                                element(
                                  "p",
                                  { className: classes("muted small") },
                                  t(
                                    "请检查准确性与格式；修改译文后需要重新审核。",
                                  ),
                                ),
                              )
                            : null,
                        )
                      : null,
                    choicesError.value
                      ? element(
                          ErrorNotice,
                          { source: "DocumentEditor", message: choicesError.value, prefix: t("选项载入失败：") },
                          " ",
                          element(
                            "button",
                            {
                              className: classes("text-button"),
                              onClick: domEvent(($event: Event) => {
                                loadChoices(true);
                              }),
                            },
                            t("重试选项"),
                          ),
                        )
                      : null,
                    isTopic
                      ? element(
                          "div",
                          { className: classes("topic-timestamps") },
                          element(
                            "p",
                            null,
                            element("span", null, t("创建时间")),
                            element(
                              "time",
                              null,
                              values.value.date || t("首次保存后生成"),
                            ),
                          ),
                          element(
                            "p",
                            null,
                            element("span", null, t("资料更新时间")),
                            element(
                              "time",
                              null,
                              values.value.updated || t("首次保存后生成"),
                            ),
                          ),
                          element(
                            "p",
                            { className: classes("muted small") },
                            t(
                              "时间由系统维护。修改话题资料不会提高话题的内容活跃时间。",
                            ),
                          ),
                        )
                      : null,
                    isThread && element(ArticleReferences, {
                      modelValue: values.value["extra.references"],
                      items: topicItems.value,
                      language: documentLanguage.value,
                      disabled: busy.value || choicesLoading.value,
                      onUpdateModelValue: (references: Json) => { values.value["extra.references"] = references; },
                    }),
                    supportsTopics && !props.embedded
                      ? element(SelectionField, {
                          ...topicSelection.value,
                          multiple: true,
                          modelValue: values.value["extra.topics"] || [],
                          options: topicChoices.value,
                          disabled:
                            busy.value ||
                            choicesLoading.value ||
                            !!choicesError.value,
                          name: "extra.topics",
                          label: t("关联话题"),

                          onUpdateModelValue: (($event) => {
                            values.value["extra.topics"] = $event;
                          }) satisfies EventHandler<
                            typeof SelectionField,
                            "onUpdateModelValue"
                          >,
                        })
                      : null,
                    renderList(
                      isThread && !threadAdvanced.value
                        ? []
                        : visibleFields.value.filter(
                            (field) =>
                              !props.embedded ||
                              ![
                                "taxonomies.tags",
                                "date",
                                "extra.disable_comment",
                              ].includes(field.path),
                          ),
                    ).map((field) =>
                      element(
                        Fragment,
                        { key: field.path },
                        field.kind === "structured"
                          ? element(ChoiceSelect, {
                              ...termCreation(field.path),
                              modelValue:
                                values.value[field.path] ?? field.default,
                              options: choices.value[field.path] || [],
                              disabled: choicesLoading.value,
                              name: field.path,
                              label: t(field.label),
                              hint: t("在「标签与分类」中管理选项。"),
                              onUpdateModelValue: (($event) => {
                                values.value[field.path] = $event;
                              }) satisfies EventHandler<
                                typeof ChoiceSelect,
                                "onUpdateModelValue"
                              >,
                            })
                          : documentChoices[field.path]
                            ? element(SelectionField, {
                                modelValue: field.path === "generate_feeds" ? String(values.value[field.path] ?? "inherit") : values.value[field.path],
                                options: selectOptions(field.path),
                                name: field.path,
                                label: t(field.label),
                                disabled:
                                  field.path === "layout" &&
                                  settingsDirty.value,
                                hint:
                                  field.path === "layout" && settingsDirty.value
                                    ? t("请先保存页面设置，再更换模板。")
                                    : field.path !== "generate_feeds" && !values.value[field.path]
                                      ? t("留空时使用站点默认设置。")
                                      : undefined,
                                onUpdateModelValue: (($event) => {
                                  if (field.path === "generate_feeds") {
                                    values.value[field.path] = $event === "inherit" ? null : $event === "true";
                                  } else {
                                    values.value[field.path] = $event;
                                  }
                                }) satisfies EventHandler<
                                  typeof SelectionField,
                                  "onUpdateModelValue"
                                >,
                              })
                            : isThread && field.path === "date"
                              ? element(PublicationDateField, {
                                  modelValue: values.value.date,
                                  disabled: busy.value,
                                  onUpdateModelValue: (($event) => {
                                    values.value.date = $event;
                                  }) satisfies EventHandler<
                                    typeof PublicationDateField,
                                    "onUpdateModelValue"
                                  >,
                                })
                              : element(FormField, {
                                  modelValue: values.value[field.path] ?? field.default,
                                  name: field.path,
                                  label:
                                    isTopic && field.path === "extra.cover"
                                      ? t("话题封面")
                                      : t(field.label),
                                  kind: field.kind,
                                  hint: isSection && field.path === "slug"
                                    ? t("只填写这一层的网址标识，例如 music。留空使用目录名。下级自动生成的网址也会变化，手动设置的 path 优先。")
                                    : article && field.path === "path"
                                      ? t("留空时，保存会自动生成发布日期和 5 个随机小写字母组成的路径，例如 2026-11-12-dysgd。")
                                      : t(field.hint),
                                  documentPath: props.path,
                                  required:
                                    field.path === "date" &&
                                    !isSection &&
                                    !article &&
                                    !isPage,
                                  onUpdateModelValue: (($event) => {
                                    if (article && field.path === "date") dateEdits.value++;
                                    values.value[field.path] = $event;
                                  }) satisfies EventHandler<
                                    typeof FormField,
                                    "onUpdateModelValue"
                                  >,
                                }),
                        article && field.path === "date" && <small className="muted">{t("未指定日期时，每次保存都会使用当前时间作为发布时间。")}</small>,
                        field.path === "extra.cover" && !isTopic
                          ? element(
                              "button",
                              {
                                type: "button",
                                disabled:
                                  busy.value ||
                                  !String(
                                    values.value.description || "",
                                  ).trim() ||
                                  !documentLanguage.value,
                                title: !String(
                                  values.value.description || "",
                                ).trim()
                                  ? t("请先填写或生成摘要")
                                  : undefined,
                                className: classes("secondary ai-cover-action"),
                                onClick: domEvent(($event: Event) => {
                                  openAi("cover");
                                }),
                              },
                              "✦ ",
                              t("AI 生成封面"),
                            )
                          : null,
                      ),
                    ),
                  ),
                ),
              ),
              props.embedded
                ? element(
                    "div",
                    { className: classes("composer-footer"), hidden: !threadAdvanced.value && !dirty.value && !busy.value && !branchPending.value },
                    element(
                      "div",
                      { className: classes("composer-publish") },
                      autosaveControl(),
                      saveAction(),
                    ),
                  )
                : null,
              props.embedded && threadAdvanced.value
                ? element(
                    "div",
                    { className: classes("composer-secondary-actions") },
                    element(
                      "span",
                      { className: classes("muted small") },
                      dirty.value
                        ? t("有未保存的更改，已在此浏览器备份")
                        : t(revision.value ? "已保存" : "尚未保存"),
                    ),
                    element(
                      "button",
                      {
                        className: classes("text-button"),
                        onClick: domEvent(($event: Event) => {
                          download();
                        }),
                      },
                      t("下载备份"),
                    ),
                    revision.value
                      ? element(
                          "button",
                          {
                            disabled: busy.value || translating.value,
                            className: classes("text-button danger"),
                            onClick: domEvent(($event: Event) => {
                              remove();
                            }),
                          },
                          t("删除内容"),
                        )
                      : null,
                    element(
                      "details",
                      { className: classes("composer-file") },
                      element(ContentGroupSummary, null, t("文件位置")),
                      element(
                        "p",
                        { className: classes("muted path-label") },
                        props.path,
                      ),
                    ),
                  )
                : null,
              aiDialog.value
                ? element(AiAssistant, {
                    kind: aiDialog.value,
                    title: String(values.value.title || ""),
                    text: aiSource.value,
                    language: documentLanguage.value,
                    path: props.path,
                    onWorking: (($event) => {
                      aiWorking.value = $event;
                    }) satisfies EventHandler<typeof AiAssistant, "onWorking">,
                    onSummary: (($event) => {
                      values.value.description = $event;
                    }) satisfies EventHandler<typeof AiAssistant, "onSummary">,
                    onCover: applyAiCover satisfies EventHandler<
                      typeof AiAssistant,
                      "onCover"
                    >,
                    onClose: (() => {
                      aiDialog.value = undefined;
                      aiWorking.value = false;
                    }) satisfies EventHandler<typeof AiAssistant, "onClose">,
                  })
                : null,
              publishing.value
                ? element(WorkspacePanel, {
                    publishPath: props.path,
                    onClose: (pushed: boolean) => {
                      publishing.value = false;
                      if (pushed && alive && !dirty.value && session.value?.identity.id === owner) emit("published", props.path);
                      message.value = pushed ? "动态已发送到仓库" : "动态已保存在工作区。";
                    },
                  })
                : null,
              deleteDialog.value
                ? element(DeleteContentDialog, {
                    path: props.path,
                    title: contentLabel(body.value, values.value.title),
                    revision: revision.value,
                    unsaved: dirty.value,
                    onWorking: (($event) => {
                      busy.value = $event;
                    }) satisfies EventHandler<
                      typeof DeleteContentDialog,
                      "onWorking"
                    >,
                    onClose: (() => {
                      deleteDialog.value = false;
                    }) satisfies EventHandler<
                      typeof DeleteContentDialog,
                      "onClose"
                    >,
                    onDeleted: deleted satisfies EventHandler<
                      typeof DeleteContentDialog,
                      "onDeleted"
                    >,
                  })
                : null,
              imagePicker.value
                ? element(MediaPicker, {
                    mode: "document",
                    documentPath: props.path,
                    onSelect: insertImage satisfies EventHandler<
                      typeof MediaPicker,
                      "onSelect"
                    >,
                    onClose: (() => {
                      imagePicker.value = false;
                    }) satisfies EventHandler<typeof MediaPicker, "onClose">,
                  })
                : null,
            );
  },
  {},
);
export default DocumentEditor;
