import { StatusBadge } from "./design/StatusBadge";
import { ErrorNotice } from "./ErrorNotice";
import type { Choice } from "../../shared/choices";
import type { Json } from "../../shared/types";
import { errorMessage } from "../api";
import { t, type Message } from "../i18n";
import { followChoiceChange } from "../choice-focus";
import { overlayPosition } from "../overlay-position";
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
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  watch,
} from "../reactivity";
import ChoicePreview from "./ChoicePreview";
import Icon from "./Icon";

type Props = {
  modelValue: Json | undefined;
  options: Choice[];
  name: string;
  label: string;
  multiple?: boolean;
  allowCustomValues?: boolean;
  disabled?: boolean;
  hint?: string;
  preview?: string;
  compact?: boolean;
  anchored?: boolean;
  icon?: string;
  createOption?: (title: string) => Promise<Choice>;
  createLabel?: string;
  createHint?: string;
  createdHint?: string;
  searchPlaceholder?: string;
};
function choiceLabel(option: Choice) {
  if (!option.draft) return option.label;
  return <>{option.label} <StatusBadge status="草稿" /></>;
}

type Events = { "update:modelValue": [value: string | string[]] };
const SelectionField: StudioComponent<Props, Events> = component<Props, Events>(
  "SelectionField",
  (props, emit, expose) => {
    const id = useId(),
      dialog = ref<HTMLDialogElement>(),
      trigger = ref<HTMLButtonElement>(),
      inline = ref<HTMLFieldSetElement>();
    const opened = ref(false),
      search = ref(""),
      pending = ref<string[]>([]),
      known = ref<string[]>([]);
    const creating = ref(false),
      createError = ref<Message>(""),
      created = ref(false),
      addedOptions = ref<Choice[]>([]);
    let alive = true;
    const normalized = (value: string) =>
      value.trim().replace(/\s+/gu, " ").normalize("NFKC").toLowerCase();
    const query = computed(() => search.value.trim().replace(/\s+/gu, " "));
    const selected = computed(() =>
      props.multiple
        ? Array.isArray(props.modelValue)
          ? props.modelValue.filter(
              (v): v is string => typeof v === "string" && !!v,
            )
          : []
        : [String(props.modelValue ?? "")],
    );
    watch(
      selected,
      (values) => {
        known.value = [...new Set([...known.value, ...values.filter(Boolean)])];
      },
      { immediate: true },
    );
    const options = computed<Choice[]>(() => {
      const choices = [...props.options];
      const values = new Set(choices.map(option => option.value));
      for (const option of addedOptions.value) {
        if (values.has(option.value)) continue;
        choices.push(option);
        values.add(option.value);
      }
      if (props.allowCustomValues !== false) {
        for (const value of known.value) {
          if (!values.has(value)) choices.push({ value, label: t("{value}（自定义）", { value }) });
        }
      }
      return choices;
    });
    const checkedValues = computed(() => new Set(selected.value));
    const pendingValues = computed(() => new Set(pending.value));
    const filtered = computed(() =>
      options.value.filter((option) =>
        normalized(
          `${option.label} ${option.draft ? t("草稿") : ""} ${option.value} ${(option.searchTerms || []).join(" ")}`,
        ).includes(normalized(search.value)),
      ),
    );
    const visibleChoice = computed(() =>
      filtered.value.find((option) => option.value === pending.value[0]),
    );
    const canConfirm = computed(() =>
      !creating.value && !props.disabled && (props.multiple
        ? !props.createOption || pending.value.length > 0 || selected.value.length > 0
        : !!visibleChoice.value),
    );
    const canCreate = computed(
      () =>
        !!props.createOption &&
        !!query.value &&
        !options.value.some((option) =>
          [option.value, option.label, ...(option.searchTerms || [])].some(
            (term) => normalized(term) === normalized(query.value),
          ),
        ),
    );
    watch(search, () => {
      createError.value = "";
      created.value = false;
    });
    const choicesByValue = computed(() => new Map(options.value.map(option => [option.value, option])));
    function selectedLabel(value: string) {
      const choice = choicesByValue.value.get(value);
      return choice ? choiceLabel(choice) : value;
    }
    function plainLabel(value: string) {
      const choice = choicesByValue.value.get(value);
      return choice?.draft ? choice.label + " " + t("草稿") : choice?.label || value;
    }
    const compactValues = computed(() =>
      selected.value.filter(
        (value) => !!value || (!props.multiple && choicesByValue.value.has(value)),
      ),
    );
    function toggle(values: string[], value: string): string[] {
      return props.multiple
        ? values.includes(value)
          ? values.filter((item) => item !== value)
          : [...values, value]
        : [value];
    }
    function publish(values: string[]) {
      if (!props.disabled)
        emit("update:modelValue", props.multiple ? values : (values[0] ?? ""));
    }
    let releasePosition = () => {};
    function positionMenu(menu: HTMLDialogElement) {
      const anchor = trigger.value;
      if (!props.anchored || !anchor) return;
      const viewport = window.visualViewport;
      const triggerButton = anchor;
      function place() {
        const bounds = triggerButton.getBoundingClientRect();
        const width = viewport?.width ?? window.innerWidth;
        const height = viewport?.height ?? window.innerHeight;
        menu.style.width = Math.min(bounds.width, width - 16) + "px";
        menu.style.maxHeight = Math.max(1, height - 16) + "px";
        const position = overlayPosition(bounds, menu.getBoundingClientRect(), {
          left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0, width, height,
        });
        menu.style.top = position.top + "px";
        menu.style.left = position.left + "px";
      }
      place();
      const observer = new ResizeObserver(place);
      observer.observe(menu);
      observer.observe(anchor);
      window.addEventListener("scroll", place, true);
      viewport?.addEventListener("resize", place);
      viewport?.addEventListener("scroll", place);
      releasePosition = () => {
        observer.disconnect();
        window.removeEventListener("scroll", place, true);
        viewport?.removeEventListener("resize", place);
        viewport?.removeEventListener("scroll", place);
      };
      menu.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
    }
    const modal = createBusinessModal(() => dialog.value, () => opened.value && !props.disabled, positionMenu);
    function open() {
      if (props.disabled || creating.value) return;
      pending.value = [...selected.value];
      search.value = "";
      createError.value = "";
      created.value = false;
      opened.value = true;
      modal.open();
    }
    const isInline = computed(() => !props.anchored && !props.compact && !props.createOption && options.value.length <= 5);
    function fieldTarget(confirmed?: string, index = 0) {
      let target: HTMLElement | null | undefined = trigger.value;
      if (!target && inline.value && !inline.value.disabled) {
        const inputs = [...inline.value.querySelectorAll<HTMLInputElement>("input:not(:disabled)")];
        target = inputs.find(input => input.value === confirmed) ?? inputs.find(input => input.checked) ?? inputs[Math.min(index, inputs.length - 1)] ?? inline.value;
      }
      return target;
    }
    watch([isInline, options], ([nowInline, choices], [wasInline]) => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      if (opened.value) {
        if (!(active instanceof HTMLInputElement) || !dialog.value?.contains(active)) return;
        const group = active.closest("fieldset");
        if (!group || filtered.value.some(option => option.value === active.value)) return;
        const index = [...group.querySelectorAll("input")].indexOf(active);
        followChoiceChange(active, () => {
          if (!dialog.value?.open) return;
          const remaining = group.querySelectorAll<HTMLInputElement>("input:not(:disabled)");
          return remaining[Math.min(index, remaining.length - 1)] ?? dialog.value.querySelector<HTMLInputElement>('input[type="search"]');
        });
        return;
      }
      if (nowInline !== wasInline && (active === trigger.value || inline.value?.contains(active))) {
        followChoiceChange(active, fieldTarget);
      } else if (nowInline && active instanceof HTMLInputElement && inline.value?.contains(active)
        && !choices.some(option => option.value === active.value)) {
        const index = [...inline.value.querySelectorAll("input")].indexOf(active);
        followChoiceChange(active, () => fieldTarget(undefined, index));
      }
    });
    function close(confirmed?: string) {
      if (creating.value && !props.disabled) return;
      releasePosition();
      modal.close();
      opened.value = false;
      let target = fieldTarget(confirmed);
      // A portaled chooser can outlive a responsive disclosure's open state.
      // Use the outermost folded ancestor's summary, never reopen its contents.
      for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
        if (!parent.matches("details:not([open])")) continue;
        const summary = parent.querySelector<HTMLElement>(":scope > summary");
        if (!summary?.contains(target ?? null)) target = summary ?? undefined;
      }
      if (!target?.isConnected || target.closest("[hidden], [inert]") || target.matches(":disabled") || !target.getClientRects().length) return;
      const style = getComputedStyle(target);
      if (style.visibility === "hidden" || style.visibility === "collapse") return;
      const activeModal = document.activeElement?.closest("dialog:modal");
      if (activeModal && !activeModal.contains(target)) return;
      target.focus({ preventScroll: true });
    }
    function confirm() {
      if (!canConfirm.value) return;
      publish(pending.value);
      close(props.multiple ? undefined : pending.value[0]);
    }
    async function create(button: HTMLButtonElement) {
      if (
        !props.createOption ||
        !canCreate.value ||
        creating.value ||
        props.disabled
      )
        return;
      const owner = dialog.value;
      const restoreFocus = document.activeElement === button;
      let createdValue: string | undefined;
      creating.value = true;
      createError.value = "";
      created.value = false;
      try {
        const option = await props.createOption(query.value);
        if (!alive || !opened.value || props.disabled) return;
        addedOptions.value = [
          ...addedOptions.value.filter((item) => item.value !== option.value),
          option,
        ];
        pending.value = props.multiple
          ? [...new Set([...pending.value, option.value])]
          : [option.value];
        created.value = true;
        createdValue = option.value;
      } catch (error) {
        if (alive && opened.value && !props.disabled) createError.value = errorMessage(error);
      } finally {
        creating.value = false;
        if (restoreFocus) {
          await nextTick();
          if (owner?.open && owner === dialog.value && opened.value && !props.disabled &&
              [document.body, owner, button].some(node => node === document.activeElement)) {
            const option = [...owner.querySelectorAll<HTMLInputElement>(".selection-result-options input")].find(input => input.value === createdValue);
            (option ?? owner.querySelector<HTMLInputElement>('input[type="search"]'))?.focus();
          }
        }
      }
    }
    watch(
      () => props.disabled,
      (disabled) => {
        if (disabled && opened.value) close();
      },
    );
    onBeforeUnmount(() => {
      alive = false;
      releasePosition();
      modal.dispose();
    });
    return () =>
      element(
        "div",
        {
          "data-field": props.name,
          className: classes("field field-inline choice-field", {
            "choice-multiple": props.multiple,
            "choice-preview-field": props.preview,
            "choice-compact": props.compact,
          }),
        },
        element(
          "span",
          {
            id: `${id}-label`,
            className: classes({ "sr-only": props.compact }),
          },
          props.label,
        ),
        isInline.value
          ? element(
              "fieldset",
              {
                ref: domRef(inline),
                tabIndex: -1,
                disabled: props.disabled,
                "aria-labelledby": `${id}-label`,
                "aria-describedby": props.hint ? `${id}-hint` : undefined,
                className: classes("choice-options", { "radio-options": !props.multiple }),
              },
              renderList(options.value).map((option) =>
                element(
                  "label",
                  {
                    key: option.value,
                    className: classes("choice-tile", {
                      selected: checkedValues.value.has(option.value),
                    }),
                  },
                  element("input", {
                    type: props.multiple ? "checkbox" : "radio",
                    name: props.name,
                    value: option.value,
                    checked: checkedValues.value.has(option.value),
                    onChange: domEvent(($event: Event) => {
                      publish(toggle(selected.value, option.value));
                    }),
                  }),
                  element(ChoicePreview, {
                    value: option.value,
                    kind: props.preview,
                  }),
                  element("span", null, choiceLabel(option)),
                ),
              ),
              !options.value.length
                ? element(
                    "small",
                    { className: classes("muted") },
                    t("暂无可选项，请先添加关联内容。"),
                  )
                : null,
            )
          : element(
              "button",
              {
                ref: domRef(trigger),
                type: "button",
                name: props.name,
                disabled: props.disabled || (creating.value && !opened.value),
                "aria-haspopup": "dialog",
                "aria-expanded": opened.value,
                "aria-describedby": props.hint ? `${id}-hint` : undefined,
                "aria-labelledby":
                  props.compact && !compactValues.value.length
                    ? `${id}-label`
                    : `${id}-label ${id}-value`,
                title:
                  props.compact && compactValues.value.length
                    ? compactValues.value
                        .map((value) => plainLabel(value))
                        .join(t("、"))
                    : undefined,
                className: classes("secondary choice-trigger"),
                onClick: domEvent(($event: Event) => {
                  open();
                }),
              },
              !props.multiple
                ? element(ChoicePreview, {
                    value: selected.value[0] || "",
                    kind: props.preview,
                  })
                : null,
              props.compact
                ? element(
                    Fragment,
                    null,
                    props.icon
                      ? element(Icon, { name: props.icon, size: 16 })
                      : null,
                    element(
                      "span",
                      { id: `${id}-value`, className: classes("choice-value") },
                      compactValues.value.length
                        ? compactValues.value.map((value, index) => (
                            <span key={value}>{index > 0 && t("、")}{selectedLabel(value)}</span>
                          ))
                        : props.label,
                    ),
                  )
                : element(
                    Fragment,
                    null,
                    element(
                      "span",
                      { id: `${id}-value`, className: classes("choice-value") },
                      props.multiple
                        ? t("选择{p0}{p1}", {
                            p0: props.label,
                            p1: selected.value.length
                              ? t("（已选 {p0} 项）", {
                                  p0: selected.value.length,
                                })
                              : "",
                          })
                        : choicesByValue.value.get(selected.value[0])?.label || t("请选择…"),
                    ),
                  ),
              element(
                "span",
                { className: classes("choice-trailing"), "aria-hidden": "true" },
                props.compact && props.multiple && selected.value.filter(Boolean).length
                  ? element(
                      "span",
                      { className: classes("choice-count") },
                      selected.value.filter(Boolean).length,
                    )
                  : null,
                element(Icon, { name: "more", size: 16 }),
              ),
            ),
        !props.compact && props.multiple && selected.value.length
          ? element(
              "div",
              {
                "aria-label": t("已选{p0}", { p0: props.label }),
                className: classes("selected-choices"),
              },
              renderList(selected.value).map((value, index) =>
                element(
                  "button",
                  {
                    key: `${value}-${index}`,
                    type: "button",
                    disabled: props.disabled,
                    "aria-label": t("移除{p0}：{p1}", {
                      p0: props.label,
                      p1: plainLabel(value),
                    }),
                    onClick: domEvent(($event: Event) => {
                      const button = $event.currentTarget as HTMLButtonElement;
                      const group = button.parentElement;
                      followChoiceChange(button, () => {
                        if (group?.isConnected) return group.querySelectorAll("button")[index] ?? group.querySelector<HTMLButtonElement>("button:last-child");
                        return fieldTarget();
                      });
                      publish(selected.value.filter((_, i) => i !== index));
                    }),
                  },
                  selectedLabel(value),
                  " ",
                  element("span", { "aria-hidden": "true" }, "×"),
                ),
              ),
            )
          : null,
        props.hint
          ? element("small", { id: `${id}-hint`, className: classes("muted") }, props.hint)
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
                    "aria-busy": creating.value,
                    className: classes("selection-dialog", {
                      "selection-visual": props.preview,
                      "anchored-choice-menu": props.anchored,
                      "selection-creatable": props.createOption,
                    }),
                    onCancel: domEvent(($event: Event) => {
                      $event.preventDefault();
                      close();
                    }),
                    onClick: domEvent(($event: Event) => {
                      $event.target === dialog.value && close();
                    }),
                  },
                  element(
                    "div",
                    { className: classes("selection-panel selection-field-panel") },
                    element(
                      "div",
                      { className: classes("card-heading") },
                      element("h2", { id: `${id}-title` }, props.label),
                      element(
                        "button",
                        {
                          type: "button",
                          disabled: creating.value,
                          className: classes("text-button"),
                          onClick: domEvent(($event: Event) => {
                            close();
                          }),
                        },
                        t("取消"),
                      ),
                    ),
                    element(
                      "label",
                      { className: classes("field selection-search") },
                      element("span", null, t("搜索选项")),
                      element("input", {
                        value: search.value ?? "",
                        type: "search",
                        disabled: creating.value,
                        placeholder:
                          props.searchPlaceholder || t("输入名称搜索…"),
                        onInput: domEvent(($event: Event) => {
                          search.value = (
                            $event.target as HTMLInputElement
                          ).value;
                        }),
                        onKeyDown: preventSearchSubmit,
                      }),
                    ),
                    props.createOption
                      ? element(
                          "div",
                          { className: classes("selection-create") },
                          canCreate.value || creating.value
                            ? element(
                                "button",
                                {
                                  type: "button",
                                  disabled: creating.value || props.disabled,
                                  className: classes("selection-create-action", { primary: !pending.value.length && !selected.value.length }),
                                  onClick: domEvent(($event: Event) => {
                                    void create($event.currentTarget as HTMLButtonElement);
                                  }),
                                },
                                element(Icon, { name: "plus", size: 17 }),
                                element(
                                  "span",
                                  null,
                                  creating.value
                                    ? t("正在创建…")
                                    : t(
                                        props.createLabel || "创建「{title}」",
                                        { title: query.value },
                                      ),
                                ),
                              )
                            : null,
                          createError.value
                            ? element(
                                ErrorNotice,
                                { source: "SelectionField", message: createError.value },
                              )
                            : created.value && props.createdHint
                              ? element(
                                  "p",
                                  {
                                    role: "status",
                                    className: classes("muted small"),
                                  },
                                  props.createdHint,
                                )
                              : props.createHint && canCreate.value
                                ? element(
                                    "p",
                                    { className: classes("muted small") },
                                    props.createHint,
                                  )
                                : null,
                        )
                      : null,
                    (filtered.value.length > 0 || !canCreate.value) && element(
                      "div",
                      { className: classes("selection-results") },
                      element(
                        "fieldset",
                        {
                          disabled: creating.value,
                          "aria-label": props.label,
                          className: classes("selection-result-options", { "radio-options": !props.multiple }),
                        },
                        renderList(filtered.value).map((option) =>
                          props.anchored ? <button key={option.value} type="button" value={option.value}
                            className="series-option" aria-pressed={checkedValues.value.has(option.value)}
                            onClick={() => { publish([option.value]); close(option.value); }}>
                            <span>{choiceLabel(option)}</span>
                            {checkedValues.value.has(option.value) && <Icon name="check" size={16} />}
                          </button> : element(
                            "label",
                            {
                              key: option.value,
                              className: classes("choice-tile", {
                                selected: pendingValues.value.has(option.value),
                              }),
                            },
                            element("input", {
                              type: props.multiple ? "checkbox" : "radio",
                              name: `${props.name}-dialog`,
                              value: option.value,
                              checked: pendingValues.value.has(option.value),
                              onChange: domEvent(($event: Event) => {
                                pending.value = toggle(
                                  pending.value,
                                  option.value,
                                );
                              }),
                            }),
                            element(ChoicePreview, {
                              value: option.value,
                              kind: props.preview,
                            }),
                            element("span", null, choiceLabel(option)),
                          ),
                        ),
                        !filtered.value.length
                          ? element(
                              "p",
                              { className: classes("muted") },
                              t(
                                props.createOption
                                  ? query.value
                                    ? "没有匹配的选项，可以直接创建。"
                                    : "暂无选项，输入名称即可创建。"
                                  : options.value.length
                                    ? "没有匹配的选项"
                                    : "暂无可选项，请先添加关联内容。",
                              ),
                            )
                          : null,
                      ),
                    ),
                    !props.anchored && element(
                      "div",
                      { className: classes("selection-footer") },
                      element(
                        "small",
                        { className: classes("muted", { "pending-choice-label": !props.multiple && !!visibleChoice.value }),
                          title: props.multiple ? undefined : visibleChoice.value?.label },
                        props.multiple
                          ? t("已选 {p0} 项", { p0: pending.value.length })
                          : visibleChoice.value
                            ? t("已选：{label}", { label: visibleChoice.value.label })
                            : t("单选"),
                        " ",
                        t("共 {count} 项", { count: options.value.length }),
                      ),
                      element(
                        "button",
                        {
                          type: "button",
                          disabled: !canConfirm.value,
                          className: classes("primary"),
                          onClick: domEvent(($event: Event) => {
                            confirm();
                          }),
                        },
                        t("确认选择"),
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
export default SelectionField;
