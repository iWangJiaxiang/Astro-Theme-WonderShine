import type { APIContext } from 'astro';
import { geoPaths } from '../lib/page-site';

export function getStaticPaths() {
  return geoPaths('.json', '/.well-known/');
}

export function GET({ props }: APIContext) {
  return new Response(props.contents, { headers: { 'Content-Type': 'application/ai-catalog+json' } });
}
