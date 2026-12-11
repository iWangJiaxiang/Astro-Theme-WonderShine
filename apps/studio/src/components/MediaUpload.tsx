import { ErrorNotice } from "./ErrorNotice";
import {
  documentDirectory,
  equipmentImageDirectory,
  equipmentImageExtensions,
  imageExtension,
  imageMime,
  MAX_UPLOAD_SIZE,
  mediaTypes,
  supportsColocatedMedia,
  type MediaItem,
  type MediaMode,
} from "../../shared/media";
import { ApiError, apiTransportGeneration, errorMessage, identityEpoch, session } from "../api";
import { t, type Message } from "../i18n";
import {
  uploadMedia,
  mediaListing,
  mediaLoading,
  mediaUploading,
} from "../media-store";
import {
  classes,
  component,
  domEvent,
  domRef,
  element,
  Fragment,
  renderList,
  type EventHandler,
  type StudioComponent,
} from "../react-component";
import { computed, onBeforeUnmount, ref, watch } from "../reactivity";
import { mediaFolderLabel } from "../media-tree";
import SelectionField from "./SelectionField";

export type MediaUploadFeedback = Readonly<{
  active: boolean;
  total: number;
  completed: number;
  uploaded: number;
  failed: number;
  skipped: number;
  paused: boolean;
  validation?: Message;
}>;

type Props = {
  feedbackMode?: "internal" | "external";
  mode: MediaMode;
  documentPath: string;
  svgOnly: boolean;
  preferredDirectory?: string;
};
type Events = {
  uploaded: [item: MediaItem];
  feedback: [feedback: MediaUploadFeedback];
};
const MediaUpload: StudioComponent<Props, Events> = component<Props, Events>(
  "MediaUpload",
  (props, emit, expose) => {
    const input = ref<HTMLInputElement>(),
      directory = ref("public/uploads"),
      dragging = ref(false),
      error = ref<Message>("");
    const results = ref<
        {
          name: string;
          item?: MediaItem;
          error?: Message;
          skipped?: boolean;
        }[]
      >([]),
      total = ref(0),
      completed = ref(0);
    const emptyFeedback = (): MediaUploadFeedback => ({
      active: false,
      total: 0,
      completed: 0,
      uploaded: 0,
      failed: 0,
      skipped: 0,
      paused: false,
    });
    const feedback = ref<MediaUploadFeedback>(emptyFeedback());
    let disposed = false,
      feedbackGeneration = 0;
    onBeforeUnmount(() => {
      disposed = true;
    });
    watch(
      () =>
        [session.value, session.value?.identity.id, session.value?.identity.method] as const,
      () => {
        feedbackGeneration++;
        feedback.value = emptyFeedback();
      },
    );
    function publishFeedback(snapshot: MediaUploadFeedback) {
      feedback.value = snapshot;
      emit("feedback", { ...snapshot });
    }
    const bundle = computed(() =>
      supportsColocatedMedia(props.documentPath)
        ? documentDirectory(props.documentPath).replace(/\/$/, "")
        : "",
    );
    const destinations = computed(() => {
      if (props.mode === "equipment")
        return [{ value: equipmentImageDirectory, label: t("设备图片") }];
      const choices =
        props.mode === "colocated"
          ? []
          : [
              { value: "public/uploads", label: t("公共图片（默认）") },
              ...[
                ...new Set(
                  mediaListing.value.items
                    .filter(
                      (item) =>
                        item.path.startsWith("public/") &&
                        !item.directory
                          .split("/")
                          .some((part) =>
                            [
                              "node_modules",
                              "processed_images",
                              "dist",
                            ].includes(part),
                          ),
                    )
                    .map((item) => item.directory),
                ),
              ]
                .filter((path) => path !== "public/uploads")
                .sort()
                .map((value) => ({
                  value,
                  label: props.mode === "library" ? value : mediaFolderLabel(value),
                })),
            ];
      if (bundle.value && ["document", "colocated"].includes(props.mode))
        choices.unshift({ value: bundle.value, label: t("当前文稿目录") });
      return choices;
    });
    watch(
      [() => props.mode, () => props.documentPath],
      () => {
        directory.value = destinations.value[0]?.value || "";
      },
      { immediate: true },
    );
    watch(
      () => props.preferredDirectory,
      (value) => {
        if (
          value &&
          destinations.value.some((choice) => choice.value === value) &&
          !mediaUploading.value
        )
          directory.value = value;
      },
    );
    const destination = computed(() =>
      destinations.value.find((choice) => choice.value === directory.value),
    );
    const maxFileSize = computed(
      () => mediaListing.value.maxFileSize || MAX_UPLOAD_SIZE,
    );
    const disabled = computed(
      () => mediaUploading.value || mediaLoading.value || !destination.value,
    );
    const accept = computed(() =>
      props.svgOnly
        ? ".svg"
        : (directory.value === equipmentImageDirectory ? equipmentImageExtensions : Object.keys(mediaTypes))
            .map((type) => "." + type)
            .join(","),
    );
    async function upload(files: File[]) {
      if (disabled.value || !files.length) return;
      error.value = "";
      if (files.length > 20) {
        error.value = "每次最多选择 20 张图片";
        if (!disposed)
          publishFeedback({
            ...feedback.value,
            validation: "每次最多选择 20 张图片",
          });
        return;
      }
      const target = directory.value,
        identity = identityEpoch.value,
        transport = apiTransportGeneration.value,
        generation = ++feedbackGeneration;
      let uploaded = 0,
        failed = 0,
        skippedCount = 0,
        paused = false;
      const ownsBatch = () => identity === identityEpoch.value && transport === apiTransportGeneration.value;
      const feedbackIsLive = () =>
        !disposed &&
        generation === feedbackGeneration &&
        ownsBatch();
      const reportBatch = (active: boolean) => {
        if (!feedbackIsLive()) return;
        // Legacy completed can advance after an identity break; it is not feedback.
        publishFeedback({
          active,
          total: files.length,
          completed: uploaded + failed,
          uploaded,
          failed,
          skipped: skippedCount,
          paused,
        });
      };
      results.value = [];
      total.value = files.length;
      completed.value = 0;
      mediaUploading.value = true;
      reportBatch(true);
      try {
        for (const file of files) {
          if (disposed || !ownsBatch()) break;
          let outcome: "uploaded" | "failed" | undefined;
          try {
            if (
              !imageMime(file.name) ||
              (props.svgOnly && imageExtension(file.name) !== "svg")
            )
              throw new Error(
                props.svgOnly ? "请选择 SVG 图片" : "请选择支持的图片格式",
              );
            if (!file.size) throw new Error("不能上传空文件");
            if (file.size > maxFileSize.value)
              throw new ApiError("每张图片不能超过 {limit} MB", 413, {
                limit: maxFileSize.value / 1024 / 1024,
              });
            const item = await uploadMedia(target, file.name, file);
            if (!ownsBatch()) break;
            results.value.push({ name: file.name, item });
            outcome = "uploaded";
            if (!disposed) emit("uploaded", item);
          } catch (reason) {
            if (!ownsBatch()) break;
            outcome = "failed";
            results.value.push({
              name: file.name,
              error: errorMessage(reason),
            });
            if (
              reason instanceof ApiError &&
              [401, 403, 409].includes(reason.status)
            ) {
              paused = true;
              for (const skipped of files.slice(completed.value + 1)) {
                results.value.push({
                  name: skipped.name,
                  error: "上传已暂停，请检查提示后重新选择未上传的图片",
                  skipped: true,
                });
                if (feedbackIsLive()) skippedCount++;
              }
              break;
            }
          } finally {
            completed.value++;
            if (feedbackIsLive()) {
              if (outcome === "uploaded") uploaded++;
              if (outcome === "failed") failed++;
            }
            reportBatch(true);
          }
        }
      } finally {
        mediaUploading.value = false;
        reportBatch(false);
      }
    }
    function select(event: Event) {
      const element = event.target as HTMLInputElement;
      const files = Array.from(element.files || []);
      element.value = "";
      void upload(files);
    }
    function drop(event: DragEvent) {
      dragging.value = false;
      void upload(Array.from(event.dataTransfer?.files || []));
    }
    return () =>
      element(
        "section",
        {
          "aria-label": t("上传图片"),
          className: classes("media-upload", { dragging: dragging.value }),
          onDragOver: domEvent(($event: Event) => {
            $event.preventDefault();
            dragging.value = !disabled.value;
          }),
          onDragLeave: domEvent(($event: Event) => {
            if ($event.target !== $event.currentTarget) return;
            dragging.value = false;
          }),
          onDrop: domEvent(($event: Event) => {
            $event.preventDefault();
            $event.stopPropagation();
            drop($event as never);
          }),
        },
        destinations.value.length > 0
          ? element(
              Fragment,
              null,
              element(
                "div",
                { className: classes("upload-actions") },
                element(
                  "div",
                  null,
                  element(
                    "p",
                    { className: classes("muted small") },
                    t("拖拽上传，每张最多 {limit} MB", {
                      limit: maxFileSize.value / 1024 / 1024,
                    }),
                  ),
                ),
                element(
                  "button",
                  {
                    type: "button",
                    disabled: disabled.value,
                    className: classes("secondary"),
                    onClick: domEvent(($event: Event) => {
                      input.value?.click();
                    }),
                  },
                  mediaUploading.value ? t("上传中…") : t("选择文件"),
                ),
                element("input", {
                  ref: domRef(input),
                  type: "file",
                  accept: accept.value,
                  multiple: true,
                  disabled: disabled.value,
                  "aria-label": t("选择上传图片"),
                  className: classes("upload-file-input"),
                  onChange: domEvent(($event: Event) => {
                    select($event as never);
                  }),
                }),
              ),
              element(
                "div",
                { className: classes("upload-directory-control") },
                element("span", { "aria-hidden": "true" }, t("保存位置")),
                element(SelectionField, {
                  modelValue: destination.value ? directory.value : "",
                  allowCustomValues: false,
                  name: "upload-directory",
                  label: t("保存位置"),
                  compact: true,
                  options: destinations.value,
                  disabled: mediaUploading.value || mediaLoading.value,
                  onUpdateModelValue: (($event) => {
                    directory.value = String($event);
                  }) satisfies EventHandler<
                    typeof SelectionField,
                    "onUpdateModelValue"
                  >,
                }),
              ),
              element(
                "small",
                { className: classes("muted upload-destination") },
                destination.value
                  ? props.mode === "library" ? t("文件位置") + "：" + directory.value : destination.value.label
                  : t("请选择保存位置"),
              ),
              mediaUploading.value
                ? element(
                    "div",
                    {
                      role: props.feedbackMode === "external" ? undefined : "status",
                      className: classes("upload-progress"),
                    },
                    element("progress", {
                      "aria-label": t("图片上传进度"),
                      max: total.value,
                      value: completed.value,
                    }),
                    t("正在上传 {current}/{total}", {
                      current: Math.min(completed.value + 1, total.value),
                      total: total.value,
                    }),
                  )
                : null,
              error.value && props.feedbackMode !== "external"
                ? element(
                    ErrorNotice,
                    { source: "MediaUpload", message: error.value },
                  )
                : null,
              results.value.length
                ? element(
                    "ul",
                    {
                      "aria-live":
                        props.feedbackMode === "external" ? undefined : "polite",
                      className: classes("upload-results"),
                    },
                    renderList(results.value).map((result, index) =>
                      element(
                        "li",
                        { key: index },
                        result.item
                          ? element(
                              "button",
                              {
                                type: "button",
                                disabled: mediaUploading.value,
                                className: classes("text-button"),
                                onClick: domEvent(($event: Event) => {
                                  result.item && emit("uploaded", result.item);
                                }),
                              },
                              t("已上传：{name}", { name: result.item.name }),
                            )
                          : element(
                              ErrorNotice,
                              { source: "MediaUpload", message: result.error || "操作失败", prefix: result.name + " — ", className: "upload-error", announce: props.feedbackMode !== "external" },
                            ),
                      ),
                    ),
                  )
                : null,
              element(
                "p",
                { className: classes("muted small upload-note") },
                t(props.mode === "library" ? "上传即保存到仓库。" : "上传即保存到仓库，选用后请保存表单。"),
              ),
            )
          : element(
              "p",
              { className: classes("muted small") },
              t("此文稿不支持同目录图片，请使用公共图片。"),
            ),
      );
  },
  { feedbackMode: "internal" },
);
export default MediaUpload;
