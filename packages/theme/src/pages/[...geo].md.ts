import type { APIContext } from 'astro';
import { geoPaths } from '../lib/page-site';

export function getStaticPaths() {
  return geoPaths('.md');
}

export function GET({ props }: APIContext) {
  return new Response(props.contents, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}
