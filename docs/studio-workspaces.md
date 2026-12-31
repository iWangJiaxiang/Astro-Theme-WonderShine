# Persistent Git workspaces

The existing HTTP API and cloud-function deployment remain supported. No WebSocket or Rust/WASM server runtime is required.

## Native App workspace chooser (desktop, iOS and Android)

Desktop **New blog** creates the first commit in a selected empty folder. The folder becomes a local workspace. It has no remote until you or your deployment assistant add one. See the [first deployment guide](ai-deployment.md#english-prompt).

The App starts with a single list of saved local Git repositories, downloaded remote Git repositories, and HTTPS Studio service connections. Select a record to open its connection form; use **Add workspace** for another repository, or the self-hosted Studio connection action for a service. Only one workspace is active at a time. Desktop supports selecting existing Git folders. iOS/Android do not offer the desktop folder picker; they use clones or remote services.

When downloading a new remote workspace, **Download submodules** is unchecked by default. Enable it to check out the direct HTTPS submodules at the commits recorded by the selected branch. This accepts Git-relative URLs that resolve to HTTPS. The parent repository's credentials are available only to its own origin. Studio applies the option during this first download.

**Rename** changes the display label. **Archive record** hides the connection from the active chooser while preserving its full sanitized record and original UUID. Expand **Archived workspaces** and use **Restore record** to reopen the exact checkout, state and draft identity. Archive never removes checkout files, unpushed commits, recovery drafts, or AppData. Restoration is explicit and never inferred from matching URLs; adding another record does not restore an archived one. Back up the registry together with AppData. Records already deleted by earlier versions require a registry backup containing the original UUID; a URL alone cannot safely recover their identity. The existing `wondershine.native.workspaces.v1` registry is extended without changing native IDs, checkout directories or native draft identity scopes. Invalid/unreadable registries block record writes and show an error rather than silently overwriting the old data. Storage write errors also remain visible; a clone may already exist on disk even if its record could not be saved.

Use **Switch workspace** in the App header. It uses the existing dirty-editor confirmation and logout lifecycle, disposes the old runtime, then returns to the chooser. Pending API writes (including Git commit/sync) block switching, and new requests are blocked while logout is pending. No concurrent live workspace swap or multi-tenant server is introduced. A failed service logout leaves the current connection in place so it can be retried.

Service records contain only an ID, display label and HTTPS origin (no path, query, embedded password or token). Password login is still required on each connection; OIDC remains browser-only. Service draft identities include the workspace record ID and origin; authentication cookies and CSRF values are not rewritten. Earlier service recovery data scoped by origin/account is never silently assigned to a record. After authenticating, expand **Recover legacy remote drafts** in the sidebar and explicitly confirm **Copy legacy drafts and settings** only if those ambiguous drafts belong to this workspace. The source scope is derived from the authenticated transport's exact HTTPS origin, login method and account; other origins/methods/accounts are excluded. This copies document drafts, thread sessions and unsaved threads, settings recovery, guide preference and scoped default save preference. Originals are retained and every existing target wins (including newer drafts); retries are safe. Reopen the workspace after importing so mounted editors and settings load the copied data. Storage failures can leave a partial copy; original data remains intact and retry skips completed copies. Git credentials are stored in the system credential store for the selected workspace and account. Service cookies expire with the session. Device AI keys are kept in the system credential store until cleared or the workspace record is removed.

## Choose storage deliberately

- `STUDIO_SITE_ROOT` opens a local site. For a new site, choose option 3 in Setup to enable `STUDIO_INIT_SITE=1` on localhost. After the initial commit, saving writes files. Use an external Git tool to commit and push.
- `STUDIO_GIT_URL` without a workspace: the existing online/cloud workflow. Each save creates a temporary checkout, commits the edited files, and pushes.
- `STUDIO_GIT_URL` with `STUDIO_GIT_WORKSPACE`: retain a local checkout across application restarts. Save locally, commit locally, then explicitly synchronize.

The persistent workspace is user data, not an expendable cache. Back it up; it can contain the only copy of unpublished files or unpushed commits. Do not put it under a cleanup-managed temporary directory or inside the theme source directory.

## Local/server configuration

After configuring the existing administrator authentication, set these server environment variables:

```dotenv
STUDIO_STATE=file
STUDIO_STATE_DIR=/absolute/private/path/to/studio-state
STUDIO_GIT_URL=https://git.example.com/owner/site.git
STUDIO_GIT_BRANCH=main
STUDIO_GIT_USERNAME=your-provider-username
STUDIO_GIT_TOKEN=your-token
STUDIO_GIT_AUTHOR=Your Name
STUDIO_GIT_EMAIL=you@example.com
STUDIO_GIT_WORKSPACE=/absolute/path/to/your/site-workspace
```

Repositories can pin their theme with a Git submodule. Studio preserves existing gitlinks through content commits and synchronization. Server-created workspaces leave submodules uninitialized. Use a Git client to refresh an initialized submodule or download nested submodules after setup.

The initial clone requires connectivity, a readable existing branch and an initialized remote repository. An empty destination or a matching local repository is accepted; unrelated directories, linked Git directories, mismatched branches and mismatched remote URLs are rejected. Clone completes in a separate staging directory before becoming the workspace. The configured origin URL never contains credentials.

New workspaces download the selected branch with depth 1. Content and media reads, saving, and committing then work offline. Reopening uses the same local repository and keeps its existing history. Desktop and persistent Node workspaces keep the original shallow boundary. If the remote branch is unchanged, even a sync with pending local commits only needs ref discovery before pushing. Otherwise Studio negotiates from the last known remote commit and checks for a common ancestor before updating the tracking ref. A remote history rewrite can require a Git client to reconcile the branches.

Depth 1 limits the initial history. The checkout still holds the current files, Git objects, subsequent commits, and any selected submodules. To inspect a workspace from its `repo` directory, run `git rev-parse --is-shallow-repository`, `git rev-list --count HEAD`, and `du -sh .git .git/objects`. Studio preserves existing history on open. App-managed downloads support [manual cleanup](studio-apps.md#reduce-local-git-storage). For a smaller replacement in other environments, first back up the entire workspace and verify that all intended commits are on the remote. Download into a new workspace and compare the files before retiring the old one.

Persistent workspaces are rejected with `STUDIO_STATE=blob`. Cloud-function ephemeral disks must continue using the online Git mode. A self-hosted Node deployment can use a persistent mounted directory; run only one Studio installation against a workspace and avoid simultaneous editing with other Git tools during synchronization.

### Private state and upgrades

For local and persistent Git modes, set `STUDIO_STATE_DIR` to an absolute private directory **outside the site/worktree and all HTTP/static serving roots**. Starting from the site directory with the default `.state` is no longer a suitable layout for persisted text baselines and is rejected. For example, use `/srv/studio-private/state` alongside `/srv/sites/example`, not inside it. Do not delete the old `.state` to bypass a configuration error: stop all workers, back up existing state, move it into the chosen private location, preserve ownership/permissions, then update the setting.

Content revisions are opaque identities backed by private exact-text baselines, shared between Node workers using the same state directory. These files contain unpublished content and must not be committed, served, included in an image's public assets, or copied to an unprotected backup. POSIX stores use owner-only permissions. On Windows, mode bits do **not** establish private ACLs: before starting Studio, the administrator must provision and verify a service-account-only directory ACL, removing inherited access for unrelated users. Use a dedicated service identity; verify effective access with Windows Security → Advanced or your deployment ACL tooling. Do not deploy this store on Windows if that isolation cannot be guaranteed.

Unknown, expired, evicted or pre-upgrade SHA-based revisions produce a conflict instead of silently adopting current content. Keep recovery drafts and merge against a freshly loaded document. Stable workspace IDs, save-scope hashes and authentication-state key names are unchanged.

Studio locks coordinate Studio operations. External editors can change files between validation and a write.

## Save, commit and synchronize

Authenticated HTTP endpoints:

| Endpoint | Behavior |
| --- | --- |
| `GET /api/workspace` | Local status and the last known remote tip; does not fetch or create a review |
| `POST /api/workspace/review` | Capture a private temporary review; returns status plus `confirmation` and `confirmationExpiresAt` |
| `POST /api/workspace/commit` with `{ "message": "docs(content): update posts", "confirmation": "<review token>" }` | Validate the reviewed local state and commit managed content/media locally |
| `POST /api/workspace/publish` with `message` and `confirmation` | Commit the reviewed files and synchronize the configured branch under one workspace lock |
| `POST /api/workspace/check` | Fetch and count pending commits without changing the checkout or pushing |
| `POST /api/workspace/sync` with `{ "confirmation": "<review token>" }` | Validate the reviewed local state, fetch, fast-forward or merge compatible commits, and push without force |

Workspace review operations over HTTP and native in-process transport require a nonempty string `confirmation` from an explicit review (400 if missing/invalid). Engines compare the reviewed branch, local HEAD, managed rows and exact file bytes under the workspace lock; expired or stale tokens are rejected with 409 before mutation. Ordinary status and mutation responses do not contain a new token. The top-bar sync button fetches, reviews the current clean branch and synchronizes its existing commits in one click. Opening the workspace only fetches to check for updates. Only trusted internal engine/test callers retain optional token omission for compatibility; this is not supported by user-facing transports.

A review confirms **local workspace state**, not a fixed remote synchronization plan or a one-use authorization. Synchronization fetches the latest remote state and applies the existing clean-worktree, divergence and non-force rules. The displayed remote tip remains the last fetched observation, not a guarantee of what the next fetch will return.

Review capture and validation stream exact bytes in 64 KiB chunks to private derived storage outside the worktree. The defaults allow a 512 MiB snapshot within a 1 GiB total logical-file-byte budget, including the previous snapshot and reserved manifest space during replacement; filesystem allocation overhead is additional. A failed capture immediately attempts to remove only its unpublished files, and never removes the previously published review. Native chunk IPC latency and throughput have not yet been measured; bounded memory is not a performance benchmark. Native review ownership uses a narrow Rust `File::try_lock()` provider (Rust 1.89+, no additional crate). It locks a fixed private AppData file for the app process lifetime, independent of the desktop single-instance plugin. The async `openNativeWorkspaceReviews(state, base)` factory must be awaited after the state directory exists and before runtime exposure; the native runtime awaits this factory before opening Git and exposing transport operations. Remote tests and platform validation are still required before claiming crash recovery works. Rust grants recovery only once per workspace per main document, before any response is sent. Only a validated empty derived review lock may be removed, never Git journals/history. A native main WebView navigation allows the next document to reclaim workspaces under the existing process lock. Each document uses a fresh random epoch independent of session storage. Retries within a document, stale operations and other windows cannot renew a recovery grant. Normal review operations recheck Rust ownership and use a separate per-workspace review queue inside the existing mutation queue. IPC cancellation never releases the OS owner. Unsupported filesystem locking fails closed. AppData sandbox/ACL protection is still required; this does not defend against a hostile local process replacing private path ancestors.

**Save locally** in Workspace sync creates a local commit. **Save and sync** and **Publish all changes** each accept one confirmation for the reviewed managed files and existing pending commits. The publish operation validates the review and holds the workspace lock through commit and sync. After a rejected push, a new review of the clean checkout allows retrying sync without duplicating the commit.

**Clear pending updates** moves only the current local branch back to its shared version with the last fetched remote branch. Review the branch and count before confirming. Current file contents and staged changes stay on disk. The operation runs offline and keeps the previous tip at `refs/wondershine/recovery/<old-HEAD>`. The dedicated `POST /api/workspace/uncommit/review` and `POST /api/workspace/uncommit` endpoints bind confirmation to both tips. A missing or ambiguous common version prevents the operation.

**Discard workspace changes** restores the index and working files to the current local commit. Review the file list before confirming: it includes new non-ignored files and changes outside the Studio content directories. Ignored files, submodule checkouts, Studio history, saved branches and unpushed commits are preserved. The separate `POST /api/workspace/discard/review` snapshot binds the working bytes, index, branch and HEAD. Pass its confirmation to `POST /api/workspace/discard`. If the review expires or a file changes, review again.

During manual commit-and-sync, local commit success confirms only the local step. If the sync response is lost or fails, the local commit is preserved but the remote outcome needs verification; refreshing local status is not proof that a push did not happen.

Mutation endpoints use the same Origin and CSRF protections as existing writes. `/api/bootstrap` exposes `workspace: true` only when this capability is available. Other connection modes return 404 for workspace endpoints.

The status includes `branch`, `dirty`, `changes`, `ahead`, `behind`, `diverged`, `head`, `remoteHead`, `lastSync` and `managedChanges`. Only explicit review responses add `confirmation` and `confirmationExpiresAt`. Ahead/behind reflect the **last fetched** state. They are not a live remote health check. Synchronizing successfully means Git is up to date; it does not confirm a website deployment.

Revision checks still reject stale saves. Sync refuses uncommitted changes; committing refuses unrelated staged implementation files. Git history backups are never automatically committed. Push failures retain local commits, and retrying synchronization fetches the remote before pushing again.

Use **More** on an error to open its report and **Copy details** to copy the displayed text. API failures include the Studio request and status when available. For mobile Git network errors, the report also includes the fetch or push stage and libgit2 error class and code.

## Conflicts and recovery

When only the remote has advanced, sync fast-forwards the configured branch. When both sides have commits, Studio builds a two-parent merge before checking it out. Mobile uses libgit2’s three-way merge. Desktop and persistent Node workspaces combine independent file changes and identical edits, and stop if both sides changed the same file differently. An unresolved conflict or unrelated history leaves the working files and both branch tips intact.

With a clean working tree and diverged branches, supported workspaces offer **Resolve merge conflicts**. Choose one whole version or deletion per conflicting file. **Commit local merge** preserves both histories but does not push. Review the result, save and commit any further edits, then select **Sync Git**. Use a Git tool for unrelated histories or conflicts Studio cannot resolve.

Sync pushes only the configured branch, using a non-force push. Direct publication to `main` requires a credential with write access and branch rules permitting that push. If the remote rejects the merge commit or advances during upload, the local commit remains available. Retry fetches the latest tip again.

A fast-forward or merge checkout writes `.git/wondershine-sync.json` before changing the working tree and branch. If interrupted, subsequent writes and syncs stop rather than guessing which files are safe to replace. Stop Studio, back up the workspace, inspect the recorded before/target commits and `git status`, and finish recovery with a Git tool. Remove the journal only after verifying the working tree, index and branch agree, then restart Studio.

Studio keeps saved content history until the workspace owner explicitly removes it. There is no automatic age or count limit for these backups.

For an interrupted Node local or persistent-workspace file save, stop **all** Studio workers and back up the checkout including its private history and lock. If the site root contains `.studio-write-lock/transaction.json`, run `npm run recover-save -w @wondershine/studio -- /absolute/site/root --workers-stopped` from the Studio source repository. Recovery checks every affected file, restores its pre-save contents, and preserves history. If a file has changed independently, inspect the backup and reconcile it before retrying. Reload open editors afterwards. Protect the site directory with service-account-only permissions, including ACLs on Windows. A lock containing only `preparing` comes from before content writes. An empty lock may also come from an older version; inspect the checkout against the backup before clearing such a lock while all workers are stopped.

A process interruption can also leave a sibling `<workspace>.studio-lock` directory or a `lock` in private revision/review storage. Stop **all** workers using that installation and confirm no operation still owns the lock before an administrator removes an empty lock directory. Age alone is not proof that a lock is abandoned. Never delete the workspace to clear an error.

A `pending` marker in `content-revisions-v1` means baseline publication was interrupted. Removing only `lock` does not make this state valid. Back up the private state and inspect/recover it with the service stopped; do not remove `pending` just to bypass the check. If an administrator replaces a damaged baseline store with a new empty private store after preserving the backup, old editing tokens become invalid and open drafts must be reloaded and merged. Never restore an old baseline store while workers are active.

## 保存方式与默认值

草稿保存在哪里，取决于工作区的位置和保存方式。保存按钮右侧的菜单会列出当前工作区支持的选项，自动保存也会沿用你的选择。

| 工作区 | 保存方式 |
| --- | --- |
| App 本地文件夹或缓存的 Git 仓库 | 本地保存、Git 分支保存 |
| Node 持久化 Git 工作区 | 本地保存、Git 分支保存 |
| `STUDIO_SITE_ROOT` 普通目录 | 本地保存 |
| 在线 Git 或云函数（无持久工作区） | 远端保存 |

选择「将当前方式设为默认」时，Studio 只把这项偏好写入当前设备的 `localStorage`，不会保存正在编辑的内容。不同工作区和登录账号分别记录默认值，连接自建服务时还会区分服务地址。

**本地保存**只写文件，不会提交或推送。App 直连 Git 仓库时，草稿保存在当前设备上。如果浏览器连接的是自建 Node 服务，草稿就保存在服务器上。

**远端保存**会将改动提交并推送到指定的远程分支。草稿不会出现在博客上，但有仓库读取权限的人可以看到源文件。在动态编辑器中点击[「发布」](studio-first-thread.md#发布浏览器备份与工作区保存)也会直接推送。

**Git 分支保存**会先把文件写入工作区，再提交到独立的本地分支 `studio/save-…`。当前分支的提交和暂存区保持原样，文件修改仍留在工作区。再次保存同一文件时，Studio 会沿用这个分支。如果文件内容没有变化，会跳过提交。

**提交前请核对文件清单。** 在「工作区同步」点「本地提交」或「保存并同步」时，清单中另存过分支的修改也会提交到当前分支。需要单独评审时，先取消这次提交，核对本地保存分支和工作区的差异，再决定哪些内容可以合并。

提交前，Studio 会锁定工作区并核对文件快照。这次提交只包含当前文件、需要补齐的语言目录文件和引用的本地图片。其他草稿和已有父级文件的改动需要另行提交。

「工作区同步」只推送工作区配置的分支。要提交评审，需手动推送 `studio/save-…` 分支并创建 PR。如果基础分支缺少相关的文章、话题或站点配置，也要单独提交。

文件写入后如果提交失败，Studio 会暂停自动保存。可以在原页面重试，或重新打开文件再选「Git 分支保存」。

**同步时遇到合并冲突**，先保存编辑并提交工作区修改。本地和远端都有新提交时，支持合并的工作区会在「工作区同步」中显示「处理合并冲突」。

1. 逐个文件选择保留本地版本或远端版本。如果一方删除了文件，选择该方的删除操作会从合并结果中移除文件。每次选择的是整份文件，想保留两边的文字，请先复制另一版中需要的段落。
2. 点「提交本地合并」。双方的提交历史都会保留，合并结果还没有推送。如果提示工作区已变化，点「重新检查」，按最新内容重新选择。
3. 核对合并后的文稿。如需补入刚才复制的段落，编辑后保存并提交，再点「同步 Git」推送。推送成功不代表网站已上线。

API：`PUT /api/document` 和 `PUT /api/settings/:id` 接受可选 `saveMode: "local" | "branch" | "remote"`。服务端按实际能力校验，不支持的模式在写入前返回 400。`/api/bootstrap` 返回 `saveCapabilities.modes` 和不含明文目录的 `saveScope`。部分成功响应保留 `revision`，并带 `branchPending: true`；成功的分支保存返回 `branch` 和 `commit`。

## Posting a single thread

The browser connects to the Studio service, including when Studio runs on a NAS. Storage depends on the server configuration above. A mounted folder alone supports file saves. Online Git and persistent Git workspaces can send a single thread to their configured branch. Configure the blog deployment to build that branch and set the public site address in `config.toml`. Serve Studio over HTTPS.

The composer keeps text backups in local storage and new photos in IndexedDB on this device. Clearing site data can erase them. Earlier thread backups for the same login are moved into the first workspace opened after upgrading. The editor keeps existing scoped backups when names collide. **Later** leaves the working directory unchanged. A workspace, remote or separate branch save under advanced options still writes site files and can expose source content. Photos pending on the device must be published or removed before those saves.

**Publish** asks for confirmation on first use or a change of destination. `POST /api/thread/publish` prepares just the current language version, required indexes, selected terms and attached photos. A normal push must succeed before Studio updates the checkout. Unrelated unstaged Markdown edits can stay local. Staged changes, edits to the selected paths or shared files, or mismatched branch tips can block sending. Review these in Workspace sync. The editor never falls back to bulk publication.

**Sent** confirms the source update. Studio anonymously checks the latest submitted thread at its public URL for a matching version marker. A theme without that marker, a cross-origin read restriction, a delayed deployment or a stale page can leave the result unverified. A separate deployment service is still responsible for building and hosting the blog.

## Removing a photo

Open the photo in the library and check its usage. Studio scans Markdown including drafts and translations, site configuration, configured language data, friend lists and this browser's document backups. External sites, custom templates and other devices' private drafts may also reference the image. The five-minute review from `POST /api/media/references` is checked again on `POST /api/media/delete`. A new reference or different file contents block deletion.

Git sends only the selected deletion and retains the old file in history. Folder-only workspaces keep a backup under `STUDIO_STATE_DIR/deleted-media/<id>/<original path>` on the server or `deleted-media` in the native workspace state directory. Keep server backups private and outside deployment artifacts. To recover, restore the image to its original path after checking for name conflicts. Update the published site separately. History, caches and external copies may persist.

## Mobile workspace synchronization

On iOS and Android, Tauri runs libgit2 in a blocking worker thread. The existing clone, index, refs, unpublished commits and private review directory are reused across upgrades. Bulk publishing from an app-managed clone discovers the changed paths once. The next local commit rechecks only those paths and their reviewed bytes. The explicit publish action commits and pushes under the same workspace lock. If another workspace operation takes the lock between steps, the next step discovers changes across the checkout again. Path lists live only in the active session. Fetching remote history, checking merge conflicts and inspecting the resulting checkout still run independently.
