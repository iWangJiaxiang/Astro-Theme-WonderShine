// Declarative WebMCP is not yet in Astro's HTML attributes or TypeScript's DOM library.
declare namespace astroHTML.JSX {
  interface FormHTMLAttributes {
    toolname?: string;
    tooldescription?: string;
    toolautosubmit?: boolean;
  }

  interface InputHTMLAttributes {
    toolparamdescription?: string;
  }
}

interface SubmitEvent {
  readonly agentInvoked?: boolean;
  respondWith?(response: Promise<unknown>): void;
}
