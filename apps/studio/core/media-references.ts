import { documentDirectory, storedMediaPath } from '../shared/media.js';
import { saveMediaValues } from './save-media.js';

// Parse each document once, even when checking the whole library.
export class MediaReferences {
  private sources = new Map<string, Set<string>>();
  private texts: { path: string; decoded: string }[] = [];

  add(path: string, text: string, fields?: unknown) {
    const values = saveMediaValues(path, text);
    if (fields != null) {
      const serialized = JSON.stringify(fields);
      values.push(...saveMediaValues('fields.json', serialized));
      text += '\n' + serialized;
    }
    for (const value of values) {
      const paths = [storedMediaPath(value, 'document', path), storedMediaPath(value, 'equipment'), value];
      for (const target of paths) {
        if (!target) continue;
        let references = this.sources.get(target);
        if (!references) {
          references = new Set();
          this.sources.set(target, references);
        }
        references.add(path);
      }
    }

    // Absolute URLs, shortcodes and inline CSS may not have structured fields.
    const decoded = text.replace(/(?:%[a-f0-9]{2})+/gi, token => {
      try {
        return decodeURIComponent(token);
      } catch {
        return token;
      }
    });
    this.texts.push({ path, decoded });
  }

  *referencesTo(target: string) {
    yield* this.sources.get(target) ?? [];
    const url = target.replace(/^public\//, '');
    const directory = documentDirectory(target);
    const inContent = target.startsWith('content/');
    const filename = target.slice(directory.length);
    const bundlePath = target.split('/').slice(-2).join('/');
    for (const { path, decoded } of this.texts) {
      if (decoded.includes(url)) {
        yield path;
        continue;
      }
      if (!inContent) continue;

      // The theme publishes nested assets relative to the owning index page.
      // Other documents can also link to the published bundle by URL.
      const sourceDirectory = documentDirectory(path);
      if (decoded.includes(bundlePath) ||
          (sourceDirectory === directory && decoded.includes(filename)) ||
          (target.startsWith(sourceDirectory) && decoded.includes(target.slice(sourceDirectory.length)))) {
        yield path;
      }
    }
  }

  uses(target: string) {
    return !this.referencesTo(target).next().done;
  }
}
