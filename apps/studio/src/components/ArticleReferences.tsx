import { ContentStatus } from "./design/StatusBadge";
import { ErrorNotice } from "./ErrorNotice";
import type { ArticleSummary, Json } from "../../shared/types";
import { languageName, t } from "../i18n";
import { followChoiceChange } from "../choice-focus";
import { createBusinessModal } from "../modal-layer";
import {
  classes,
  component,
  domEvent,
  preventSearchSubmit,
  domRef,
  element,
  Fragment,
  portal,
  renderList,
  type StudioComponent,
} from "../react-component";
import { computed, onBeforeUnmount, ref, useId, watch } from "../reactivity";
import Icon from "./Icon";

type Props = {
  modelValue: Json | undefined;
  items: ArticleSummary[];
  language: string;
  disabled?: boolean;
  compact?: boolean;
};
type Events = { "update:modelValue": [value: Json] };
const ArticleReferences: StudioComponent<Props, Events> = component<
  Props,
  Events
>(
  "ArticleReferences",
  (props, emit, expose) => {
    type Reference =
      | { kind: "internal"; path: string }
      | { kind: "external"; url: string; title: string };
    const id = useId(),
      dialog = ref<HTMLDialogElement>(),
      trigger = ref<HTMLButtonElement>(),
      chips = ref<HTMLUListElement>();
    const opened = ref(false),
      mode = ref<"internal" | "external">("internal"),
      search = ref(""),
      selected = ref(""),
      url = ref(""),
      title = ref(""),
      error = ref("");
    const references = computed(() =>
      Array.isArray(props.modelValue) ? (props.modelValue as Reference[]) : [],
    );
    const key = (item: ArticleSummary) =>
      (item.translationKey || item.path).replace(/^content\//, "");
    const articles = computed(() => {
      const grouped = new Map<string, ArticleSummary>();
      for (const item of props.items.filter(
        (item) =>
          (item.kind === "article" ||
            (item.kind === "collection" &&
              !item.path.startsWith("content/collections/album/"))) &&
          !/\/_index(?:\.[^.]+)?\.md$/.test(item.path) &&
          !item.error,
      )) {
        const current = grouped.get(key(item));
        if (!current || item.lang === props.language)
          grouped.set(key(item), item);
      }
      return [...grouped.values()].sort(
        (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0),
      );
    });
    const linkedArticles = computed(() => new Set(references.value.flatMap(reference =>
      reference.kind === "internal" ? [reference.path] : [])));
    const filtered = computed(() =>
      articles.value.filter((item) =>
        [item.title, item.path, ...item.tags]
          .join(" ")
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
      ),
    );
    const visibleChoice = computed(() =>
      filtered.value.find((item) => key(item) === selected.value && !linkedArticles.value.has(key(item))),
    );
    function label(reference: Reference) {
      return reference.kind === "external"
        ? reference.title || reference.url
        : articles.value.find((item) => key(item) === reference.path)?.title ||
            reference.path;
    }
    const unavailable = computed(() => !!props.disabled || references.value.length >= 12);
    const modal = createBusinessModal(() => dialog.value, () => opened.value && !unavailable.value);
    function open() {
      if (unavailable.value) return;
      search.value = "";
      selected.value = "";
      url.value = "";
      title.value = "";
      error.value = "";
      opened.value = true;
      modal.open();
    }
    function close() {
      modal.close();
      opened.value = false;
      trigger.value?.focus();
    }
    function add() {
      if (unavailable.value) return;
      let reference: Reference;
      if (mode.value === "internal") {
        if (!visibleChoice.value) return;
        reference = { kind: "internal", path: selected.value };
      } else {
        try {
          const parsed = new URL(url.value.trim());
          if (
            !["https:", "http:"].includes(parsed.protocol) ||
            parsed.username ||
            parsed.password
          )
            throw new Error();
          reference = {
            kind: "external",
            url: parsed.href,
            title: title.value.trim() || parsed.hostname,
          };
        } catch {
          error.value = "请输入有效的 http 或 https 文章地址";
          return;
        }
      }
      if (reference.kind === "external" && references.value.some(item =>
        item.kind === "external" && item.url === reference.url)) {
        error.value = "已添加此引用";
        return;
      }
      const fillsList = references.value.length === 11;
      emit("update:modelValue", [...references.value, reference]);
      close();
      if (fillsList && trigger.value)
        followChoiceChange(trigger.value, () => chips.value?.querySelector<HTMLButtonElement>("li:last-child button"));
    }
    watch(unavailable, blocked => {
      if (blocked && opened.value) close();
    });
    onBeforeUnmount(() => modal.dispose());
    return () =>
      element(
        "div",
        {
          className: classes("article-references", {
            "reference-compact": props.compact,
          }),
        },
        element(
          "div",
          { className: classes("reference-heading") },
          !props.compact && <strong>{t("引用文章")}</strong>,
          element(
            "button",
            {
              ref: domRef(trigger),
              disabled: unavailable.value,
              "aria-haspopup": "dialog",
              "aria-expanded": opened.value,
              className: classes("text-button"),
              onClick: domEvent(($event: Event) => {
                open();
              }),
            },
            element(Icon, { name: props.compact ? "link" : "plus", size: 16 }),
            t(props.compact ? "引用" : "添加引用"),
          ),
          references.value.length
            ? element(
                "span",
                { className: classes("muted small") },
                references.value.length,
                " / 12",
              )
            : null,
        ),
        references.value.length
          ? element(
              "ul",
              { ref: domRef(chips), className: classes("reference-chips") },
              renderList(references.value).map((reference, index) =>
                element(
                  "li",
                  { key: index },
                  element(
                    "span",
                    { className: classes("badge") },
                    t(reference.kind === "internal" ? "本站" : "外部"),
                  ),
                  element("span", null, label(reference)),
                  element(
                    "button",
                    {
                      disabled: props.disabled,
                      "aria-label": t("移除引用：{title}", {
                        title: label(reference),
                      }),
                      className: classes("text-button"),
                      onClick: domEvent(($event: Event) => {
                        followChoiceChange($event.currentTarget as HTMLButtonElement, () =>
                          chips.value?.querySelectorAll("button")[index]
                            ?? chips.value?.querySelector<HTMLButtonElement>("li:last-child button") ?? trigger.value);
                        emit(
                          "update:modelValue",
                          references.value.filter((_, i) => i !== index),
                        );
                      }),
                    },
                    "×",
                  ),
                ),
              ),
            )
          : null,
        portal(
          element(
            Fragment,
            null,
            opened.value
              ? element(
                  "dialog",
                  {
                    ref: domRef(dialog),
                    "aria-labelledby": `${id}-title`,
                    className: classes("selection-dialog reference-dialog"),
                    onCancel: domEvent(($event: Event) => {
                      $event.preventDefault();
                      close();
                    }),
                    onClick: domEvent(($event: Event) => {
                      $event.target === dialog.value && close();
                    }),
                  },
                  element(
                    "form",
                    {
                      className: classes("selection-panel"),
                      onSubmit: domEvent(($event: Event) => {
                        $event.preventDefault();
                        add();
                      }),
                    },
                    element(
                      "div",
                      { className: classes("card-heading") },
                      element("h2", { id: `${id}-title` }, t("引用文章")),
                      element(
                        "button",
                        {
                          type: "button",
                          className: classes("text-button"),
                          onClick: domEvent(($event: Event) => {
                            close();
                          }),
                        },
                        t("取消"),
                      ),
                    ),
                    element(
                      "div",
                      { className: classes("editor-tabs") },
                      element(
                        "button",
                        {
                          type: "button",
                          "aria-pressed": mode.value === "internal",
                          className: classes({
                            active: mode.value === "internal",
                          }),
                          onClick: domEvent(($event: Event) => {
                            mode.value = "internal";
                          }),
                        },
                        t("本站文章"),
                      ),
                      element(
                        "button",
                        {
                          type: "button",
                          "aria-pressed": mode.value === "external",
                          className: classes({
                            active: mode.value === "external",
                          }),
                          onClick: domEvent(($event: Event) => {
                            mode.value = "external";
                          }),
                        },
                        t("外部文章"),
                      ),
                    ),
                    mode.value === "internal"
                      ? element(
                          Fragment,
                          null,
                          element(
                            "label",
                            { className: classes("field selection-search") },
                            element("span", null, t("搜索文章")),
                            element("input", {
                              value: search.value ?? "",
                              type: "search",
                              placeholder: t("搜索标题、标签或文件位置…"),
                              onKeyDown: preventSearchSubmit,
                              onInput: domEvent(($event: Event) => {
                                search.value = (
                                  $event.target as HTMLInputElement
                                ).value;
                              }),
                            }),
                          ),
                          element(
                            "div",
                            {
                              className: classes(
                                "selection-results reference-results",
                              ),
                            },
                            element(
                              "fieldset",
                              {
                                "aria-label": t("本站文章"),
                                className: classes("selection-result-options radio-options"),
                              },
                              renderList(filtered.value).map((item) =>
                                element(
                                  "label",
                                  {
                                    key: key(item),
                                    className: classes("choice-tile", {
                                      selected: item === visibleChoice.value,
                                    }),
                                  },
                                  element("input", {
                                    checked: item === visibleChoice.value,
                                    type: "radio",
                                    disabled: linkedArticles.value.has(key(item)),
                                    name: "reference-article",
                                    value: key(item),
                                    onChange: domEvent(($event: Event) => {
                                      selected.value = (
                                        $event.target as HTMLInputElement
                                      ).value;
                                    }),
                                  }),
                                  element(
                                    "span",
                                    null,
                                    element("strong", null, item.title),
                                    element(
                                      "small",
                                      null,
                                      linkedArticles.value.has(key(item)) ? t("已添加此引用") + " " : "",
                                      languageName(item.lang),
                                      " ",
                                      <ContentStatus item={item} />,
                                      item.lang !== props.language
                                        ? element(
                                            Fragment,
                                            null,
                                            " ",
                                            t("缺少 {language} 译文", {
                                              language: languageName(props.language),
                                            }),
                                          )
                                        : null,
                                    ),
                                  ),
                                ),
                              ),
                              !filtered.value.length
                                ? element(
                                    "p",
                                    { className: classes("muted") },
                                    t("没有找到匹配内容"),
                                  )
                                : null,
                            ),
                          ),
                        )
                      : element(
                          "div",
                          { className: classes("external-reference-fields") },
                          element(
                            "label",
                            { className: classes("field field-inline") },
                            element("span", null, t("文章地址")),
                            element("input", {
                              value: url.value ?? "",
                              type: "url",
                              required: true,
                              placeholder: "https://example.com/article",
                              onInput: domEvent(($event: Event) => {
                                error.value = "";
                                url.value = (
                                  $event.target as HTMLInputElement
                                ).value;
                              }),
                            }),
                          ),
                          element(
                            "label",
                            { className: classes("field field-inline") },
                            element("span", null, t("标题（可选）")),
                            element("input", {
                              value: title.value ?? "",
                              maxLength: "300",
                              onInput: domEvent(($event: Event) => {
                                title.value = (
                                  $event.target as HTMLInputElement
                                ).value;
                              }),
                            }),
                          ),
                          error.value
                            ? element(
                                ErrorNotice,
                                { source: "ArticleReferences", message: error.value },
                              )
                            : null,
                        ),
                    element(
                      "div",
                      { className: classes("selection-footer") },
                      mode.value === "internal" ? (
                        <small className={classes("muted", { "pending-choice-label": !!visibleChoice.value })} title={visibleChoice.value?.title}>{visibleChoice.value
                          ? t("已选：{label}", { label: visibleChoice.value.title })
                          : t("本站引用自动匹配内容语言；缺少公开译文时显示原文。")}</small>
                      ) : null,
                      element(
                        "button",
                        {
                          disabled:
                            unavailable.value ||
                            (mode.value === "internal" ? !visibleChoice.value : !url.value.trim()),
                          className: classes("primary"),
                        },
                        t("添加引用"),
                      ),
                    ),
                  ),
                )
              : null,
          ),
        ),
      );
  },
  {},
);
export default ArticleReferences;
