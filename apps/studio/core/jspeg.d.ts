declare module '@threenative/jspeg' {
  export function optimize(data: Uint8Array, options: { strip: boolean; trellis?: boolean; lambda?: number }): Uint8Array;
  export function decodeComponents(data: Uint8Array): {
    width: number;
    height: number;
    orientation: number;
    components: Int16Array[];
  };
}
