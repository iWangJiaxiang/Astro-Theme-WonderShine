import { ContentGroupSummary } from "./ContentGroup";
import { dateParts } from "../../shared/form-fields";
import type { Json } from "../../shared/types";
import { t } from "../i18n";
import { createBusinessModal } from "../modal-layer";
import {
  publicationDateDraft,
  publicationDateValue,
} from "../publication-date";
import {
  classes,
  component,
  domEvent,
  domRef,
  element,
  Fragment,
  portal,
  type StudioComponent,
} from "../react-component";
import { computed, onBeforeUnmount, ref, useId, watch } from "../reactivity";
import Icon from "./Icon";

type Props = { modelValue: Json | undefined; disabled?: boolean };
type Events = { "update:modelValue": [value: string] };
const PublicationDateField: StudioComponent<Props, Events> = component<
  Props,
  Events
>(
  "PublicationDateField",
  (props, emit, expose) => {
    const id = useId(),
      dialog = ref<HTMLDialogElement>(),
      trigger = ref<HTMLButtonElement>();
    const opened = ref(false),
      pending = ref(publicationDateDraft(""));
    const parts = computed(() => dateParts(String(props.modelValue || "")));
    const pendingValue = computed(() => publicationDateValue(pending.value));
    const zone = (value?: string) =>
      value && /^[zZ]$/.test(value) ? "UTC" : value || "";
    const modal = createBusinessModal(() => dialog.value, () => opened.value && !props.disabled);
    function open() {
      if (props.disabled) return;
      pending.value = publicationDateDraft(String(props.modelValue || ""));
      opened.value = true;
      modal.open();
    }
    function close() {
      modal.close();
      opened.value = false;
      trigger.value?.focus();
    }
    function apply() {
      if (props.disabled || !pendingValue.value) return;
      emit("update:modelValue", pendingValue.value);
      close();
    }
    watch(() => props.disabled, disabled => {
      if (disabled && opened.value) close();
    });
    onBeforeUnmount(() => modal.dispose());
    return () =>
      element(
        "div",
        { className: classes("thread-date-field") },
        element("span", { id: `${id}-label` }, t("发布时间")),
        element(
          "button",
          {
            ref: domRef(trigger),
            type: "button",
            disabled: props.disabled,
            "aria-label": t("修改发布时间"),
            "aria-describedby": `${id}-value`,
            "aria-haspopup": "dialog",
            "aria-expanded": opened.value,
            className: classes("thread-date-trigger", {
              "date-missing": !parts.value,
            }),
            onClick: domEvent(($event: Event) => {
              open();
            }),
          },
          parts.value
            ? element(
                "span",
                { id: `${id}-value`, className: classes("thread-date-value") },
                parts.value.date.replaceAll("-", "/"),
                parts.value.time
                  ? element(
                      "small",
                      null,
                      parts.value.time.slice(0, 8).padEnd(8, ':00'),
                      " ",
                      element("span", null, zone(parts.value.zone)),
                    )
                  : null,
              )
            : element("span", { id: `${id}-value` }, t("提交时使用当前时间")),
          element(
            "span",
            { className: classes("thread-date-edit") },
            element(Icon, { name: "pen", size: 13 }),
            t("修改"),
          ),
        ),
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
                    className: classes("publication-date-dialog"),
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
                      onSubmit: domEvent(($event: Event) => {
                        $event.preventDefault();
                        apply();
                      }),
                    },
                    element(
                      "div",
                      { className: classes("card-heading") },
                      element("h2", { id: `${id}-title` }, t("发布时间")),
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
                      { className: classes("publication-date-fields") },
                      element(
                        "label",
                        { className: classes("field field-inline") },
                        element("span", null, t("日期")),
                        element("input", {
                          value: pending.value.date ?? "",
                          type: "date",
                          required: true,
                          "aria-label": t("发布日期"),
                          onInput: domEvent(($event: Event) => {
                            pending.value.date = (
                              $event.target as HTMLInputElement
                            ).value;
                          }),
                        }),
                      ),
                      element(
                        "label",
                        { className: classes("field field-inline") },
                        element("span", null, t("时间")),
                        element("input", {
                          type: "time",
                          required: true,
                          step: "0.001",
                          "aria-label": t("发布时间"),
                          value: pending.value.time.slice(0, 12),
                          onInput: domEvent(($event: Event) => {
                            pending.value.time = (
                              $event.target as HTMLInputElement
                            ).value;
                          }),
                        }),
                      ),
                      <div className="date-shortcuts">
                        <button type="button" className="secondary" onClick={() => { pending.value = publicationDateDraft(new Date().toISOString()); }}>{t("使用当前时间")}</button>
                        {!!String(props.modelValue ?? "").trim() && <button type="button" className="text-button" disabled={props.disabled} onClick={() => { if (!props.disabled) { emit("update:modelValue", ""); close(); } }}>{t("移除时间")}</button>}
                      </div>,
                      element(
                        "details",
                        { className: classes("publication-date-help") },
                        element(
                          ContentGroupSummary,
                          null,
                          t("时间与时区说明"),
                          element("span", null, zone(pending.value.zone)),
                        ),
                        element(
                          "p",
                          null,
                          t(
                            "修改日期时保留原时区与时间精度，修改时间时保留原时区。此设置不会自动定时发布。",
                          ),
                        ),
                        parts.value && !parts.value.zone
                          ? element(
                              "p",
                              null,
                              t("旧内容未指定时区，应用后使用 UTC。"),
                            )
                          : null,
                      ),
                    ),
                    element(
                      "div",
                      { className: classes("selection-footer") },
                      element(
                        "button",
                        {
                          type: "submit",
                          disabled: props.disabled || !pendingValue.value,
                          className: classes("primary"),
                        },
                        t("应用时间"),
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
export default PublicationDateField;
