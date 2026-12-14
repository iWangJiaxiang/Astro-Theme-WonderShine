type WorkspaceFilesProps = {
  paths?: readonly string[];
};

export function WorkspaceFiles({ paths = [] }: WorkspaceFilesProps) {
  return (
    <ul className="workspace-files" role="list">
      {paths.map(path => {
        // Keep the parent with index.md so sibling documents stay distinguishable.
        const fileStart = path.lastIndexOf("/") + 1;
        const isIndex = /^_?index\./i.test(path.slice(fileStart));
        const split = isIndex && fileStart > 1
          ? path.lastIndexOf("/", fileStart - 2) + 1
          : fileStart;

        return (
          <li key={path} dir="ltr">
            {split > 0 && <span>{path.slice(0, split)}</span>}
            <strong>{path.slice(split)}</strong>
          </li>
        );
      })}
    </ul>
  );
}
