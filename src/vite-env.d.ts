/// <reference types="vite/client" />

declare module 'virtual:classic-assets' {
  export interface ClassicAssetsManifest {
    glbFiles: string[];
    hasTrackHdr: boolean;
    hasContactShadow: boolean;
  }
  export const CLASSIC_ASSETS: ClassicAssetsManifest;
}
